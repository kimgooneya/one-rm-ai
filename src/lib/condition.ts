import {
  BAD_SCORE,
  BAD_SLEEP_HOURS,
  BASELINE_DAYS,
  BASELINE_MIN,
  BASELINE_SESSIONS,
  CONDITION_DAYS,
  MIN_CONDITION_SESSIONS,
} from './autoregRules';
import { DAY_MS, exerciseHistory, ratedOnly } from './calc';
import type { ExerciseMode, PreCheck, Session } from '../types';

/**
 * 컨디션이 나빴던 날과 그 밖의 날에 추정 1RM이 평소와 얼마나 달랐는지 견주는 순수 함수 모음.
 * React Native를 import하지 않는다. 관찰만 하고 무게를 바꾸는 데 쓰지 않는다.
 */

export type ConditionKey = 'sleepHours' | 'fatigue' | 'soreness' | 'stress';

/** 화면에 쓰는 이름과 나쁜 날의 뜻 */
export const CONDITIONS: { key: ConditionKey; label: string; bad: string; other: string }[] = [
  { key: 'sleepHours', label: '수면', bad: `${BAD_SLEEP_HOURS}시간 미만`, other: `${BAD_SLEEP_HOURS}시간 이상` },
  { key: 'fatigue', label: '피로도', bad: `${BAD_SCORE}~5`, other: `1~${BAD_SCORE - 1}` },
  { key: 'soreness', label: '근육통', bad: `${BAD_SCORE}~5`, other: `1~${BAD_SCORE - 1}` },
  { key: 'stress', label: '스트레스', bad: `${BAD_SCORE}~5`, other: `1~${BAD_SCORE - 1}` },
];

const isBad = (key: ConditionKey, v: number) => (key === 'sleepHours' ? v < BAD_SLEEP_HOURS : v >= BAD_SCORE);

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/**
 * 기록마다 추정 1RM이 평소보다 몇 % 달랐는지. 평소는 운동마다 그 기록보다 앞선 최근 기록의 가운데 값이다.
 * 운동이 여럿이면 평균을 내, 운동을 많이 한 날이 더 크게 세어지지 않게 한다. 견줄 기록이 모자란 날은 빠진다.
 */
export function sessionDeviations(sessions: Session[], modeById: (id: string) => ExerciseMode): Map<string, number> {
  const rated = sessions.map(ratedOnly);
  const bySession = new Map<string, number[]>();
  for (const id of new Set(sessions.flatMap((s) => s.exercises.map((x) => x.exerciseId)))) {
    const mode = modeById(id);
    if (mode.bodyweight || mode.timed) continue;
    const points = exerciseHistory(rated, id).filter((p) => p.e1rm != null);
    points.forEach((p, i) => {
      const before = points.slice(0, i).filter((q) => q.date < p.date && q.date >= p.date - BASELINE_DAYS * DAY_MS);
      if (before.length < BASELINE_MIN) return;
      const usual = median(before.slice(-BASELINE_SESSIONS).map((q) => q.e1rm!));
      const list = bySession.get(p.sessionId) ?? [];
      list.push((p.e1rm! / usual - 1) * 100);
      bySession.set(p.sessionId, list);
    });
  }
  return new Map([...bySession].map(([id, v]) => [id, v.reduce((a, b) => a + b, 0) / v.length]));
}

export interface ConditionGroup {
  sessions: number;
  /** 평소 추정 1RM과의 차이(%)의 평균. 기록이 없으면 null */
  avg: number | null;
  /** 견주려면 더 필요한 기록 수 */
  missing: number;
}

export interface ConditionResult {
  key: ConditionKey;
  bad: ConditionGroup;
  other: ConditionGroup;
  /** 나쁜 날 평균 − 그 밖의 날 평균(%p). 어느 쪽이든 기록이 모자라면 null */
  diff: number | null;
}

function group(values: number[]): ConditionGroup {
  return {
    sessions: values.length,
    avg: values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null,
    missing: Math.max(0, MIN_CONDITION_SESSIONS - values.length),
  };
}

/** 컨디션 항목마다 나쁜 날과 그 밖의 날을 견준다. 그 항목을 적지 않은 날은 어느 쪽에도 세지 않는다 */
export function conditionResults(sessions: Session[], modeById: (id: string) => ExerciseMode, now: number): ConditionResult[] {
  const deviations = sessionDeviations(sessions, modeById);
  const recent = sessions.filter((s) => s.startedAt >= now - CONDITION_DAYS * DAY_MS && deviations.has(s.id));
  return CONDITIONS.map(({ key }) => {
    const of = (bad: boolean) =>
      group(
        recent
          .filter((s) => {
            const v = (s.pre as Partial<PreCheck>)[key];
            return v != null && isBad(key, v) === bad;
          })
          .map((s) => deviations.get(s.id)!),
      );
    const bad = of(true);
    const other = of(false);
    return { key, bad, other, diff: bad.missing || other.missing ? null : bad.avg! - other.avg! };
  });
}
