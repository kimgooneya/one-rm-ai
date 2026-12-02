import type { Session, Settings } from '../types';

export const REST_STEP = 30;
export const REST_MIN = 30;
export const REST_MAX = 900;

const clamp = (sec: number) => Math.min(REST_MAX, Math.max(REST_MIN, sec));

/** 이 운동의 휴식 시간(초). 따로 정하지 않은 운동은 기본값을 쓴다 */
export function restTargetFor(settings: Settings, exerciseId: string | null): number {
  return (exerciseId != null ? settings.restByExercise?.[exerciseId] : undefined) ?? settings.restTargetSec;
}

/** 한 운동의 휴식 시간만 바꾼 설정 */
export function withRestTarget(settings: Settings, exerciseId: string, sec: number): Settings {
  return { ...settings, restByExercise: { ...settings.restByExercise, [exerciseId]: clamp(sec) } };
}

/** 기본 휴식 시간만 바꾼 설정 */
export function withDefaultRestTarget(settings: Settings, sec: number): Settings {
  return { ...settings, restTargetSec: clamp(sec) };
}

export interface RestState {
  /** 마지막으로 세트를 완료한 시각. 완료한 세트가 없으면 null */
  since: number | null;
  /** 그 세트의 운동. 휴식 시간은 이 운동의 것을 쓴다 */
  exerciseId: string | null;
  /** 휴식 중지를 눌러 휴식을 끝낸 시각. 쉬는 중이면 null */
  stoppedAt: number | null;
  /** 타이머가 흐르는 중인지 */
  running: boolean;
  /** 화면에 보여 줄 휴식 시간(초). 타이머가 멈춰 있으면 0 */
  elapsedSec: number;
}

/** 진행 중인 운동의 휴식 타이머 상태 */
export function restState(session: Session, now: number): RestState {
  let since: number | null = null;
  let exerciseId: string | null = null;
  for (const x of session.exercises) {
    for (const v of x.sets) {
      if (v.completedAt != null && (since == null || v.completedAt > since)) {
        since = v.completedAt;
        exerciseId = x.exerciseId;
      }
    }
  }
  // 휴식 중지를 누른 뒤에 세트를 완료했다면 타이머는 다시 흐른다
  const stop = session.restStoppedAt;
  const stoppedAt = since != null && stop != null && stop >= since ? stop : null;
  const running = since != null && stoppedAt == null;
  return { since, exerciseId, stoppedAt, running, elapsedSec: running ? Math.max(0, (now - since!) / 1000) : 0 };
}

/** 휴식 시간이 다 되는 시각. 쉬는 중이 아니면 null. 이 시각에 맞춰 알림을 예약한다 */
export function restEndsAt(session: Session | null, settings: Settings): number | null {
  if (!session) return null;
  const r = restState(session, 0);
  return r.running ? r.since! + restTargetFor(settings, r.exerciseId) * 1000 : null;
}

/**
 * 지금 완료하는 세트에 기록할 휴식 시간(초). 첫 세트면 null.
 * 휴식 중지를 눌렀다면 그때까지만 휴식으로 치고, 누르지 않았다면 세트를 완료한 지금까지로 친다.
 */
export function restSecBefore(session: Session, now: number): number | null {
  const { since, stoppedAt } = restState(session, now);
  if (since == null) return null;
  return Math.max(0, Math.round(((stoppedAt ?? now) - since) / 1000));
}
