import { MAX_LOWER_RATIO, MAX_RAISE_RATIO, MIN_CHANGE_RATIO, MIN_TRUST_RPE } from './autoregRules';
import { e1rm, isWorkSet, rpeRatio, weightFor } from './calc';
import { setSummary } from './describe';
import { fmtNum } from './format';
import { platesFor } from './plates';
import type { Barbell } from './plates';
import type { ExerciseMode, SetEntry, Unit } from '../types';

/**
 * 오늘 끝낸 세트로 남은 세트의 무게를 제안하는 순수 함수. React Native를 import하지 않는다.
 *
 * 세트를 거듭하며 쌓이는 피로는 따로 계산하지 않는다. 가장 최근에 끝낸 세트를 근거로 쓰고
 * 세트를 끝낼 때마다 다시 계산하므로, 앞 세트까지의 피로만 그 세트의 RPE를 통해 들어온다.
 */

export type TodayAdvice =
  /** 오늘 근거로 쓸 세트가 없다. 지난번 기준 추천을 그대로 쓴다 */
  | { kind: 'none' }
  /** 오늘 세트로 보아 무게를 바꿀 까닭이 없다. 지난번 기준 추천도 띄우지 않는다 */
  | { kind: 'keep' }
  | {
      kind: 'change';
      weight: number;
      /** 근거로 쓴 세트와 거기서 구한 추정 1RM */
      from: SetEntry;
      oneRm: number;
      reps: number;
      rpe: number;
      /** 한도와 반올림을 거치기 전의 무게 */
      raw: number;
      /** 한도에 걸렸으면 그 비율 */
      cappedAt: number | null;
    };

const NONE: TodayAdvice = { kind: 'none' };
const KEEP: TodayAdvice = { kind: 'keep' };

/**
 * 근거로 쓸 세트: 가장 최근에 끝낸 본운동 세트부터 거슬러 올라가며 RPE를 적은 것을 찾는다.
 * RPE가 없으면 10으로 계산돼 1RM이 낮게 나오므로 쓰지 않는다. 드롭 세트는 지친 상태를 일부러 만든 것이라 뺀다.
 * RPE를 적지 않은 실패가 먼저 나오면, 그 전 세트로 무게를 올리게 되지 않도록 'failed'를 낸다.
 */
function evidence(sets: SetEntry[]): SetEntry | 'failed' | null {
  const done = sets
    .filter((s) => s.done && s.type !== 'warmup' && s.type !== 'drop')
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0) || sets.indexOf(b) - sets.indexOf(a));
  for (const s of done) {
    if (isWorkSet(s) && s.rpe != null && s.rpe >= MIN_TRUST_RPE && e1rm(s.weight, s.reps, s.rpe) != null) return s;
    if (s.failed) return 'failed';
  }
  return null;
}

/** sets의 i번째(아직 하지 않은) 세트에 오늘 세트를 근거로 권하는 무게 */
export function todayWeight(
  sets: SetEntry[],
  i: number,
  o: {
    mode: ExerciseMode;
    /** 바벨 운동이면 바와 원판 */
    bar: Barbell | null;
    /** 이 운동의 증량 폭. 0이면 올리지 않는다 */
    step: number;
    /** 바벨이 아닌 운동에서 무게를 맞출 간격 */
    unitStep: number;
    /** 지난번 기준 추천 무게. 계획한 무게가 없을 때 한도의 기준으로 쓴다 */
    lastWeight: number | null;
  },
): TodayAdvice {
  const set = sets[i];
  const reps = set.reps ?? set.plannedReps;
  const rpe = set.plannedRpe;
  if (o.mode.bodyweight || o.mode.timed || set.done || set.type === 'warmup' || set.type === 'drop') return NONE;
  if (reps == null || rpe == null || rpeRatio(reps, rpe) == null || o.bar?.plates.length === 0) return NONE;

  const from = evidence(sets);
  if (from == null) return NONE;
  if (from === 'failed') return KEEP;
  // 든 무게를 정해 둔 바로 만들 수 없거나 바보다 가벼운 세트면 다른 바를 쓰는 것이라 맞는 무게를 알 수 없다
  const { bar } = o;
  if (bar && (!platesFor(from.weight!, bar).exact || [set.weight, set.plannedWeight].some((w) => w != null && w < bar.weight))) return NONE;
  // 실패했으면 적은 RPE가 무엇이든 더 할 수 없었던 것이다
  const oneRm = e1rm(from.weight, from.reps, from.failed ? 10 : from.rpe)!;
  const raw = weightFor(oneRm, reps, rpe)!;

  const unit = o.bar ? 2 * Math.min(...o.bar.plates) : o.unitStep;
  const now = set.weight;
  if (now != null && Math.abs(raw - now) < Math.max(unit, now * MIN_CHANGE_RATIO)) return KEEP;

  // 한도는 계획에서 잰다. 지금 칸의 무게에서 재면 누를 때마다 한도만큼 더 움직인다
  const planned = set.plannedWeight ?? null;
  const plannedRatio = rpeRatio(set.plannedReps ?? reps, rpe);
  const anchor = planned != null && plannedRatio != null ? (planned * rpeRatio(reps, rpe)!) / plannedRatio : o.lastWeight;
  const highest = (anchor ?? from.weight!) + Math.max(unit, (anchor ?? from.weight!) * MAX_RAISE_RATIO);
  // 계획한 무게가 없으면 횟수가 달라 크게 가벼워지는 것이 맞을 수 있으므로 낮추는 쪽은 막지 않는다
  const lowest = planned == null || anchor == null ? 0 : anchor - Math.max(unit, anchor * MAX_LOWER_RATIO);
  const target = Math.min(highest, Math.max(lowest, raw));

  if (bar && target < bar.weight) return NONE;

  // 가까운 무게로 맞추되, 올림 때문에 한도를 넘으면 그 아래 무게를 쓴다
  const base = now ?? anchor ?? 0;
  let weight: number;
  if (bar) {
    let aim = target;
    while ((weight = platesFor(aim, bar).weight) > highest + 1e-9) aim -= unit / 4;
  } else {
    const steps = Math.min(Math.ceil((target - base) / unit - 0.5), Math.floor((highest - base) / unit + 1e-9));
    weight = Math.max(unit, Math.round((base + steps * unit) * 100) / 100);
  }

  const compare = now ?? anchor;
  if (compare != null) {
    const raising = raw > compare;
    // 한도나 원판 때문에 근거와 반대쪽으로 움직이게 되면 그대로 둔다
    if (now != null && (weight === now || weight > now !== raising)) return KEEP;
    if (raising && weight > compare && (o.step === 0 || from.failed)) return now != null ? KEEP : NONE;
  }
  const cappedAt = target === raw ? null : target < raw ? MAX_RAISE_RATIO : MAX_LOWER_RATIO;
  return { kind: 'change', weight, from, oneRm, reps, rpe, raw, cappedAt };
}

/** 제안의 까닭 한 줄. 예: 오늘 120kg × 3 @9 → 추정 1RM 134.5kg, 5회 @8이면 109.1kg */
export function todayReason(a: Extract<TodayAdvice, { kind: 'change' }>, unit: Unit): string {
  const base = `오늘 ${setSummary(a.from, unit)} ${a.from.failed ? '실패' : `@${a.from.rpe}`} → 추정 1RM ${fmtNum(a.oneRm)}${unit}, ${a.reps}회 @${a.rpe}이면 ${fmtNum(a.raw)}${unit}`;
  if (a.cappedAt == null) return base;
  return `${base}, 한 번에 ${a.cappedAt * 100}%까지만 ${a.cappedAt === MAX_RAISE_RATIO ? '올림' : '낮춤'}`;
}
