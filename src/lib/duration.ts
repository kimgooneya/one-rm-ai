import type { Session } from '../types';
import { restState } from './rest';

/** 운동 시간(초). 일시 중지한 동안은 빼고 센다. 끝난 시각이 없는 예전 기록은 null */
export function sessionDurationSec(session: Session, now: number): number;
export function sessionDurationSec(session: Session): number | null;
export function sessionDurationSec(session: Session, now?: number): number | null {
  // 일시 중지 중이면 멈춘 시각까지만 센다
  const end = session.pausedAt ?? session.endedAt ?? now;
  if (end == null) return null;
  return Math.max(0, (end - session.startedAt - (session.pausedMs ?? 0)) / 1000);
}

export function isPaused(session: Session): boolean {
  return session.pausedAt != null;
}

/** 운동 시간을 멈춘다. 흐르던 휴식 타이머도 함께 끝내 멈춘 동안 알람이 울리지 않게 한다 */
export function pauseSession(session: Session, now: number): Session {
  if (session.pausedAt != null) return session;
  const resting = restState(session, now).running;
  return { ...session, pausedAt: now, ...(resting ? { restStoppedAt: now } : null) };
}

/** 멈춘 운동 시간을 다시 흐르게 한다. 멈춰 있던 시간은 pausedMs에 더해 둔다 */
export function resumeSession(session: Session, now: number): Session {
  if (session.pausedAt == null) return session;
  const { pausedAt, ...rest } = session;
  return { ...rest, pausedMs: (session.pausedMs ?? 0) + Math.max(0, now - pausedAt) };
}

/** 운동 시간을 sec초로 고친 기록. 시작 시각은 그대로 두고 끝난 시각을 옮긴다 */
export function withDuration(session: Session, sec: number): Session {
  return { ...session, endedAt: session.startedAt + (session.pausedMs ?? 0) + Math.max(0, Math.round(sec)) * 1000 };
}

/** 운동 시간(초)을 시간 칸과 분 칸으로 나눈다. 초는 버린다 */
export function splitHoursMinutes(sec: number): { hours: number; minutes: number } {
  const m = Math.max(0, Math.floor(sec / 60));
  return { hours: Math.floor(m / 60), minutes: m % 60 };
}
