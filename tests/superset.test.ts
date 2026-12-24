import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avgRestSec, entrySummary } from '../src/lib/calc';
import { sessionDigest } from '../src/lib/digest';
import { planFromSession } from '../src/lib/plan';
import { entrySet, planFromProgram, planFromPrograms, programChanges, programDraft, programFromEntries } from '../src/lib/program';
import { restEndsAt, restSecBefore, restState, restTargetFor, restTargetOf, withRestTarget, withRestTargetOf } from '../src/lib/rest';
import { groupRuns, linkNext, regroup, setSequence, unlink } from '../src/lib/superset';
import type { ExerciseEntry, Program, ProgramItem, Session, SetType, Settings } from '../src/types';

const settings: Settings = { unit: 'kg', restTargetSec: 180 };
const not = () => false;
const T0 = 1_700_000_000_000;

/** 세트 id는 A의 두 번째 본 세트면 A2, 첫 워밍업이면 Aw1 */
function entry(name: string, work: number, warmups = 0, groupId?: string): ExerciseEntry {
  const make = (type: SetType, id: string) => ({ ...entrySet({ type, reps: 5, weight: 50, targetRpe: null }, 50), id });
  return {
    id: `e-${name}`,
    exerciseId: name,
    variation: '',
    equipment: { belt: false, sleeves: false, straps: false, wraps: false },
    note: '',
    sets: [
      ...Array.from({ length: warmups }, (_, i) => make('warmup', `${name}w${i + 1}`)),
      ...Array.from({ length: work }, (_, i) => make('work', `${name}${i + 1}`)),
    ],
    ...(groupId ? { groupId } : {}),
  };
}
const session = (exercises: ExerciseEntry[]): Session => ({
  id: 's',
  startedAt: T0,
  endedAt: null,
  pre: { sleepHours: null, fatigue: null, soreness: null, stress: null },
  post: null,
  exercises,
});
/** 운동 중 화면처럼 세트 하나를 완료한다 */
const complete = (s: Session, id: string, at: number): Session => ({
  ...s,
  exercises: s.exercises.map((x) => ({
    ...x,
    sets: x.sets.map((v) => (v.id === id ? { ...v, done: true, completedAt: T0 + at * 1000, restSec: restSecBefore(s, T0 + at * 1000, id) } : v)),
  })),
});
const order = (exercises: ExerciseEntry[]) => setSequence(exercises).map((x) => x.set.id).join(' ');
const groups = (list: { exerciseId: string; groupId?: string }[]) => groupRuns(list).map((r) => r.map((x) => x.exerciseId).join('')).join(' ');
const running = (s: Session) => restState(s, T0).running;

test('이웃한 운동끼리만 묶이고, 짝이 없는 묶음은 묶지 않은 것과 같다', () => {
  const list = [entry('A', 1, 0, 'g'), entry('B', 1, 0, 'g'), entry('C', 1), entry('D', 1, 0, 'g')];
  assert.equal(groups(list), 'AB C D');
  const clean = regroup(list);
  assert.equal(clean[0].groupId, clean[1].groupId);
  assert.notEqual(clean[0].groupId, 'g');
  assert.ok(!('groupId' in clean[3]));
  // 운동을 지워 하나만 남으면 풀린다
  assert.ok(regroup(list.slice(1)).every((x) => x.groupId == null));
  const plain = [entry('A', 1)];
  assert.equal(regroup(plain), plain);
});

test('다음 운동과 묶고, 이어 묶고, 푼다', () => {
  const list = ['A', 'B', 'C', 'D'].map((x) => entry(x, 1));
  const ab = linkNext(list, 0);
  assert.equal(groups(ab), 'AB C D');
  assert.equal(groups(linkNext(ab, 1)), 'ABC D');
  // 묶음 둘을 이으면 하나가 된다
  assert.equal(groups(linkNext(linkNext(ab, 2), 1)), 'ABCD');
  assert.equal(groups(linkNext(ab, 2)), 'AB CD');
  assert.equal(groups(unlink(linkNext(ab, 2), 1)), 'A B CD');
  assert.equal(linkNext(list, 3), list);
});

test('묶은 운동은 워밍업을 운동마다 먼저 하고 본 세트는 한 바퀴씩 돈다', () => {
  assert.equal(order([entry('A', 2, 2, 'g'), entry('B', 3, 1, 'g'), entry('C', 2)]), 'Aw1 Aw2 Bw1 A1 B1 A2 B2 B3 C1 C2');
  assert.equal(order([entry('A', 2, 1), entry('B', 1)]), 'Aw1 A1 A2 B1');
  assert.equal(order([entry('A', 0, 0, 'g'), entry('B', 1, 0, 'g')]), 'B1');
});

test('휴식 타이머는 한 바퀴를 다 돌았을 때만 흐른다', () => {
  let s = session([entry('A', 2, 1, 'g'), entry('B', 3, 0, 'g')]);
  const rest = withRestTarget(withRestTarget(settings, 'A', 120), 'B', 90);
  const seen: [string, boolean][] = [];
  let at = 0;
  for (const { set } of setSequence(s.exercises)) {
    s = complete(s, set.id, (at += 60));
    seen.push([set.id, running(s)]);
    const end = restEndsAt(s, rest);
    // 워밍업 뒤에는 그 운동의 휴식, 한 바퀴 뒤에는 긴 쪽
    assert.equal(end, running(s) ? T0 + (at + 120) * 1000 : null);
  }
  // B3은 혼자 도는 바퀴라 끝나면 바로 쉰다
  assert.deepEqual(seen, [['Aw1', true], ['A1', false], ['B1', true], ['A2', false], ['B2', true], ['B3', true]]);
});

test('순서를 바꿔 해도 바퀴가 차야 쉬고, 완료를 되돌리면 다시 맞춘다', () => {
  const start = session([entry('A', 2, 0, 'g'), entry('B', 2, 0, 'g')]);
  const b1 = complete(start, 'B1', 60);
  assert.equal(running(b1), false);
  assert.equal(running(complete(b1, 'A1', 90)), true);
  // A1 다음에 A2를 먼저 하면 두 번째 바퀴가 차지 않았다
  assert.equal(running(complete(complete(start, 'A1', 60), 'A2', 90)), false);
  assert.equal(restState(start, T0).running, false);
  // 짝이 없는 묶음은 보통 운동처럼 쉰다
  assert.equal(running(complete(session([entry('A', 2, 0, 'g')]), 'A1', 60)), true);
});

test('같은 바퀴에서 넘어온 시간은 휴식으로 적지 않아 평균에 섞이지 않는다', () => {
  let s = session([entry('A', 2, 0, 'g'), entry('B', 3, 0, 'g')]);
  // 넘어가는 데 10초, 한 바퀴 뒤 150초
  for (const [id, at] of [['A1', 0], ['B1', 10], ['A2', 160], ['B2', 170], ['B3', 320]] as const) s = complete(s, id, at);
  const [a, b] = s.exercises;
  assert.deepEqual(a.sets.map((x) => x.restSec), [null, 150]);
  assert.deepEqual(b.sets.map((x) => x.restSec), [null, null, 150]);
  assert.equal(avgRestSec(entrySummary(a)), 150);
  assert.equal(avgRestSec(entrySummary(b)), 150);
  // 휴식 중지를 눌렀으면 그때까지만
  const stopped = { ...complete(complete(session([entry('A', 2, 0, 'g'), entry('B', 2, 0, 'g')]), 'A1', 0), 'B1', 10), restStoppedAt: T0 + 40_000 };
  assert.equal(restSecBefore(stopped, T0 + 100_000, 'A2'), 30);
});

test('한 바퀴 뒤의 휴식 시간을 바꾸면 가장 긴 것이 그 값이 된다', () => {
  const s = withRestTarget(withRestTarget(withRestTarget(settings, 'A', 180), 'B', 150), 'C', 60);
  const ids = ['A', 'B', 'C'];
  const each = (x: Settings) => ids.map((id) => restTargetFor(x, id));
  assert.equal(restTargetOf(s, ids), 180);
  assert.deepEqual(each(withRestTargetOf(s, ids, 240)), [240, 150, 60]);
  // 줄이면 그보다 긴 운동도 줄인다
  assert.deepEqual(each(withRestTargetOf(s, ids, 120)), [120, 120, 60]);
  assert.equal(restTargetOf(settings, []), 180);
});

const item = (exerciseId: string, groupId?: string): ProgramItem => ({
  exerciseId,
  variation: '',
  sets: [{ type: 'work', reps: 5, weight: 50, targetRpe: null }],
  ...(groupId ? { groupId } : {}),
});
const program = (id: string, ...items: ProgramItem[]): Program => ({ id, name: id, items });

test('프로그램과 지난 기록에서 불러와도 묶음이 남고 id는 새로 붙는다', () => {
  const p = program('p', item('A', 'g'), item('B', 'g'), item('C'));
  const q = program('q', item('D', 'g'), item('E', 'g'));
  const plan = planFromPrograms([p, q], [], settings, not);
  assert.equal(groups(plan), 'AB C DE');
  // 두 프로그램이 이웃해도 섞이지 않는다
  assert.equal(groups(planFromPrograms([program('p', item('A', 'g'), item('B', 'g')), q], [], settings, not)), 'AB DE');
  assert.notEqual(plan[0].groupId, 'g');
  assert.equal(groups(programDraft(p)), 'AB C');
  assert.equal(groups(programFromEntries('r', 'r', plan).items), 'AB C DE');
  assert.equal(groups(planFromSession(session(plan))), 'AB C DE');
  // 세트가 없어 빠지는 운동 때문에 하나만 남으면 풀린다
  const saved = session([entry('A', 1, 0, 'g'), entry('B', 0, 0, 'g')]);
  assert.ok(planFromSession(saved).every((x) => x.groupId == null));
  assert.ok(programFromEntries('r', 'r', saved.exercises).items.every((x) => x.groupId == null));
});

test('겹쳐서 빠진 운동 때문에 하나만 남은 묶음은 풀고, 셋 중 둘이 남으면 둔다', () => {
  const first = program('p', item('B'));
  assert.equal(groups(planFromPrograms([first, program('q', item('A', 'g'), item('B', 'g'))], [], settings, not)), 'B A');
  assert.ok(planFromPrograms([first, program('q', item('A', 'g'), item('B', 'g'))], [], settings, not).every((x) => x.groupId == null));
  assert.equal(groups(planFromPrograms([first, program('q', item('A', 'g'), item('B', 'g'), item('C', 'g'))], [], settings, not)), 'B AC');
});

test('운동 중에 바꾼 묶음을 프로그램과 달라진 점으로 찾는다', () => {
  const change = (p: Program, fn: (x: ExerciseEntry[]) => ExerciseEntry[], more: Program[] = []) =>
    programChanges(p, session(fn(planFromPrograms([...more, p], [], settings, not))), (id) => id);
  const grouped = program('p', item('A', 'g'), item('B', 'g'), item('C'));
  const plain = program('p', item('A'), item('B'), item('C'));
  assert.equal(change(grouped, (x) => x), null);

  const linked = change(plain, (x) => linkNext(x, 0))!;
  assert.deepEqual(linked.notes, ['A + B 묶음']);
  assert.equal(groups(linked.program.items), 'AB C');
  // 반영한 뒤 그대로 하면 다시 묻지 않는다
  assert.equal(change(linked.program, (x) => x), null);

  const off = change(grouped, (x) => unlink(x, 0))!;
  assert.deepEqual(off.notes, ['A + B 묶음 풀림']);
  assert.equal(groups(off.program.items), 'A B C');

  const wider = change(grouped, (x) => linkNext(x, 1))!;
  assert.deepEqual(wider.notes, ['A + B + C 묶음']);

  // 운동을 지워 풀린 것은 빠졌다고만 한다
  const removed = change(grouped, (x) => regroup(x.slice(1)))!;
  assert.deepEqual(removed.notes, ['A 빠짐']);
  assert.ok(removed.program.items.every((x) => x.groupId == null));

  // 직접 더한 운동과 묶었다
  const added = change(program('p', item('A')), (x) => linkNext([...x, entry('X', 1)], 0))!;
  assert.deepEqual(added.notes, ['X 추가', 'A + X 묶음']);
  assert.equal(groups(added.program.items), 'AX');

  // 다른 프로그램과 겹쳐 빠진 운동 때문에 풀린 묶음은 그대로 둔다
  assert.equal(change(grouped, (x) => x, [program('q', item('B'))]), null);
  // 다른 프로그램의 운동과 묶은 것은 어느 프로그램에도 남기지 않는다
  const other = program('q', item('D'));
  const cross = session(linkNext(planFromPrograms([other, program('p', item('A'))], [], settings, not), 0));
  assert.equal(programChanges(other, cross, (id) => id), null);
});

test('묶음이 없는 예전 프로그램은 묶음 항목 없이 그대로 오간다', () => {
  const p = program('p', item('A'), item('B'));
  assert.deepEqual(programFromEntries('p', 'p', programDraft(p)), p);
  assert.ok(planFromProgram(p, [], settings, not).every((x) => !('groupId' in x)));
});

test('기록 요약에 묶음을 적는다', () => {
  let s = session([entry('A', 1, 0, 'g'), entry('B', 1, 0, 'g')]);
  s = { ...complete(complete(s, 'A1', 0), 'B1', 10), endedAt: T0 + 1000 };
  const src = { sessions: [s], settings, exerciseById: () => undefined, exerciseName: (id: string) => id };
  assert.match(sessionDigest(src, s), /- 묶음: A \+ B/);
  assert.doesNotMatch(sessionDigest(src, { ...s, exercises: s.exercises.slice(0, 1) }), /묶음/);
});

test('다른 프로그램에서 온 운동이 사이에 있어도 새 묶음이 저장되고 다시 묻지 않는다', () => {
  const name = (id: string) => id;
  // p2의 X는 p1에서 불러와서 오늘 목록은 X, A, B이고 A와 B는 이웃한다
  const p1 = program('p1', item('X'));
  const run = (...items: ProgramItem[]) => {
    const p2 = program('p2', ...items);
    const plan = planFromPrograms([p1, p2], [], settings, not);
    const today = session(linkNext(plan, plan.findIndex((x) => x.exerciseId === 'A')));
    const change = programChanges(p2, today, name)!;
    assert.deepEqual(change.notes, ['A + B 묶음']);
    assert.equal(programChanges(change.program, today, name), null);
    // 다음에 불러와도 묶여 있다
    assert.match(groups(planFromPrograms([p1, change.program], [], settings, not)), /AB/);
    return groups(change.program.items);
  };
  assert.equal(run(item('A'), item('X'), item('B'), item('C')), 'AB X C');
  // X가 원래 A나 B와 묶여 있었으면 그 묶음도 지킨다
  assert.equal(run(item('A', 'g'), item('X', 'g'), item('B')), 'AXB');
  assert.equal(run(item('A'), item('X', 'g'), item('B', 'g')), 'AXB');
});
