import { newId } from './format';
import type { ExerciseEntry, Session, SetEntry, Settings, Unit } from '../types';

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

/**
 * 지난번 같은 순서 세트를 기준으로 한 추천 무게(점진적 과부하).
 * 지난번에 실패하지 않고 계획한 횟수를 채웠으면 증량 폭만큼 올리고, 아니면 같은 무게를 다시 한다.
 * 계획값이 없는 세트는 채운 것으로 본다.
 */
export function overloadSuggestion(prev: SetEntry | undefined, step: number): { weight: number; raised: boolean } | null {
  if (!prev || !prev.done || prev.type === 'warmup' || prev.weight == null || prev.weight <= 0) return null;
  const hit = !prev.failed && (prev.plannedReps == null || (prev.reps ?? 0) >= prev.plannedReps);
  return { weight: hit ? prev.weight + step : prev.weight, raised: hit };
}
