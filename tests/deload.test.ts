import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILTIN_EXERCISES } from '../src/data/exercises';
import { DELOAD_SNOOZE_DAYS } from '../src/lib/autoregRules';
import { DAY_MS } from '../src/lib/calc';
import { deloadSuggestion, signalText } from '../src/lib/deload';
import { modeOf } from '../src/lib/mode';
import type { Session, SetEntry } from '../src/types';

const NOW = new Date(2026, 11, 24, 12).getTime();
const modeById = (id: string) => modeOf(BUILTIN_EXERCISES.find((x) => x.id === id));
const suggest = (sessions: Session[], dismissedAt?: number, now = NOW) => deloadSuggestion(sessions, modeById, dismissedAt, now);

interface Day {
  weight: number;
  sets: number;
  rpe: number | null;
  target: number | null;
}
const LIFTS = ['squat', 'bench-press'];

/**
 * 8주 동안 이틀 걸러 하루씩(1, 3, 5, … 일 전) 두 운동을 한 기록. day로 그날의 내용을 바꾼다.
 * 기본은 같은 무게, 목표 RPE를 지킨 3세트다
 */
function history(day: (daysAgo: number) => Partial<Day> | null = () => ({}), lifts = LIFTS): Session[] {
  const out: Session[] = [];
  for (let ago = 1; ago < 56; ago += 2) {
    const patch = day(ago);
    if (!patch) continue;
    const d: Day = { weight: 100, sets: 3, rpe: 8, target: 8, ...patch };
    const set = (i: number): SetEntry => ({
      id: `${ago}-${i}`, type: 'work', weight: d.weight, reps: 5, rpe: d.rpe, plannedRpe: d.target, done: true, completedAt: null, restSec: null, tempo: '', failed: false, pain: '', note: '',
    });
    out.push({
      id: `d${ago}`,
      startedAt: NOW - ago * DAY_MS,
      endedAt: null,
      pre: { sleepHours: null, fatigue: null, soreness: null, stress: null },
      post: null,
      exercises: lifts.map((exerciseId) => ({
        id: exerciseId, exerciseId, variation: '', equipment: { belt: false, sleeves: false, straps: false, wraps: false }, note: '', sets: Array.from({ length: d.sets }, (_, i) => set(i)),
      })),
    });
  }
  return out;
}

/** 마지막 세 번의 무게가 떨어진다 */
const declining = (ago: number) => (ago < 6 ? { weight: 94 + ago } : {});
const overshooting = (ago: number) => (ago < 14 ? { rpe: 9 } : {});
const jumping = (ago: number) => (ago < 7 ? { sets: 6 } : {});

const kinds = (sessions: Session[]) => suggest(sessions)?.signals.map((x) => x.kind) ?? null;

test('신호가 둘 이상 겹치면 숫자와 함께 권한다', () => {
  assert.deepEqual(kinds(history((d) => ({ ...declining(d), ...overshooting(d) }))), ['decline', 'over']);
  assert.deepEqual(kinds(history((d) => ({ ...overshooting(d), ...jumping(d) }))), ['over', 'jump']);
  assert.deepEqual(kinds(history((d) => ({ ...declining(d), ...jumping(d) }))), ['decline', 'jump']);
  const all = suggest(history((d) => ({ ...declining(d), ...overshooting(d), ...jumping(d) })))!;
  assert.equal(all.signals.length, 3);
  // 앞 4주에 14회, 6세트씩 한 주 평균 21세트의 절반
  assert.equal(all.usualSets, 21);
  assert.equal(all.lightSets, 11);
  const text = all.signals.map((x) => signalText(x, 'kg', (id) => id));
  assert.ok(text[0].includes('운동 2개') && text[0].includes('squat'), text[0]);
  assert.ok(/정한 \d+세트 중 \d+세트가/.test(text[1]), text[1]);
  assert.ok(text[2].includes('유효 세트가 36세트') && text[2].includes('21세트'), text[2]);
});

test('평소대로이거나 신호가 하나뿐이면 권하지 않는다', () => {
  assert.equal(suggest([]), null);
  assert.equal(suggest(history()), null);
  assert.equal(suggest(history(declining)), null);
  assert.equal(suggest(history(overshooting)), null);
  assert.equal(suggest(history(jumping)), null);
  // 꾸준히 느는 중
  assert.equal(suggest(history((ago) => ({ weight: 120 - ago * 0.5 }))), null);
});

test('한 운동만 떨어졌거나 떨어진 폭이 작으면 신호로 보지 않는다', () => {
  const both = (d: number) => ({ ...declining(d), ...overshooting(d) });
  assert.equal(suggest(history(both, ['squat'])), null);
  // 맨몸 운동의 더한 무게는 보지 않는다
  assert.equal(suggest(history(both, ['squat', 'pull-up'])), null);
  // 세트마다 0.1kg씩 떨어지고 목표는 계속 지켰다(RPE로 1RM이 흔들리지 않게)
  assert.equal(suggest(history((d) => ({ ...jumping(d), weight: d < 6 ? 99.6 + d * 0.1 : 100 }))), null);
});

test('RPE를 새로 적기 시작해 유효 세트만 늘어난 것은 급증이 아니다', () => {
  assert.equal(suggest(history((d) => (d < 7 ? { rpe: 9 } : { rpe: null }))), null);
});

test('쉬었다 돌아왔거나 지금 쉬고 있으면 권하지 않는다', () => {
  const tired = (d: number) => ({ ...declining(d), ...overshooting(d), ...jumping(d) });
  assert.ok(suggest(history(tired)));
  assert.equal(suggest(history((d) => (d > 14 && d < 26 ? null : tired(d)))), null);
  // 마지막 운동 뒤 열흘
  assert.equal(suggest(history(tired), undefined, NOW + 10 * DAY_MS), null);
  // 기간이 시작되기 전부터 쉰 것도 잡는다
  assert.equal(suggest(history((d) => (d > 35 && d < 48 ? null : tired(d)))), null);
});

test('새로 쓰기 시작했거나 드물게 운동하면 권하지 않는다', () => {
  const tired = (d: number) => ({ ...declining(d), ...overshooting(d), ...jumping(d) });
  assert.equal(suggest(history((d) => (d < 40 ? tired(d) : null))), null);
  assert.equal(suggest(history((d) => (d % 6 === 1 || d < 6 ? tired(d) : null))), null);
});

test('이미 가볍게 하는 주에는 권하지 않는다', () => {
  assert.equal(suggest(history((d) => ({ ...declining(d), ...overshooting(d), ...(d < 7 ? { sets: 1 } : { sets: 4 }) }))), null);
});

test('닫으면 3주 동안 보이지 않는다', () => {
  const tired = history((d) => ({ ...declining(d), ...overshooting(d) }));
  assert.equal(suggest(tired, NOW), null);
  // 화면의 now가 닫은 시각보다 조금 늦어도 바로 숨는다
  assert.equal(suggest(tired, NOW + 60_000), null);
  assert.equal(suggest(tired, NOW - DELOAD_SNOOZE_DAYS * DAY_MS + 1), null);
  assert.ok(suggest(tired, NOW - DELOAD_SNOOZE_DAYS * DAY_MS));
  // 시계가 앞서 있던 때 적힌 값에 계속 막히지 않는다
  assert.ok(suggest(tired, NOW + 100 * DAY_MS));
});
