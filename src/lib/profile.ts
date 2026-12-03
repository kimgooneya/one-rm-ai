import type { BodyRecord, Session, Settings } from '../types';

/**
 * 프로필(키, 날짜별 체중과 골격근량)과 첫 실행 여부를 다루는 순수 함수. React Native를 import하지 않는다.
 * 체중은 예전에 운동 전마다 적었고(PreCheck.bodyWeight) 지금은 날짜별 몸 기록(Settings.bodyLog)에 둔다.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** 기기 현지 시간의 날짜를 YYYY-MM-DD로 */
export function dateKeyOf(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 따로 적은 년·월·일을 날짜로 바꾼다. 없는 날짜이거나 오늘보다 뒤면 null */
export function dateKeyFromParts(year: number | null, month: number | null, day: number | null, now: number): string | null {
  if (year == null || month == null || day == null) return null;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day || year < 1900) return null;
  const key = dateKeyOf(d.getTime());
  return key > dateKeyOf(now) ? null : key;
}

/** YYYY-MM-DD를 화면에 쓰는 YYYY.MM.DD로 */
export function fmtDateKey(key: string): string {
  return key.replace(/-/g, '.');
}

/**
 * 몸 기록을 더한다. 결과는 최신순이다. 같은 날짜의 기록이 있으면 새로 적은 항목만 바꾸고
 * 비워 둔 항목은 그날 적어 둔 값을 남긴다.
 */
export function upsertBodyRecord(log: BodyRecord[], rec: BodyRecord): BodyRecord[] {
  const old = log.find((x) => x.date === rec.date);
  const merged: BodyRecord = old ? { date: rec.date, weight: rec.weight ?? old.weight, muscle: rec.muscle ?? old.muscle } : rec;
  return [...log.filter((x) => x.date !== rec.date), merged].sort((a, b) => (a.date < b.date ? 1 : -1));
}

/**
 * 적어 둔 기록을 고친다. 고친 내용이 그 날짜의 기록을 통째로 대신하므로 비운 항목은 지워진다.
 * 날짜를 바꿨으면 원래 날짜의 기록은 없어진다.
 */
export function replaceBodyRecord(log: BodyRecord[], originalDate: string, rec: BodyRecord): BodyRecord[] {
  return upsertBodyRecord(
    log.filter((x) => x.date !== originalDate && x.date !== rec.date),
    rec,
  );
}

export type BodyField = 'weight' | 'muscle';

/** 그 항목을 적은 가장 최근 값. log는 최신순이다 */
export function latestBody(log: BodyRecord[] | undefined, field: BodyField): number | null {
  return log?.find((x) => x[field] != null)?.[field] ?? null;
}

/** index번째 기록의 값이 그 항목을 적은 바로 앞 기록보다 얼마나 변했는지. 비교할 기록이 없으면 null */
export function bodyDelta(log: BodyRecord[], index: number, field: BodyField): number | null {
  const cur = log[index]?.[field];
  if (cur == null) return null;
  const prev = log.slice(index + 1).find((x) => x[field] != null)?.[field];
  return prev == null ? null : Math.round((cur - prev) * 100) / 100;
}

/** 변화량을 부호와 함께 적는다. 예: +0.4, −1.2, ±0 */
export function fmtDelta(d: number): string {
  if (d === 0) return '±0';
  return `${d > 0 ? '+' : '−'}${String(Number(Math.abs(d).toFixed(2)))}`;
}

/**
 * 프로필이 생기기 전부터 쓰던 설정을 지금 형식으로 맞춘다. 바꿀 것이 없으면 받은 설정을 그대로 돌려준다.
 * 기록이 이미 있으면 처음 설치한 것이 아니므로 첫 실행 화면을 건너뛴다.
 * 몸 기록이 아직 없으면 운동 전마다 적어 둔 체중을 날짜별 기록으로 옮기고,
 * 잠깐 쓰던 체중 하나짜리 설정(bodyWeight)은 오늘 기록으로 옮긴다. sessions는 최신순이다.
 */
export function withProfile(settings: Settings, sessions: Session[], hasActive: boolean, now: number): Settings {
  let next = settings;
  if (!next.onboarded && (sessions.length > 0 || hasActive)) next = { ...next, onboarded: true };
  if (next.onboarded && next.bodyLog === undefined) {
    let log: BodyRecord[] = [];
    // 오래된 것부터 넣어 같은 날 여러 번 운동했으면 나중 값이 남게 한다
    for (const x of [...sessions].reverse()) {
      if (x.pre.bodyWeight != null) log = upsertBodyRecord(log, { date: dateKeyOf(x.startedAt), weight: x.pre.bodyWeight, muscle: null });
    }
    if (next.bodyWeight != null && latestBody(log, 'weight') !== next.bodyWeight) {
      log = upsertBodyRecord(log, { date: dateKeyOf(now), weight: next.bodyWeight, muscle: null });
    }
    const { bodyWeight: _old, ...rest } = next;
    next = { ...rest, bodyLog: log };
  }
  return next;
}
