import type { ExerciseEntry, SetEntry } from '../types';
import { newId } from './format';

/**
 * 묶음(슈퍼세트)을 다루는 순수 함수 모음. React Native를 import하지 않는다.
 * 목록에서 이웃한 운동들이 같은 groupId를 가지면 한 묶음이다. 짝이 없는 groupId는 묶지 않은 것과 같으므로,
 * 저장할 때 운동이 빠져 하나만 남은 기록도 고치지 않고 그대로 읽는다.
 */

type Grouped = { groupId?: string };

/** 목록을 묶음마다 나눈다. 묶지 않은 운동은 혼자 든 목록이 된다 */
export function groupRuns<T extends Grouped>(list: readonly T[]): T[][] {
  const runs: T[][] = [];
  for (const x of list) {
    const run = runs[runs.length - 1];
    if (run && x.groupId != null && run[0].groupId === x.groupId) run.push(x);
    else runs.push([x]);
  }
  return runs;
}

function withGroup<T extends Grouped>(x: T, groupId: string | undefined): T {
  const { groupId: _old, ...rest } = x;
  return (groupId == null ? rest : { ...rest, groupId }) as T;
}

/**
 * 묶음마다 id를 새로 붙이고, 하나만 남은 묶음은 푼다.
 * 복사한 운동이 원본이나 다른 프로그램의 묶음과 섞이지 않게 할 때, 운동을 지운 뒤 정리할 때 쓴다.
 */
export function regroup<T extends Grouped>(list: T[]): T[] {
  if (list.every((x) => x.groupId == null)) return list;
  return groupRuns(list).flatMap((run) => {
    const id = run.length > 1 ? newId() : undefined;
    return run.map((x) => withGroup(x, id));
  });
}

/** i번째 운동을 바로 다음 운동과 묶는다. 이미 다른 묶음에 든 운동이면 그 묶음까지 하나로 합친다 */
export function linkNext<T extends Grouped>(list: T[], i: number): T[] {
  const a = list[i];
  const b = list[i + 1];
  if (!a || !b) return list;
  const members = groupRuns(list).filter((run) => run.includes(a) || run.includes(b)).flat();
  const id = newId();
  return list.map((x) => (members.includes(x) ? withGroup(x, id) : x));
}

/** i번째 운동이 든 묶음을 모두 푼다 */
export function unlink<T extends Grouped>(list: T[], i: number): T[] {
  const run = groupRuns(list).find((r) => r.includes(list[i])) ?? [];
  return list.map((x) => (run.includes(x) ? withGroup(x, undefined) : x));
}

export interface SetRef {
  entry: ExerciseEntry;
  set: SetEntry;
}

/** 묶은 운동들의 한 바퀴씩. k번째 바퀴는 운동마다 k번째 본운동 세트이고, 세트가 모자란 운동은 빠진다. 워밍업은 들지 않는다 */
function rounds(run: ExerciseEntry[]): SetRef[][] {
  const work = run.map((entry) => entry.sets.filter((s) => s.type !== 'warmup').map((set) => ({ entry, set })));
  const count = Math.max(0, ...work.map((w) => w.length));
  return Array.from({ length: count }, (_, k) => work.flatMap((w) => w[k] ?? []));
}

/**
 * 세트를 하는 순서. 묶지 않은 운동은 적힌 순서대로다.
 * 묶은 운동은 워밍업을 운동마다 먼저 끝내고(A의 워밍업, B의 워밍업), 본운동 세트는 한 바퀴씩 돈다(A1, B1, A2, B2).
 */
export function setSequence(exercises: ExerciseEntry[]): SetRef[] {
  return groupRuns(exercises).flatMap((run) =>
    run.length === 1
      ? run[0].sets.map((set) => ({ entry: run[0], set }))
      : [
          ...run.flatMap((entry) => entry.sets.filter((s) => s.type === 'warmup').map((set) => ({ entry, set }))),
          ...rounds(run).flat(),
        ],
  );
}

/** 이 세트가 든 바퀴와 그 묶음의 운동들. 묶지 않은 운동의 세트와 워밍업이면 null */
export function roundOf(exercises: ExerciseEntry[], setId: string): { sets: SetRef[]; members: ExerciseEntry[] } | null {
  const members = groupRuns(exercises).find((run) => run.some((x) => x.sets.some((s) => s.id === setId)));
  if (!members || members.length === 1) return null;
  const sets = rounds(members).find((round) => round.some((x) => x.set.id === setId));
  return sets ? { sets, members } : null;
}
