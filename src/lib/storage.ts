import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BackupFile, Exercise, Program, Session, Settings } from '../types';
import { normalizeExercise } from './muscles';
import { readPrograms } from './program';

// 세션은 하나씩 별도 키로 저장한다. 안드로이드는 키 하나의 값이 약 2MB를 넘으면 읽지 못한다.
const K_SETTINGS = 'settings';
const K_CUSTOM = 'customExercises';
const K_INDEX = 'sessionIndex';
const K_ACTIVE = 'activeSession';
const K_PROGRAMS = 'programs';
const SESSION = 'session:';
const sessionKey = (id: string) => SESSION + id;

/** 백업을 가져올 때 새 값을 먼저 써 두는 자리. 뒤에 원래 키가 붙는다 */
const STAGED = 'restore:';
/** 새 값을 다 써 두었다는 표시. 이 키가 있으면 옮기다 만 것이므로 불러올 때 이어서 끝낸다 */
const K_RESTORE = 'restoreCommit';
/** 읽지 못한 값을 새 값으로 바꾸기 전에 원본을 남기는 자리 */
const CORRUPT = 'corrupt:';
/** 아이폰에서 앞의 쓰기가 정말 저장됐는지 확인할 때 쓰는 작은 값(아래 mutate) */
const K_SYNC = 'manifestSync';
/** 지난번에 앱을 켰을 때 읽기가 거절된 기록의 키들 */
const K_REJECTED = 'rejectedReads';

export const DEFAULT_SETTINGS: Settings = { unit: 'kg', restTargetSec: 180 };

/** 기록 말고 읽지 못한 것 */
export type DamagedPart = 'settings' | 'customExercises' | 'programs' | 'active';

export interface Loaded {
  settings: Settings;
  customExercises: Exercise[];
  sessions: Session[];
  active: Session | null;
  programs: Program[];
  /** 읽지 못한 기록의 수. 색인과 저장된 값은 그대로 남아 있다 */
  unreadable: number;
  /** 읽지 못해 기본값으로 시작한 것 */
  damaged: DamagedPart[];
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const isSession = (v: unknown): v is Session =>
  isObject(v) && typeof v.id === 'string' && typeof v.startedAt === 'number' && Array.isArray(v.exercises);

const isExercise = (v: unknown): v is Exercise => isObject(v) && typeof v.id === 'string';

/** JSON을 읽을 수 없으면 undefined */
function parse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** 저장된 값이 그 키에 맞는 모양인지 */
function isReadable(key: string, value: unknown): boolean {
  if (key.startsWith(SESSION)) return isSession(value) && sessionKey(value.id) === key;
  if (key === K_SETTINGS) return isObject(value);
  if (key === K_CUSTOM) return Array.isArray(value) && value.every(isExercise);
  if (key === K_INDEX) return Array.isArray(value) && value.every((id) => typeof id === 'string');
  if (key === K_ACTIVE) return value === null || isSession(value);
  return Array.isArray(value);
}

/**
 * 저장할 글자. 1024자가 안 되면 빈칸을 덧붙인다(JSON.parse는 끝의 빈칸을 무시한다).
 * 아이폰의 AsyncStorage는 1024자까지는 목록 파일(manifest)에, 넘으면 따로 파일에 적는다. 긴 값을 짧은 값으로 바꾸면
 * 예전 파일을 지운 뒤에 목록을 쓰므로, 그 사이에 실패하면 예전 값도 새 값도 남지 않는다. 모두 파일로 두면 그런 일이 없다.
 */
const encode = (value: unknown) => JSON.stringify(value).padEnd(1025);

function chunks<T>(list: T[], size = 50): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * 저장소. 앱은 아래의 storage 하나만 쓰고, 테스트는 앱을 다시 켠 상황을 만들려고 새로 만든다.
 *
 * - 불러오기에 성공하기 전에는 아무것도 쓰지 않는다. 빈 상태가 기록을 덮지 않게 하려는 것이다.
 * - 읽기와 쓰기는 한 줄로 서서 차례로 한다. 쓰기는 자리(slot)마다 마지막 것만 남기고,
 *   실패한 쓰기는 버리지 않고 두었다가 다음 쓰기나 retry 때 다시 한다.
 *
 * 아이폰의 AsyncStorage(RNCAsyncStorage.mm)는 키 목록을 메모리와 파일에 따로 들고 있어서 두 가지를 조심한다.
 * - 목록 파일을 쓰다 실패해도 메모리의 목록에는 이미 들어가서, 같은 쓰기를 다시 하면 목록을 쓰지 않고 성공했다고 한다.
 *   그래서 저장소를 바꾸는 일은 모두 mutate를 거친다.
 * - 값을 읽다 실패하면 메모리의 목록에서 그 키를 뺀다. 그 뒤에 목록을 쓰면 파일이 멀쩡해도 다시는 찾을 수 없고, JS에서
 *   키를 되돌릴 방법도 없다. 그래서 읽기가 거절되면 아무것도 쓰지 않고 앱을 다시 켜게 한다.
 */
export function createStorage() {
  const kv = AsyncStorage;
  let open = false;
  let tail: Promise<unknown> = Promise.resolve();
  /** 저장소에 적힌 색인. 읽지 못한 기록의 id도 들어 있다 */
  let index: string[] = [];
  /** 색인을 쓰다 실패했다. 실패했다고 해도 적혔을 수 있어서 다음 쓰기 때 다시 쓴다 */
  let indexUnsure = false;
  /** 읽지 못한 값이 든 키와 그 원본. 여기에 쓰기 전에 원본을 따로 남긴다 */
  const damaged = new Map<string, string>();
  /**
   * 이번 실행에서 읽기가 거절된 키. 아이폰의 AsyncStorage는 파일을 읽다 실패하면 다음부터 오류 없이
   * null을 돌려주므로, 다시 시도할 때 "값이 없다"로 잘못 알지 않도록 기억해 둔다.
   */
  const rejected = new Set<string>();
  /** 앞서 켰을 때도 읽기가 거절된 기록. 다시 켜도 읽지 못하는 것이므로 빼고 시작한다 */
  let rejectedBefore: Set<string> | null = null;
  /** 실패한 쓰기가 있어서 저장소의 목록 파일이 메모리의 목록과 다를 수 있다 */
  let unproven = false;
  /** 저장소에 적혀 있을 수 있는 진행 중인 운동의 id */
  let activeOnDisk: string | null = null;
  const pending = new Map<string, () => Promise<void>>();
  let failing = false;
  let onFailing: (failing: boolean) => void = () => {};

  /** 앞의 일이 끝난 뒤에 한다 */
  function inLine<T>(fn: () => Promise<T>): Promise<T> {
    const p = tail.then(fn);
    tail = p.catch(() => {});
    return p;
  }

  async function read(key: string): Promise<string | null> {
    let raw: string | null;
    try {
      raw = await kv.getItem(key);
    } catch (e) {
      rejected.add(key);
      throw e;
    }
    if (raw != null) rejected.delete(key);
    else if (rejected.has(key)) throw new Error(`읽지 못한 값: ${key}`);
    return raw;
  }

  // ---- 쓰기

  /** 작은 값은 쓸 때마다 목록 파일을 새로 쓰게 하므로, 이것이 성공하면 앞의 쓰기도 모두 저장된 것이다 */
  async function sync(): Promise<void> {
    if (!unproven) return;
    await kv.setItem(K_SYNC, '1');
    unproven = false;
  }

  /** 저장소를 바꾸는 일은 모두 이것을 거친다. 끝나면 정말 저장된 것이다 */
  async function mutate(change: () => Promise<void>): Promise<void> {
    try {
      await change();
      await sync();
    } catch (e) {
      unproven = true;
      throw e;
    }
  }

  const setRaw = (key: string, raw: string) => mutate(() => kv.setItem(key, raw));
  const setMany = (pairs: [string, string][]) => mutate(() => kv.multiSet(pairs));
  const remove = (keys: string[]) => (keys.length ? mutate(() => kv.multiRemove(keys)) : Promise.resolve());

  /** 읽지 못한 값의 원본을 다른 키에 남긴다. 먼저 남긴 다른 원본은 덮지 않는다 */
  async function keepRaw(key: string, raw: string): Promise<void> {
    for (let n = 1; ; n++) {
      const side = CORRUPT + key + (n > 1 ? `:${n}` : '');
      const kept = await read(side);
      // 앞서 쓰다 실패한 것이 메모리에만 있을 수 있다
      if (kept === raw) return mutate(async () => {});
      if (kept == null) return setRaw(side, raw);
    }
  }

  async function beforeReplace(key: string): Promise<void> {
    const raw = damaged.get(key);
    if (raw == null) return;
    await keepRaw(key, raw);
    damaged.delete(key);
  }

  async function put(key: string, value: unknown): Promise<void> {
    await beforeReplace(key);
    await setRaw(key, encode(value));
  }

  async function writeIndex(next: string[]): Promise<void> {
    indexUnsure = true;
    await put(K_INDEX, next);
    index = next;
    indexUnsure = false;
  }

  /** 다음에 할 쓰기. 기록을 먼저 쓴다 */
  function nextWrite(tried: Set<unknown>): [string, () => Promise<void>] | undefined {
    const waiting = [...pending].filter(
      ([slot, job]) =>
        !tried.has(job) &&
        // 끝낸 운동이 기록으로 저장되기 전에는 그 운동이 적힌 "진행 중인 운동" 자리를 비우거나 덮지 않는다
        !(slot === K_ACTIVE && activeOnDisk && pending.has(sessionKey(activeOnDisk))),
    );
    return waiting.find(([slot]) => slot.startsWith(SESSION)) ?? waiting[0];
  }

  async function flush(): Promise<void> {
    if (!open) return;
    const tried = new Set<unknown>();
    for (let next = nextWrite(tried); next; next = nextWrite(tried)) {
      const [slot, job] = next;
      tried.add(job);
      try {
        await job();
        // 쓰는 사이에 더 새로운 값이 들어왔으면 그것을 이어서 쓴다
        if (pending.get(slot) === job) pending.delete(slot);
      } catch (e) {
        console.error('저장 실패', e);
      }
    }
    if (failing !== pending.size > 0) {
      failing = pending.size > 0;
      onFailing(failing);
    }
  }

  /** 돌려주는 약속은 쓰기를 시도한 뒤에 끝나고, 실패해도 거절되지 않는다(실패는 onFailing으로 알린다) */
  function write(slot: string, job: () => Promise<void>): Promise<void> {
    // 불러오지 못한 상태에서는 쓰지 않는다
    if (!open) return Promise.resolve();
    pending.delete(slot);
    pending.set(slot, job);
    return inLine(flush);
  }

  const saveActive = (session: Session | null) =>
    write(K_ACTIVE, async () => {
      if (session) {
        // 실패했다고 해도 적혔을 수 있으므로 쓰기 전에 바꿔 둔다
        activeOnDisk = session.id;
        await put(K_ACTIVE, session);
      } else {
        await beforeReplace(K_ACTIVE);
        await remove([K_ACTIVE]);
        activeOnDisk = null;
      }
    });

  // ---- 불러오기

  async function readPart<T>(key: string, fallback: T): Promise<T> {
    const raw = await read(key);
    if (raw == null) return fallback;
    const value = parse(raw);
    if (isReadable(key, value)) return value as T;
    damaged.set(key, raw);
    return fallback;
  }

  /** 기록의 원본 값들. 읽기가 거절된 것은 null이고 rejected에 들어간다 */
  async function readSessions(indexed: string[], orphans: string[], keys: Set<string>): Promise<Map<string, string | null>> {
    const out = new Map<string, string | null>();
    const readEach = async (ids: string[]) => {
      for (const id of ids) out.set(id, await read(sessionKey(id)).catch(() => null));
    };
    try {
      const pairs = indexed.length ? await kv.multiGet(indexed.map(sessionKey)) : [];
      for (const [key, raw] of pairs) {
        out.set(key.slice(SESSION.length), raw);
        if (raw != null) rejected.delete(key);
      }
    } catch {
      // 어느 것이 거절됐는지 알 수 없다. 목록에 있는데 값이 나오지 않는 것을 거절된 것으로 본다
      for (const id of indexed) if (keys.has(sessionKey(id))) rejected.add(sessionKey(id));
      await readEach(indexed);
    }
    await readEach(orphans);
    return out;
  }

  /**
   * 읽기가 거절된 기록이 있으면 처음에는 불러오기를 실패로 하고, 앱을 다시 켜도 거절될 때만 그 기록을 빼고 시작한다.
   * 거절된 키는 K_REJECTED에 적어 둔다. 이 키는 거절이 생기기 전에 만들어 둔 긴 값이라 고쳐 써도 목록 파일을 새로 쓰지 않는다.
   */
  async function checkRejected(ids: string[], raws: Map<string, string | null>, canNote: boolean): Promise<void> {
    const now = ids.map(sessionKey).filter((k) => rejected.has(k));
    const before = rejectedBefore ?? new Set<string>();
    if (canNote && (now.length !== before.size || now.some((k) => !before.has(k)))) {
      // mutate를 거치면 목록 파일을 쓸 수 있으므로 바로 쓴다. 적지 못하면 다음에도 한 번 더 기회를 줄 뿐이다
      await kv.setItem(K_REJECTED, encode(now)).catch(() => {});
    }
    // 여러 기록을 하나도 읽지 못했으면 기록이 손상된 것이 아니라 저장소를 읽을 수 없는 것이다
    const none = ids.length > 1 && [...raws.values()].every((raw) => raw == null);
    if (now.some((k) => !before.has(k)) || (now.length && none)) throw new Error('읽지 못한 기록이 있습니다');
  }

  async function load(): Promise<Loaded> {
    // 거절된 값을 아직 읽을 수 없으면 아무것도 쓰지 않고 멈춘다. 아이폰에서는 앱을 다시 켜야 읽을 수 있다
    for (const key of [...rejected]) if (!rejectedBefore?.has(key)) await read(key);
    // 끊긴 가져오기에서 실패한 쓰기가 있으면 저장소의 상태부터 확실히 한다
    await sync();

    let keys = new Set(await kv.getAllKeys());
    if (keys.has(K_RESTORE)) {
      await applyRestore(keys);
      keys = new Set(await kv.getAllKeys());
    }
    // 다 써 두지 못하고 끊긴 가져오기의 흔적. 지우지 못해도 기록에는 영향이 없다
    await remove([...keys].filter((k) => k.startsWith(STAGED))).catch(() => {});

    // 값을 읽기 전에 만들어 둔다(checkRejected)
    let canNote = keys.has(K_REJECTED);
    if (!canNote && !rejected.size) {
      canNote = await setRaw(K_REJECTED, encode([])).then(
        () => true,
        () => false,
      );
    }
    if (!rejectedBefore) {
      const list = parse((await kv.getItem(K_REJECTED).catch(() => null)) ?? '[]');
      rejectedBefore = new Set(Array.isArray(list) ? list : []);
    }

    damaged.clear();
    const settings = await readPart<Partial<Settings>>(K_SETTINGS, {});
    const customExercises = await readPart<Exercise[]>(K_CUSTOM, []);
    const savedIndex = await readPart<string[]>(K_INDEX, []);
    const active = await readPart<Session | null>(K_ACTIVE, null);
    const programs = await readPart<unknown>(K_PROGRAMS, []);
    // 프로그램을 루틴이라 부르던 때의 키. 쓰지는 않으므로 손상돼도 따로 남길 것이 없다
    const legacy = parse((await read('routines')) ?? '[]');

    // 색인에서 빠진 기록도 키를 훑어 되찾는다
    const indexed = [...new Set(savedIndex)];
    const orphans = [...keys].filter((k) => k.startsWith(SESSION)).map((k) => k.slice(SESSION.length)).filter((id) => !indexed.includes(id));
    const raws = await readSessions(indexed, orphans, keys);
    await checkRejected([...indexed, ...orphans], raws, canNote);
    const ids: string[] = [];
    const sessions: Session[] = [];
    for (const [id, raw] of raws) {
      const key = sessionKey(id);
      // 색인에도 없고 값도 없이 키만 남은 것은 지우다 끊긴 기록이다(아이폰은 값을 먼저 지우고 목록을 쓴다)
      if (raw == null && !rejected.has(key) && orphans.includes(id) && !damaged.has(K_INDEX)) continue;
      ids.push(id);
      const value = raw == null ? undefined : parse(raw);
      if (isReadable(key, value)) sessions.push(value as Session);
      else if (raw != null) damaged.set(key, raw);
    }

    index = ids;
    indexUnsure = false;
    activeOnDisk = active?.id ?? null;
    open = true;
    if (ids.length !== savedIndex.length || damaged.has(K_INDEX)) write(K_INDEX, () => writeIndex(index));
    // 운동을 기록으로 옮긴 뒤 진행 중인 운동을 비우기 전에 앱이 꺼졌으면 같은 운동이 둘 다에 있다
    const finished = !!active && sessions.some((s) => s.id === active.id);
    if (finished) saveActive(null);

    const parts: [string, DamagedPart][] = [
      [K_SETTINGS, 'settings'],
      [K_CUSTOM, 'customExercises'],
      [K_PROGRAMS, 'programs'],
      [K_ACTIVE, 'active'],
    ];
    return {
      settings: { ...DEFAULT_SETTINGS, ...settings },
      customExercises: customExercises.map(normalizeExercise),
      sessions,
      active: finished ? null : active,
      programs: readPrograms(programs, legacy),
      unreadable: ids.length - sessions.length,
      damaged: parts.filter(([key]) => damaged.has(key)).map(([, part]) => part),
    };
  }

  // ---- 백업 가져오기
  // 1. 새 값을 모두 restore: 자리에 쓴다. 여기서 끊기면 예전 기록 그대로다.
  // 2. restoreCommit을 쓴다. 이 쓰기 하나로 새 기록으로 넘어간다.
  // 3. 예전 기록을 지우고 새 값을 제자리로 옮긴다. 끊기면 다음에 불러올 때 이어서 끝낸다.

  async function stageRestore(data: BackupFile): Promise<void> {
    const sessions = new Map(data.sessions.map((s) => [s.id, s]));
    const ids = [...sessions.keys()];
    const values: [string, unknown][] = [
      ...ids.map((id): [string, unknown] => [sessionKey(id), sessions.get(id)]),
      [K_SETTINGS, data.settings],
      [K_CUSTOM, data.customExercises],
      [K_PROGRAMS, data.programs ?? []],
      [K_INDEX, ids],
    ];
    for (const part of chunks(values)) {
      await setMany(part.map(([key, value]): [string, string] => [STAGED + key, encode(value)]));
    }
    // 읽지 못한 기록은 지우기 전에 원본을 따로 남겨야 하므로 함께 적어 둔다
    const broken = [...damaged.keys(), ...rejected].filter((k) => k.startsWith(SESSION));
    // 써 두는 사이에 기록이 바뀌었으면 가져오지 않는다
    if (pending.size) throw new Error('저장하지 못한 내용이 있습니다');
    try {
      await setRaw(K_RESTORE, encode({ ids, broken }));
    } catch (e) {
      // 실패했다고 해도 적혔을 수 있다. 확실히 지우지 못하면 어느 쪽인지 모르므로 쓰기를 막고 다시 불러오게 한다
      open = false;
      await remove([K_RESTORE]);
      open = true;
      throw e;
    }
  }

  /** 몇 번을 다시 해도 결과가 같다 */
  async function applyRestore(keys: Set<string>): Promise<void> {
    const raw = await read(K_RESTORE);
    // 키만 있고 값이 없으면 다 옮기고 이 표시를 지우다 끊긴 것이다
    if (raw == null) return;
    const plan = JSON.parse(raw) as { ids: string[]; broken: string[] };
    const moving = [...plan.ids.map(sessionKey), K_SETTINGS, K_CUSTOM, K_PROGRAMS, K_INDEX];

    const stuck = new Set<string>();
    for (const key of [...plan.broken, K_SETTINGS, K_CUSTOM, K_PROGRAMS, K_INDEX]) {
      let old: string | null;
      try {
        old = damaged.get(key) ?? (await read(key));
      } catch {
        // 원본을 읽을 수 없으면 옮겨 둘 수도 없으니 지우지 않는다
        stuck.add(key);
        rejected.delete(key);
        continue;
      }
      if (old != null && !isReadable(key, parse(old))) await keepRaw(key, old);
    }

    const keep = new Set(moving);
    await remove([...keys].filter((k) => k.startsWith(SESSION) && !keep.has(k) && !stuck.has(k)));
    for (const part of chunks(moving.map((k) => STAGED + k))) {
      // 없는 것은 끊기기 전에 이미 옮긴 것이다
      const staged = (
        await kv.multiGet(part).catch((e) => {
          // 다시 시도할 때 거절된 것을 이미 옮긴 것으로 잘못 알지 않게 한다
          for (const k of part) if (keys.has(k)) rejected.add(k);
          throw e;
        })
      ).filter((p): p is [string, string] => p[1] != null);
      if (!staged.length) continue;
      await setMany(staged.map(([k, value]): [string, string] => [k.slice(STAGED.length), value]));
      await remove(staged.map(([k]) => k));
    }
    await remove([K_RESTORE]);
  }

  return {
    loadAll: () =>
      inLine(async () => {
        open = false;
        return load();
      }),

    /** 저장된 기록을 백업 파일 내용으로 전부 교체하고 다시 불러온다. 끊겨도 전부 예전 것이거나 전부 새것이다 */
    restore: (data: BackupFile): Promise<Loaded> =>
      inLine(async () => {
        if (!open) throw new Error('기록을 불러온 뒤에 가져올 수 있습니다.');
        // 저장하지 못한 것(방금 끝낸 운동일 수 있다)을 백업으로 덮으면 말없이 사라진다
        await flush();
        if (pending.size) throw new Error('아직 저장하지 못한 내용이 있어 가져올 수 없습니다. 저장된 뒤에 다시 해 주세요.');
        try {
          await stageRestore(data);
        } catch (e) {
          console.error('백업 저장 실패', e);
          if (!open) throw new Error('백업을 가져오다 멈췄습니다. 다시 시도해 주세요.');
          const staged = (await kv.getAllKeys().catch(() => [])).filter((k) => k.startsWith(STAGED));
          await remove(staged).catch(() => {});
          throw new Error('백업을 저장하지 못했습니다. 지금 기록은 그대로입니다.');
        }
        // 여기부터는 새 기록이다. 옮기는 데 실패하면 쓰기를 막은 채로 두고 다시 불러올 때 이어서 한다
        open = false;
        try {
          return await load();
        } catch (e) {
          console.error('백업 적용 실패', e);
          open = false;
          throw new Error('백업을 옮기다 멈췄습니다. 다시 시도하면 이어서 끝냅니다.');
        }
      }),

    /** 불러오기에 성공해서 쓸 수 있는 상태인지 */
    isOpen: () => open,

    /** 저장하지 못한 것이 생기거나 모두 저장되면 부른다. 값이 바뀔 때만 부른다 */
    watchFailing(fn: (failing: boolean) => void): () => void {
      onFailing = fn;
      fn(failing);
      return () => {
        onFailing = () => {};
      };
    },

    /** 저장하지 못한 것을 다시 쓴다 */
    retry: () => inLine(flush),

    saveSettings: (s: Settings) => write(K_SETTINGS, () => put(K_SETTINGS, s)),
    saveCustomExercises: (list: Exercise[]) => write(K_CUSTOM, () => put(K_CUSTOM, list)),
    savePrograms: (list: Program[]) => write(K_PROGRAMS, () => put(K_PROGRAMS, list)),
    saveActive,

    saveSession: (session: Session) =>
      write(sessionKey(session.id), async () => {
        await put(sessionKey(session.id), session);
        if (indexUnsure || !index.includes(session.id)) await writeIndex([...new Set([session.id, ...index])]);
      }),

    /** 색인에서 먼저 뺀다. 사이에 앱이 꺼지면 그 기록 하나가 되살아날 뿐이다 */
    removeSession: (id: string) =>
      write(sessionKey(id), async () => {
        if (indexUnsure || index.includes(id)) await writeIndex(index.filter((x) => x !== id));
        await remove([sessionKey(id)]);
      }),
  };
}

export const storage = createStorage();
