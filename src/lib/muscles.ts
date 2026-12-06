import { GROUP_MUSCLES, MUSCLE_ORDER } from '../data/exercises';
import type { Exercise, Muscle } from '../types';

const KNOWN = new Set<string>(MUSCLE_ORDER);

/**
 * 자세한 부위를 나누기 전에 저장된 값. 그때는 가슴·등·어깨·코어가 부위 하나였으므로
 * 그 구분의 자세한 부위 전부로 바꾼다. 큰 구분으로 센 세트 수는 그대로다.
 */
const LEGACY: Record<string, Muscle[]> = {
  chest: GROUP_MUSCLES.chest,
  back: GROUP_MUSCLES.back,
  shoulders: GROUP_MUSCLES.shoulders,
  core: GROUP_MUSCLES.core,
};

/**
 * 부위 목록을 정해진 순서로 맞추고 모르는 값과 중복을 뺀다. 예전 값은 지금 부위로 바꾼다.
 * '기타'는 다른 부위와 함께 둘 수 없고, 남는 것이 없으면 '기타' 하나가 된다.
 */
export function cleanMuscles(list: unknown): Muscle[] {
  const picked = new Set<string>();
  for (const m of Array.isArray(list) ? list : []) {
    if (KNOWN.has(m)) picked.add(m);
    else for (const x of LEGACY[m] ?? []) picked.add(x);
  }
  const out = MUSCLE_ORDER.filter((m) => m !== 'other' && picked.has(m));
  return out.length ? out : ['other'];
}

/** 부위 칩을 눌렀을 때의 선택. '기타'를 누르면 '기타'만 남는다 */
export function toggleMuscle(list: Muscle[], m: Muscle): Muscle[] {
  if (m === 'other') return ['other'];
  return cleanMuscles(list.includes(m) ? list.filter((x) => x !== m) : [...list, m]);
}

/** 부위를 하나만 두던 때에 저장된 운동(muscle)을 지금 형식(muscles)으로 맞춘다 */
export function normalizeExercise(raw: Exercise & { muscle?: string }): Exercise {
  const { muscle, ...rest } = raw;
  return { ...rest, muscles: cleanMuscles(raw.muscles ?? [muscle]) };
}

/** 사용자가 고친 부위(Settings.musclesByExercise)를 운동 목록에 입힌다 */
export function applyMuscleEdits(exercises: Exercise[], edits: Record<string, Muscle[]> | undefined): Exercise[] {
  if (!edits) return exercises;
  return exercises.map((x) => (edits[x.id] ? { ...x, muscles: cleanMuscles(edits[x.id]) } : x));
}
