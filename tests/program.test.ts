import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readPrograms,
  carriedWeights,
  planFromProgram,
  planFromPrograms,
  programChanges,
  programDraft,
  programFromEntries,
  sessionProgramIds,
  setInsertIndex,
} from '../src/lib/program';
import type { ExerciseEntry, Program, ProgramSet, Session, SetEntry, Settings } from '../src/types';

const settings: Settings = { unit: 'kg', restTargetSec: 180 };
const notBodyweight = () => false;

function rs(patch: Partial<ProgramSet> = {}): ProgramSet {
  return { type: 'work', reps: 5, weight: 60, targetRpe: 8, ...patch };
}

/** 본운동 세트만 있는 프로그램에서 rs가 order번째일 때의 무게 */
const carriedWeight = (r: ProgramSet, prev: SetEntry[] | undefined, order: number, step: number, bodyweight = false) =>
  carriedWeights(Array.from({ length: order + 1 }, () => r), prev ? [prev.filter((s) => s.done)] : [], step, bodyweight)[order];

function done(patch: Partial<SetEntry> = {}): SetEntry {
  return {
    id: Math.random().toString(36),
    type: 'work',
    weight: 100,
    reps: 5,
    rpe: 8,
    done: true,
    completedAt: 1,
    restSec: null,
    tempo: '',
    failed: false,
    pain: '',
    note: '',
    plannedReps: 5,
    plannedRpe: 8,
    ...patch,
  };
}

function entry(exerciseId: string, sets: SetEntry[], patch: Partial<ExerciseEntry> = {}): ExerciseEntry {
  return {
    id: exerciseId + Math.random().toString(36),
    exerciseId,
    variation: '',
    equipment: { belt: true, sleeves: false, straps: false, wraps: false },
    note: '',
    sets,
    ...patch,
  };
}

function session(exercises: ExerciseEntry[], startedAt = 1000): Session {
  return {
    id: 's' + startedAt,
    startedAt,
    endedAt: startedAt + 1,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null },
    post: null,
    exercises,
  };
}

const upper: Program = {
  id: 'upper',
  name: '상체',
  items: [
    { exerciseId: 'bench', variation: '정지', sets: [rs({ type: 'warmup', weight: 40, targetRpe: null }), rs(), rs()] },
    { exerciseId: 'row', variation: '', sets: [rs({ reps: 8 })], weightStep: 1 },
  ],
};
const arms: Program = {
  id: 'arms',
  name: '팔',
  items: [
    { exerciseId: 'curl', variation: '', sets: [rs({ reps: 10, weight: 20 })] },
    { exerciseId: 'row', variation: '', sets: [rs()] },
  ],
};
const name = (id: string) => id;

test('기록이 없는 운동은 프로그램에 적어 둔 무게로 시작한다', () => {
  const plan = planFromProgram(upper, [], settings, notBodyweight);
  assert.deepEqual(plan.map((x) => x.exerciseId), ['bench', 'row']);
  assert.deepEqual(plan[0].sets.map((s) => s.weight), [40, 60, 60]);
  assert.equal(plan[0].variation, '정지');
  assert.equal(plan[0].programId, 'upper');
  assert.equal(plan[1].weightStep, 1);
  const s = plan[0].sets[1];
  assert.equal(s.done, false);
  assert.equal(s.rpe, null);
  assert.equal(s.plannedRpe, 8);
  assert.equal(s.plannedReps, 5);
  assert.equal(s.plannedWeight, 60);
});

test('지난 기록에서 무게를 이어받고, 조건을 채운 세트만 올린다', () => {
  const last = session([
    entry('bench', [done({ type: 'warmup', weight: 50, plannedRpe: null }), done({ weight: 100 }), done({ weight: 100, rpe: 9 })]),
    entry('row', [done({ weight: 70, reps: 8, plannedReps: 8 })]),
  ]);
  const plan = planFromProgram(upper, [last], settings, notBodyweight);
  // 워밍업은 그대로, 조건을 채운 세트는 +2.5, 목표 RPE를 넘은 세트는 그대로
  assert.deepEqual(plan[0].sets.map((s) => s.weight), [50, 102.5, 100]);
  assert.deepEqual(plan[0].sets.map((s) => s.plannedWeight), [50, 102.5, 100]);
  // 운동별 증량 폭
  assert.deepEqual(plan[1].sets.map((s) => s.weight), [71]);
  // 장비는 지난 기록에서
  assert.equal(plan[0].equipment.belt, true);
});

test('프로그램의 세트가 지난 기록보다 많으면 지난번 마지막 본운동 세트를 본다', () => {
  const prev = [done({ weight: 100 }), done({ weight: 90, rpe: 9 })];
  assert.equal(carriedWeight(rs(), prev, 2, 2.5), 90);
  assert.equal(carriedWeight(rs(), prev, 0, 2.5), 102.5);
  assert.equal(carriedWeight(rs(), undefined, 0, 2.5), 60);
  // 지난번 그 자리가 워밍업이었으면 본운동 세트를 본다
  assert.equal(carriedWeight(rs(), [done({ type: 'warmup', weight: 40 }), done({ weight: 100 })], 0, 2.5), 102.5);
  // 완료하지 않은 세트는 보지 않는다
  assert.equal(carriedWeight(rs(), [done({ done: false })], 0, 2.5), 60);
});

test('프로그램을 합칠 때 겹치는 운동은 한 번만 넣는다', () => {
  const plan = planFromPrograms([upper, arms], [], settings, notBodyweight);
  assert.deepEqual(plan.map((x) => [x.exerciseId, x.programId]), [
    ['bench', 'upper'],
    ['row', 'upper'],
    ['curl', 'arms'],
  ]);
});

test('프로그램과 편집 화면의 모양은 서로 되돌려진다', () => {
  const back = programFromEntries(upper.id, ' 상체 ', programDraft(upper));
  assert.deepEqual(back, upper);
});

test('기록으로 프로그램을 만들면 횟수는 계획값, 무게는 수행값을 쓴다', () => {
  const r = programFromEntries('r', '새 프로그램', [
    entry('bench', [done({ reps: 3, plannedReps: 5, weight: 100 })]),
    entry('empty', []),
  ]);
  assert.deepEqual(r.items, [{ exerciseId: 'bench', variation: '', sets: [{ type: 'work', reps: 5, weight: 100, targetRpe: 8 }] }]);
});

test('프로그램 그대로 수행했으면 달라진 점이 없다', () => {
  const plan = planFromPrograms([upper, arms], [], settings, notBodyweight);
  // 무게를 바꾸고 일부만 완료해도 구성은 같다
  plan[0].sets[1] = { ...plan[0].sets[1], weight: 80, reps: 3, rpe: 9, done: true };
  const ses = session(plan);
  assert.equal(programChanges(upper, ses, name), null);
  // 겹쳐서 빠진 row는 팔 프로그램에서 빠진 것으로 보지 않는다
  assert.equal(programChanges(arms, ses, name), null);
});

test('운동 중에 지운 운동, 더한 운동, 바뀐 세트 구성을 찾는다', () => {
  const plan = planFromPrograms([upper, arms], [], settings, notBodyweight);
  const bench = { ...plan[0], sets: [...plan[0].sets, done({ plannedReps: undefined, plannedRpe: undefined, reps: 12, weight: 50 })] };
  const added = entry('dip', [done({ plannedReps: undefined, plannedRpe: 9, reps: 10, weight: 0 })]);
  // row를 지우고, bench 뒤에 dip을 더했다
  const ses = session([bench, added, plan[2]]);
  const up = programChanges(upper, ses, name)!;
  assert.deepEqual(up.notes, ['bench 3세트 → 4세트', 'row 빠짐', 'dip 추가']);
  assert.deepEqual(up.program.items.map((x) => x.exerciseId), ['bench', 'dip']);
  assert.deepEqual(up.program.items[0].sets[3], { type: 'work', reps: 12, weight: 50, targetRpe: null });
  assert.deepEqual(up.program.items[1].sets, [{ type: 'work', reps: 10, weight: 0, targetRpe: 9 }]);
  // 팔 프로그램에서도 row가 빠졌다
  assert.deepEqual(programChanges(arms, ses, name)!.notes, ['row 빠짐']);
});

test('목표 RPE만 바꿔도 세트 구성 변경으로 본다', () => {
  const plan = planFromProgram(arms, [], settings, notBodyweight);
  plan[0].sets[0] = { ...plan[0].sets[0], plannedRpe: 9 };
  const ch = programChanges(arms, session(plan), name)!;
  assert.deepEqual(ch.notes, ['curl 세트 구성 변경']);
  assert.equal(ch.program.items[0].sets[0].targetRpe, 9);
});

test('프로그램의 운동을 모두 지워도 시작할 때 불러온 프로그램으로 남는다', () => {
  const plan = planFromPrograms([upper, arms], [], settings, notBodyweight);
  const ses = { ...session(plan.filter((x) => x.programId !== 'arms')), programIds: ['upper', 'arms'] };
  assert.deepEqual(sessionProgramIds(ses), ['upper', 'arms']);
  assert.deepEqual(programChanges(arms, ses, name)!.notes, ['curl 빠짐']);
  // 시작할 때 적어 둔 것이 없는 기록은 남아 있는 운동에서 찾는다
  assert.deepEqual(sessionProgramIds(session(plan)), ['upper', 'arms']);
});

test('시간 기준 운동의 목표 시간은 프로그램과 오늘 계획을 오가도 남는다', () => {
  const plank: Program = { id: 'core', name: '코어', items: [{ exerciseId: 'plank', variation: '', sets: [rs({ reps: null, weight: null, holdSec: 45 })] }] };
  const [planned] = planFromProgram(plank, [], settings, notBodyweight);
  assert.equal(planned.sets[0].holdSec, 45);
  assert.equal(planned.sets[0].plannedHoldSec, 45);
  assert.deepEqual(programFromEntries('core', '코어', programDraft(plank)), plank);
});

test('루틴이라 부르던 때의 저장 값에서 프로그램을 읽는다', () => {
  const sequence = { id: 'p', name: '상하체', steps: [['upper']], next: 0 };
  assert.deepEqual(readPrograms([upper]), [upper]);
  assert.deepEqual(readPrograms([sequence], [upper, arms]), [upper, arms]);
  assert.deepEqual(readPrograms(undefined), []);
});

test('종류별로 더하는 세트는 워밍업, 본 세트, 백오프 순서를 지키는 자리에 들어간다', () => {
  const sets = [{ type: 'warmup' }, { type: 'work' }, { type: 'work' }, { type: 'backoff' }] as const;
  assert.equal(setInsertIndex([...sets], 'warmup'), 1);
  assert.equal(setInsertIndex([...sets], 'work'), 3);
  assert.equal(setInsertIndex([...sets], 'backoff'), 4);
  assert.equal(setInsertIndex([], 'warmup'), 0);
  assert.equal(setInsertIndex([{ type: 'warmup' }], 'warmup'), 1);
  assert.equal(setInsertIndex([{ type: 'backoff' }], 'work'), 0);
});

test('목표 횟수나 목표 RPE가 지난번과 다르면 무게를 환산한다', () => {
  const heavy = [done({ weight: 100 })]; // 100kg 5회, 목표·수행 RPE 8
  const at = (r: Partial<ProgramSet>, prev: SetEntry[], step = 2.5) => carriedWeight(rs(r), prev, 0, step);
  // 목표가 같으면 그대로 증량 폭만 더한다
  assert.equal(at({}, heavy), 102.5);
  // 5회 → 10회: 102.5 × 68.0 / 81.1 = 85.9
  assert.equal(at({ reps: 10 }, heavy), 85);
  // 10회 → 3회 RPE 9: 82.5 × 89.2 / 68.0 = 108.2
  assert.equal(at({ reps: 3, targetRpe: 9 }, [done({ weight: 80, reps: 10, plannedReps: 10 })]), 107.5);
  // 목표 RPE만 8 → 7: 102.5 × 78.6 / 81.1 = 99.3
  assert.equal(at({ targetRpe: 7 }, heavy), 100);
  // 목표 RPE를 넘었으면 올리지 않고 수행값(5회 RPE 9)으로 환산한다: 100 × 68.0 / 83.7 = 81.2
  assert.equal(at({ reps: 10 }, [done({ weight: 100, rpe: 9 })]), 80);
  // 증량 폭이 0이면 0.5 단위로 맞춘다: 100 × 68.0 / 81.1 = 83.8
  assert.equal(at({ reps: 10 }, heavy, 0), 84);
});

test('표에 없는 횟수와 맨몸 운동은 환산하지 않는다', () => {
  assert.equal(carriedWeight(rs({ reps: 15 }), [done()], 0, 2.5), 102.5);
  assert.equal(carriedWeight(rs({ reps: 10 }), [done({ weight: 10 })], 0, 2.5, true), 12.5);
  // 운동 전 화면이 넘긴 맨몸 여부를 쓴다
  const last = session([entry('curl', [done({ weight: 20 })])]);
  assert.equal(planFromProgram(arms, [last], settings, () => true)[0].sets[0].weight, 22.5);
  assert.equal(planFromProgram(arms, [last], settings, () => false)[0].sets[0].weight, 20);
});
