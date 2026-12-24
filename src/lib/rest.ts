import type { Session, SetEntry, Settings } from '../types';
import { roundOf } from './superset';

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

/** 이 운동들을 함께 하고 쉬는 시간(초). 묶음의 한 바퀴 뒤에는 묶은 운동 중 가장 긴 휴식 시간을 쓴다 */
export function restTargetOf(settings: Settings, exerciseIds: string[]): number {
  return exerciseIds.length > 0 ? Math.max(...exerciseIds.map((id) => restTargetFor(settings, id))) : settings.restTargetSec;
}

/**
 * 함께 하고 쉬는 시간을 sec로 바꾼 설정. 가장 긴 운동의 휴식 시간을 바꾸고,
 * 줄일 때는 그보다 긴 다른 운동도 함께 줄인다. 더 짧은 운동의 휴식 시간은 그대로 둔다.
 */
export function withRestTargetOf(settings: Settings, exerciseIds: string[], sec: number): Settings {
  const longest = restTargetOf(settings, exerciseIds);
  const lead = exerciseIds.find((id) => restTargetFor(settings, id) === longest);
  return exerciseIds
    .filter((id) => id === lead || restTargetFor(settings, id) > sec)
    .reduce((next, id) => withRestTarget(next, id, sec), settings);
}

/** 기본 휴식 시간만 바꾼 설정 */
export function withDefaultRestTarget(settings: Settings, sec: number): Settings {
  return { ...settings, restTargetSec: clamp(sec) };
}

export interface RestState {
  /** 마지막으로 세트를 완료한 시각. 완료한 세트가 없으면 null */
  since: number | null;
  /** 그 세트의 운동 */
  exerciseId: string | null;
  /** 휴식 시간을 정하는 운동들(restTargetOf). 그 세트의 운동이고, 묶음의 한 바퀴를 마쳤으면 묶은 운동 전부다 */
  exerciseIds: string[];
  /** 휴식 중지를 눌러 휴식을 끝낸 시각. 쉬는 중이면 null */
  stoppedAt: number | null;
  /** 타이머가 흐르는 중인지. 묶음에서 한 바퀴를 다 돌기 전에는 흐르지 않는다 */
  running: boolean;
  /** 화면에 보여 줄 휴식 시간(초). 타이머가 멈춰 있으면 0 */
  elapsedSec: number;
}

/** 마지막으로 완료한 세트와 그 운동 */
function lastDone(session: Session): { set: SetEntry; since: number; exerciseId: string } | null {
  let last: { set: SetEntry; since: number; exerciseId: string } | null = null;
  for (const x of session.exercises) {
    for (const v of x.sets) {
      if (v.completedAt != null && (last == null || v.completedAt > last.since)) {
        last = { set: v, since: v.completedAt, exerciseId: x.exerciseId };
      }
    }
  }
  return last;
}

/** 진행 중인 운동의 휴식 타이머 상태 */
export function restState(session: Session, now: number): RestState {
  const last = lastDone(session);
  const since = last?.since ?? null;
  const exerciseId = last?.exerciseId ?? null;
  const round = last && roundOf(session.exercises, last.set.id);
  const midRound = !!round && round.sets.some((x) => !x.set.done);
  const exerciseIds = round ? round.members.map((x) => x.exerciseId) : exerciseId != null ? [exerciseId] : [];
  // 휴식 중지를 누른 뒤에 세트를 완료했다면 타이머는 다시 흐른다
  const stop = session.restStoppedAt;
  const stoppedAt = since != null && stop != null && stop >= since ? stop : null;
  const running = since != null && stoppedAt == null && !midRound;
  return { since, exerciseId, exerciseIds, stoppedAt, running, elapsedSec: running ? Math.max(0, (now - since!) / 1000) : 0 };
}

/** 휴식 시간이 다 되는 시각. 쉬는 중이 아니면 null. 이 시각에 맞춰 알림을 예약한다 */
export function restEndsAt(session: Session | null, settings: Settings): number | null {
  if (!session) return null;
  const r = restState(session, 0);
  return r.running ? r.since! + restTargetOf(settings, r.exerciseIds) * 1000 : null;
}

/**
 * 지금 완료하는 세트(setId)에 기록할 휴식 시간(초). 첫 세트면 null.
 * 묶음에서 같은 바퀴의 다른 운동을 끝내고 바로 넘어온 세트도 쉰 것이 아니라서 null이다. 그래야 평균 휴식에 섞이지 않는다.
 * 휴식 중지를 눌렀다면 그때까지만 휴식으로 치고, 누르지 않았다면 세트를 완료한 지금까지로 친다.
 */
export function restSecBefore(session: Session, now: number, setId: string): number | null {
  const { since, stoppedAt } = restState(session, now);
  if (since == null) return null;
  const last = lastDone(session)!;
  if (roundOf(session.exercises, setId)?.sets.some((x) => x.set.id === last.set.id)) return null;
  return Math.max(0, Math.round(((stoppedAt ?? now) - since) / 1000));
}
