import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BASELINE_MIN, MIN_CONDITION_SESSIONS } from '../src/lib/autoregRules';
import { DAY_MS, e1rm } from '../src/lib/calc';
import { conditionResults, sessionDeviations } from '../src/lib/condition';
import type { PreCheck, Session, SetEntry } from '../src/types';

const NOW = new Date(2026, 11, 24, 12).getTime();
const lifts = () => ({ bodyweight: false, timed: false });
const set = (weight: number, rpe: number | null = 8): SetEntry => ({
  id: 'x', type: 'work', weight, reps: 5, rpe, done: true, completedAt: null, restSec: null, tempo: '', failed: false, pain: '', note: '',
});
/** 며칠 전에 한 운동. 무게마다 운동 하나다 */
function session(daysAgo: number, weights: Record<string, number>, pre: Partial<PreCheck> = {}, rpe: number | null = 8): Session {
  return {
    id: `d${daysAgo}`,
    startedAt: NOW - daysAgo * DAY_MS,
    endedAt: null,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null, ...pre },
    post: null,
    exercises: Object.entries(weights).map(([exerciseId, w]) => ({
      id: exerciseId, exerciseId, variation: '', equipment: { belt: false, sleeves: false, straps: false, wraps: false }, note: '', sets: [set(w, rpe)],
    })),
  };
}
const close = (a: number | null | undefined, b: number) => assert.ok(a != null && Math.abs(a - b) < 1e-6, `${a} != ${b}`);

test('평소는 앞선 기록의 가운데 값이고, 뒤의 기록은 보지 않는다', () => {
  const sessions = [session(12, { squat: 100 }), session(9, { squat: 110 }), session(6, { squat: 104 }), session(3, { squat: 93.6 }), session(1, { squat: 300 })];
  const d = sessionDeviations(sessions, lifts);
  assert.equal(BASELINE_MIN, 3);
  assert.equal(d.has('d6'), false);
  close(d.get('d3'), -10);
  // 순서가 섞여 있어도 같다
  assert.deepEqual(sessionDeviations([...sessions].reverse(), lifts).get('d3'), d.get('d3'));
});

test('오래된 기록은 평소에 넣지 않는다', () => {
  const sessions = [session(100, { squat: 50 }), session(95, { squat: 50 }), session(6, { squat: 100 }), session(3, { squat: 100 }), session(1, { squat: 100 })];
  assert.equal(sessionDeviations(sessions, lifts).size, 0);
});

test('운동이 여럿인 날은 평균을 내고, 맨몸·시간 기준 운동과 RPE 없는 세트는 빼고 본다', () => {
  const before = [9, 8, 7].map((d) => session(d, { squat: 100, 'bench-press': 100, 'pull-up': 10 }));
  const mode = (id: string) => ({ bodyweight: id === 'pull-up', timed: false });
  close(sessionDeviations([...before, session(1, { squat: 110, 'bench-press': 100, 'pull-up': 40 })], mode).get('d1'), 5);
  assert.equal(sessionDeviations([...before, session(1, { squat: 110 }, {}, null)], mode).has('d1'), false);
});

/** 세 번의 평소 기록 뒤에 피로한 날(95kg)과 아닌 날(100kg)이 번갈아 나온다 */
function history(badCount: number, otherCount: number): Session[] {
  const out = [60, 59, 58].map((d) => session(d, { squat: 100 }));
  const days: boolean[] = [];
  for (let i = 0; i < Math.max(badCount, otherCount); i++) {
    if (i < otherCount) days.push(false);
    if (i < badCount) days.push(true);
  }
  days.forEach((bad, i) => out.push(session(56 - i * 3, { squat: bad ? 95 : 100 }, { fatigue: bad ? 4 : 2 })));
  return out;
}

test('나쁜 날과 그 밖의 날이 각각 충분하면 평균 차이를 낸다', () => {
  const r = conditionResults(history(MIN_CONDITION_SESSIONS, MIN_CONDITION_SESSIONS), lifts, NOW).find((x) => x.key === 'fatigue')!;
  assert.equal(r.bad.sessions, 5);
  assert.equal(r.other.sessions, 5);
  assert.ok(r.bad.avg! < r.other.avg!);
  close(r.diff, r.bad.avg! - r.other.avg!);
});

test('한쪽이라도 모자라면 차이를 내지 않고 더 필요한 수를 알려 준다', () => {
  const results = conditionResults(history(2, 8), lifts, NOW);
  const fatigue = results.find((x) => x.key === 'fatigue')!;
  assert.equal(fatigue.diff, null);
  assert.equal(fatigue.bad.missing, 3);
  assert.equal(fatigue.other.missing, 0);
  // 적지 않은 항목은 0회로 센다. 그 밖의 날로 세지 않는다
  const sleep = results.find((x) => x.key === 'sleepHours')!;
  assert.deepEqual([sleep.bad.sessions, sleep.other.sessions, sleep.other.missing, sleep.diff], [0, 0, 5, null]);
  assert.ok(conditionResults([], lifts, NOW).every((x) => x.diff == null && x.bad.missing === 5));
});

test('수면은 6시간 미만, 나머지는 4부터 나쁜 날이다', () => {
  const before = [30, 29, 28].map((d) => session(d, { squat: 100 }));
  const r = conditionResults(
    [...before, session(3, { squat: 100 }, { sleepHours: 6, stress: 3 }), session(2, { squat: 100 }, { sleepHours: 5.5, stress: 4 })],
    lifts,
    NOW,
  );
  for (const key of ['sleepHours', 'stress']) {
    const x = r.find((v) => v.key === key)!;
    assert.deepEqual([x.bad.sessions, x.other.sessions], [1, 1], key);
  }
  assert.ok(e1rm(100, 5, 8));
});
