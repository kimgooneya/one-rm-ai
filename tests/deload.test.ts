import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILTIN_EXERCISES } from '../src/data/exercises';
import { DELOAD_SNOOZE_DAYS } from '../src/lib/autoregRules';
import { DAY_MS, rpeRatio } from '../src/lib/calc';
import { deloadSuggestion, signalText } from '../src/lib/deload';
import { modeOf } from '../src/lib/mode';
import type { Session, SetEntry } from '../src/types';

const NOW = new Date(2026, 11, 24, 12).getTime();
const modeById = (id: string) => modeOf(BUILTIN_EXERCISES.find((x) => x.id === id));
const suggest = (sessions: Session[], dismissedAt?: number, now = NOW) => deloadSuggestion(sessions, modeById, dismissedAt, now);

interface Day {
  weight: number;
  sets: number;
  /** 실제로 한 횟수. 계획은 5회다 */
  reps: number;
  rpe: number | null;
}
const LIFTS = ['squat', 'bench-press'];

/**
 * 8주 동안 이틀 걸러 하루씩(1, 3, 5, … 일 전) 두 운동을 한 기록. day로 그날의 내용을 바꾼다.
 * 기본은 같은 무게, 목표 RPE 8을 지킨 3세트다
 */
function history(day: (daysAgo: number) => Partial<Day> | null = () => ({}), lifts = LIFTS, extra: Partial<SetEntry> = {}): Session[] {
  const out: Session[] = [];
  for (let ago = 1; ago < 56; ago += 2) {
    const patch = day(ago);
    if (!patch) continue;
    const d: Day = { weight: 100, sets: 3, reps: 5, rpe: 8, ...patch };
    const set = (i: number): SetEntry => ({
      id: `${ago}-${i}`, type: 'work', weight: d.weight, reps: d.reps, rpe: d.rpe, plannedReps: 5, plannedRpe: 8, done: true, completedAt: null, restSec: null, tempo: '', failed: false, pain: '', note: '', ...extra,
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

/** 최근 2주 동안 같은 무게가 RPE 9.5로 느껴진다(추정 1RM 약 −5%) */
const weak = (ago: number) => (ago < 14 ? { rpe: 9.5 } : {});
/** 최근 2주 동안 이틀에 하루는 4회에서 멈춘다. RPE는 평소대로 적었다 */
const missing = (ago: number) => (ago < 14 && ago % 4 === 1 ? { reps: 4 } : {});
const jumping = (ago: number) => (ago < 7 ? { sets: 6 } : {});
const tired = (ago: number) => ({ ...weak(ago), ...missing(ago), ...jumping(ago) });

const kinds = (sessions: Session[]) => suggest(sessions)?.signals.map((x) => x.kind) ?? null;

test('신호가 둘 이상 겹치면 숫자와 함께 권한다', () => {
  assert.deepEqual(kinds(history((d) => ({ ...weak(d), ...missing(d) }))), ['weak', 'miss']);
  assert.deepEqual(kinds(history((d) => ({ ...weak(d), ...jumping(d) }))), ['weak', 'jump']);
  const all = suggest(history(tired))!;
  assert.equal(all.signals.length, 3);
  // 앞 4주에 14회, 6세트씩 한 주 평균 21세트의 절반
  assert.equal(all.usualSets, 21);
  assert.equal(all.lightSets, 11);
  const text = all.signals.map(signalText);
  assert.ok(/^추정 1RM이 최근 2주 모두 .*−\d/.test(text[0]), text[0]);
  assert.ok(/\d+세트 중 \d+세트\(\d+%\)가 .* 0%였습니다/.test(text[1]), text[1]);
  assert.ok(text[2].includes('본운동 세트가 36세트') && text[2].includes('21세트'), text[2]);
});

test('평소대로이거나 신호가 하나뿐이면 권하지 않는다', () => {
  assert.equal(suggest([]), null);
  assert.equal(suggest(history()), null);
  assert.equal(suggest(history(weak)), null);
  assert.equal(suggest(history(missing)), null);
  assert.equal(suggest(history(jumping)), null);
  // 꾸준히 느는 중
  assert.equal(suggest(history((ago) => ({ weight: 120 - ago * 0.5 }))), null);
});

test('추정 1RM 하락과 목표 RPE 초과는 같은 RPE에서 나왔으므로 겹친 것으로 세지 않는다', () => {
  // 세 번 연속 떨어지고 2주 내내 목표를 넘겼지만, 무게와 횟수는 모두 계획대로다
  assert.equal(suggest(history((d) => (d < 14 ? { rpe: d < 2 ? 10 : d < 4 ? 9.5 : 9 } : {}))), null);
});

test('늘 목표보다 높게 적는 것은 신호가 아니다', () => {
  assert.equal(suggest(history((d) => ({ rpe: 9, ...missing(d) }))), null);
  assert.equal(suggest(history((d) => ({ rpe: 9, ...jumping(d) }))), null);
});

test('평소에도 자주 못 채우던 사람은 평소대로면 권하지 않는다', () => {
  const always = (d: number) => (d % 4 === 1 ? { reps: 4 } : {});
  assert.equal(suggest(history((d) => ({ ...weak(d), ...always(d) }))), null);
});

test('한 주만 나빴으면 권하지 않는다', () => {
  assert.equal(suggest(history((d) => (d < 7 ? { rpe: 10, reps: 4 } : {}))), null);
  assert.equal(suggest(history((d) => (d > 7 && d < 14 ? { rpe: 10, reps: 4 } : {}))), null);
});

test('맨몸 운동의 무게와 AMRAP의 횟수는 보지 않는다', () => {
  const both = (d: number) => ({ ...weak(d), ...missing(d) });
  assert.ok(suggest(history(both)));
  assert.equal(suggest(history(both, ['pull-up', 'dips'])), null);
  assert.equal(suggest(history(both, LIFTS, { type: 'amrap' })), null);
});

test('RPE를 새로 적기 시작한 것은 신호가 아니다', () => {
  assert.equal(suggest(history((d) => ({ ...missing(d), rpe: d < 14 ? 9.5 : null }))), null);
});

test('쉬었다 돌아왔거나 지금 쉬고 있으면 권하지 않는다', () => {
  assert.ok(suggest(history(tired)));
  assert.equal(suggest(history((d) => (d > 14 && d < 26 ? null : tired(d)))), null);
  // 마지막 운동 뒤 열흘
  assert.equal(suggest(history(tired), undefined, NOW + 10 * DAY_MS), null);
  // 기간이 시작되기 전부터 쉰 것도 잡는다
  assert.equal(suggest(history((d) => (d > 35 && d < 48 ? null : tired(d)))), null);
});

test('새로 쓰기 시작했거나 드물게 운동하면 권하지 않는다', () => {
  assert.equal(suggest(history((d) => (d < 40 ? tired(d) : null))), null);
  assert.equal(suggest(history((d) => (d % 6 === 1 || d < 6 ? tired(d) : null))), null);
});

test('이미 가볍게 하는 주에는 권하지 않는다', () => {
  assert.equal(suggest(history((d) => ({ ...weak(d), ...missing(d), sets: d < 7 ? 1 : 4 }))), null);
});

test('닫으면 3주 동안 보이지 않는다', () => {
  const sessions = history(tired);
  assert.equal(suggest(sessions, NOW), null);
  // 화면의 now가 닫은 시각보다 조금 늦어도 바로 숨는다
  assert.equal(suggest(sessions, NOW + 60_000), null);
  assert.equal(suggest(sessions, NOW - DELOAD_SNOOZE_DAYS * DAY_MS + 1), null);
  assert.ok(suggest(sessions, NOW - DELOAD_SNOOZE_DAYS * DAY_MS));
  // 시계가 앞서 있던 때 적힌 값에 계속 막히지 않는다
  assert.ok(suggest(sessions, NOW + 100 * DAY_MS));
});

/**
 * 주 3회, 네 운동을 하는 사람 60명을 만들어 권하는 주의 비율을 잰다. 힘은 날마다 2%, 적는 RPE는 0.5만큼 흔들린다.
 * drop은 12주째부터 6주 동안 매주 약해지는 비율이고, 그동안에도 계획한 무게를 그대로 든다.
 */
function simulate(bias: number, drop: number, fromWeek: number, toWeek: number): { weeks: number; people: number } {
  let state = 7;
  // 늘 같은 결과가 나오도록 씨앗을 정한 난수(mulberry32)
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let v = Math.imul(state ^ (state >>> 15), 1 | state);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
  const noise = (sd: number) => (Array.from({ length: 12 }, random).reduce((a, b) => a + b, 0) - 6) * sd;
  const people = 60;
  let weeks = 0;
  let prompted = 0;
  for (let p = 0; p < people; p++) {
    const sessions: Session[] = [];
    for (let k = 0; k < 78; k++) {
      const week = Math.floor(k / 3);
      const day = 1 + noise(0.02);
      const [template] = history((d) => (d === 1 ? {} : null), ['squat', 'bench-press', 'deadlift', 'barbell-row']);
      sessions.push({
        ...template,
        id: `k${k}`,
        startedAt: NOW + (week * 7 + (k % 3) * 2) * DAY_MS,
        exercises: template.exercises.map((x) => {
          const max = 150 * day * (1 + noise(0.01)) * (1 - drop * Math.min(6, Math.max(0, week - 11)));
          const weight = 120;
          const can = [5, 4, 3, 2, 1].find((r) => weight <= max * rpeRatio(r, 10)!) ?? 0;
          const felt = can < 5 ? 10 : [10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5].find((r) => weight >= max * rpeRatio(5, r)!) ?? 6;
          return { ...x, sets: x.sets.map((s) => ({ ...s, weight, reps: can, rpe: Math.min(10, Math.max(6, Math.round((felt + bias + noise(0.5)) * 2) / 2)) })) };
        }),
      });
    }
    let any = false;
    for (let w = fromWeek; w < toWeek; w++) {
      if (!suggest(sessions, undefined, NOW + (w * 7 + 5) * DAY_MS)) continue;
      weeks++;
      any = true;
    }
    if (any) prompted++;
  }
  return { weeks: weeks / (people * (toWeek - fromWeek)), people: prompted / people };
}

test('꾸준히 하는 사람에게는 100주에 한 번보다 드물게, 정말 지친 사람에게는 대부분 권한다', () => {
  for (const bias of [0, 0.5]) {
    const steady = simulate(bias, 0, 8, 26);
    assert.ok(steady.weeks < 0.01, `평소: ${steady.weeks}`);
    const worn = simulate(bias, 0.02, 12, 18);
    assert.ok(worn.people > 0.9, `지침: ${worn.people}`);
  }
});
