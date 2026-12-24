import {
  ALREADY_LIGHT_RATIO,
  DECLINE_DAYS,
  DELOAD_HISTORY_DAYS,
  DELOAD_MIN_SESSIONS,
  DELOAD_SNOOZE_DAYS,
  JUMP_BASE_WEEKS,
  JUMP_MIN_SETS,
  JUMP_RATIO,
  JUMP_WORK_RATIO,
  LAYOFF_DAYS,
  LIGHT_WEEK_RATIO,
  MIN_DECLINE_RATIO,
  MIN_DECLINING,
  MIN_SIGNALS,
  OVER_DAYS,
  OVER_MIN_RATIO,
  OVER_MIN_SESSIONS,
  OVER_MIN_SETS,
} from './autoregRules';
import { DAY_MS, WEEK_MS, exerciseHistory, isE1rmDeclining, isEffectiveSet, isWorkSet, ratedOnly, sessionSetCount } from './calc';
import { fmtNum } from './format';
import { isOverTargetRpe } from './plan';
import type { ExerciseMode, Session, Unit } from '../types';

/**
 * 피로가 쌓인 신호가 겹칠 때 가벼운 주를 권할지 정하는 순수 함수 모음. React Native를 import하지 않는다.
 * 알리기만 하고 계획이나 프로그램은 바꾸지 않는다.
 */

export type DeloadSignal =
  /** 추정 1RM이 연속으로 떨어진 운동들. 많이 떨어진 순서 */
  | { kind: 'decline'; exercises: { exerciseId: string; from: number; to: number }[] }
  /** 목표 RPE를 넘긴 세트 수와, 목표와 수행을 모두 적은 세트 수 */
  | { kind: 'over'; over: number; total: number }
  /** 최근 7일의 유효 세트 수와 그 앞 주들의 평균 */
  | { kind: 'jump'; recent: number; usual: number };

export interface DeloadSuggestion {
  signals: DeloadSignal[];
  /** 앞 주들의 주 평균 본운동 세트 수와, 가벼운 주에 할 세트 수 */
  usualSets: number;
  lightSets: number;
}

const between = (sessions: Session[], from: number, to: number) => sessions.filter((s) => s.startedAt > from && s.startedAt <= to);

function declineSignal(sessions: Session[], modeById: (id: string) => ExerciseMode, now: number): DeloadSignal | null {
  const recent = between(sessions, now - DECLINE_DAYS * DAY_MS, now).map(ratedOnly);
  const exercises: { exerciseId: string; from: number; to: number }[] = [];
  for (const id of new Set(recent.flatMap((s) => s.exercises.map((x) => x.exerciseId)))) {
    const mode = modeById(id);
    if (mode.bodyweight || mode.timed) continue;
    const history = exerciseHistory(recent, id);
    if (!isE1rmDeclining(history)) continue;
    const [from, , to] = history.map((p) => p.e1rm).filter((v): v is number => v != null).slice(-3);
    if (1 - to / from >= MIN_DECLINE_RATIO) exercises.push({ exerciseId: id, from, to });
  }
  if (exercises.length < MIN_DECLINING) return null;
  return { kind: 'decline', exercises: exercises.sort((a, b) => a.to / a.from - b.to / b.from) };
}

function overSignal(sessions: Session[], now: number): DeloadSignal | null {
  const bySession = between(sessions, now - OVER_DAYS * DAY_MS, now).map((s) =>
    s.exercises.flatMap((x) => x.sets).filter((v) => isWorkSet(v) && v.rpe != null && v.plannedRpe != null),
  );
  const total = bySession.flat().length;
  const over = bySession.flat().filter(isOverTargetRpe).length;
  if (total < OVER_MIN_SETS || over / total < OVER_MIN_RATIO) return null;
  return bySession.filter((sets) => sets.some(isOverTargetRpe)).length >= OVER_MIN_SESSIONS ? { kind: 'over', over, total } : null;
}

const effectiveSets = (sessions: Session[]) => sessions.flatMap((s) => s.exercises.flatMap((x) => x.sets)).filter(isEffectiveSet).length;
const workSets = (sessions: Session[]) => sessions.reduce((n, s) => n + sessionSetCount(s), 0);

/** 가벼운 주를 권할 만하면 겹친 신호, 아니면 null. dismissedAt은 사용자가 마지막으로 닫은 시각 */
export function deloadSuggestion(
  sessions: Session[],
  modeById: (id: string) => ExerciseMode,
  dismissedAt: number | undefined,
  now: number,
): DeloadSuggestion | null {
  // 기기 시계가 앞서 있던 때의 값이면 계속 막히지 않게 무시한다. 화면의 now는 조금 늦을 수 있어 하루는 봐준다
  if (dismissedAt != null && dismissedAt <= now + DAY_MS && now - dismissedAt < DELOAD_SNOOZE_DAYS * DAY_MS) return null;

  const start = now - DELOAD_HISTORY_DAYS * DAY_MS;
  const past = sessions.filter((s) => s.startedAt <= now && sessionSetCount(s) > 0);
  const recent = between(past, start, now).sort((a, b) => a.startedAt - b.startedAt);
  if (recent.length < DELOAD_MIN_SESSIONS || !past.some((s) => s.startedAt <= start)) return null;
  // 기간이 시작되기 전부터 쉬던 것도 잡도록 기간 직전의 기록부터 잰다
  const before = Math.max(...past.filter((s) => s.startedAt <= start).map((s) => s.startedAt));
  const times = [before, ...recent.map((s) => s.startedAt), now];
  if (times.some((t, i) => i > 0 && t - times[i - 1] >= LAYOFF_DAYS * DAY_MS)) return null;

  const week = between(past, now - WEEK_MS, now);
  const prior = between(past, now - (JUMP_BASE_WEEKS + 1) * WEEK_MS, now - WEEK_MS);
  const usualSets = workSets(prior) / JUMP_BASE_WEEKS;
  if (workSets(week) < usualSets * ALREADY_LIGHT_RATIO) return null;

  const effective = effectiveSets(week);
  const usual = effectiveSets(prior) / JUMP_BASE_WEEKS;
  const jumped = effective >= usual * JUMP_RATIO && effective - usual >= JUMP_MIN_SETS && workSets(week) >= usualSets * JUMP_WORK_RATIO;

  const signals = [
    declineSignal(past, modeById, now),
    overSignal(past, now),
    jumped ? ({ kind: 'jump', recent: effective, usual } as const) : null,
  ].filter((x): x is DeloadSignal => x != null);
  if (signals.length < MIN_SIGNALS) return null;
  return { signals, usualSets, lightSets: Math.max(1, Math.round(usualSets * LIGHT_WEEK_RATIO)) };
}

/** 신호를 숫자와 함께 적은 한 줄 */
export function signalText(x: DeloadSignal, unit: Unit, exerciseName: (id: string) => string): string {
  if (x.kind === 'over') {
    return `최근 ${OVER_DAYS}일 동안 목표 RPE를 정한 ${x.total}세트 중 ${x.over}세트가 목표를 넘었습니다.`;
  }
  if (x.kind === 'jump') {
    return `최근 7일의 유효 세트가 ${x.recent}세트로, 그 앞 ${JUMP_BASE_WEEKS}주의 주 평균 ${fmtNum(x.usual)}세트보다 많습니다.`;
  }
  const list = x.exercises.slice(0, 3).map((e) => `${exerciseName(e.exerciseId)} ${fmtNum(e.from)}→${fmtNum(e.to)}${unit}`);
  return `운동 ${x.exercises.length}개의 추정 1RM이 최근 3회 연속 떨어졌습니다. ${list.join(', ')}${x.exercises.length > 3 ? ' 등' : ''}`;
}
