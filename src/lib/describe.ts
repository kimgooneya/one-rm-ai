import { EQUIPMENT } from '../data/exercises';
import { fmtDuration, fmtNum } from './format';
import { DEFAULT_MODE } from './mode';
import { isOffPlan, isOverTargetRpe } from './plan';
import type { ExerciseEntry, ExerciseMode, Session, SetEntry, Unit } from '../types';

/**
 * 기록을 화면에 보여 줄 짧은 문구로 바꾸는 순수 함수 모음. React Native를 import하지 않는다.
 * 운동 중 화면과 기록 상세 화면이 같은 문구를 쓴다.
 */

/**
 * 세트의 무게 칸에 쓰는 글자와 단위를 붙일지. 맨몸 운동은 더한 무게를 +10,
 * 덜어 준 보조 무게를 −10으로 쓰고, 둘 다 없으면 "맨몸"이다.
 */
export function loadText(weight: number | null, mode: ExerciseMode = DEFAULT_MODE): { text: string; unit: boolean } {
  if (!mode.bodyweight) return { text: fmtNum(weight, 2), unit: true };
  if (weight == null || weight === 0) return { text: '맨몸', unit: false };
  return { text: `${weight > 0 ? '+' : '−'}${fmtNum(Math.abs(weight), 2)}`, unit: true };
}

/**
 * 세트의 횟수 칸에 쓰는 글자. 시간 기준 운동은 버틴 시간(0:45)이다.
 * 기록 방식을 바꾸기 전에 적은 세트는 그때 적은 값을 쓴다.
 */
export function amountText(s: Pick<SetEntry, 'reps' | 'holdSec'>, mode: ExerciseMode = DEFAULT_MODE): string {
  if (mode.timed) return s.holdSec != null ? fmtDuration(s.holdSec) : s.reps != null ? `${s.reps}회` : '-';
  return s.reps != null ? String(s.reps) : s.holdSec != null ? fmtDuration(s.holdSec) : '-';
}

/** 100kg × 5, 맨몸 × 12, +10kg × 0:45 */
export function setSummary(s: Pick<SetEntry, 'weight' | 'reps' | 'holdSec'>, unit: Unit, mode: ExerciseMode = DEFAULT_MODE): string {
  const load = loadText(s.weight, mode);
  return `${load.text}${load.unit ? unit : ''} × ${amountText(s, mode)}`;
}

/** 세트 아래에 붙는 보조 문구: 휴식, 템포, 실패, 통증, 메모, 계획과 다르게 수행한 경우의 계획값, 목표 RPE */
export function setDetails(s: SetEntry, unit: Unit, mode: ExerciseMode = DEFAULT_MODE): string[] {
  const out: string[] = [];
  if (s.restSec != null) out.push(`휴식 ${fmtDuration(s.restSec)}`);
  if (s.tempo) out.push(`템포 ${s.tempo}`);
  if (s.failed) out.push('실패');
  if (s.pain) out.push(`통증: ${s.pain}`);
  if (s.note) out.push(s.note);
  if (isOffPlan(s)) {
    const planned = { weight: s.plannedWeight ?? s.weight, reps: s.plannedReps ?? s.reps, holdSec: s.plannedHoldSec ?? s.holdSec };
    out.push(`계획 ${setSummary(planned, unit, mode)}`);
  }
  // 수행 RPE를 적기 전에는 RPE 칸에 목표가 보이므로 여기에는 적은 뒤에만 쓴다
  if (s.plannedRpe != null && s.rpe != null) out.push(`목표 RPE ${s.plannedRpe}${isOverTargetRpe(s) ? ' 초과' : ''}`);
  return out;
}

/** 변형과 사용 장비를 한 줄로 */
export function entryTags(entry: ExerciseEntry): string {
  const gear = EQUIPMENT.filter(([k]) => entry.equipment[k]).map(([, label]) => label);
  return [entry.variation, ...gear].filter(Boolean).join(' · ');
}

/** 세션에서 한 운동 이름 (중복 없이, 한 순서대로) */
export function sessionExerciseNames(session: Session, exerciseName: (id: string) => string): string[] {
  return [...new Set(session.exercises.map((x) => exerciseName(x.exerciseId)))];
}
