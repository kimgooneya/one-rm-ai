import {
  ALREADY_LIGHT_RATIO,
  DELOAD_HISTORY_DAYS,
  DELOAD_MIN_SESSIONS,
  DELOAD_SNOOZE_DAYS,
  JUMP_BASE_WEEKS,
  JUMP_MIN_SETS,
  JUMP_RATIO,
  LAYOFF_DAYS,
  LIGHT_WEEK_RATIO,
  MIN_SIGNALS,
  MISS_MIN_RISE,
  MISS_MIN_SESSIONS,
  RECENT_WEEKS,
  USUAL_MIN_SESSIONS,
  USUAL_WEEKS,
  WEAK_MIN_SESSIONS,
  WEAK_RATIO,
} from './autoregRules';
import { DAY_MS, WEEK_MS, exerciseHistory, ratedOnly, sessionSetCount } from './calc';
import { fmtNum } from './format';
import { isRepsShort } from './plan';
import { fmtDelta } from './profile';
import type { ExerciseMode, Session, SetEntry } from '../types';

/**
 * 피로가 쌓인 신호가 겹칠 때 가벼운 주를 권할지 정하는 순수 함수 모음. React Native를 import하지 않는다.
 * 알리기만 하고 계획이나 프로그램은 바꾸지 않는다.
 *
 * RPE를 쓰는 신호는 weak 하나뿐이다. 추정 1RM 하락과 목표 RPE 초과를 따로 세면 같은 RPE가 두 번 세어져,
 * 며칠만 나빠도 둘이 겹친 것처럼 보인다. miss는 못 채운 횟수, jump는 세트 수를 보고 RPE는 쓰지 않는다.
 */

export type DeloadSignal =
  /** 추정 1RM이 평소보다 낮음. 최근 주마다 평소와의 차이(%), 오래된 주부터 */
  | { kind: 'weak'; weeks: number[] }
  /** 최근과 평소의 계획 미달·실패 세트 */
  | { kind: 'miss'; missed: number; total: number; usualRate: number }
  /** 최근 7일의 본운동 세트 수와 그 앞 주들의 평균 */
  | { kind: 'jump'; recent: number; usual: number };

export interface DeloadSuggestion {
  signals: DeloadSignal[];
  /** 앞 주들의 주 평균 본운동 세트 수와, 가벼운 주에 할 세트 수 */
  usualSets: number;
  lightSets: number;
}

const between = (sessions: Session[], from: number, to: number) => sessions.filter((s) => s.startedAt > from && s.startedAt <= to);
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** 계획한 횟수를 채우지 못했거나 실패한 세트 */
const isMiss = (s: SetEntry) => s.failed || isRepsShort(s);
/** 횟수를 채우는 것이 목표인 세트. AMRAP과 드롭은 실패까지 가려고 하는 세트라 뺀다 */
const hasRepGoal = (s: SetEntry) => s.done && s.plannedReps != null && s.type !== 'warmup' && s.type !== 'amrap' && s.type !== 'drop';

/** 최근 주들과 그 앞 평소 기간으로 나눈다. weeks는 오래된 주부터 */
function split(sessions: Session[], now: number): { weeks: Session[][]; usual: Session[] } {
  const start = now - RECENT_WEEKS * WEEK_MS;
  return {
    weeks: Array.from({ length: RECENT_WEEKS }, (_, i) => between(sessions, start + i * WEEK_MS, start + (i + 1) * WEEK_MS)),
    usual: between(sessions, start - USUAL_WEEKS * WEEK_MS, start),
  };
}

/**
 * RPE로 본 힘이 평소보다 낮은지. 목표 RPE와 견주지 않고 그 사람의 평소 추정 1RM과 견주므로,
 * 늘 목표보다 조금 높게 적는 사람도 평소대로면 켜지지 않는다. 무게가 올라 RPE가 오른 것도 피로로 보지 않는다.
 * 횟수를 못 채운 세트도 넣는다. 빼면 가장 힘들었던 운동이 사라져 나머지만으로 멀쩡해 보인다.
 */
function weakSignal(sessions: Session[], modeById: (id: string) => ExerciseMode, now: number): DeloadSignal | null {
  const { weeks, usual } = split(sessions.map(ratedOnly), now);
  // 하루 몸 상태는 그날의 모든 운동에 함께 나타나므로, 운동을 평균 내 하루를 한 번으로 센다
  const byDay = new Map<string, number[]>();
  for (const id of new Set(weeks.flat().flatMap((s) => s.exercises.map((x) => x.exerciseId)))) {
    const mode = modeById(id);
    if (mode.bodyweight || mode.timed) continue;
    const before = exerciseHistory(usual, id).flatMap((p) => p.e1rm ?? []);
    if (before.length < USUAL_MIN_SESSIONS) continue;
    const base = mean(before);
    for (const p of exerciseHistory(weeks.flat(), id)) {
      if (p.e1rm != null) byDay.set(p.sessionId, [...(byDay.get(p.sessionId) ?? []), p.e1rm / base - 1]);
    }
  }
  const drops = weeks.map((week) => week.flatMap((s) => (byDay.has(s.id) ? [mean(byDay.get(s.id)!)] : [])));
  if (drops.some((d) => d.length < WEAK_MIN_SESSIONS || mean(d) > -WEAK_RATIO)) return null;
  return { kind: 'weak', weeks: drops.map((d) => mean(d) * 100) };
}

/** 계획한 횟수를 못 채우는 일이 평소보다 잦은지. RPE는 보지 않는다 */
function missSignal(sessions: Session[], now: number): DeloadSignal | null {
  const { weeks, usual } = split(sessions, now);
  const goals = (list: Session[]) => list.flatMap((s) => s.exercises.flatMap((x) => x.sets)).filter(hasRepGoal);
  const recent = goals(weeks.flat());
  const before = goals(usual);
  if (recent.length === 0 || before.length === 0) return null;
  const missed = recent.filter(isMiss).length;
  const usualRate = before.filter(isMiss).length / before.length;
  const missDays = (list: Session[]) => list.filter((s) => goals([s]).some(isMiss)).length;
  if (missDays(weeks.flat()) < MISS_MIN_SESSIONS || weeks.some((w) => missDays(w) === 0)) return null;
  return missed / recent.length - usualRate >= MISS_MIN_RISE ? { kind: 'miss', missed, total: recent.length, usualRate } : null;
}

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

  const recentSets = workSets(week);
  const jumped = recentSets >= usualSets * JUMP_RATIO && recentSets - usualSets >= JUMP_MIN_SETS;

  const signals = [
    weakSignal(past, modeById, now),
    missSignal(past, now),
    jumped ? ({ kind: 'jump', recent: recentSets, usual: usualSets } as const) : null,
  ].filter((x): x is DeloadSignal => x != null);
  if (signals.length < MIN_SIGNALS) return null;
  return { signals, usualSets, lightSets: Math.max(1, Math.round(usualSets * LIGHT_WEEK_RATIO)) };
}

/** 신호를 숫자와 함께 적은 한 줄 */
export function signalText(x: DeloadSignal): string {
  if (x.kind === 'weak') {
    const weeks = x.weeks.map((v) => `${fmtDelta(Number(fmtNum(v)))}%`).join(', ');
    return `추정 1RM이 최근 ${RECENT_WEEKS}주 모두 그 앞 ${USUAL_WEEKS}주 평균보다 낮습니다(주마다 ${weeks}).`;
  }
  if (x.kind === 'miss') {
    const rate = Math.round((x.missed / x.total) * 100);
    return `최근 ${RECENT_WEEKS}주에 ${x.total}세트 중 ${x.missed}세트(${rate}%)가 계획한 횟수를 못 채웠거나 실패했습니다. 그 앞 ${USUAL_WEEKS}주는 ${Math.round(x.usualRate * 100)}%였습니다.`;
  }
  return `최근 7일의 본운동 세트가 ${x.recent}세트로, 그 앞 ${JUMP_BASE_WEEKS}주의 주 평균 ${fmtNum(x.usual)}세트보다 많습니다.`;
}
