import { SET_TYPES } from '../data/exercises';
import type { BackupFile, Exercise, ExerciseEntry, Program, ProgramItem, ProgramSet, Session, SetEntry, SetType, Settings } from '../types';
import { normalizeExercise } from './muscles';
import { readPrograms } from './program';

/**
 * 백업 파일의 글자를 읽어 지금 형식으로 맞추는 순수 함수 모음. React Native를 import하지 않는다.
 *
 * 기록은 말없이 버리지 않는다. 예전 파일에 없던 항목은 기본값으로 채우고,
 * 있는데 모양이 틀린 항목은 어디가 틀렸는지 적은 오류를 던져 파일 전체를 거절한다.
 */

/** 이 앱이 읽고 쓰는 백업 형식의 번호 */
export const BACKUP_VERSION = 1;

type Raw = Record<string, unknown>;

/**
 * 예전 형식을 바로 다음 형식으로 옮기는 함수. 키는 옮기기 전의 번호다.
 * 형식을 2로 올릴 때는 BACKUP_VERSION과 BackupFile의 version을 2로 바꾸고 여기에 `1: (d) => ({ ...d, ... })`를 더한다.
 */
const MIGRATIONS: Record<number, (d: Raw) => Raw> = {};

function migrate(d: Raw): Raw {
  // 번호가 없는 파일은 첫 형식으로 본다
  const version = d.version ?? 1;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return bad('형식 번호');
  if (version > BACKUP_VERSION) {
    throw new Error('더 새로운 버전의 앱에서 내보낸 백업 파일입니다. 앱을 업데이트한 뒤 다시 가져오세요.');
  }
  let out = d;
  for (let v = version; v < BACKUP_VERSION; v++) out = MIGRATIONS[v](out);
  return out;
}

function bad(where: string): never {
  throw new Error(`백업 파일의 내용이 올바르지 않아 가져오지 않았습니다. (${where})`);
}

const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);

function object(v: unknown, where: string): Raw {
  return isObject(v) ? v : bad(where);
}

function list(v: unknown, where: string): unknown[] {
  return Array.isArray(v) ? v : bad(where);
}

/** 비어 있으면 안 되는 글자(id, 이름) */
function key(v: unknown, where: string): string {
  return typeof v === 'string' && v !== '' ? v : bad(where);
}

function text(v: unknown, where: string): string {
  if (v == null) return '';
  return typeof v === 'string' ? v : bad(where);
}

function flag(v: unknown, where: string): boolean {
  if (v == null) return false;
  return typeof v === 'boolean' ? v : bad(where);
}

function num(v: unknown, where: string): number | null {
  if (v == null) return null;
  return typeof v === 'number' && Number.isFinite(v) ? v : bad(where);
}

function time(v: unknown, where: string): number | null {
  const n = num(v, where);
  return n == null || !Number.isNaN(new Date(n).getTime()) ? n : bad(where);
}

function setType(v: unknown, where: string): SetType {
  return SET_TYPES.includes(v as SetType) ? (v as SetType) : bad(where);
}

/** 없을 수 있는 숫자 항목. 있을 때만 확인하고, 없으면 없는 채로 둔다 */
function checkNums(o: Raw, names: string[], where: string) {
  for (const k of names) num(o[k], `${where}의 ${k}`);
}

function readSet(raw: unknown, where: string): SetEntry {
  const o = object(raw, where);
  if (typeof o.done !== 'boolean') bad(`${where}의 완료 표시`);
  checkNums(o, ['holdSec', 'plannedWeight', 'plannedReps', 'plannedRpe', 'plannedHoldSec'], where);
  return {
    ...o,
    id: key(o.id, `${where}의 id`),
    type: setType(o.type, `${where}의 유형`),
    weight: num(o.weight, `${where}의 무게`),
    reps: num(o.reps, `${where}의 횟수`),
    rpe: num(o.rpe, `${where}의 RPE`),
    done: o.done as boolean,
    completedAt: time(o.completedAt, `${where}의 완료 시각`),
    restSec: num(o.restSec, `${where}의 휴식`),
    tempo: text(o.tempo, `${where}의 템포`),
    failed: flag(o.failed, `${where}의 실패`),
    pain: text(o.pain, `${where}의 통증`),
    note: text(o.note, `${where}의 메모`),
  };
}

function readEntry(raw: unknown, where: string): ExerciseEntry {
  const o = object(raw, where);
  const gear = object(o.equipment ?? {}, `${where}의 장비`);
  if (o.programId != null) key(o.programId, `${where}의 프로그램`);
  if (o.groupId != null) key(o.groupId, `${where}의 묶음`);
  checkNums(o, ['weightStep'], where);
  return {
    ...o,
    id: key(o.id, `${where}의 id`),
    exerciseId: key(o.exerciseId, `${where}의 운동 id`),
    variation: text(o.variation, `${where}의 변형`),
    equipment: {
      belt: flag(gear.belt, `${where}의 장비`),
      sleeves: flag(gear.sleeves, `${where}의 장비`),
      straps: flag(gear.straps, `${where}의 장비`),
      wraps: flag(gear.wraps, `${where}의 장비`),
    },
    note: text(o.note, `${where}의 메모`),
    sets: list(o.sets, `${where}의 세트`).map((s, i) => readSet(s, `${where}, 세트 ${i + 1}`)),
  };
}

function readSession(raw: unknown, where: string): Session {
  const o = object(raw, where);
  const pre = object(o.pre ?? {}, `${where}의 운동 전 입력`);
  const post = o.post == null ? null : object(o.post, `${where}의 운동 후 입력`);
  checkNums(pre, ['bodyWeight'], where);
  checkNums(o, ['restStoppedAt', 'pausedAt', 'pausedMs'], where);
  if (o.programIds != null) list(o.programIds, `${where}의 프로그램`).forEach((id) => key(id, `${where}의 프로그램`));
  return {
    ...o,
    id: key(o.id, `${where}의 id`),
    startedAt: time(o.startedAt, `${where}의 시작 시각`) ?? bad(`${where}의 시작 시각`),
    endedAt: time(o.endedAt, `${where}의 끝난 시각`),
    pre: {
      ...pre,
      sleepHours: num(pre.sleepHours, `${where}의 수면`),
      fatigue: num(pre.fatigue, `${where}의 피로도`),
      soreness: num(pre.soreness, `${where}의 근육통`),
      stress: num(pre.stress, `${where}의 스트레스`),
    },
    post: post && {
      ...post,
      sessionRpe: num(post.sessionRpe, `${where}의 세션 RPE`),
      note: text(post.note, `${where}의 세션 메모`),
    },
    exercises: list(o.exercises, `${where}의 운동`).map((x, i) => readEntry(x, `${where}, 운동 ${i + 1}`)),
  };
}

/** 저장할 때 기록마다 id로 된 키를 쓰므로, id가 겹치면 하나가 다른 하나를 덮는다 */
function readSessions(raw: unknown[]): Session[] {
  const sessions = raw.map((s, i) => readSession(s, `운동 기록 ${i + 1}`));
  const seen = new Set<string>();
  for (const [i, s] of sessions.entries()) {
    if (seen.has(s.id)) bad(`운동 기록 ${i + 1}의 id가 다른 기록과 겹침`);
    seen.add(s.id);
  }
  return sessions;
}

function readSettings(raw: unknown, defaults: Settings): Settings {
  // null은 적지 않은 것으로 보고 기본값을 쓴다
  const o = Object.fromEntries(Object.entries(object(raw ?? {}, '설정')).filter(([, v]) => v != null));
  if (o.unit !== undefined && o.unit !== 'kg' && o.unit !== 'lb') bad('설정의 무게 단위');
  if (o.theme !== undefined && !['system', 'dark', 'light'].includes(o.theme as string)) bad('설정의 테마');
  checkNums(o, ['restTargetSec', 'weightStep', 'barWeight', 'height', 'bodyWeight'], '설정');
  flag(o.onboarded, '설정의 첫 실행');
  time(o.deloadDismissedAt, '설정의 가벼운 주 알림');
  const rest = object(o.restByExercise ?? {}, '설정의 운동별 휴식 시간');
  checkNums(rest, Object.keys(rest), '설정의 운동별 휴식 시간');
  for (const v of Object.values(object(o.musclesByExercise ?? {}, '설정의 운동별 부위'))) list(v, '설정의 운동별 부위');
  for (const v of Object.values(object(o.modeByExercise ?? {}, '설정의 기록 방식'))) object(v, '설정의 기록 방식');
  if (o.plates !== undefined) {
    for (const v of list(o.plates, '설정의 원판')) if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) bad('설정의 원판');
  }
  for (const v of Object.values(object(o.barByExercise ?? {}, '설정의 운동별 바'))) {
    if (v !== 'default' && v !== 'none' && (typeof v !== 'number' || !Number.isFinite(v))) bad('설정의 운동별 바');
  }
  if (o.bodyLog !== undefined) {
    o.bodyLog = list(o.bodyLog, '몸 기록').map((v, i) => {
      const where = `몸 기록 ${i + 1}`;
      const rec = object(v, where);
      if (typeof rec.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(rec.date)) bad(`${where}의 날짜`);
      return { ...rec, weight: num(rec.weight, `${where}의 체중`), muscle: num(rec.muscle, `${where}의 골격근량`) };
    });
  }
  return { ...defaults, ...o };
}

function readExercise(raw: unknown, where: string): Exercise {
  const o = object(raw, where);
  key(o.id, `${where}의 id`);
  key(o.name, `${where}의 이름`);
  return normalizeExercise(o as unknown as Exercise);
}

function readProgramSet(raw: unknown, where: string): ProgramSet {
  const o = object(raw, where);
  checkNums(o, ['holdSec'], where);
  return {
    ...o,
    type: setType(o.type, `${where}의 유형`),
    reps: num(o.reps, `${where}의 횟수`),
    weight: num(o.weight, `${where}의 무게`),
    targetRpe: num(o.targetRpe, `${where}의 목표 RPE`),
  };
}

function readProgramItem(raw: unknown, where: string): ProgramItem {
  const o = object(raw, where);
  checkNums(o, ['weightStep'], where);
  if (o.groupId != null) key(o.groupId, `${where}의 묶음`);
  return {
    ...o,
    exerciseId: key(o.exerciseId, `${where}의 운동 id`),
    variation: text(o.variation, `${where}의 변형`),
    sets: list(o.sets, `${where}의 세트`).map((s, i) => readProgramSet(s, `${where}, 세트 ${i + 1}`)),
  };
}

function readProgram(p: Program): Program {
  return { ...p, items: p.items.map((x, i) => readProgramItem(x, `프로그램 ${p.name}, 운동 ${i + 1}`)) };
}

/** 백업 파일의 글자를 읽는다. 읽을 수 없으면 사용자에게 보여 줄 문구를 담은 오류를 던진다. defaults는 파일에 없는 설정에 쓴다 */
export function parseBackup(json: string, defaults: Settings): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('JSON 파일이 아닙니다.');
  }
  if (!isObject(data) || data.app !== 'one-rm-ai') throw new Error('이 앱에서 내보낸 백업 파일이 아닙니다.');
  const d = migrate(data);
  const now = Date.now();
  const exportedAt = time(d.exportedAt, '내보낸 시각');
  const { lastBackupAt: _old, ...settings } = readSettings(d.settings, defaults);
  return {
    app: 'one-rm-ai',
    version: BACKUP_VERSION,
    exportedAt: exportedAt ?? now,
    // 가져온 기록은 이 파일에 들어 있으므로 파일을 내보낸 날을 마지막으로 내보낸 날로 친다.
    // 다른 기기의 시계가 빨랐더라도 알림이 오래 막히지 않게 지금을 넘기지 않는다
    settings: exportedAt == null ? settings : { ...settings, lastBackupAt: Math.min(exportedAt, now) },
    customExercises: list(d.customExercises ?? [], '추가한 운동').map((x, i) => readExercise(x, `추가한 운동 ${i + 1}`)),
    sessions: readSessions(list(d.sessions, '운동 기록')),
    // 예전 백업에는 없다
    programs: readPrograms(d.programs, d.routines).map(readProgram),
  };
}
