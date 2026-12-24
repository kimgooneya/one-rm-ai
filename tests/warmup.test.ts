import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchingPrevSet, nextWeight } from '../src/lib/plan';
import { defaultBarbell } from '../src/lib/plates';
import { entrySet, planFromProgram, programChanges } from '../src/lib/program';
import { warmupSets, warmupsFor, withWarmups } from '../src/lib/warmup';
import type { ExerciseEntry, Program, ProgramSet, Session, SetEntry, Settings } from '../src/types';

const settings: Settings = { unit: 'kg', restTargetSec: 180 };
const bar = defaultBarbell(settings);
const plain = { bodyweight: false, timed: false };
const rs = (patch: Partial<ProgramSet> = {}): ProgramSet => ({ type: 'work', reps: 5, weight: 100, targetRpe: 8, ...patch });
const program: Program = { id: 'p', name: '하체', items: [{ exerciseId: 'squat', variation: '', sets: [rs(), rs(), rs()] }] };

function entry(sets: SetEntry[], patch: Partial<ExerciseEntry> = {}): ExerciseEntry {
  const equipment = { belt: false, sleeves: false, straps: false, wraps: false };
  return { id: 'e', exerciseId: 'squat', variation: '', equipment, note: '', sets, ...patch };
}
function session(exercises: ExerciseEntry[]): Session {
  const pre = { sleepHours: null, fatigue: null, soreness: null, stress: null };
  return { id: 's', startedAt: 1, endedAt: 2, pre, post: null, exercises };
}
const work = (weight: number | null = 100, patch: Partial<SetEntry> = {}): SetEntry => ({ ...entrySet(rs(), weight), ...patch });
const did = (s: SetEntry): SetEntry => ({ ...s, done: true, completedAt: 1, rpe: s.type === 'warmup' ? null : 8 });
const pairs = (sets: ProgramSet[]) => sets.map((x) => [x.weight, x.reps]);

test('첫 본 세트 무게에서 워밍업을 계산한다', () => {
  assert.deepEqual(pairs(warmupSets(100, 'kg', bar)), [[20, 10], [40, 5], [60, 3], [80, 1]]);
  // 끼울 수 있는 무게로 맞춘다: 41 → 40, 61.5 → 62.5, 82 → 82.5
  assert.deepEqual(pairs(warmupSets(102.5, 'kg', bar)), [[20, 10], [40, 5], [62.5, 3], [82.5, 1]]);
  assert.deepEqual(pairs(warmupSets(50, 'kg', null)), [[20, 5], [30, 3], [40, 1]]);
  assert.deepEqual(pairs(warmupSets(100, 'lb', null)), [[40, 5], [60, 3], [80, 1]]);
});

test('본 세트가 가벼우면 워밍업이 줄거나 없다', () => {
  // 12, 18은 바보다 가볍고 24 → 25
  assert.deepEqual(pairs(warmupSets(30, 'kg', bar)), [[20, 10], [25, 1]]);
  // 40%가 빈 바와 같아지면 한 번만
  assert.deepEqual(pairs(warmupSets(50, 'kg', bar)), [[20, 10], [30, 3], [40, 1]]);
  assert.deepEqual(warmupSets(20, 'kg', bar), []);
  assert.deepEqual(pairs(warmupSets(5, 'kg', null)), [[2.5, 5]]);
  assert.deepEqual(warmupSets(2.5, 'kg', null), []);
});

test('워밍업을 넣을 수 있는 운동만 넣는다', () => {
  const count = (e: ExerciseEntry, mode = plain) => warmupsFor(e, mode, 'kg', bar).length;
  assert.equal(count(entry([work()])), 4);
  assert.equal(count(entry([])), 0);
  assert.equal(count(entry([work(null)])), 0);
  assert.equal(count(entry([did(work()), work()])), 0);
  assert.equal(count(entry([entrySet(rs({ type: 'warmup' }), 40), work()])), 0);
  assert.equal(count(entry([work()]), { bodyweight: true, timed: false }), 0);
  assert.equal(count(entry([work()]), { bodyweight: false, timed: true }), 0);
});

test('워밍업을 본 세트 앞에 계획 세트로 넣는다', () => {
  const before = entry([work(), work()]);
  const after = withWarmups(before, warmupsFor(before, plain, 'kg', bar));
  assert.deepEqual(after.sets.map((s) => s.type), ['warmup', 'warmup', 'warmup', 'warmup', 'work', 'work']);
  assert.deepEqual(after.sets.slice(4), before.sets);
  const s = after.sets[1];
  assert.deepEqual([s.done, s.weight, s.plannedWeight, s.reps, s.plannedReps, s.plannedRpe], [false, 40, 40, 5, 5, null]);
  assert.equal(new Set(after.sets.map((x) => x.id)).size, 6);
});

test('워밍업을 넣어도 본 세트는 지난번 같은 순서의 본 세트와 견준다', () => {
  // 지난번에는 워밍업 없이 100, 95, 90
  const last = [100, 95, 90].map((w) => did(work(w)));
  const today = entry([work(100), work(95), work(90)]);
  const sets = withWarmups(today, warmupsFor(today, plain, 'kg', bar)).sets;
  assert.deepEqual(sets.map((_, i) => matchingPrevSet(last, sets, i)?.weight), [undefined, undefined, undefined, undefined, 100, 95, 90]);
  assert.equal(nextWeight(matchingPrevSet(last, sets, 4), 2.5, { reps: 5, rpe: 8 }, false)?.weight, 102.5);
});

test('지난번에만 워밍업이 있어도 본 세트끼리, 워밍업끼리 견준다', () => {
  const first = entry([work(100), work(95)]);
  const last = withWarmups(first, warmupsFor(first, plain, 'kg', bar)).sets.map(did);
  const plainToday = [work(), work(), work()];
  assert.deepEqual(plainToday.map((_, i) => matchingPrevSet(last, plainToday, i)?.weight), [100, 95, undefined]);
  const today = [entrySet(rs({ type: 'warmup' }), 20), work()];
  assert.deepEqual(today.map((_, i) => matchingPrevSet(last, today, i)?.weight), [20, 100]);
  assert.equal(matchingPrevSet(undefined, today, 0), undefined);
});

test('지난번에 워밍업을 넣었어도 프로그램의 무게는 같은 순서의 본 세트에서 이어진다', () => {
  const first = entry([work(100), work(95), work(90)]);
  const last = session([withWarmups(first, warmupsFor(first, plain, 'kg', bar))].map((x) => ({ ...x, sets: x.sets.map(did) })));
  const weights = (p: Program) => planFromProgram(p, [last], settings, () => false)[0].sets.map((s) => s.weight);
  assert.deepEqual(weights(program), [102.5, 97.5, 92.5]);
  // 프로그램에만 워밍업이 있고 지난번에는 건너뛴 경우
  const withW: Program = { ...program, items: [{ ...program.items[0], sets: [rs({ type: 'warmup', weight: 50 }), rs(), rs()] }] };
  const skipped = session([entry([did(work(100)), did(work(95))])]);
  assert.deepEqual(planFromProgram(withW, [skipped], settings, () => false)[0].sets.map((s) => s.weight), [50, 102.5, 97.5]);
});

test('워밍업을 넣으면 프로그램과 달라진 점에 워밍업이라고 적는다', () => {
  const name = () => '스쿼트';
  const [plan] = planFromProgram(program, [], settings, () => false);
  const warmed = withWarmups(plan, warmupsFor(plan, plain, 'kg', bar));
  const change = programChanges(program, session([warmed]), name)!;
  assert.deepEqual(change.notes, ['스쿼트 워밍업 4세트 추가']);
  assert.equal(change.program.items[0].sets.length, 7);
  // 반영한 뒤 그대로 하면 다시 묻지 않는다
  const [next] = planFromProgram(change.program, [], settings, () => false);
  assert.equal(programChanges(change.program, session([next]), name), null);
  // 본 세트 수나 구성도 바꿨으면 따로 적는다
  const more = { ...warmed, sets: [...warmed.sets, work()] };
  assert.deepEqual(programChanges(program, session([more]), name)!.notes, ['스쿼트 워밍업 4세트 추가', '스쿼트 3세트 → 4세트']);
  const reps = { ...warmed, sets: warmed.sets.map((s) => (s.type === 'work' ? { ...s, plannedReps: 3 } : s)) };
  assert.deepEqual(programChanges(program, session([reps]), name)!.notes, ['스쿼트 워밍업 4세트 추가', '스쿼트 세트 구성 변경']);
});
