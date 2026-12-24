import { GROUP_LABEL, GROUP_ORDER, MUSCLE_LABEL, MUSCLE_ORDER, SET_TYPE_LABEL } from '../data/exercises';
import {
  EFFECTIVE_RPE,
  bestPerSession,
  bestSet,
  entrySummary,
  exerciseHistory,
  groupStats,
  isE1rmDeclining,
  isEffectiveSet,
  isWorkSet,
  lastEntry,
  muscleStats,
  newE1rmPRs,
  periodRange,
  periodSummary,
  sessionSetCount,
  sessionVolume,
  weekStart,
} from './calc';
import { entryTags, setDetails, setSummary } from './describe';
import { sessionDurationSec } from './duration';
import { fmtDuration, fmtInt, fmtNum, fmtShortDate } from './format';
import { modeOf } from './mode';
import { HOLD_REASON_LABEL, isOverTargetRpe, isRepsShort, overloadSuggestion } from './plan';
import { groupRuns } from './superset';
import type { HoldReason } from './plan';
import { dateKeyOf, fmtDateKey, fmtDelta } from './profile';
import type { Exercise, ExerciseMode, Session, SetEntry, Settings, Unit } from '../types';

/**
 * 사용자가 쓰는 AI 앱에 붙여 보낼 기록 요약을 만드는 순수 함수 모음. React Native를 import하지 않는다.
 * 숫자는 calc.ts와 plan.ts의 결과를 쓰고 여기서는 글로 옮기기만 한다.
 * 기록을 모르는 AI가 읽으므로 단위와 용어를 글 안에 밝히고, 자료가 없으면 0으로 보이지 않게 없다고 적는다.
 */

export const DIGEST_WEEKS = [4, 8, 12] as const;
export type DigestWeeks = (typeof DIGEST_WEEKS)[number];

export type DigestQuestion = 'review' | 'plan' | 'stall';

/** 고를 수 있는 질문. 첫 번째가 기본값이다 */
export const DIGEST_QUESTIONS: { id: DigestQuestion; label: string; period: string; session: string }[] = [
  {
    id: 'review',
    label: '기록 평가',
    period: '이 기간의 훈련을 평가해 줘. 잘된 점과 고칠 점을 근거 숫자와 함께 알려 줘.',
    session: '이 운동을 지난번과 비교해 평가해 줘. 잘된 점과 고칠 점을 근거 숫자와 함께 알려 줘.',
  },
  {
    id: 'plan',
    label: '다음 계획',
    period: '다음 주에 운동별 무게, 횟수, 세트 수를 어떻게 잡을지 까닭과 함께 조언해 줘.',
    session: '다음에 같은 운동을 할 때 무게, 횟수, 세트 수를 어떻게 잡을지 까닭과 함께 조언해 줘.',
  },
  {
    id: 'stall',
    label: '정체 원인',
    period: '추정 1RM이 오르지 않는 운동을 찾고, 가능한 원인을 근거가 강한 순서로 알려 줘.',
    session: '지난번보다 나아지지 않은 운동을 찾고, 가능한 원인을 근거가 강한 순서로 알려 줘.',
  },
];

export interface DigestOptions {
  question: DigestQuestion;
  /** 세션, 운동, 세트의 메모를 넣을지 */
  includeNotes: boolean;
  includePain: boolean;
}

export const DEFAULT_DIGEST_OPTIONS: DigestOptions = {
  question: DIGEST_QUESTIONS[0].id,
  includeNotes: false,
  includePain: false,
};

export interface DigestSource {
  sessions: Session[];
  settings: Settings;
  exerciseById: (id: string) => Exercise | undefined;
  exerciseName: (id: string) => string;
}

/** 기간 요약에 자세히 적는 운동 수 */
export const MAX_DIGEST_EXERCISES = 8;
/** 기간 요약에 넣는 메모와 통증의 개수(각각)와 하나의 길이 */
const MAX_REMARKS = 10;
const MAX_REMARK_LENGTH = 80;

/** 한 줄로 펴고 길면 자른다 */
function clip(text: string, max = Infinity): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

const fmtDay = (ts: number) => fmtDateKey(dateKeyOf(ts));

/** 글에 적힌 두 값의 차이. 반올림한 값끼리 빼서 읽는 쪽의 계산과 맞춘다 */
const delta = (from: number, to: number) => fmtDelta(Number(fmtNum(to)) - Number(fmtNum(from)));

function average(values: (number | null | undefined)[]): { avg: number; count: number } | null {
  const known = values.filter((v): v is number => v != null);
  return known.length > 0 ? { avg: known.reduce((a, b) => a + b, 0) / known.length, count: known.length } : null;
}

/** 해 본 본운동 세트. 한 번도 못 든 실패 세트(0회)까지 계획과 비교하려고 isWorkSet보다 넓게 본다 */
const isAttempt = (s: SetEntry) => s.done && s.type !== 'warmup';

function promptLines(kind: 'period' | 'session', question: DigestQuestion): string[] {
  const q = DIGEST_QUESTIONS.find((x) => x.id === question) ?? DIGEST_QUESTIONS[0];
  return [
    '근력 운동 코치로서 아래 기록을 읽고 답해 줘.',
    '- 아래에 적힌 숫자만 근거로 쓰고, 없는 숫자는 지어내지 마.',
    '- 자료가 부족해 판단할 수 없으면 그렇다고 말해.',
    '- 통증은 진단하지 말고, 필요하면 전문가 상담을 권해.',
    `질문: ${q[kind]}`,
  ];
}

function glossaryLines(unit: Unit, bodyweight: boolean, options: DigestOptions): string[] {
  const left = [options.includeNotes ? null : '메모', options.includePain ? null : '통증'].filter(Boolean);
  return [
    '',
    '[읽는 법]',
    `- 무게 단위는 ${unit}. "100${unit} × 5 @8"은 100${unit}으로 5회, RPE 8이라는 뜻이고 @-는 RPE를 적지 않은 세트.`,
    '- RPE: 세트가 얼마나 힘들었는지(6~10). 10은 더 못 함, 9는 1회 여유, 8은 2회 여유.',
    '- e1RM: 무게, 횟수, RPE로 추정한 1회 최대 무게이며 실제로 잰 값이 아님. RPE가 없으면 10으로 보고 계산하고, 12회를 넘는 세트는 계산하지 않음.',
    `- 유효 세트: RPE ${EFFECTIVE_RPE} 이상, 실패, AMRAP 중 하나인 세트. 세트 수와 볼륨(무게×횟수)에서 워밍업은 뺌.`,
    '- 증량 보류: 실패, 횟수 미달, 목표 RPE 초과, 목표가 있는데 RPE 기록 없음 중 하나라 앱이 다음 무게를 올리지 않는 세트.',
    ...(bodyweight ? ['- 맨몸 운동의 무게는 몸에 더한 무게(−는 보조)이고 체중은 들어 있지 않음. e1RM은 계산하지 않음.'] : []),
    ...(left.length > 0 ? [`- ${left.join('와 ')} 기록은 이 요약에 넣지 않음.`] : []),
  ];
}

/** 컨디션과 세션 RPE. 기록 하나면 그 값, 여럿이면 평균과 적은 횟수 */
function conditionLines(sessions: Session[]): string[] {
  const single = sessions.length === 1;
  const item = (label: string, pick: (x: Session) => number | null | undefined, unit = '') => {
    const a = average(sessions.map(pick));
    if (!a) return `${label} 기록 없음`;
    return `${label} ${fmtNum(a.avg)}${unit}${single ? '' : `(${a.count}회 기록)`}`;
  };
  return [
    '',
    `[컨디션${single ? '' : ' 평균'}]`,
    `- ${item('수면', (x) => x.pre.sleepHours, '시간')}`,
    `- 1(좋음)~5(나쁨): ${item('피로도', (x) => x.pre.fatigue)}, ${item('근육통', (x) => x.pre.soreness)}, ${item('스트레스', (x) => x.pre.stress)}`,
    `- 운동 전체의 힘든 정도 1~10: ${item('세션 RPE', (x) => x.post?.sessionRpe)}`,
  ];
}

/** 앱이 다음 무게를 올리지 않는 까닭. "지난번"은 다음 운동에서 볼 때의 말이라 뺀다 */
function holdReason(s: SetEntry): HoldReason | undefined {
  return overloadSuggestion(s, 0)?.reason;
}
const holdLabel = (reason: HoldReason) => HOLD_REASON_LABEL[reason].replace(/^지난번 /, '');

/** 목표 RPE와 계획 횟수(시간)를 얼마나 지켰는지, 무게를 올리지 않는 까닭은 무엇인지 */
function targetText(sets: SetEntry[], isTimed: (s: SetEntry) => boolean): string {
  const tried = sets.filter(isAttempt);
  const gap = average(tried.map((s) => (s.rpe != null && s.plannedRpe != null ? s.rpe - s.plannedRpe : null)));
  const planned = tried.filter((s) => (isTimed(s) ? s.plannedHoldSec : s.plannedReps) != null);
  const short = planned.filter((s) => (isTimed(s) ? (s.holdSec ?? 0) < s.plannedHoldSec! : isRepsShort(s)));
  const holds = (Object.keys(HOLD_REASON_LABEL) as HoldReason[])
    .map((reason) => ({ reason, count: tried.filter((s) => holdReason(s) === reason).length }))
    .filter((x) => x.count > 0);
  const out = [
    gap
      ? `수행−목표 RPE 평균 ${fmtDelta(Number(fmtNum(gap.avg)))}(${gap.count}세트 중 ${tried.filter(isOverTargetRpe).length}세트 초과)`
      : '목표·수행 RPE를 함께 적은 세트 없음',
    planned.length > 0 ? `계획 미달 ${short.length}/${planned.length}세트` : '계획값 있는 세트 없음',
    `실패 ${tried.filter((s) => s.failed).length}세트`,
  ];
  if (holds.length > 0) out.push(`증량 보류(${holds.map((x) => `${holdLabel(x.reason)} ${x.count}`).join(', ')})`);
  return out.join(', ');
}

/** 처음→최근과 최고. 값이 하나뿐이면 추이가 없다고 적는다 */
function trendText(points: { date: number; value: number }[], fmt: (v: number) => string, diff: boolean): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length === 1) return `${fmt(first.value)}(${fmtShortDate(first.date)}), 1회뿐이라 추이 없음`;
  const best = points.reduce((a, b) => (b.value > a.value ? b : a));
  return (
    `${fmt(first.value)}(${fmtShortDate(first.date)})→${fmt(last.value)}(${fmtShortDate(last.date)})` +
    `${diff ? ` ${delta(first.value, last.value)}` : ''}, 최고 ${fmt(best.value)}(${fmtShortDate(best.date)})`
  );
}

/** 운동 하나의 추이. 맨몸 운동과 시간 기준 운동은 통계 화면처럼 최다 횟수나 최장 시간을 쓴다 */
function progressLine(sessions: Session[], exerciseId: string, mode: ExerciseMode, unit: Unit): string {
  if (mode.bodyweight || mode.timed) {
    const label = mode.timed ? '한 세트 최장 시간' : '한 세트 최다 횟수';
    const points = bestPerSession(sessions, exerciseId, (s) => (mode.timed ? s.holdSec : s.reps));
    const text = points.length > 0 ? trendText(points, (v) => (mode.timed ? fmtDuration(v) : `${v}회`), false) : '기록 없음';
    const loads = bestPerSession(sessions, exerciseId, (s) => s.weight);
    const load = loads.length > 0 ? `, ${mode.bodyweight ? '추가 무게' : '무게'} 최고 ${fmtNum(Math.max(...loads.map((p) => p.value)), 2)}${unit}` : '';
    return `${label} ${text}${load}`;
  }
  const history = exerciseHistory(sessions, exerciseId);
  const known = history.filter((p) => p.e1rm != null);
  if (known.length === 0) return 'e1RM 없음(무게가 있는 12회 이하 세트가 없음)';
  const trend = trendText(known.map((p) => ({ date: p.date, value: p.e1rm! })), (v) => fmtNum(v), true);
  const top = known[known.length - 1].topSet!;
  return `e1RM ${trend}, 최근 최고 세트 ${setLine(top, unit, mode)}${isE1rmDeclining(history) ? ', 최근 3회 연속 하락' : ''}`;
}

const setLine = (s: SetEntry, unit: Unit, mode: ExerciseMode) => `${setSummary(s, unit, mode)} @${s.rpe ?? '-'}`;

/** 최근 weeks주(이번 주 포함)의 기록 */
export function digestSessions(sessions: Session[], weeks: number, now: number): Session[] {
  const { from } = periodRange('week', now, weeks - 1);
  const { to } = periodRange('week', now);
  return sessions.filter((x) => x.startedAt >= from && x.startedAt < to);
}

function weeklyLines(src: DigestSource, sessions: Session[], weeks: { from: number; to: number }[]): string[] {
  const { exerciseById } = src;
  const byWeek = weeks.map((w) => groupStats(sessions, exerciseById, w.from, w.to));
  const groups = GROUP_ORDER.filter((g) => g !== 'other' || byWeek.some((w) => w.other));
  const trained = groups.filter((g) => byWeek.some((w) => w[g]?.effectiveSets));
  const rest = groups.filter((g) => !trained.includes(g));
  const noRpe = sessions
    .flatMap((x) => x.exercises.flatMap((e) => e.sets))
    .filter((s) => isWorkSet(s) && s.rpe == null && !isEffectiveSet(s)).length;
  const out = [
    '',
    `[주별 유효 세트] ${weeks.length > 1 ? `${fmtShortDate(weeks[0].from)} 주부터 이번 주까지 차례로. ` : ''}이번 주는 아직 진행 중`,
    `- 운동 횟수: ${weeks.map((w) => sessions.filter((x) => x.startedAt >= w.from && x.startedAt < w.to).length).join(', ')}`,
    ...trained.map((g) => `- ${GROUP_LABEL[g]}: ${byWeek.map((w) => w[g]?.effectiveSets ?? 0).join(', ')}`),
  ];
  if (rest.length > 0) out.push(`- 유효 세트가 없는 부위: ${rest.map((g) => GROUP_LABEL[g]).join(', ')}`);
  // 이번 주는 덜 찼으므로 평균에서 뺀다
  const finished = weeks.length - 1;
  if (finished > 0) {
    const stats = muscleStats(sessions, exerciseById, weeks[0].from, weeks[finished].from);
    const muscles = MUSCLE_ORDER.filter((m) => m !== 'other' && stats[m]?.effectiveSets);
    if (muscles.length > 0) {
      out.push(
        `- 자세한 부위의 주 평균(이번 주 제외 ${finished}주): ${muscles.map((m) => `${MUSCLE_LABEL[m]} ${fmtNum(stats[m]!.effectiveSets / finished)}`).join(', ')}`,
      );
    }
  }
  if (noRpe > 0) out.push(`- RPE를 적지 않은 ${noRpe}세트는 유효 세트인지 알 수 없어 세지 않음`);
  return out;
}

function bodyWeightLine(settings: Settings, from: number, now: number): string {
  // bodyLog는 최신순이다
  const log = (settings.bodyLog ?? []).filter((x) => x.weight != null && x.date >= dateKeyOf(from) && x.date <= dateKeyOf(now));
  if (log.length === 0) return '- 체중: 이 기간에 기록 없음';
  const last = log[0];
  const first = log[log.length - 1];
  const at = (x: typeof last) => `${fmtNum(x.weight)}${settings.unit}(${fmtDateKey(x.date)})`;
  if (log.length === 1) return `- 체중: ${at(last)}, 1회뿐이라 추이 없음`;
  return `- 체중: ${at(first)}→${at(last)} ${delta(first.weight!, last.weight!)}`;
}

/** 최근 것부터 몇 개만 적은 목록 */
function remarkLines(title: string, items: string[]): string[] {
  if (items.length === 0) return ['', `[${title}] 기록 없음`];
  const cut = items.length > MAX_REMARKS ? ` ${items.length}개 중 최근 ${MAX_REMARKS}개` : '';
  return ['', `[${title}]${cut}`, ...items.slice(0, MAX_REMARKS).map((x) => `- ${x}`)];
}

/** 최근 몇 주(이번 주 포함)의 요약 */
export function periodDigest(src: DigestSource, weeks: number, now: number, options: DigestOptions = DEFAULT_DIGEST_OPTIONS): string {
  const { settings, exerciseById, exerciseName } = src;
  const u = settings.unit;
  const sessions = digestSessions(src.sessions, weeks, now).sort((a, b) => b.startedAt - a.startedAt);
  const { from } = periodRange('week', now, weeks - 1);
  const { to } = periodRange('week', now);
  const summary = periodSummary(sessions, from, to);
  const exercises = [...summary.exercises].sort((a, b) => b.sets - a.sets || b.sessions - a.sessions);
  const modes = new Map(exercises.map((x) => [x.exerciseId, modeOf(exerciseById(x.exerciseId))]));
  const shown = exercises.slice(0, MAX_DIGEST_EXERCISES);

  const out = [
    ...promptLines('period', options.question),
    ...glossaryLines(u, shown.some((x) => modes.get(x.exerciseId)!.bodyweight), options),
    '',
    `[기간] 최근 ${weeks}주(이번 주 포함), ${fmtDay(from)}~${fmtDay(now)}`,
  ];
  if (sessions.length === 0) return [...out, '- 이 기간에 저장된 운동 기록이 없음', bodyWeightLine(settings, from, now)].join('\n');

  // 기록을 시작하기 전의 주를 0세트로 적으면 쉰 것처럼 보이므로 첫 기록이 있는 주부터 센다
  const oldest = weekStart(Math.min(...src.sessions.map((x) => x.startedAt)));
  const ranges = Array.from({ length: weeks }, (_, i) => periodRange('week', now, weeks - 1 - i)).filter((w) => w.from >= oldest);
  const duration = average(sessions.map((x) => sessionDurationSec(x)));
  const timedIds = new Set([...modes].filter(([, m]) => m.timed).map(([id]) => id));
  const setsOf = (id?: string) =>
    sessions.flatMap((x) => x.exercises.filter((e) => id == null || e.exerciseId === id).flatMap((e) => e.sets));
  const timedSets = new Set([...timedIds].flatMap((id) => setsOf(id)));
  const isTimed = (s: SetEntry) => timedSets.has(s);

  if (ranges.length < weeks) out.push(`- 앱의 첫 기록이 ${fmtDay(Math.min(...src.sessions.map((x) => x.startedAt)))}이라 그 전 자료는 없음`);
  if (sessions.length < 4) out.push(`- 기록이 ${sessions.length}회뿐이라 추이를 판단하기에 적음`);
  out.push(
    `- 운동 ${sessions.length}회, ${duration ? `평균 ${Math.round(duration.avg / 60)}분` : '운동 시간 기록 없음'}${duration && duration.count < sessions.length ? `(${duration.count}회 기록)` : ''}, 본운동 ${summary.sets}세트, 볼륨 ${fmtInt(summary.volume)}${u}`,
    `- 전체 목표 비교: ${targetText(setsOf(), isTimed)}`,
    bodyWeightLine(settings, from, now),
    ...conditionLines(sessions),
    '',
    `[운동별] 세트가 많은 순서${exercises.length > shown.length ? `로 ${shown.length}개만` : ''}`,
  );
  shown.forEach((x, i) => {
    const mode = modes.get(x.exerciseId)!;
    const volume = x.volume > 0 ? `, 볼륨 ${fmtInt(x.volume)}${u}` : '';
    out.push(
      `${i + 1}. ${exerciseName(x.exerciseId)}: ${x.sessions}회 운동, ${x.sets}세트${volume}`,
      `- ${progressLine(sessions, x.exerciseId, mode, u)}`,
      `- ${targetText(setsOf(x.exerciseId), isTimed)}`,
    );
  });
  const cut = exercises.slice(shown.length);
  if (cut.length > 0) out.push(`그 밖에 ${cut.length}개 운동(${cut.reduce((n, x) => n + x.sets, 0)}세트)은 줄임. 위의 합계와 아래 부위별 세트에는 들어 있음.`);
  out.push(...weeklyLines(src, sessions, ranges));

  // 메모와 통증은 사용자가 켰을 때만 넣는다
  const remarks = (pick: (s: SetEntry) => string, whole: boolean) =>
    sessions.flatMap((x) => {
      const day = fmtShortDate(x.startedAt);
      return [
        ...(whole && x.post?.note ? [`${day} 전체: ${clip(x.post.note, MAX_REMARK_LENGTH)}`] : []),
        ...x.exercises.flatMap((e) => [
          ...(whole && e.note ? [`${day} ${exerciseName(e.exerciseId)}: ${clip(e.note, MAX_REMARK_LENGTH)}`] : []),
          ...e.sets
            .filter((s) => s.done && pick(s))
            .map((s) => `${day} ${exerciseName(e.exerciseId)} ${setLine(s, u, modeOf(exerciseById(e.exerciseId)))}: ${clip(pick(s), MAX_REMARK_LENGTH)}`),
        ]),
      ];
    });
  if (options.includeNotes) out.push(...remarkLines('메모', remarks((s) => s.note, true)));
  if (options.includePain) out.push(...remarkLines('통증', remarks((s) => s.pain, false)));
  return out.join('\n');
}

/** 기록 하나의 세트를 모두 적고, 운동마다 바로 앞에 한 기록을 붙인 요약 */
export function sessionDigest(src: DigestSource, session: Session, options: DigestOptions = DEFAULT_DIGEST_OPTIONS): string {
  const { settings, exerciseById, exerciseName } = src;
  const u = settings.unit;
  const before = src.sessions.filter((x) => x.id !== session.id && x.startedAt < session.startedAt);
  const prs = new Set(newE1rmPRs(session, before).filter((p) => p.previous != null).map((p) => p.exerciseId));
  const duration = sessionDurationSec(session);
  const exercises = session.exercises.filter((x) => x.sets.some((s) => s.done));

  const out = [
    ...promptLines('session', options.question),
    ...glossaryLines(u, exercises.some((x) => modeOf(exerciseById(x.exerciseId)).bodyweight), options),
    '',
    `[운동] ${fmtDay(session.startedAt)}`,
    `- ${duration != null ? `${Math.round(duration / 60)}분` : '운동 시간 기록 없음'}, 본운동 ${sessionSetCount(session)}세트, 볼륨 ${fmtInt(sessionVolume(session))}${u}`,
    ...conditionLines([session]),
  ];
  if (options.includeNotes) out.push(`- 메모: ${session.post?.note ? clip(session.post.note) : '없음'}`);
  if (exercises.length === 0) out.push('', '완료한 세트가 없음');

  for (const entry of exercises) {
    const mode = modeOf(exerciseById(entry.exerciseId));
    const tags = entryTags(entry);
    const best = mode.bodyweight ? null : bestSet(entry);
    const sum = entrySummary(entry);
    out.push('', `[${exerciseName(entry.exerciseId)}]${tags ? ` ${tags}` : ''}`);
    const group = groupRuns(exercises).find((run) => run.includes(entry))!;
    if (group.length > 1) out.push(`- 묶음: ${group.map((x) => exerciseName(x.exerciseId)).join(' + ')} (한 세트씩 번갈아 하고 한 바퀴마다 휴식)`);
    if (sum.sets > 0) {
      const parts = [`본운동 ${sum.sets}세트`];
      if (sum.volume > 0) parts.push(`볼륨 ${fmtInt(sum.volume)}${u}`);
      if (best) parts.push(`e1RM ${fmtNum(best.e1rm)}${prs.has(entry.exerciseId) ? '(그때까지 최고)' : ''}`);
      out.push(`- ${parts.join(', ')}`);
    }
    if (options.includeNotes && entry.note) out.push(`- 메모: ${clip(entry.note)}`);
    entry.sets
      .filter((s) => s.done)
      .forEach((s, i) => {
        // 뺀 항목은 문구를 만들기 전에 비워 새어 나가지 않게 한다
        const safe = { ...s, note: options.includeNotes ? clip(s.note ?? '') : '', pain: options.includePain ? clip(s.pain ?? '') : '' };
        const reason = holdReason(s);
        const details = [...setDetails(safe, u, mode), ...(reason ? [`증량 보류(${holdLabel(reason)})`] : [])];
        out.push(`${i + 1}) ${SET_TYPE_LABEL[s.type]} ${setLine(s, u, mode)}${details.length > 0 ? ` · ${details.join(' · ')}` : ''}`);
      });
    const prev = lastEntry(before, entry.exerciseId);
    if (!prev) {
      out.push('- 지난번: 이전 기록 없음');
      continue;
    }
    const prevBest = mode.bodyweight ? null : bestSet(prev.entry);
    out.push(
      `- 지난번 ${fmtDay(prev.date)}: ${prev.entry.sets.filter(isWorkSet).map((s) => setLine(s, u, mode)).join(', ')}` +
        `${prevBest ? `, e1RM ${fmtNum(prevBest.e1rm)}` : ''}`,
    );
  }
  return out.join('\n');
}
