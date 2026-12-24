import { rpeRatio } from './calc';
import { newId } from './format';
import type { ExerciseEntry, Session, SetEntry, SetType, Settings, Unit } from '../types';

/**
 * 계획과 수행을 구분하는 순수 함수 모음. React Native를 import하지 않는다.
 * 계획값(plannedWeight, plannedReps)은 지난 기록에서 세트를 불러올 때 정해지고,
 * 그 뒤 무게와 횟수를 고쳐도 바뀌지 않는다.
 */

/**
 * 지난 세트를 오늘의 계획 세트로 바꾼다.
 * 지난번에 계획과 다르게 수행했다면 수행값이 아니라 원래 계획값을 이어받는다.
 */
export function plannedSet(source: SetEntry): SetEntry {
  const weight = source.plannedWeight ?? source.weight;
  const reps = source.plannedReps ?? source.reps;
  const holdSec = source.plannedHoldSec ?? source.holdSec;
  return {
    // 버틴 시간은 시간 기준 운동의 세트에만 둔다
    ...(holdSec != null ? { holdSec, plannedHoldSec: holdSec } : {}),
    id: newId(),
    type: source.type,
    weight,
    reps,
    plannedWeight: weight,
    plannedReps: reps,
    plannedRpe: source.plannedRpe ?? null,
    rpe: null,
    done: false,
    completedAt: null,
    restSec: null,
    tempo: source.tempo,
    failed: false,
    pain: '',
    note: '',
  };
}

/** 지난 기록의 운동 구성을 오늘의 계획으로 복사한다. 수행 여부, RPE, 휴식, 메모는 비운다 */
export function planFromSession(source: Session): ExerciseEntry[] {
  return source.exercises
    .filter((x) => x.sets.length > 0)
    .map((x) => ({
      id: newId(),
      exerciseId: x.exerciseId,
      variation: x.variation,
      equipment: { ...x.equipment },
      note: '',
      sets: x.sets.map(plannedSet),
    }));
}

/** 계획값이 있는 세트를 계획과 다르게 수행했는지 */
export function isOffPlan(s: SetEntry): boolean {
  if (!s.done) return false;
  const weightOff = s.plannedWeight != null && s.plannedWeight !== s.weight;
  const repsOff = s.plannedReps != null && s.plannedReps !== s.reps;
  const holdOff = s.plannedHoldSec != null && s.plannedHoldSec !== (s.holdSec ?? null);
  return weightOff || repsOff || holdOff;
}

const isWarmup = (s: { type: SetType }) => s.type === 'warmup';

/** 워밍업은 워밍업끼리, 본운동 세트는 본운동 세트끼리 센 순서(0부터) */
export function setOrder(sets: { type: SetType }[], i: number): number {
  return sets.slice(0, i).filter((s) => isWarmup(s) === isWarmup(sets[i])).length;
}

/** 지난 기록에서 order번째 워밍업 세트나 본운동 세트 */
export function prevSetAt(prev: SetEntry[] | undefined, type: SetType, order: number): SetEntry | undefined {
  return prev?.filter((s) => isWarmup(s) === (type === 'warmup'))[order];
}

/**
 * 오늘 i번째 세트와 견줄 지난 기록의 세트. 워밍업 세트 수가 지난번과 달라도
 * 첫 본운동 세트는 지난번 첫 본운동 세트와 견준다.
 */
export function matchingPrevSet(prev: SetEntry[] | undefined, sets: SetEntry[], i: number): SetEntry | undefined {
  return prevSetAt(prev, sets[i].type, setOrder(sets, i));
}

/** 수행한 세트 수와 전체(목표) 세트 수 */
export function entryProgress(entry: ExerciseEntry): { done: number; total: number } {
  return { done: entry.sets.filter((s) => s.done).length, total: entry.sets.length };
}

/** ts가 now 기준 정확히 7일 전 날짜(기기 현지 시간)인지 */
export function isSameWeekdayLastWeek(ts: number, now: number): boolean {
  const target = new Date(now);
  target.setHours(12, 0, 0, 0);
  target.setDate(target.getDate() - 7);
  const d = new Date(ts);
  return (
    d.getFullYear() === target.getFullYear() && d.getMonth() === target.getMonth() && d.getDate() === target.getDate()
  );
}

/** 설정에서 직접 적는 증량 폭의 최솟값 */
export const MIN_WEIGHT_STEP = 0.5;
const DEFAULT_WEIGHT_STEP: Record<Unit, number> = { kg: 2.5, lb: 5 };

/** 증량 폭으로 쓸 수 있는 값인지 */
export function isValidWeightStep(v: number | null | undefined): v is number {
  return v != null && Number.isFinite(v) && v >= MIN_WEIGHT_STEP;
}

/** 증량 폭. 정하지 않았거나 쓸 수 없는 값이면 단위별 기본값(2.5kg, 5lb) */
export function weightStepFor(settings: Settings): number {
  return isValidWeightStep(settings.weightStep) ? settings.weightStep : DEFAULT_WEIGHT_STEP[settings.unit];
}

/** 증량 폭으로 쓸 수 있는 값인지 (프로그램의 운동별 값). 0은 올리지 않는다는 뜻이다 */
export function isValidItemStep(v: number | null | undefined): v is number {
  return v != null && Number.isFinite(v) && (v === 0 || v >= MIN_WEIGHT_STEP);
}

/** 운동 하나에 쓸 증량 폭: 프로그램에서 그 운동에 정한 값, 없으면 설정의 기본 증량 폭 */
export function stepFor(entry: { weightStep?: number }, settings: Settings): number {
  return isValidItemStep(entry.weightStep) ? entry.weightStep : weightStepFor(settings);
}

/** 수행 RPE가 목표 RPE를 넘었는지. 둘 중 하나라도 없으면 넘지 않은 것으로 본다 */
export function isOverTargetRpe(s: SetEntry): boolean {
  return s.plannedRpe != null && s.rpe != null && s.rpe > s.plannedRpe;
}

/** 계획한 횟수를 채우지 못했는지. 계획 횟수가 없으면 채운 것으로 본다 */
export function isRepsShort(s: SetEntry): boolean {
  return s.plannedReps != null && (s.reps ?? 0) < s.plannedReps;
}

/** 무게를 올리지 않는 까닭: 실패, 횟수 미달, 목표 RPE 초과, 목표가 있는데 RPE를 적지 않음 */
export type HoldReason = 'failed' | 'reps' | 'rpe' | 'norpe';

export const HOLD_REASON_LABEL: Record<HoldReason, string> = {
  failed: '지난번 실패',
  reps: '지난번 횟수 미달',
  rpe: '지난번 목표 RPE 초과',
  norpe: '지난번 RPE 기록 없음',
};

/**
 * 지난번 같은 순서 세트를 기준으로 한 다음 무게(점진적 과부하).
 * 지난번에 실패하지 않고, 계획한 횟수를 채우고, 수행 RPE가 목표 RPE 이하였으면 증량 폭만큼 올리고,
 * 하나라도 어기면 같은 무게를 다시 한다. 계획 횟수나 목표 RPE가 없는 세트는 그 조건을 보지 않는다.
 * 목표 RPE는 있는데 수행 RPE를 적지 않았으면 판단할 수 없으므로 올리지 않는다.
 */
export function overloadSuggestion(
  prev: SetEntry | undefined,
  step: number,
): { weight: number; raised: boolean; reason?: HoldReason } | null {
  if (!prev || !prev.done || prev.type === 'warmup' || prev.weight == null || prev.weight <= 0) return null;
  const reason: HoldReason | null = prev.failed
    ? 'failed'
    : isRepsShort(prev)
      ? 'reps'
      : prev.plannedRpe == null
        ? null
        : prev.rpe == null
          ? 'norpe'
          : prev.rpe > prev.plannedRpe
            ? 'rpe'
            : null;
  if (reason) return { weight: prev.weight, raised: false, reason };
  return { weight: prev.weight + step, raised: step > 0 };
}

/** 오늘 세트의 목표. 정하지 않은 항목은 null */
export interface SetTarget {
  reps: number | null | undefined;
  rpe: number | null | undefined;
}

/**
 * 오늘 목표(횟수, RPE)까지 본 다음 무게. 목표가 지난번과 같으면 overloadSuggestion 그대로다.
 * 다르면 그 무게를 RPE 표의 비율로 환산하고 증량 폭 단위로 반올림한다(converted).
 * 지난번 조건을 채웠으면 지난번 목표를, 못 채웠으면 실제 수행값을 기준으로 환산한다.
 * 맨몸 운동(무게가 더한 무게뿐이다)과 표에 없는 횟수(12회 초과, 시간 기준)는 환산하지 않는다.
 */
export function nextWeight(
  prev: SetEntry | undefined,
  step: number,
  target: SetTarget,
  bodyweight: boolean,
): { weight: number; raised: boolean; reason?: HoldReason; converted?: boolean } | null {
  const base = overloadSuggestion(prev, step);
  if (!prev || !base || bodyweight) return base;
  const repsDiffer = target.reps != null && target.reps !== (prev.plannedReps ?? prev.reps);
  const rpeDiffer = target.rpe != null && prev.plannedRpe != null && target.rpe !== prev.plannedRpe;
  if (!repsDiffer && !rpeDiffer) return base;

  const missed = base.reason != null && base.reason !== 'norpe';
  const fromReps = missed ? prev.reps : (prev.plannedReps ?? prev.reps);
  const fromRpe = (missed ? (prev.rpe ?? prev.plannedRpe) : (prev.plannedRpe ?? prev.rpe)) ?? null;
  const from = rpeRatio(fromReps, fromRpe);
  const to = rpeRatio(target.reps ?? fromReps, target.rpe ?? fromRpe);
  if (from == null || to == null) return base;
  const unit = step > 0 ? step : MIN_WEIGHT_STEP;
  return { ...base, weight: Math.max(unit, Math.round((base.weight * to) / from / unit) * unit), converted: true };
}
