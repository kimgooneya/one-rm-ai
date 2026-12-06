import type { Exercise, ExerciseMode } from '../types';

/**
 * 운동의 기록 방식(맨몸, 시간 기준)을 다루는 순수 함수 모음. React Native를 import하지 않는다.
 * 기록에는 운동 id만 있으므로 방식을 고치면 지난 기록도 새 방식으로 보인다.
 */

export const DEFAULT_MODE: ExerciseMode = { bodyweight: false, timed: false };

export function modeOf(x: Pick<Exercise, 'bodyweight' | 'timed'> | undefined): ExerciseMode {
  return { bodyweight: !!x?.bodyweight, timed: !!x?.timed };
}

/** 사용자가 고친 기록 방식(Settings.modeByExercise)을 운동 목록에 입힌다 */
export function applyModeEdits(exercises: Exercise[], edits: Record<string, ExerciseMode> | undefined): Exercise[] {
  if (!edits) return exercises;
  return exercises.map((x) => (edits[x.id] ? { ...x, bodyweight: !!edits[x.id].bodyweight, timed: !!edits[x.id].timed } : x));
}

/**
 * 한 운동의 기록 방식을 고친 목록. 원래 방식(base)과 같아지면 고친 것을 지워,
 * 고친 운동만 목록에 남게 한다.
 */
export function withModeEdit(
  edits: Record<string, ExerciseMode> | undefined,
  exerciseId: string,
  mode: ExerciseMode,
  base: ExerciseMode,
): Record<string, ExerciseMode> {
  const next = { ...edits };
  if (mode.bodyweight === base.bodyweight && mode.timed === base.timed) delete next[exerciseId];
  else next[exerciseId] = { bodyweight: mode.bodyweight, timed: mode.timed };
  return next;
}

/** 운동 목록에 붙이는 기록 방식 이름. 무게와 횟수로 적는 운동은 빈 목록이다 */
export function modeTags(mode: ExerciseMode): string[] {
  return [mode.bodyweight ? '맨몸' : null, mode.timed ? '시간' : null].filter((v): v is string => v != null);
}
