import { lastEntry } from './calc';
import { newId } from './format';
import { exerciseRecords, matchPrevSets } from './matchSets';
import { nextWeight, stepFor } from './plan';
import { groupRuns, regroup } from './superset';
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
 * 프로그램의 세트마다 오늘 넣을 무게. records는 그 운동의 지난 기록들이다(exerciseRecords).
 * 그 세트를 가장 최근에 한 기록(matchPrevSets)에서 잇고, 목표 횟수나 목표 RPE가 그때와 다르면 환산한다(nextWeight).
 * 그런 기록이 없으면 프로그램에 적힌 무게다. 다른 유형의 세트에서 짐작하면 백오프가 본 세트 무게로 나올 수 있어서 하지 않는다.
 * 워밍업 세트는 올리지 않고 지난번 무게를 그대로 쓴다.
 */
export function carriedWeights(sets: ProgramSet[], records: SetEntry[][], step: number, bodyweight = false): (number | null)[] {
  return matchPrevSets(records, sets, step, bodyweight).map((prev, i) => {
    const rs = sets[i];
    if (rs.type === 'warmup') return prev?.weight ?? rs.weight;
    return nextWeight(prev, step, { reps: rs.reps, rpe: rs.targetRpe }, bodyweight)?.weight ?? rs.weight;
  });
}

/** 프로그램 하나를 오늘의 계획으로 바꾼다. sessions는 저장된 기록 전체, isBodyweight는 맨몸 운동인지 */
export function planFromProgram(
  program: Program,
  sessions: Session[],
  settings: Settings,
  isBodyweight: (exerciseId: string) => boolean,
): ExerciseEntry[] {
  return regroup(program.items.filter((item) => item.sets.length > 0)).map((item) => {
      const prev = lastEntry(sessions, item.exerciseId)?.entry;
      const step = stepFor(item, settings);
      const bodyweight = isBodyweight(item.exerciseId);
      const weights = carriedWeights(item.sets, exerciseRecords(sessions, item.exerciseId), step, bodyweight);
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
      if (item.groupId != null) entry.groupId = item.groupId;
      return entry;
    });
}

/** 프로그램 여러 개를 합쳐 오늘의 계획으로 만든다. 같은 운동이 겹치면 먼저 나온 것만 넣고, 그래서 하나만 남은 묶음은 푼다 */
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
  return regroup(out);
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
  if (entry.groupId != null) item.groupId = entry.groupId;
  return item;
}

/** 운동 목록(지난 기록이나 프로그램 편집 화면의 것)을 프로그램으로 만든다. 세트가 없는 운동은 뺀다 */
export function programFromEntries(id: string, name: string, entries: ExerciseEntry[]): Program {
  return { id, name: name.trim(), items: regroup(entries.filter((x) => x.sets.length > 0)).map(programItem) };
}

/** 프로그램 편집 화면이 쓰는 모양. 지난 기록을 보지 않고 프로그램에 적힌 값 그대로 옮긴다 */
export function programDraft(program: Program): ExerciseEntry[] {
  return regroup(program.items).map((item) => {
    const entry: ExerciseEntry = {
      id: newId(),
      exerciseId: item.exerciseId,
      variation: item.variation,
      equipment: { ...NO_EQUIPMENT },
      note: '',
      sets: item.sets.map((rs) => ({ ...entrySet(rs, rs.weight), done: true })),
    };
    if (item.weightStep != null) entry.weightStep = item.weightStep;
    if (item.groupId != null) entry.groupId = item.groupId;
    return entry;
  });
}

const sameShape = (a: ProgramSet[], b: ProgramSet[]) =>
  a.length === b.length &&
  a.every(
    (s, i) =>
      s.type === b[i].type && s.reps === b[i].reps && s.targetRpe === b[i].targetRpe && (s.holdSec ?? null) === (b[i].holdSec ?? null),
  );

/** 묶음마다 든 운동 id들. include가 고른 운동만 남기고, 하나만 남은 묶음은 뺀다 */
function groupsAmong<T extends { exerciseId: string; groupId?: string }>(list: T[], include: (x: T) => boolean): string[][] {
  return groupRuns(list)
    .filter((run) => run.length > 1)
    .map((run) => run.filter(include).map((x) => x.exerciseId))
    .filter((ids) => ids.length > 1);
}

/**
 * 프로그램으로 시작한 운동이 그 프로그램과 달라진 점. 달라지지 않았으면 null.
 * session은 완료하지 않은 세트를 버리기 전의 진행 중인 운동이다.
 * - 운동 중에 지운 운동만 "빠짐"으로 본다. 완료하지 않고 남긴 운동은 그날 건너뛴 것이라 그대로 둔다.
 * - 운동 중에 직접 더한 운동은 바로 위 운동의 프로그램(없으면 첫 프로그램)에 속한 것으로 본다.
 * - 세트 수, 세트 유형, 목표 횟수(시간 기준 운동은 목표 시간), 목표 RPE가 달라졌는지만 본다. 무게 차이는 보지 않는다.
 * - 묶음은 이 프로그램에 속한 운동끼리만 본다. 다른 프로그램의 운동과 묶은 것은 그날만의 일이다.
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

  const loaded = (exerciseId: string) => session.exercises.find((x) => x.programId === program.id && x.exerciseId === exerciseId);
  // 지운 운동과 불러오지 않은 운동은 빼고 견준다. 그 때문에 줄어든 묶음은 묶음을 바꾼 것이 아니다
  const oldGroups = groupsAmong(program.items, (x) => !!loaded(x.exerciseId));
  const newGroups = groupsAmong(session.exercises, (x) => x.programId === program.id || added.includes(x));
  const has = (groups: string[][], ids: string[]) => groups.some((g) => g.join() === ids.join());
  const linked = newGroups.filter((ids) => !has(oldGroups, ids));
  const unlinked = oldGroups.filter((ids) => !has(newGroups, ids));
  const regrouped = linked.length + unlinked.length > 0;
  /** 묶음을 바꿨으면 오늘의 묶음을 따르게 한다 */
  const follow = (item: ProgramItem, entry: ExerciseEntry): ProgramItem => {
    if (!regrouped) return item;
    const { groupId: _old, ...rest } = item;
    return entry.groupId != null ? { ...rest, groupId: entry.groupId } : rest;
  };

  /** 새로 묶은 묶음의 id */
  const linkedIds = new Set(linked.map(([first]) => session.exercises.find((x) => x.exerciseId === first)?.groupId));
  /** 오늘 불러오지 않은 운동도 원래 묶여 있던 짝이 새 묶음에 들었으면 함께 넣는다 */
  const joinPartner = (item: ProgramItem): ProgramItem => {
    const partners = groupRuns(program.items).find((run) => run.includes(item)) ?? [];
    const id = partners.map((x) => loaded(x.exerciseId)?.groupId).find((g) => g != null && linkedIds.has(g));
    return id != null ? { ...item, groupId: id } : item;
  };

  const notes: string[] = [];
  const items: ProgramItem[] = [];
  for (const item of program.items) {
    const entry = loaded(item.exerciseId);
    if (!entry) {
      // 다른 프로그램과 겹쳐서 빠진 운동은 그대로 둔다
      if (present.has(item.exerciseId)) items.push(joinPartner(item));
      else notes.push(`${exerciseName(item.exerciseId)} 빠짐`);
      continue;
    }
    const sets = entry.sets.map(programSet);
    if (sets.length === 0 || sameShape(item.sets, sets)) {
      items.push(follow(item, entry));
      continue;
    }
    items.push({ ...follow(item, entry), sets });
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
  const names = (ids: string[]) => ids.map(exerciseName).join(' + ');
  for (const ids of linked) notes.push(`${names(ids)} 묶음`);
  // 다른 운동과 새로 묶이면서 바뀐 것은 위에 적었다
  for (const ids of unlinked) if (!linked.some((g) => g.some((id) => ids.includes(id)))) notes.push(`${names(ids)} 묶음 풀림`);
  // 새로 묶은 운동 사이에 오늘 불러오지 않은 운동이 있으면 묶음의 첫 운동 뒤로 모은다. 묶음은 이웃해야 하기 때문이다
  const gathered = items.flatMap((x, i) => {
    if (x.groupId == null || !linkedIds.has(x.groupId)) return [x];
    const members = items.filter((y) => y.groupId === x.groupId);
    return items.indexOf(members[0]) === i ? members : [];
  });
  return notes.length ? { program: { ...program, items: regroup(gathered) }, notes } : null;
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
