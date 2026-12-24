import { sessionDurationSec } from './duration';
import { GROUP_OF, groupsOf } from '../data/exercises';
import type { Exercise, ExerciseEntry, Muscle, MuscleGroup, Session, SetEntry } from '../types';

export const DAY_MS = 86400_000;
export const WEEK_MS = 7 * DAY_MS;

const MAX_E1RM_REPS = 12;
export const EFFECTIVE_RPE = 7;

/**
 * 횟수와 RPE에 따른 1RM 대비 무게(%) 표. 사용자가 준 RPE 표(1~12회, RPE 6.5~10)를 옮긴 것이다.
 * 표의 값은 "실패까지 가능한 횟수 = 횟수 + (10 - RPE)"가 같으면 같으므로 0.5회 간격의 한 줄로 적는다.
 * 첫 값이 1회 RPE 10이다. 마지막 값(12회 RPE 6)은 표에 없어 같은 간격으로 이어 붙였다.
 */
const RPE_PCT = [
  100, 97.8, 95.5, 93.9, 92.2, 90.7, 89.2, 87.8, 86.3, 85.0, 83.7, 82.4, 81.1, 79.9, 78.6, 77.4, 76.2, 75.1, 73.9,
  72.3, 70.7, 69.4, 68.0, 66.7, 65.3, 64.0, 62.6, 61.3, 59.9, 58.6, 57.3,
];

/**
 * 그 횟수를 그 RPE로 할 때의 무게가 1RM의 몇 배인지 (0~1). RPE가 없으면 10으로 본다.
 * 12회를 넘으면 추정 오차가 커서 계산하지 않는다.
 */
export function rpeRatio(reps: number | null, rpe: number | null): number | null {
  if (reps == null || !Number.isInteger(reps) || reps < 1 || reps > MAX_E1RM_REPS) return null;
  const effort = rpe == null ? 10 : Math.min(10, Math.max(6, rpe));
  return RPE_PCT[Math.round((reps - 1 + 10 - effort) * 2)] / 100;
}

/** RPE를 반영한 추정 1RM. 무게를 RPE 표의 비율로 나눈다 */
export function e1rm(weight: number | null, reps: number | null, rpe: number | null): number | null {
  const ratio = rpeRatio(reps, rpe);
  if (weight == null || weight <= 0 || ratio == null) return null;
  return weight / ratio;
}

/** 1RM이 oneRm일 때 그 횟수를 그 RPE로 할 무게 */
export function weightFor(oneRm: number | null, reps: number | null, rpe: number | null): number | null {
  const ratio = rpeRatio(reps, rpe);
  if (oneRm == null || oneRm <= 0 || ratio == null) return null;
  return oneRm * ratio;
}

/** 완료된 본운동 세트(워밍업 제외)인지 */
export function isWorkSet(s: SetEntry): boolean {
  return s.done && s.type !== 'warmup' && ((s.reps ?? 0) > 0 || (s.holdSec ?? 0) > 0);
}

export function setE1rm(s: SetEntry): number | null {
  return isWorkSet(s) ? e1rm(s.weight, s.reps, s.rpe) : null;
}

/** 무게 × 횟수. 버틴 시간으로 적은 세트와 맨몸·보조 세트(무게가 0 이하)는 0이다 */
export function setVolume(s: SetEntry): number {
  return isWorkSet(s) && s.weight != null && s.weight > 0 ? s.weight * (s.reps ?? 0) : 0;
}

export function isEffectiveSet(s: SetEntry): boolean {
  if (!isWorkSet(s)) return false;
  return s.failed || s.type === 'amrap' || (s.rpe != null && s.rpe >= EFFECTIVE_RPE);
}

export function entryVolume(entry: ExerciseEntry): number {
  return entry.sets.reduce((sum, s) => sum + setVolume(s), 0);
}

export function sessionVolume(session: Session): number {
  return session.exercises.reduce((sum, x) => sum + entryVolume(x), 0);
}

export function sessionSetCount(session: Session): number {
  return session.exercises.reduce((n, x) => n + x.sets.filter(isWorkSet).length, 0);
}

/** e1RM이 가장 높은 세트 */
export function bestSet(entry: ExerciseEntry): { set: SetEntry; e1rm: number } | null {
  let best: { set: SetEntry; e1rm: number } | null = null;
  for (const s of entry.sets) {
    const v = setE1rm(s);
    if (v != null && (best == null || v > best.e1rm)) best = { set: s, e1rm: v };
  }
  return best;
}

/** 해당 운동을 가장 최근에 한 기록. 본운동 세트가 없는 기록은 건너뛴다 */
export function lastEntry(sessions: Session[], exerciseId: string): { entry: ExerciseEntry; date: number } | null {
  let last: { entry: ExerciseEntry; date: number } | null = null;
  for (const session of sessions) {
    if (last && session.startedAt <= last.date) continue;
    const entry = session.exercises.find((x) => x.exerciseId === exerciseId && x.sets.some(isWorkSet));
    if (entry) last = { entry, date: session.startedAt };
  }
  return last;
}

export interface ExerciseHistoryPoint {
  sessionId: string;
  date: number;
  e1rm: number | null;
  topSet: SetEntry | null;
  volume: number;
}

/** 해당 운동의 세션별 기록 (오래된 순) */
export function exerciseHistory(sessions: Session[], exerciseId: string): ExerciseHistoryPoint[] {
  const points: ExerciseHistoryPoint[] = [];
  for (const session of sessions) {
    const entries = session.exercises.filter((x) => x.exerciseId === exerciseId);
    if (entries.length === 0) continue;
    let best: { set: SetEntry; e1rm: number } | null = null;
    let volume = 0;
    let anyWork = false;
    for (const entry of entries) {
      const b = bestSet(entry);
      if (b && (best == null || b.e1rm > best.e1rm)) best = b;
      volume += entryVolume(entry);
      anyWork = anyWork || entry.sets.some(isWorkSet);
    }
    if (!anyWork) continue;
    points.push({
      sessionId: session.id,
      date: session.startedAt,
      e1rm: best?.e1rm ?? null,
      topSet: best?.set ?? null,
      volume,
    });
  }
  return points.sort((a, b) => a.date - b.date);
}

/** 세션마다 그 운동의 본운동 세트에서 pick이 가장 큰 값 (오래된 순). 값이 없는 세션은 빠진다 */
export function bestPerSession(
  sessions: Session[],
  exerciseId: string,
  pick: (s: SetEntry) => number | null | undefined,
): { date: number; value: number }[] {
  const out: { date: number; value: number }[] = [];
  for (const session of sessions) {
    let value: number | null = null;
    for (const entry of session.exercises) {
      if (entry.exerciseId !== exerciseId) continue;
      for (const s of entry.sets) {
        const v = isWorkSet(s) ? pick(s) : null;
        if (v != null && v > 0 && (value == null || v > value)) value = v;
      }
    }
    if (value != null) out.push({ date: session.startedAt, value });
  }
  return out.sort((a, b) => a.date - b.date);
}

export function bestE1rm(sessions: Session[], exerciseId: string): number | null {
  let best: number | null = null;
  for (const p of exerciseHistory(sessions, exerciseId)) {
    if (p.e1rm != null && (best == null || p.e1rm > best)) best = p.e1rm;
  }
  return best;
}

export interface RepPR {
  reps: number;
  weight: number;
  date: number;
}

/** 횟수별 최고 중량 (1~12회) */
export function repPRs(sessions: Session[], exerciseId: string): RepPR[] {
  const byReps = new Map<number, RepPR>();
  for (const session of sessions) {
    for (const entry of session.exercises) {
      if (entry.exerciseId !== exerciseId) continue;
      for (const s of entry.sets) {
        if (!isWorkSet(s) || s.weight == null || s.weight <= 0 || s.reps == null) continue;
        if (s.reps > MAX_E1RM_REPS) continue;
        const cur = byReps.get(s.reps);
        if (!cur || s.weight > cur.weight) {
          byReps.set(s.reps, { reps: s.reps, weight: s.weight, date: session.startedAt });
        }
      }
    }
  }
  return [...byReps.values()].sort((a, b) => a.reps - b.reps);
}

/** 이 세션에서 e1RM 최고 기록을 넘긴 운동 */
export function newE1rmPRs(
  session: Session,
  previous: Session[],
): { exerciseId: string; e1rm: number; previous: number | null }[] {
  const out: { exerciseId: string; e1rm: number; previous: number | null }[] = [];
  const ids = [...new Set(session.exercises.map((x) => x.exerciseId))];
  const others = previous.filter((s) => s.id !== session.id);
  for (const id of ids) {
    const now = bestE1rm([session], id);
    if (now == null) continue;
    const prev = bestE1rm(others, id);
    if (prev == null || now > prev) out.push({ exerciseId: id, e1rm: now, previous: prev });
  }
  return out;
}

/** 해당 주 월요일 00:00 (기기 현지 시간) */
export function weekStart(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/** 달력의 하루를 가리키는 키. month는 0부터 센다. 예: 2026-12-02 */
export function ymdKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** 그 시각이 속한 날의 키 (기기 현지 시간) */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  return ymdKey(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * 한 달을 월요일부터 시작하는 주 단위로 나눈 날짜. month는 0부터 센다.
 * 그 달에 속하지 않는 칸은 null이다.
 */
export function monthWeeks(year: number, month: number): (number | null)[][] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const weeks: (number | null)[][] = [];
  for (let cell = 0; cell < lead + days; cell++) {
    if (cell % 7 === 0) weeks.push(Array(7).fill(null));
    if (cell >= lead) weeks[weeks.length - 1][cell % 7] = cell - lead + 1;
  }
  return weeks;
}

/** 운동을 시작한 날짜별로 묶은 기록. 키는 dayKey, 순서는 넘겨받은 순서 그대로다 */
export function sessionsByDay(sessions: Session[]): Map<string, Session[]> {
  const out = new Map<string, Session[]>();
  for (const session of sessions) {
    const key = dayKey(session.startedAt);
    const list = out.get(key);
    if (list) list.push(session);
    else out.set(key, [session]);
  }
  return out;
}

export interface MuscleWeekStat {
  sets: number;
  effectiveSets: number;
  volume: number;
}

type MusclesOf = (id: string) => Pick<Exercise, 'muscles'> | undefined;

const musclesOf = (exerciseById: MusclesOf, id: string): Muscle[] => exerciseById(id)?.muscles ?? ['other'];

function statsBy<K extends string>(
  sessions: Session[],
  keysOf: (exerciseId: string) => Iterable<K>,
  from: number,
  to: number,
): Partial<Record<K, MuscleWeekStat>> {
  const out: Partial<Record<K, MuscleWeekStat>> = {};
  for (const session of sessions) {
    if (session.startedAt < from || session.startedAt >= to) continue;
    for (const entry of session.exercises) {
      for (const key of new Set(keysOf(entry.exerciseId))) {
        const stat = (out[key] ??= { sets: 0, effectiveSets: 0, volume: 0 });
        for (const s of entry.sets) {
          if (!isWorkSet(s)) continue;
          stat.sets += 1;
          if (isEffectiveSet(s)) stat.effectiveSets += 1;
          stat.volume += setVolume(s);
        }
      }
    }
  }
  return out;
}

/** from 이상 to 미만 기간의 자세한 부위별 세트 수와 볼륨. 부위가 여럿인 운동은 부위마다 그대로 센다 */
export function muscleStats(sessions: Session[], exerciseById: MusclesOf, from: number, to: number) {
  return statsBy<Muscle>(sessions, (id) => musclesOf(exerciseById, id), from, to);
}

/**
 * from 이상 to 미만 기간의 큰 구분별 세트 수와 볼륨.
 * 한 운동이 같은 구분의 부위를 여럿 써도 세트는 그 구분에 한 번만 센다.
 */
export function groupStats(sessions: Session[], exerciseById: MusclesOf, from: number, to: number) {
  return statsBy<MuscleGroup>(sessions, (id) => groupsOf(musclesOf(exerciseById, id)), from, to);
}

/** 인체 그림의 농도 단계가 시작되는 세트 수 (1단계, 2단계, 3단계) */
export type LevelSteps = readonly [number, number, number];

/** 한 주의 부위별 유효 세트 수에 쓰는 기준 */
export const WEEK_LEVEL_STEPS: LevelSteps = [1, 5, 10];
/** 기록 하나의 부위별 세트 수에 쓰는 기준 */
export const SESSION_LEVEL_STEPS: LevelSteps = [1, 3, 6];

export type MuscleLevel = 0 | 1 | 2 | 3;

/** 세트 수를 인체 그림의 농도 단계로 바꾼다. 0은 하지 않은 부위 */
export function muscleLevel(sets: number, steps: LevelSteps): MuscleLevel {
  let level: MuscleLevel = 0;
  for (const min of steps) if (sets >= min) level = (level + 1) as MuscleLevel;
  return level;
}

/** 기록 하나의 자세한 부위별 세트 수와 볼륨 */
export function sessionMuscleStats(session: Session, exerciseById: MusclesOf) {
  return muscleStats([session], exerciseById, session.startedAt, session.startedAt + 1);
}

/** 기록 하나의 큰 구분별 세트 수와 볼륨 */
export function sessionGroupStats(session: Session, exerciseById: MusclesOf) {
  return groupStats([session], exerciseById, session.startedAt, session.startedAt + 1);
}

/**
 * RPE를 적은 세트만 남긴 기록. RPE가 없는 세트는 10으로 계산돼 추정 1RM이 낮게 나오므로,
 * 날마다의 추정 1RM을 견줄 때는 적은 날과 적지 않은 날이 섞이지 않게 이것을 거친다.
 */
export function ratedOnly(session: Session): Session {
  return { ...session, exercises: session.exercises.map((x) => ({ ...x, sets: x.sets.filter((s) => s.rpe != null) })) };
}

/** 최근 3회 세션에서 e1RM이 연속으로 떨어졌는지 */
export function isE1rmDeclining(history: ExerciseHistoryPoint[]): boolean {
  const vals = history.map((p) => p.e1rm).filter((v): v is number => v != null);
  if (vals.length < 3) return false;
  const [a, b, c] = vals.slice(-3);
  return a > b && b > c;
}

export interface EntrySummary {
  /** 본운동 세트 수 */
  sets: number;
  volume: number;
  /** 평균을 낼 때 쓰는 휴식 시간의 합(초)과 개수 */
  restSec: number;
  restCount: number;
}

/**
 * 운동 하나의 세트 수, 볼륨, 세트 사이 휴식.
 * 휴식은 본운동 세트 앞에서 잰 것만 센다. 그 운동의 첫 세트 앞 휴식은
 * 앞 운동에서 넘어오며 기구를 옮긴 시간이라 뺀다.
 */
export function entrySummary(entry: ExerciseEntry): EntrySummary {
  const out: EntrySummary = { sets: 0, volume: 0, restSec: 0, restCount: 0 };
  let first = true;
  for (const s of entry.sets) {
    if (!s.done) continue;
    if (isWorkSet(s)) {
      out.sets += 1;
      out.volume += setVolume(s);
      if (!first && s.restSec != null) {
        out.restSec += s.restSec;
        out.restCount += 1;
      }
    }
    first = false;
  }
  return out;
}

/** 평균 휴식 시간(초). 잰 휴식이 없으면 null */
export function avgRestSec(x: { restSec: number; restCount: number }): number | null {
  return x.restCount > 0 ? x.restSec / x.restCount : null;
}

export type PeriodKind = 'week' | 'month' | 'year';

/** 지금이 속한 주·달·해에서 ago번 앞선 기간. from 이상 to 미만 (기기 현지 시간) */
export function periodRange(kind: PeriodKind, now: number, ago = 0): { from: number; to: number } {
  if (kind === 'week') {
    const d = new Date(weekStart(now));
    d.setDate(d.getDate() - ago * 7);
    const from = d.getTime();
    d.setDate(d.getDate() + 7);
    return { from, to: d.getTime() };
  }
  const d = new Date(now);
  const y = d.getFullYear();
  const m = d.getMonth();
  if (kind === 'month') return { from: new Date(y, m - ago, 1).getTime(), to: new Date(y, m - ago + 1, 1).getTime() };
  return { from: new Date(y - ago, 0, 1).getTime(), to: new Date(y - ago + 1, 0, 1).getTime() };
}

export interface ExerciseSummary extends EntrySummary {
  exerciseId: string;
  /** 이 운동의 본운동 세트가 있는 기록 수 */
  sessions: number;
}

export interface PeriodSummary extends EntrySummary {
  /** 기간 안의 기록 수 */
  sessions: number;
  /** 운동 시간의 합(초). 끝난 시각이 없는 예전 기록은 빠진다 */
  durationSec: number;
  /** 운동별 합계. 볼륨이 큰 순서 */
  exercises: ExerciseSummary[];
}

/** from 이상 to 미만 기간의 전체 합계와 운동별 합계 */
export function periodSummary(sessions: Session[], from: number, to: number): PeriodSummary {
  const out: PeriodSummary = { sessions: 0, durationSec: 0, sets: 0, volume: 0, restSec: 0, restCount: 0, exercises: [] };
  const byId = new Map<string, ExerciseSummary>();
  for (const session of sessions) {
    if (session.startedAt < from || session.startedAt >= to) continue;
    out.sessions += 1;
    out.durationSec += sessionDurationSec(session) ?? 0;
    const seen = new Set<string>();
    for (const entry of session.exercises) {
      const e = entrySummary(entry);
      if (e.sets === 0) continue;
      let ex = byId.get(entry.exerciseId);
      if (!ex) byId.set(entry.exerciseId, (ex = { exerciseId: entry.exerciseId, sessions: 0, sets: 0, volume: 0, restSec: 0, restCount: 0 }));
      if (!seen.has(entry.exerciseId)) ex.sessions += 1;
      seen.add(entry.exerciseId);
      for (const target of [ex, out]) {
        target.sets += e.sets;
        target.volume += e.volume;
        target.restSec += e.restSec;
        target.restCount += e.restCount;
      }
    }
  }
  out.exercises = [...byId.values()].sort((a, b) => b.volume - a.volume || b.sets - a.sets);
  return out;
}

/** 추이를 볼 범위: 전체, 운동 하나, 큰 구분 하나, 자세한 부위 하나 */
export type TrendScope =
  | { kind: 'all' }
  | { kind: 'exercise'; id: string }
  | { kind: 'group'; group: MuscleGroup }
  | { kind: 'muscle'; muscle: Muscle };

export interface TrendPoint extends EntrySummary {
  from: number;
  to: number;
  /** 범위에 드는 본운동 세트가 있는 기록 수 */
  sessions: number;
  /** 기간 안에서 가장 높은 추정 1RM. 범위가 운동 하나일 때만 구한다 */
  e1rm: number | null;
}

/** 차트 한 장에 그리는 기간 수 */
export const TREND_COUNT: Record<PeriodKind, number> = { week: 12, month: 12, year: 5 };

/**
 * 지금이 속한 기간까지 count개 기간의 합계 (오래된 순).
 * 부위로 볼 때는 그 부위를 쓰는 운동의 세트와 볼륨을 그대로 센다(muscleStats와 같은 규칙).
 */
export function trendSeries(
  sessions: Session[],
  exerciseById: MusclesOf,
  scope: TrendScope,
  kind: PeriodKind,
  now: number,
  count: number = TREND_COUNT[kind],
): TrendPoint[] {
  const points: TrendPoint[] = [];
  for (let ago = count - 1; ago >= 0; ago--) {
    points.push({ ...periodRange(kind, now, ago), sessions: 0, sets: 0, volume: 0, restSec: 0, restCount: 0, e1rm: null });
  }
  const inScope = (exerciseId: string): boolean => {
    if (scope.kind === 'all') return true;
    if (scope.kind === 'exercise') return exerciseId === scope.id;
    const muscles = musclesOf(exerciseById, exerciseId);
    return scope.kind === 'muscle' ? muscles.includes(scope.muscle) : muscles.some((m) => GROUP_OF[m] === scope.group);
  };
  for (const session of sessions) {
    const p = points.find((x) => session.startedAt >= x.from && session.startedAt < x.to);
    if (!p) continue;
    let any = false;
    for (const entry of session.exercises) {
      if (!inScope(entry.exerciseId)) continue;
      const e = entrySummary(entry);
      if (e.sets === 0) continue;
      any = true;
      p.sets += e.sets;
      p.volume += e.volume;
      p.restSec += e.restSec;
      p.restCount += e.restCount;
      if (scope.kind === 'exercise') {
        const b = bestSet(entry);
        if (b && (p.e1rm == null || b.e1rm > p.e1rm)) p.e1rm = b.e1rm;
      }
    }
    if (any) p.sessions += 1;
  }
  return points;
}

/** 값이 있는 바로 앞 기간과의 차이. 그 기간이나 앞 기간에 값이 없으면 null */
export function trendDelta(values: (number | null)[], index: number): number | null {
  const v = values[index];
  if (v == null) return null;
  for (let i = index - 1; i >= 0; i--) if (values[i] != null) return v - values[i]!;
  return null;
}
