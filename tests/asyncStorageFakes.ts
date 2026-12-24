import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * 테스트용 AsyncStorage 두 가지. 둘 다 저장소를 바꾸는 가장 작은 단계마다 실패시키거나 앱을 끌 수 있다.
 *
 * - web: 패키지의 웹 구현을 그대로 쓰고 localStorage만 메모리로 흉내 낸다. 값 하나가 한 단계다.
 * - ios: node_modules의 ios/RNCAsyncStorage.mm(2.2.0)을 옮긴 것이다. 옮긴 동작:
 *   - 1024자까지는 목록(manifest)에 값을 넣고, 넘으면 파일에 적고 목록에는 null을 둔다(_writeEntry).
 *   - 파일로 두던 값이 짧아지면 파일을 먼저 지운다(_writeEntry).
 *   - 목록이 바뀐 호출만 끝에 목록 파일을 쓴다. 쓰다 실패해도 메모리의 목록은 되돌리지 않는다(multiSet, multiRemove).
 *   - 파일 쓰기에 실패해도 캐시에는 새 값이 들어간다(_writeEntry).
 *   - 읽기에 실패하거나 파일이 없으면 메모리의 목록에서 키를 뺀다(_getValueForKey).
 *   - 여러 개 중 하나가 실패해도 나머지는 하고, 오류는 끝에 모아서 낸다.
 *   옮기지 않은 것: 캐시가 비워지는 일, 저장 폴더 만들기와 옮기기, 목록 파일이 깨진 경우, delegate.
 */
export type Step = { kind: 'value' | 'unlink' | 'manifest'; key: string };

export interface Fake {
  name: string;
  /** 앱을 다시 켰을 때 읽을 수 있는 값들 */
  disk: {
    get(key: string): string | undefined;
    set(key: string, value: string): void;
    has(key: string): boolean;
    keys(): string[];
    /** 저장소 전체를 떠 두고 되돌린다 */
    save(): unknown;
    restore(saved: unknown): void;
    clear(): void;
  };
  relaunch(): void;
  install(): void;
}

export const fault = {
  /** 이 단계를 어떻게 할지. kill이면 이 단계부터 아무것도 저장되지 않는다 */
  step: (_s: Step): 'ok' | 'fail' | 'kill' => 'ok',
  read: (_key: string): boolean => false,
};
export let dead = false;
export let steps: Step[] = [];

export function heal() {
  fault.step = () => 'ok';
  fault.read = () => false;
  dead = false;
  steps = [];
}

/** 실패하면 false */
function step(s: Step): boolean {
  if (dead) return false;
  const r = fault.step(s);
  if (r === 'kill') dead = true;
  if (r === 'ok') steps.push(s);
  return r === 'ok';
}

const methods = ['getItem', 'setItem', 'removeItem', 'multiGet', 'multiSet', 'multiRemove', 'getAllKeys'] as const;
const webMethods = Object.fromEntries(methods.map((m) => [m, AsyncStorage[m]]));

function webFake(): Fake {
  let map = new Map<string, string>();
  const read = (key: string) => {
    if (dead || fault.read(key)) throw new Error('읽기 실패');
  };
  const localStorage = {
    get length() {
      read('*');
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => {
      read(k);
      return map.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (!step({ kind: 'value', key: k })) throw new Error('쓰기 실패');
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      if (!step({ kind: 'value', key: k })) throw new Error('쓰기 실패');
      map.delete(k);
    },
  };
  return {
    name: 'web',
    disk: {
      get: (k) => map.get(k),
      set: (k, v) => void map.set(k, v),
      has: (k) => map.has(k),
      keys: () => [...map.keys()],
      save: () => new Map(map),
      restore: (saved) => void (map = new Map(saved as Map<string, string>)),
      clear: () => map.clear(),
    },
    relaunch: () => {},
    install() {
      (globalThis as any).window = { localStorage };
      Object.assign(AsyncStorage, webMethods);
    },
  };
}

type Manifest = Record<string, string | null>;

function iosFake(): Fake {
  /** 저장소에 있는 것 */
  let manifestFile = '{}';
  let files = new Map<string, string>();
  /** 앱의 메모리에 있는 것 */
  let manifest: Manifest | null = null;
  let cache = new Map<string, string>();

  const setup = (): Manifest => {
    if (dead) throw new Error('앱이 꺼졌다');
    return (manifest ??= JSON.parse(manifestFile) as Manifest);
  };
  const writeManifest = (errors: Error[]) => {
    if (step({ kind: 'manifest', key: '*' })) manifestFile = JSON.stringify(manifest);
    else errors.push(new Error('Failed to write manifest file.'));
  };
  // 파일을 지우다 난 오류는 원본도 무시한다(error:nil)
  const unlink = (key: string) => {
    if (step({ kind: 'unlink', key })) files.delete(key);
    cache.delete(key);
  };
  const getValue = (m: Manifest, key: string, errors: Error[]): string | null => {
    if (m[key] !== null) return m[key] ?? null;
    let value = cache.get(key);
    if (value === undefined && files.has(key)) {
      if (fault.read(key)) errors.push(new Error('Failed to read storage file.'));
      else value = files.get(key);
    }
    if (value === undefined) delete m[key];
    else cache.set(key, value);
    return value ?? null;
  };
  const read = (keys: readonly string[]): [string, string | null][] => {
    const m = setup();
    const errors: Error[] = [];
    const out = keys.map((k): [string, string | null] => [k, getValue(m, k, errors)]);
    if (errors.length) throw errors[0];
    return out;
  };

  const ios = {
    multiGet: async (keys: readonly string[]) => read(keys),
    getItem: async (key: string) => read([key])[0][1] || null,
    getAllKeys: async () => {
      if (fault.read('*')) throw new Error('목록을 읽지 못했다');
      return Object.keys(setup());
    },
    multiSet: async (pairs: [string, string][]) => {
      if (!pairs.length) throw new Error('[AsyncStorage] Expected array of key-value pairs');
      const m = setup();
      const errors: Error[] = [];
      let changed = false;
      for (const [key, value] of pairs) {
        if (value.length <= 1024) {
          if (m[key] === null) unlink(key);
          changed = true;
          m[key] = value;
          continue;
        }
        const ok = step({ kind: 'value', key });
        if (ok) files.set(key, value);
        cache.set(key, value);
        if (!ok) errors.push(new Error('Failed to write value.'));
        else if (m[key] !== null) {
          changed = true;
          m[key] = null;
        }
      }
      if (changed) writeManifest(errors);
      // 네이티브 쪽은 오류의 배열로 거절한다
      if (errors.length) throw errors;
    },
    multiRemove: async (keys: readonly string[]) => {
      const m = setup();
      const errors: Error[] = [];
      let changed = false;
      for (const key of keys) {
        if (m[key] === null) unlink(key);
        if (key in m) {
          changed = true;
          delete m[key];
        }
      }
      if (changed) writeManifest(errors);
      if (errors.length) throw errors;
    },
  };
  const relaunch = () => {
    manifest = null;
    cache = new Map();
  };
  const stored = () => JSON.parse(manifestFile) as Manifest;
  const get = (k: string) => stored()[k] ?? (stored()[k] === null ? files.get(k) : undefined);

  return {
    name: 'ios',
    disk: {
      get,
      set(k, v) {
        const m = stored();
        files.delete(k);
        m[k] = v.length <= 1024 ? v : null;
        if (v.length > 1024) files.set(k, v);
        manifestFile = JSON.stringify(m);
      },
      has: (k) => get(k) !== undefined,
      keys: () => Object.keys(stored()).filter((k) => get(k) !== undefined),
      save: () => ({ manifestFile, files: new Map(files) }),
      restore(saved) {
        const s = saved as { manifestFile: string; files: Map<string, string> };
        manifestFile = s.manifestFile;
        files = new Map(s.files);
      },
      clear() {
        manifestFile = '{}';
        files.clear();
      },
    },
    relaunch,
    install() {
      Object.assign(AsyncStorage, ios, {
        setItem: (k: string, v: string) => ios.multiSet([[k, v]]),
        removeItem: (k: string) => ios.multiRemove([k]),
      });
    },
  };
}

export const fakes = [webFake(), iosFake()];
