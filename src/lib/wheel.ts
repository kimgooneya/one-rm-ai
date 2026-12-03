/** 굴려서 고르는 휠(components/Wheel.tsx)의 값과 칸 번호를 서로 바꾸는 순수 함수 모음 */

/** 무게 휠의 소수 칸. 1.25 단위 증량까지 고를 수 있게 0.25 간격으로 둔다 */
export const WEIGHT_FRACTIONS = [0, 0.25, 0.5, 0.75];
/** 무게 휠의 정수 칸은 0부터 이 값까지 */
export const WEIGHT_WHOLE_MAX = 999;

/** 횟수 휠은 0부터 이 값까지 */
export const REPS_MAX = 100;

/** 무게를 정수 칸과 소수 칸 번호로 나눈다. 0.25 간격에 없는 값은 가까운 칸으로 간다 */
export function splitWeight(weight: number | null): { whole: number; frac: number } {
  const n = WEIGHT_FRACTIONS.length;
  const max = WEIGHT_WHOLE_MAX * n + n - 1;
  const q = Math.min(max, Math.max(0, Math.round((weight ?? 0) * n)));
  return { whole: Math.floor(q / n), frac: q % n };
}

export function joinWeight(whole: number, frac: number): number {
  return whole + WEIGHT_FRACTIONS[frac];
}

/** 시간 휠의 초 칸 간격 */
export const SECOND_STEP = 5;

/** 초 단위 시간을 분 칸과 초 칸 번호로 나눈다 */
export function splitDuration(sec: number): { min: number; sec: number } {
  const steps = Math.max(0, Math.round(sec / SECOND_STEP));
  const perMin = 60 / SECOND_STEP;
  return { min: Math.floor(steps / perMin), sec: steps % perMin };
}

export function joinDuration(min: number, sec: number): number {
  return min * 60 + sec * SECOND_STEP;
}
