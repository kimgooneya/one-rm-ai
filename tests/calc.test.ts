import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  e1rm,
  exerciseHistory,
  isE1rmDeclining,
  isEffectiveSet,
  lastEntry,
  muscleLevel,
  SESSION_LEVEL_STEPS,
  sessionMuscleStats,
  WEEK_LEVEL_STEPS,
  muscleStats,
  newE1rmPRs,
  repPRs,
  sessionVolume,
  weekStart,
} from '../src/lib/calc';
import type { Session, SetEntry, SetType } from '../src/types';

function set(weight: number, reps: number, rpe: number | null, type: SetType = 'work', done = true): SetEntry {
  return {
    id: `${weight}-${reps}-${rpe}-${type}`,
    type,
    weight,
    reps,
    rpe,
    done,
    completedAt: null,
    restSec: null,
    tempo: '',
    failed: false,
    pain: '',
    note: '',
  };
}

function session(id: string, startedAt: number, exerciseId: string, sets: SetEntry[]): Session {
  return {
    id,
    startedAt,
    endedAt: startedAt + 3600_000,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null, bodyWeight: null },
    post: null,
    exercises: [
      {
        id: `${id}-x`,
        exerciseId,
        variation: '',
        equipment: { belt: false, sleeves: false, straps: false, wraps: false },
        note: '',
        sets,
      },
    ],
  };
}

test('e1rm: 1회 RPE 10은 그 무게 그대로', () => {
  assert.equal(e1rm(100, 1, 10), 100);
});

test('e1rm: RPE가 낮을수록 추정치가 높다', () => {
  assert.equal(e1rm(100, 5, 10), 100 * (1 + 5 / 30));
  assert.equal(e1rm(100, 5, 8), 100 * (1 + 7 / 30));
  assert.equal(e1rm(100, 5, null), e1rm(100, 5, 10));
});

test('e1rm: 계산하지 않는 경우', () => {
  assert.equal(e1rm(100, 13, 8), null);
  assert.equal(e1rm(0, 5, 8), null);
  assert.equal(e1rm(null, 5, 8), null);
  assert.equal(e1rm(100, 0, 8), null);
});

test('볼륨과 유효 세트는 워밍업과 미완료 세트를 뺀다', () => {
  const s = session('a', 0, 'squat', [
    set(60, 5, null, 'warmup'),
    set(100, 5, 8),
    set(100, 5, 6),
    set(100, 5, 9, 'work', false),
  ]);
  assert.equal(sessionVolume(s), 1000);
  assert.deepEqual(s.exercises[0].sets.map(isEffectiveSet), [false, true, false, false]);
});

test('운동 기록, 횟수별 PR, 신기록', () => {
  const s1 = session('a', 1000, 'squat', [set(100, 5, 8), set(110, 3, 9)]);
  const s2 = session('b', 2000, 'squat', [set(105, 5, 8), set(100, 3, 7)]);
  const hist = exerciseHistory([s2, s1], 'squat');
  assert.deepEqual(hist.map((p) => p.sessionId), ['a', 'b']);
  assert.equal(hist[1].e1rm, 105 * (1 + 7 / 30));
  assert.deepEqual(
    repPRs([s1, s2], 'squat').map((p) => [p.reps, p.weight]),
    [
      [3, 110],
      [5, 105],
    ],
  );
  assert.equal(newE1rmPRs(s2, [s1, s2]).length, 1);
  assert.equal(newE1rmPRs(s1, [s1, s2]).length, 0);
});

test('주간 부위별 집계', () => {
  const monday = weekStart(new Date(2026, 11, 2, 15).getTime());
  assert.equal(new Date(monday).getDay(), 1);
  assert.equal(new Date(monday).getDate(), 30);
  const inWeek = session('a', monday + 1000, 'squat', [set(100, 5, 8), set(100, 5, 6)]);
  const before = session('b', monday - 1000, 'squat', [set(100, 5, 8)]);
  const stats = muscleStats(
    [inWeek, before],
    () => ({ id: 'squat', name: '스쿼트', muscle: 'quads' }),
    monday,
    monday + 7 * 86400_000,
  );
  assert.deepEqual(stats, { quads: { sets: 2, effectiveSets: 1, volume: 1000 } });
});

test('e1RM 연속 하락 감지', () => {
  const mk = (vals: number[]) =>
    vals.map((v, i) => ({ sessionId: String(i), date: i, e1rm: v, topSet: null, volume: 0 }));
  assert.equal(isE1rmDeclining(mk([100, 120, 118, 115])), true);
  assert.equal(isE1rmDeclining(mk([120, 118, 119])), false);
  assert.equal(isE1rmDeclining(mk([120, 118])), false);
});

test('가장 최근 기록 찾기', () => {
  const old = session('a', 1000, 'squat', [set(100, 5, 8)]);
  const recent = session('b', 3000, 'squat', [set(110, 3, 9)]);
  const warmupOnly = session('c', 5000, 'squat', [set(60, 5, null, 'warmup')]);
  const other = session('d', 7000, 'bench-press', [set(80, 5, 8)]);
  // 세션 순서와 무관하게 가장 늦은 날짜를 고르고, 워밍업만 있는 기록은 건너뛴다
  const found = lastEntry([old, other, warmupOnly, recent], 'squat');
  assert.equal(found?.date, 3000);
  assert.equal(found?.entry.sets[0].weight, 110);
  assert.equal(lastEntry([other], 'squat'), null);
});

test('세트 수를 인체 그림 농도 단계로 나눈다', () => {
  assert.deepEqual(
    [0, 1, 4, 5, 9, 10, 30].map((n) => muscleLevel(n, WEEK_LEVEL_STEPS)),
    [0, 1, 1, 2, 2, 3, 3],
  );
  assert.deepEqual(
    [0, 1, 2, 3, 5, 6].map((n) => muscleLevel(n, SESSION_LEVEL_STEPS)),
    [0, 1, 1, 2, 2, 3],
  );
});

test('기록 하나의 부위별 세트 수', () => {
  const one = session('a', 5000, 'squat', [set(100, 5, 8), set(100, 5, 6), set(60, 5, null, 'warmup')]);
  const stats = sessionMuscleStats(one, () => ({ id: 'squat', name: '스쿼트', muscle: 'quads' }));
  assert.deepEqual(stats, { quads: { sets: 2, effectiveSets: 1, volume: 1000 } });
});
