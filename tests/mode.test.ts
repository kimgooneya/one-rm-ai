import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILTIN_EXERCISES } from '../src/data/exercises';
import { bestPerSession, entrySummary, isWorkSet, setE1rm, setVolume } from '../src/lib/calc';
import { amountText, loadText, setDetails, setSummary } from '../src/lib/describe';
import { applyModeEdits, modeOf, modeTags, withModeEdit } from '../src/lib/mode';
import { isOffPlan, plannedSet } from '../src/lib/plan';
import type { ExerciseMode, Session, SetEntry } from '../src/types';

function set(patch: Partial<SetEntry> = {}): SetEntry {
  return {
    id: 's',
    type: 'work',
    weight: null,
    reps: null,
    rpe: 8,
    done: true,
    completedAt: 1000,
    restSec: null,
    tempo: '',
    failed: false,
    pain: '',
    note: '',
    ...patch,
  };
}

const BODY: ExerciseMode = { bodyweight: true, timed: false };
const HOLD: ExerciseMode = { bodyweight: true, timed: true };

test('기본 운동의 플랭크는 맨몸·시간 기준이고 풀업은 맨몸이다', () => {
  const byId = (id: string) => modeOf(BUILTIN_EXERCISES.find((x) => x.id === id));
  assert.deepEqual(byId('plank'), { bodyweight: true, timed: true });
  assert.deepEqual(byId('pull-up'), { bodyweight: true, timed: false });
  assert.deepEqual(byId('squat'), { bodyweight: false, timed: false });
  assert.deepEqual(modeOf(undefined), { bodyweight: false, timed: false });
});

test('고친 기록 방식은 운동 목록에 입혀지고, 원래 방식으로 돌아가면 목록에서 빠진다', () => {
  const base = { bodyweight: false, timed: false };
  const edits = withModeEdit(undefined, 'squat', HOLD, base);
  assert.deepEqual(edits, { squat: HOLD });
  const squat = applyModeEdits(BUILTIN_EXERCISES, edits).find((x) => x.id === 'squat');
  assert.deepEqual(modeOf(squat), HOLD);
  assert.deepEqual(withModeEdit(edits, 'squat', base, base), {});
  assert.deepEqual(modeTags(HOLD), ['맨몸', '시간']);
  assert.deepEqual(modeTags(base), []);
});

test('맨몸 운동의 무게는 맨몸, 더한 무게, 보조 무게로 쓴다', () => {
  assert.deepEqual(loadText(null, BODY), { text: '맨몸', unit: false });
  assert.deepEqual(loadText(0, BODY), { text: '맨몸', unit: false });
  assert.deepEqual(loadText(12.5, BODY), { text: '+12.5', unit: true });
  assert.deepEqual(loadText(-20, BODY), { text: '−20', unit: true });
  assert.equal(setSummary(set({ reps: 12 }), 'kg', BODY), '맨몸 × 12');
  assert.equal(setSummary(set({ weight: 10, reps: 5 }), 'kg', BODY), '+10kg × 5');
});

test('시간 기준 운동은 횟수 대신 버틴 시간을 쓴다', () => {
  assert.equal(setSummary(set({ holdSec: 75 }), 'kg', HOLD), '맨몸 × 1:15');
  assert.equal(amountText(set(), HOLD), '-');
  // 기록 방식을 바꾸기 전에 적은 값은 그대로 보인다
  assert.equal(amountText(set({ reps: 60 }), HOLD), '60회');
  assert.equal(amountText(set({ holdSec: 45 })), '0:45');
});

test('버틴 시간만 적은 세트도 본운동 세트로 세고 볼륨과 추정 1RM은 없다', () => {
  const hold = set({ holdSec: 60 });
  assert.equal(isWorkSet(hold), true);
  assert.equal(isWorkSet(set({ holdSec: 0 })), false);
  assert.equal(setVolume(hold), 0);
  assert.equal(setE1rm(hold), null);
  const sum = entrySummary({
    id: 'e',
    exerciseId: 'plank',
    variation: '',
    equipment: { belt: false, sleeves: false, straps: false, wraps: false },
    note: '',
    sets: [hold, set({ id: 't', holdSec: 50, restSec: 90 })],
  });
  assert.deepEqual(sum, { sets: 2, volume: 0, restSec: 90, restCount: 1 });
});

test('보조 무게(음수)는 볼륨에 넣지 않는다', () => {
  assert.equal(setVolume(set({ weight: -20, reps: 8 })), 0);
  assert.equal(setVolume(set({ weight: 10, reps: 8 })), 80);
});

test('계획을 복사하면 버틴 시간도 계획값으로 이어받고, 다르게 버티면 계획과 다른 세트다', () => {
  const planned = plannedSet(set({ holdSec: 60 }));
  assert.equal(planned.holdSec, 60);
  assert.equal(planned.plannedHoldSec, 60);
  assert.equal('holdSec' in plannedSet(set({ weight: 100, reps: 5 })), false);
  const done = { ...planned, done: true, holdSec: 45 };
  assert.equal(isOffPlan(done), true);
  assert.equal(isOffPlan({ ...done, holdSec: 60 }), false);
  assert.deepEqual(setDetails(done, 'kg', HOLD), ['계획 맨몸 × 1:00']);
});

test('bestPerSession은 세션마다 가장 좋은 값을 오래된 순으로 준다', () => {
  const session = (id: string, startedAt: number, holds: number[]): Session => ({
    id,
    startedAt,
    endedAt: startedAt + 1,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null },
    post: null,
    exercises: [
      {
        id: `${id}-e`,
        exerciseId: 'plank',
        variation: '',
        equipment: { belt: false, sleeves: false, straps: false, wraps: false },
        note: '',
        sets: holds.map((holdSec, i) => set({ id: `${id}-${i}`, holdSec })),
      },
    ],
  });
  const out = bestPerSession([session('b', 2000, [70, 90]), session('a', 1000, [60, 40])], 'plank', (x) => x.holdSec);
  assert.deepEqual(out, [
    { date: 1000, value: 60 },
    { date: 2000, value: 90 },
  ]);
  assert.deepEqual(bestPerSession([session('a', 1000, [60])], 'squat', (x) => x.holdSec), []);
});
