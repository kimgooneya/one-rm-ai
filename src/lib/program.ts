import { lastEntry } from './calc';
import { newId } from './format';
import { matchPrevSets, nextWeight, stepFor } from './plan';
import type { ExerciseEntry, Program, ProgramItem, ProgramSet, Session, SetEntry, SetType, Settings } from '../types';

/**
 * 프로그램(운동 묶음)을 다루는 순수 함수 모음. React Native를 import하지 않는다.
 * 프로그램이 정하는 것은 운동, 세트 수, 세트 유형, 목표 횟수, 목표 RPE다.
 * 무게는 그 운동의 마지막 기록에서 이어받고, 기록이 없을 때만 프로그램에 적어 둔 무게를 쓴다.
 */

const NO_EQUIPMENT = { belt: false, sleeves: false, straps: false, wraps: false };

/** 프로그램의 세트를 아직 하지 않은 계획 세트로 바꾼다 */
export function entrySet(rs: ProgramSet, weight: number | null): SetEntry {
  return {
    ...(rs.holdSec != null ? { holdSec: rs.holdSec, plannedHoldSec: rs.holdSec } : {}),
    id: newId(),
    type: rs.type,
    weight,
    reps: rs.reps,
    plannedWeight: weight,
    plannedReps: rs.reps,
    plannedRpe: rs.targetRpe,
    rpe: null,
    done: false,
    completedAt: null,
    restSec: null,
    tempo: '',
    failed: false,
    pain: '',
    note: '',
  };
}

/**
 * 프로그램의 세트마다 오늘 넣을 무게. prev는 그 운동의 지난 기록이다.
 * 짝이 되는 지난 세트(matchPrevSets)를 보고, 그런 세트가 없으면(세트 수가 늘었거나 지난번에 건너뛰었으면) 지난번 마지막 본운동 세트를 본다.
 * 목표 횟수나 목표 RPE가 지난번과 다르면 무게를 환산한다(nextWeight). 지난번과 세트 수가 다른데 환산할 수도 없으면
 * 다른 목표로 든 무게를 그대로 쓰지 않고 프로그램에 적힌 무게로 돌아간다.
 * 워밍업 세트는 올리지 않고 지난번 무게를 그대로 쓴다. 건너뛰어 지난번 무게를 모르면 프로그램에 적힌 무게다.
 */
export function carriedWeights(sets: ProgramSet[], prev: SetEntry[] | undefined, step: number, bodyweight = false): (number | null)[] {
  const done = (prev ?? []).filter((s) => s.done);
  const work = done.filter((s) => s.type !== 'warmup');
  const sameCount = work.length === sets.filter((s) => s.type !== 'warmup').length;
  const matches = matchPrevSets(done, sets);
  return sets.map((rs, i) => {
    if (rs.type === 'warmup') return matches[i]?.weight ?? rs.weight;
    const base = matches[i] ?? work[work.length - 1];
    const next = nextWeight(base, step, { reps: rs.reps, rpe: rs.targetRpe }, bodyweight);
    if (!base || !next) return rs.weight;
    const otherTarget =
      rs.reps !== (base.plannedReps ?? base.reps) || (rs.holdSec ?? null) !== (base.plannedHoldSec ?? base.holdSec ?? null);
    return otherTarget && !next.converted && !sameCount ? rs.weight : next.weight;
  });
}

/** 프로그램 하나를 오늘의 계획으로 바꾼다. sessions는 저장된 기록 전체, isBodyweight는 맨몸 운동인지 */
export function planFromProgram(
  program: Program,
  sessions: Session[],
  settings: Settings,
  isBodyweight: (exerciseId: string) => boolean,
): ExerciseEntry[] {
  return program.items
    .filter((item) => item.sets.length > 0)
    .map((item) => {
      const prev = lastEntry(sessions, item.exerciseId)?.entry;
      const step = stepFor(item, settings);
      const bodyweight = isBodyweight(item.exerciseId);
      const weights = carriedWeights(item.sets, prev?.sets, step, bodyweight);
      const entry: ExerciseEntry = {
        id: newId(),
        exerciseId: item.exerciseId,
        variation: item.variation,
        equipment: { ...(prev?.equipment ?? NO_EQUIPMENT) },
        note: '',
        sets: item.sets.map((rs, i) => entrySet(rs, weights[i])),
        programId: program.id,
      };
      if (item.weightStep != null) entry.weightStep = item.weightStep;
      return entry;
    });
}

/** 프로그램 여러 개를 합쳐 오늘의 계획으로 만든다. 같은 운동이 겹치면 먼저 나온 것만 넣는다 */
export function planFromPrograms(
  programs: Program[],
  sessions: Session[],
  settings: Settings,
  isBodyweight: (exerciseId: string) => boolean,
): ExerciseEntry[] {
  const seen = new Set<string>();
  const out: ExerciseEntry[] = [];
  for (const program of programs) {
    for (const entry of planFromProgram(program, sessions, settings, isBodyweight)) {
      if (seen.has(entry.exerciseId)) continue;
      seen.add(entry.exerciseId);
      out.push(entry);
    }
  }
  return out;
}

/** 기록이나 편집 중인 세트를 프로그램의 세트로 바꾼다. 횟수는 수행값이 아니라 계획값을 따른다 */
function programSet(s: SetEntry): ProgramSet {
  const holdSec = s.plannedHoldSec ?? s.holdSec;
  return {
    type: s.type,
    reps: s.plannedReps ?? s.reps,
    weight: s.weight,
    targetRpe: s.plannedRpe ?? null,
    ...(holdSec != null ? { holdSec } : {}),
  };
}

function programItem(entry: ExerciseEntry): ProgramItem {
  const item: ProgramItem = { exerciseId: entry.exerciseId, variation: entry.variation, sets: entry.sets.map(programSet) };
  if (entry.weightStep != null) item.weightStep = entry.weightStep;
  return item;
}

/** 운동 목록(지난 기록이나 프로그램 편집 화면의 것)을 프로그램으로 만든다. 세트가 없는 운동은 뺀다 */
export function programFromEntries(id: string, name: string, entries: ExerciseEntry[]): Program {
  return { id, name: name.trim(), items: entries.filter((x) => x.sets.length > 0).map(programItem) };
}

/** 프로그램 편집 화면이 쓰는 모양. 지난 기록을 보지 않고 프로그램에 적힌 값 그대로 옮긴다 */
export function programDraft(program: Program): ExerciseEntry[] {
  return program.items.map((item) => {
    const entry: ExerciseEntry = {
      id: newId(),
      exerciseId: item.exerciseId,
      variation: item.variation,
      equipment: { ...NO_EQUIPMENT },
      note: '',
      sets: item.sets.map((rs) => ({ ...entrySet(rs, rs.weight), done: true })),
    };
    if (item.weightStep != null) entry.weightStep = item.weightStep;
    return entry;
  });
}

const sameShape = (a: ProgramSet[], b: ProgramSet[]) =>
  a.length === b.length &&
  a.every(
    (s, i) =>
      s.type === b[i].type && s.reps === b[i].reps && s.targetRpe === b[i].targetRpe && (s.holdSec ?? null) === (b[i].holdSec ?? null),
  );

/**
 * 프로그램으로 시작한 운동이 그 프로그램과 달라진 점. 달라지지 않았으면 null.
 * session은 완료하지 않은 세트를 버리기 전의 진행 중인 운동이다.
 * - 운동 중에 지운 운동만 "빠짐"으로 본다. 완료하지 않고 남긴 운동은 그날 건너뛴 것이라 그대로 둔다.
 * - 운동 중에 직접 더한 운동은 바로 위 운동의 프로그램(없으면 첫 프로그램)에 속한 것으로 본다.
 * - 세트 수, 세트 유형, 목표 횟수(시간 기준 운동은 목표 시간), 목표 RPE가 달라졌는지만 본다. 무게 차이는 보지 않는다.
 */
export function programChanges(
  program: Program,
  session: Session,
  exerciseName: (id: string) => string,
): { program: Program; notes: string[] } | null {
  const present = new Set(session.exercises.map((x) => x.exerciseId));
  // 직접 더한 운동이 속할 프로그램
  const firstProgram = session.exercises.find((x) => x.programId)?.programId;
  let owner = firstProgram;
  const added: ExerciseEntry[] = [];
  for (const x of session.exercises) {
    if (x.programId) owner = x.programId;
    else if (owner === program.id && x.sets.length > 0) added.push(x);
  }

  const notes: string[] = [];
  const items: ProgramItem[] = [];
  for (const item of program.items) {
    const entry = session.exercises.find((x) => x.programId === program.id && x.exerciseId === item.exerciseId);
    if (!entry) {
      // 다른 프로그램과 겹쳐서 빠진 운동은 그대로 둔다
      if (present.has(item.exerciseId)) items.push(item);
      else notes.push(`${exerciseName(item.exerciseId)} 빠짐`);
      continue;
    }
    const sets = entry.sets.map(programSet);
    if (sets.length === 0 || sameShape(item.sets, sets)) {
      items.push(item);
      continue;
    }
    items.push({ ...item, sets });
    const name = exerciseName(item.exerciseId);
    // 워밍업이 없는 프로그램에 워밍업을 넣은 것은 세트 수가 늘었다고 하지 않고 따로 적는다
    const warmups = item.sets.some((x) => x.type === 'warmup') ? 0 : sets.filter((x) => x.type === 'warmup').length;
    if (warmups > 0) notes.push(`${name} 워밍업 ${warmups}세트 추가`);
    const rest = warmups > 0 ? sets.filter((x) => x.type !== 'warmup') : sets;
    if (rest.length !== item.sets.length) notes.push(`${name} ${item.sets.length}세트 → ${rest.length}세트`);
    else if (!sameShape(item.sets, rest)) notes.push(`${name} 세트 구성 변경`);
  }
  for (const entry of added) {
    if (items.some((x) => x.exerciseId === entry.exerciseId)) continue;
    items.push(programItem(entry));
    notes.push(`${exerciseName(entry.exerciseId)} 추가`);
  }
  return notes.length ? { program: { ...program, items }, notes } : null;
}

/** 진행 중인 운동이 불러온 프로그램 id (중복 없이). 시작할 때 적어 둔 것에 운동에 남아 있는 것을 더한다 */
export function sessionProgramIds(session: Session): string[] {
  const used = session.exercises.map((x) => x.programId).filter((id): id is string => !!id);
  return [...new Set([...(session.programIds ?? []), ...used])];
}

/**
 * 저장소나 백업에서 읽은 값에서 프로그램 모양인 것만 고른다.
 * 프로그램을 '루틴'이라 부르던 때에는 routines에 지금의 프로그램이, programs에는 루틴을 도는 순서(지금은 없다)가 들어 있었다.
 * 그래서 programs에 쓸 것이 없으면 legacy(예전 routines)를 쓴다.
 */
export function readPrograms(raw: unknown, legacy?: unknown): Program[] {
  const pick = (list: unknown) =>
    (Array.isArray(list) ? list : []).filter(
      (p): p is Program => !!p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.items),
    );
  const programs = pick(raw);
  return programs.length ? programs : pick(legacy);
}

/** 프로그램의 세트 수 합 */
export function programSetCount(program: Program): number {
  return program.items.reduce((n, item) => n + item.sets.length, 0);
}

/**
 * 세트를 종류별로 더할 때 넣을 자리. 워밍업 → 본 세트 → 백오프 순서가 유지되게 한다.
 * 워밍업은 앞쪽 워밍업들 바로 뒤, 백오프는 맨 끝, 그 밖의 세트는 끝에 모인 백오프들 바로 앞이다.
 */
export function setInsertIndex(sets: { type: SetType }[], type: SetType): number {
  if (type === 'warmup') {
    const i = sets.findIndex((s) => s.type !== 'warmup');
    return i < 0 ? sets.length : i;
  }
  if (type === 'backoff') return sets.length;
  let i = sets.length;
  while (i > 0 && sets[i - 1].type === 'backoff') i--;
  return i;
}
