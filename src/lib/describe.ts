import { EQUIPMENT } from '../data/exercises';
import { fmtDuration, fmtNum } from './format';
import { isOffPlan, isOverTargetRpe } from './plan';
import type { ExerciseEntry, Session, SetEntry, Unit } from '../types';

/**
 * 기록을 화면에 보여 줄 짧은 문구로 바꾸는 순수 함수 모음. React Native를 import하지 않는다.
 * 운동 중 화면과 기록 상세 화면이 같은 문구를 쓴다.
 */

/** 100kg × 5 */
export function setSummary(s: SetEntry, unit: Unit): string {
  return `${fmtNum(s.weight)}${unit} × ${s.reps ?? '-'}`;
}

/** 세트 아래에 붙는 보조 문구: 휴식, 템포, 실패, 통증, 메모, 계획과 다르게 수행한 경우의 계획값, 목표 RPE */
export function setDetails(s: SetEntry, unit: Unit): string[] {
  const out: string[] = [];
  if (s.restSec != null) out.push(`휴식 ${fmtDuration(s.restSec)}`);
  if (s.tempo) out.push(`템포 ${s.tempo}`);
  if (s.failed) out.push('실패');
  if (s.pain) out.push(`통증: ${s.pain}`);
  if (s.note) out.push(s.note);
  if (isOffPlan(s)) out.push(`계획 ${fmtNum(s.plannedWeight ?? s.weight)}${unit} × ${s.plannedReps ?? s.reps}`);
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
