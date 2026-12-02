import { newId } from './format';
import { weightFor } from './calc';
import type { ExerciseEntry, Session, SessionPlan, SetEntry, Settings, Unit } from '../types';

/**
 * 계획과 수행을 구분하는 순수 함수 모음. React Native를 import하지 않는다.
 * 계획값(plannedWeight, plannedReps)은 지난 기록에서 세트를 불러올 때 정해지고,
 * 그 뒤 무게와 횟수를 고쳐도 바뀌지 않는다.
 */

export const EMPTY_PLAN: SessionPlan = { targetRpe: null, block: '', week: '', day: '' };

/**
 * 지난 세트를 오늘의 계획 세트로 바꾼다.
 * 지난번에 계획과 다르게 수행했다면 수행값이 아니라 원래 계획값을 이어받는다.
 */
export function plannedSet(source: SetEntry): SetEntry {
  const weight = source.plannedWeight ?? source.weight;
  const reps = source.plannedReps ?? source.reps;
  return {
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

/** 복사할 때 이어받는 세션 계획. 목표 RPE, 블록, 운동일 이름은 유지하고 주차 이름은 비운다 */
export function carriedPlan(source: Session): SessionPlan {
  const p = source.plan ?? EMPTY_PLAN;
  return { targetRpe: p.targetRpe, block: p.block, week: '', day: p.day };
}

/** 계획값이 있는 세트를 계획과 다르게 수행했는지 */
export function isOffPlan(s: SetEntry): boolean {
  if (!s.done) return false;
  const weightOff = s.plannedWeight != null && s.plannedWeight !== s.weight;
  const repsOff = s.plannedReps != null && s.plannedReps !== s.reps;
  return weightOff || repsOff;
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

/** 블록 / 주차 / 운동일 이름을 한 줄로 */
export function planLabel(plan: SessionPlan | undefined): string {
  if (!plan) return '';
  return [plan.block, plan.week, plan.day].map((v) => v.trim()).filter(Boolean).join(' / ');
}

/** 설정에서 고를 수 있는 증량 폭 */
export const WEIGHT_STEPS: Record<Unit, number[]> = { kg: [1, 1.25, 2.5, 5, 10], lb: [2.5, 5, 10, 20] };
const DEFAULT_WEIGHT_STEP: Record<Unit, number> = { kg: 2.5, lb: 5 };

/** 증량 폭. 정하지 않았으면 단위별 기본값(2.5kg, 5lb) */
export function weightStepFor(settings: Settings): number {
  return settings.weightStep ?? DEFAULT_WEIGHT_STEP[settings.unit];
}

/** 원판으로 맞출 수 있는 무게(2.5kg, 5lb 단위)로 반올림한다 */
export function roundLoad(weight: number, unit: Unit): number {
  const plate = DEFAULT_WEIGHT_STEP[unit];
  return Math.round(weight / plate) * plate;
}

/** 추정 1RM으로 그 횟수를 목표 RPE에 맞춰 할 때의 추천 무게. 계산할 수 없으면 null */
export function rpeSuggestion(oneRm: number | null, reps: number | null, targetRpe: number | null, unit: Unit): number | null {
  if (targetRpe == null) return null;
  const w = weightFor(oneRm, reps, targetRpe);
  return w == null ? null : roundLoad(w, unit);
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
