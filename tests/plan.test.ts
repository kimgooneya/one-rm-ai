import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  carriedPlan,
  entryProgress,
  isOffPlan,
  isSameWeekdayLastWeek,
  overloadSuggestion,
  roundLoad,
  rpeSuggestion,
  weightStepFor,
  planFromSession,
  planLabel,
  plannedSet,
} from '../src/lib/plan';
import type { Session, SetEntry } from '../src/types';

function set(patch: Partial<SetEntry> = {}): SetEntry {
  return {
    id: 's',
    type: 'work',
    weight: 100,
    reps: 5,
    rpe: 8,
    done: true,
    completedAt: 1000,
    restSec: 180,
    tempo: '3-1-1-0',
    failed: true,
    pain: '무릎',
    note: '느림',
    ...patch,
  };
}

function session(sets: SetEntry[], patch: Partial<Session> = {}): Session {
  return {
    id: 'a',
    startedAt: 0,
    endedAt: 3600_000,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null, bodyWeight: null },
    post: null,
    exercises: [
      {
        id: 'x',
        exerciseId: 'squat',
        variation: '로우바',
        equipment: { belt: true, sleeves: false, straps: false, wraps: false },
        note: '오늘만의 메모',
        sets,
      },
    ],
    ...patch,
  };
}

test('계획 세트는 수행 기록을 비우고 무게와 횟수를 계획값으로 남긴다', () => {
  const p = plannedSet(set());
  assert.equal(p.done, false);
  assert.equal(p.rpe, null);
  assert.equal(p.completedAt, null);
  assert.equal(p.restSec, null);
  assert.equal(p.failed, false);
  assert.equal(p.pain, '');
  assert.equal(p.note, '');
  assert.equal(p.tempo, '3-1-1-0');
  assert.deepEqual([p.weight, p.reps, p.plannedWeight, p.plannedReps], [100, 5, 100, 5]);
  assert.notEqual(p.id, 's');
});

test('계획과 다르게 수행한 세트는 수행값이 아니라 원래 계획값을 이어받는다', () => {
  const p = plannedSet(set({ weight: 102.5, reps: 4, plannedWeight: 100, plannedReps: 5 }));
  assert.deepEqual([p.weight, p.reps, p.plannedWeight, p.plannedReps], [100, 5, 100, 5]);
});

test('지난 운동을 오늘의 계획으로 복사한다', () => {
  const source = session([set({ type: 'warmup', weight: 60 }), set()]);
  const plan = planFromSession(source);
  assert.equal(plan.length, 1);
  assert.equal(plan[0].exerciseId, 'squat');
  assert.equal(plan[0].variation, '로우바');
  assert.equal(plan[0].equipment.belt, true);
  assert.equal(plan[0].note, '');
  assert.deepEqual(plan[0].sets.map((s) => [s.type, s.weight, s.done]), [
    ['warmup', 60, false],
    ['work', 100, false],
  ]);
  // 원본은 바뀌지 않는다
  assert.equal(source.exercises[0].sets[1].done, true);
  plan[0].equipment.belt = false;
  assert.equal(source.exercises[0].equipment.belt, true);
});

test('복사할 때 목표 RPE, 블록, 운동일 이름은 이어받고 주차 이름은 비운다', () => {
  const source = session([set()], { plan: { targetRpe: 8, block: '근비대', week: '3주차', day: '하체' } });
  assert.deepEqual(carriedPlan(source), { targetRpe: 8, block: '근비대', week: '', day: '하체' });
  // 계획이 없는 예전 기록
  assert.deepEqual(carriedPlan(session([set()])), { targetRpe: null, block: '', week: '', day: '' });
});

test('계획 대비 수행 차이', () => {
  assert.equal(isOffPlan(set({ plannedWeight: 100, plannedReps: 5 })), false);
  assert.equal(isOffPlan(set({ reps: 4, plannedWeight: 100, plannedReps: 5 })), true);
  assert.equal(isOffPlan(set({ weight: 105, plannedWeight: 100, plannedReps: 5 })), true);
  // 계획값이 없는 세트와 아직 하지 않은 세트는 차이로 보지 않는다
  assert.equal(isOffPlan(set()), false);
  assert.equal(isOffPlan(set({ reps: 4, plannedWeight: 100, plannedReps: 5, done: false })), false);
});

test('운동별 수행/목표 세트 수', () => {
  const s = session([set(), set({ done: false }), set({ done: false })]);
  assert.deepEqual(entryProgress(s.exercises[0]), { done: 1, total: 3 });
});

test('지난주 같은 요일 찾기', () => {
  const now = new Date(2026, 11, 2, 9).getTime();
  assert.equal(isSameWeekdayLastWeek(new Date(2026, 10, 25, 22).getTime(), now), true);
  assert.equal(isSameWeekdayLastWeek(new Date(2026, 10, 26, 1).getTime(), now), false);
  assert.equal(isSameWeekdayLastWeek(new Date(2026, 10, 24, 23).getTime(), now), false);
});

test('주기화 이름 한 줄', () => {
  assert.equal(planLabel({ targetRpe: null, block: '근비대', week: ' ', day: '하체' }), '근비대 / 하체');
  assert.equal(planLabel(undefined), '');
});

test('증량 폭: 정하지 않으면 단위별 기본값', () => {
  assert.equal(weightStepFor({ unit: 'kg', restTargetSec: 180 }), 2.5);
  assert.equal(weightStepFor({ unit: 'lb', restTargetSec: 180 }), 5);
  assert.equal(weightStepFor({ unit: 'kg', restTargetSec: 180, weightStep: 5 }), 5);
});

test('RPE 기준 추천 무게는 원판 단위로 반올림한다', () => {
  assert.equal(roundLoad(113.1, 'kg'), 112.5);
  assert.equal(roundLoad(113.1, 'lb'), 115);
  // 1RM 140, 5회 @8은 81.1% = 113.5 → 112.5
  assert.equal(rpeSuggestion(140, 5, 8, 'kg'), 112.5);
  assert.equal(rpeSuggestion(140, 5, null, 'kg'), null);
  assert.equal(rpeSuggestion(null, 5, 8, 'kg'), null);
  assert.equal(rpeSuggestion(140, null, 8, 'kg'), null);
});

test('지난번 기준 추천 무게: 횟수를 채웠을 때만 올린다', () => {
  assert.deepEqual(overloadSuggestion(set({ failed: false }), 2.5), { weight: 102.5, raised: true });
  assert.deepEqual(overloadSuggestion(set({ failed: false, plannedReps: 5 }), 5), { weight: 105, raised: true });
  assert.deepEqual(overloadSuggestion(set({ failed: false, plannedReps: 6 }), 2.5), { weight: 100, raised: false });
  assert.deepEqual(overloadSuggestion(set({ failed: true }), 2.5), { weight: 100, raised: false });
  assert.equal(overloadSuggestion(undefined, 2.5), null);
  assert.equal(overloadSuggestion(set({ done: false }), 2.5), null);
  assert.equal(overloadSuggestion(set({ type: 'warmup' }), 2.5), null);
});
