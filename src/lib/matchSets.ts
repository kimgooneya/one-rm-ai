import { isWorkSet } from './calc';
import { nextWeight } from './plan';
import type { Session, SetEntry, SetType } from '../types';

/**
 * 오늘의 세트를 지난 기록의 세트와 짝짓는 순수 함수 모음. React Native를 import하지 않는다.
 * 기록에는 완료한 세트만 남으므로 건너뛴 세트가 있으면 줄 번호가 밀린다. 그래서 줄 번호가 아니라
 * 목표(횟수, 본운동 세트는 유형과 목표 RPE까지)와 계획했던 무게로 어느 세트였는지 알아낸다.
 */

/** 짝지을 때 거슬러 올라가는 기록 수 */
const RECORDS = 30;

/** 오늘의 세트. 진행 중인 세트(SetEntry)와 프로그램의 세트(ProgramSet)를 모두 받는다 */
type Target = Pick<SetEntry, 'type' | 'reps' | 'weight' | 'holdSec' | 'plannedWeight' | 'plannedReps' | 'plannedRpe' | 'plannedHoldSec'> & {
  targetRpe?: number | null;
};

/** 오늘의 세트 하나에 대해 지금까지 알아낸 것 */
interface Slot {
  /** 가장 최근에 이 세트를 한 기록 */
  set?: SetEntry;
  /** 목표가 같거나 순서가 맞아 짝이 확실한지 */
  sure: boolean;
  /** 다음에 이 세트에 계획했을 무게. 목표가 같은 세트 중 어느 것인지 가리는 데 쓴다 */
  expected: number | null;
}

const isWarmup = (s: { type: SetType }) => s.type === 'warmup';
/** 계획에서 온 세트인지. 운동 중에 직접 더한 세트에는 계획값이 없다 */
const isPlanned = (s: Target) => s.plannedReps !== undefined || s.targetRpe !== undefined;
const repsOf = (s: Target) => s.plannedReps ?? s.reps;
const holdOf = (s: Target) => s.plannedHoldSec ?? s.holdSec ?? null;
const rpeOf = (s: Target) => s.plannedRpe ?? s.targetRpe ?? null;

/** 세트를 알아보는 목표값. 워밍업은 횟수만 보고, 본운동 세트는 유형과 목표 RPE까지 본다 */
const targetKey = (s: Target) => JSON.stringify(isWarmup(s) ? [repsOf(s), holdOf(s)] : [s.type, rpeOf(s), repsOf(s), holdOf(s)]);

/** 서로 무게를 이어받을 수 있는 유형인지. 백오프와 드롭은 본 세트보다 가볍게 하므로 다른 유형의 무게를 받지 않는다 */
function sameLoadKind(a: SetType, b: SetType): boolean {
  const light = (t: SetType) => t === 'backoff' || t === 'drop';
  return a === b || (!light(a) && !light(b));
}

/**
 * 짧은 쪽을 순서대로 긴 쪽에 넣는 방법 중 비용이 가장 작은 것들에서, 짧은 쪽 a번째가 긴 쪽 b번째에 놓일 수 있는지.
 * cost가 Infinity면 짝지을 수 없다. 넣을 방법이 없으면 null.
 */
function cheapest(short: number, long: number, cost: (a: number, b: number) => number): boolean[][] | null {
  const table = () => Array.from({ length: short + 1 }, () => new Array<number>(long + 1).fill(Infinity));
  // before[a][b]: 앞의 a개를 앞의 b칸에, after[a][b]: a번째부터를 b번째 칸부터에 넣는 가장 작은 비용
  const before = table();
  const after = table();
  before[0].fill(0);
  after[short].fill(0);
  for (let a = 1; a <= short; a++) {
    for (let b = 1; b <= long; b++) before[a][b] = Math.min(before[a][b - 1], before[a - 1][b - 1] + cost(a - 1, b - 1));
  }
  for (let a = short - 1; a >= 0; a--) {
    for (let b = long - 1; b >= 0; b--) after[a][b] = Math.min(after[a][b + 1], after[a + 1][b + 1] + cost(a, b));
  }
  const best = before[short][long];
  if (best === Infinity) return null;
  return Array.from({ length: short }, (_, a) =>
    Array.from({ length: long }, (_x, b) => before[a][b] + cost(a, b) + after[a + 1][b + 1] <= best + 1e-6),
  );
}

/** 기록 하나의 세트(워밍업끼리, 또는 본운동 세트끼리)를 오늘의 세트와 짝짓는다. weak는 짝이 확실하지 않은 자리다 */
function matchRecord(sets: SetEntry[], today: Target[], slots: Slot[]): { found: (SetEntry | undefined)[]; weak: boolean } {
  const planned = sets.filter(isPlanned);
  const mixed = planned.length > 0 && planned.length < sets.length;
  const keys = today.map(targetKey);
  const same = [sets, planned].find((p) => p.length === today.length && p.every((s, i) => targetKey(s) === keys[i]));
  if (same) return { found: same, weak: false };
  // 수가 같고 목표만 다르면 목표를 고친 것이다
  if (sets.length === today.length && !mixed) {
    return { found: today.map((t, i) => (sameLoadKind(sets[i].type, t.type) ? sets[i] : undefined)), weak: false };
  }

  for (const list of mixed ? [planned, sets] : [sets]) {
    const cost = (s: SetEntry, i: number) => {
      if (targetKey(s) !== keys[i]) return Infinity;
      const weight = s.plannedWeight ?? s.weight;
      const expected = slots[i].expected;
      return weight == null || expected == null ? 0 : Math.abs(weight - expected);
    };
    if (list.length < today.length) {
      const fits = cheapest(list.length, today.length, (j, i) => cost(list[j], i));
      if (!fits) continue;
      // 계획했던 무게까지 같아 어느 세트인지 가릴 수 없으면 가벼운 쪽을 본다
      const found = today.map((_, i) =>
        list.filter((_s, j) => fits[j][i]).reduce<SetEntry | undefined>((m, s) => (m && (m.weight ?? 0) <= (s.weight ?? 0) ? m : s), undefined),
      );
      return { found, weak: false };
    }
    // 오늘 세트가 더 적으면 지난 기록으로 아는 무게만 견준다. 프로그램에 적힌 무게는 오래된 시작값일 수 있다
    const known = (s: SetEntry, i: number) => (slots[i].set || targetKey(s) !== keys[i] ? cost(s, i) : 0);
    const fits = cheapest(today.length, list.length, (i, j) => known(list[j], i));
    if (fits) return { found: fits.map((row) => list[row.indexOf(true)]), weak: false };
  }

  // 목표도 수도 달라졌다. 양쪽에 하나씩만 있는 목표는 서로 짝짓는다
  const old = sets.map(targetKey);
  const once = (list: string[], k: string) => list.includes(k) && list.indexOf(k) === list.lastIndexOf(k);
  const unique = keys.map((k) => (once(keys, k) && once(old, k) ? sets[old.indexOf(k)] : undefined));
  if (unique.some(Boolean)) return { found: unique, weak: false };
  const found = today.map((t, i) => {
    if (isWarmup(t)) return undefined;
    const kin = sets.filter((s) => sameLoadKind(s.type, t.type));
    return kin.includes(sets[i]) ? sets[i] : kin[kin.length - 1];
  });
  return { found, weak: true };
}

function matchKind(records: SetEntry[][], today: Target[], step: number, bodyweight: boolean): (SetEntry | undefined)[] {
  const slots: Slot[] = today.map((t) => ({ sure: false, expected: (t.targetRpe !== undefined ? t.weight : t.plannedWeight) ?? null }));
  // 빠짐없이 한 가장 최근 기록부터 차례로 따라온다. 그보다 앞의 기록은 볼 필요가 없다
  const keys = today.map(targetKey).join();
  const full = records.findIndex((sets) => sets.map(targetKey).join() === keys);
  for (const sets of records.slice(0, full < 0 ? undefined : full + 1).reverse()) {
    if (sets.length === 0) continue;
    const { found, weak } = matchRecord(sets, today, slots);
    found.forEach((set, i) => {
      if (!set) return;
      const t = today[i];
      const next = isWarmup(t) ? null : nextWeight(set, step, { reps: repsOf(t), rpe: rpeOf(t) }, bodyweight);
      if (weak) {
        // 확실하지 않은 짝은 다른 근거가 없고, 유형과 횟수가 같거나 오늘 목표로 환산할 수 있을 때만 쓴다
        const sameAmount = t.type === set.type && repsOf(t) === repsOf(set) && holdOf(t) === holdOf(set);
        if (slots[i].sure || !(sameAmount || next?.converted)) return;
      }
      slots[i] = { set, sure: !weak, expected: next?.weight ?? set.weight };
    });
  }
  return slots.map((x) => x.set);
}

/** 이 운동을 한 기록들의 완료한 세트. 최신순이고, 본운동 세트가 없는 기록은 건너뛴다 */
export function exerciseRecords(sessions: Session[], exerciseId: string): SetEntry[][] {
  return sessions
    .flatMap((x) => {
      const entry = x.exercises.find((e) => e.exerciseId === exerciseId && e.sets.some(isWorkSet));
      return entry ? [{ at: x.startedAt, sets: entry.sets.filter((s) => s.done) }] : [];
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, RECORDS)
    .map((x) => x.sets);
}

/**
 * 오늘의 세트마다 견줄 지난 세트(없으면 undefined). records는 exerciseRecords의 결과다.
 * 워밍업은 워밍업끼리, 본운동 세트는 본운동 세트끼리 짝짓는다. 지난번에 건너뛴 세트는 그 세트를 한 더 앞의 기록에서 찾는다.
 */
export function matchPrevSets(records: SetEntry[][], today: Target[], step: number, bodyweight = false): (SetEntry | undefined)[] {
  const out: (SetEntry | undefined)[] = today.map(() => undefined);
  for (const warmup of [true, false]) {
    const kind = records.map((sets) => sets.filter((s) => isWarmup(s) === warmup));
    let at = today.map((_, i) => i).filter((i) => isWarmup(today[i]) === warmup);
    // 오늘 직접 더한 세트는 지난번과 수가 맞을 때만 짝짓는다
    const planned = at.filter((i) => isPlanned(today[i]));
    if (planned.length > 0 && kind[0]?.length !== at.length) at = planned;
    if (at.length === 0) continue;
    matchKind(kind, at.map((i) => today[i]), step, bodyweight).forEach((s, k) => {
      out[at[k]] = s;
    });
  }
  return out;
}
