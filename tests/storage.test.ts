import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import type { BackupFile, Session } from '../src/types';

// AsyncStorage의 웹 구현이 쓰는 localStorage를 메모리로 흉내 낸다. 쓰기와 읽기를 원하는 때에 실패시킨다
let disk = new Map<string, string>();
/** 앞으로 성공할 쓰기 횟수. 다 쓰면 실패한다 */
let writesLeft = Infinity;
/** true면 쓰기가 한 번 실패한 뒤로 읽기까지 모두 실패한다(앱이 꺼진 것과 같다) */
let crash = false;
let dead = false;
let failRead: (key: string) => boolean = () => false;
let failWrite: (key: string) => boolean = () => false;
let writes: string[] = [];

function beforeWrite(key: string) {
  if (dead || writesLeft <= 0 || failWrite(key)) {
    if (crash) dead = true;
    throw new Error('쓰기 실패');
  }
  writesLeft--;
  writes.push(key);
}

function beforeRead(key: string) {
  if (dead || failRead(key)) throw new Error('읽기 실패');
}

const localStorage = {
  get length() {
    beforeRead('');
    return disk.size;
  },
  key: (i: number) => [...disk.keys()][i] ?? null,
  getItem: (k: string) => {
    beforeRead(k);
    return disk.get(k) ?? null;
  },
  setItem: (k: string, v: string) => {
    beforeWrite(k);
    disk.set(k, String(v));
  },
  removeItem: (k: string) => {
    beforeWrite(k);
    disk.delete(k);
  },
};
(globalThis as any).window = { localStorage };
console.error = () => {};

import { createStorage } from '../src/lib/storage';

const mk = (id: string, note = ''): Session =>
  ({ id, startedAt: id.charCodeAt(0), endedAt: 1, pre: {}, post: { sessionRpe: null, note }, exercises: [] }) as unknown as Session;

const backup = (sessions: Session[], extra: Partial<BackupFile> = {}): BackupFile => ({
  app: 'one-rm-ai',
  version: 1,
  exportedAt: 0,
  settings: { unit: 'lb', restTargetSec: 60, onboarded: true },
  customExercises: [{ id: 'custom-new', name: '새 운동', muscles: [], custom: true }],
  sessions,
  programs: [{ id: 'p-new', name: '새 프로그램', items: [] }],
  ...extra,
});

const ids = (list: Session[]) => list.map((s) => s.id).sort();
const indexIds = () => (JSON.parse(disk.get('sessionIndex') ?? '[]') as string[]).sort();

function heal() {
  writesLeft = Infinity;
  crash = false;
  dead = false;
  failRead = () => false;
  failWrite = () => false;
}

/** 앱을 다시 켠다 */
async function launch() {
  heal();
  const st = createStorage();
  const data = await st.loadAll();
  await st.retry();
  return { st, data };
}

/** 예전 버전이 저장해 둔 모양 그대로 */
function seed(sessionIds: string[]) {
  disk = new Map([
    ['settings', JSON.stringify({ unit: 'kg', restTargetSec: 180, onboarded: true })],
    ['customExercises', JSON.stringify([{ id: 'custom-old', name: '예전 운동', muscles: [], custom: true }])],
    ['programs', JSON.stringify([{ id: 'p-old', name: '예전 프로그램', items: [] }])],
    ['sessionIndex', JSON.stringify(sessionIds)],
    ...sessionIds.map((id): [string, string] => [`session:${id}`, JSON.stringify(mk(id, '예전'))]),
  ]);
}

beforeEach(() => {
  heal();
  writes = [];
  seed(['a', 'b', 'c']);
});

test('예전 버전이 저장한 값을 그대로 읽고, 고칠 것이 없으면 쓰지 않는다', async () => {
  const before = new Map(disk);
  const { data } = await launch();
  assert.deepEqual(ids(data.sessions), ['a', 'b', 'c']);
  assert.equal(data.settings.unit, 'kg');
  assert.equal(data.programs[0].id, 'p-old');
  assert.equal(data.unreadable, 0);
  assert.deepEqual(data.damaged, []);
  assert.deepEqual(disk, before);
  assert.deepEqual(writes, []);
});

test('처음 설치한 기기는 빈 상태로 불러온다', async () => {
  disk.clear();
  const { data } = await launch();
  assert.deepEqual(data.sessions, []);
  assert.equal(data.settings.onboarded, undefined);
  assert.equal(data.unreadable, 0);
});

for (const [name, raw] of [
  ['잘린 JSON', '{broken'],
  ['null', 'null'],
  ['빈 객체', '{}'],
  ['다른 기록의 값', JSON.stringify(mk('z'))],
]) {
  test(`읽지 못한 기록(${name})은 저장, 수정, 삭제를 거쳐도 남는다`, async () => {
    disk.set('session:b', raw);
    const { st, data } = await launch();
    assert.deepEqual(ids(data.sessions), ['a', 'c']);
    assert.equal(data.unreadable, 1);
    await st.saveSession(mk('d'));
    await st.saveSession(mk('a', '고침'));
    await st.removeSession('c');
    assert.deepEqual(indexIds(), ['a', 'b', 'd']);
    assert.equal(disk.get('session:b'), raw);
    const again = await launch();
    assert.deepEqual(ids(again.data.sessions), ['a', 'd']);
    assert.equal(again.data.unreadable, 1);
  });
}

test('색인에는 있는데 값이 없는 기록도 읽지 못한 것으로 센다', async () => {
  disk.delete('session:b');
  const { st, data } = await launch();
  assert.equal(data.unreadable, 1);
  await st.saveSession(mk('d'));
  assert.deepEqual(indexIds(), ['a', 'b', 'c', 'd']);
});

test('기록 하나만 읽기가 거절되면 나머지는 불러온다', async () => {
  const st = createStorage();
  failRead = (k) => k === 'session:b';
  const data = await st.loadAll();
  assert.deepEqual(ids(data.sessions), ['a', 'c']);
  assert.equal(data.unreadable, 1);
});

for (const [name, fail] of [
  ['모든 읽기', () => true],
  ['설정', (k: string) => k === 'settings'],
  ['색인', (k: string) => k === 'sessionIndex'],
  ['모든 기록', (k: string) => k.startsWith('session:')],
] as [string, (k: string) => boolean][]) {
  test(`불러오기 실패(${name})는 쓰기를 막고, 다시 불러오면 모두 있다`, async () => {
    const before = new Map(disk);
    const st = createStorage();
    failRead = fail;
    await assert.rejects(st.loadAll());
    assert.equal(st.isOpen(), false);
    heal();
    await st.saveSettings({ unit: 'lb', restTargetSec: 1 });
    await st.saveSession(mk('d'));
    await st.saveActive(mk('e'));
    await st.removeSession('a');
    await assert.rejects(st.restore(backup([mk('x')])));
    assert.deepEqual(disk, before);
    assert.deepEqual(ids((await st.loadAll()).sessions), ['a', 'b', 'c']);
    await st.saveSession(mk('d'));
    assert.deepEqual(indexIds(), ['a', 'b', 'c', 'd']);
  });
}

test('읽기가 거절된 뒤 값이 없다고 나오면 아직 실패로 본다(아이폰의 AsyncStorage)', async () => {
  for (const lost of [['settings'], ['session:a', 'session:b', 'session:c']]) {
    seed(['a', 'b', 'c']);
    const st = createStorage();
    failRead = (k) => lost.includes(k);
    await assert.rejects(st.loadAll());
    heal();
    const kept = lost.map((k): [string, string] => [k, disk.get(k)!]);
    lost.forEach((k) => disk.delete(k));
    await assert.rejects(st.loadAll());
    kept.forEach(([k, v]) => disk.set(k, v));
    assert.deepEqual(ids((await st.loadAll()).sessions), ['a', 'b', 'c']);
  }
});

test('색인에서 빠진 기록을 되찾아 색인에 다시 적는다', async () => {
  disk.set('sessionIndex', '["c"]');
  const { data } = await launch();
  assert.deepEqual(ids(data.sessions), ['a', 'b', 'c']);
  assert.deepEqual(indexIds(), ['a', 'b', 'c']);
});

for (const raw of ['["a","b"', '{}', '[1]']) {
  test(`손상된 색인 ${raw}은 키로 다시 만들고 원본을 남긴다`, async () => {
    disk.set('sessionIndex', raw);
    const { data } = await launch();
    assert.deepEqual(ids(data.sessions), ['a', 'b', 'c']);
    assert.deepEqual(indexIds(), ['a', 'b', 'c']);
    assert.equal(disk.get('corrupt:sessionIndex'), raw);
  });
}

test('손상된 설정, 추가한 운동, 프로그램, 진행 중인 운동은 덮기 전에 원본을 남긴다', async () => {
  const keys = ['settings', 'customExercises', 'programs', 'activeSession'];
  keys.forEach((k) => disk.set(k, `{${k}`));
  const { st, data } = await launch();
  assert.deepEqual(data.damaged, ['settings', 'customExercises', 'programs', 'active']);
  assert.equal(data.settings.unit, 'kg');
  // 아직 바꾸지 않았으면 원래 자리에 그대로 있다
  keys.forEach((k) => assert.equal(disk.get(k), `{${k}`));
  await st.saveSettings(data.settings);
  await st.saveCustomExercises([]);
  await st.savePrograms([]);
  await st.saveActive(null);
  keys.forEach((k) => assert.equal(disk.get(`corrupt:${k}`), `{${k}`));
  assert.equal(disk.has('activeSession'), false);
  assert.deepEqual((await launch()).data.damaged, []);

  // 또 손상돼도 먼저 남긴 원본을 덮지 않는다
  disk.set('settings', '{second');
  await (await launch()).st.saveSettings(data.settings);
  assert.equal(disk.get('corrupt:settings'), '{settings');
  assert.equal(disk.get('corrupt:settings:2'), '{second');
});

test('원본을 남기지 못하면 덮지 않는다', async () => {
  disk.set('settings', '{broken');
  const { st, data } = await launch();
  failWrite = (k) => k.startsWith('corrupt:');
  await st.saveSettings(data.settings);
  assert.equal(disk.get('settings'), '{broken');
  heal();
  await st.retry();
  assert.equal(disk.get('corrupt:settings'), '{broken');
  assert.equal(JSON.parse(disk.get('settings')!).unit, 'kg');
});

test('기다리지 않고 잇달아 써도 마지막 값이 남는다', async () => {
  const { st } = await launch();
  const all: Promise<void>[] = [];
  for (let i = 0; i < 30; i++) all.push(st.saveActive(mk('w', String(i))));
  for (const id of ['d', 'e', 'f']) all.push(st.saveSession(mk(id)));
  all.push(st.removeSession('d'), st.removeSession('a'));
  await Promise.all(all);
  assert.equal(JSON.parse(disk.get('activeSession')!).post.note, '29');
  assert.deepEqual(indexIds(), ['b', 'c', 'e', 'f']);
  assert.equal(disk.has('session:d'), false);
});

test('저장에 실패하면 한 번만 알리고, 실패한 것이 모두 저장돼야 알림이 꺼진다', async () => {
  const { st } = await launch();
  const seen: boolean[] = [];
  st.watchFailing((f) => seen.push(f));
  failWrite = (k) => k === 'session:d';
  await st.saveSession(mk('d'));
  // 다른 것이 저장돼도 d는 아직 저장되지 않았다
  await st.saveSettings({ unit: 'lb', restTargetSec: 60 });
  await st.saveSettings({ unit: 'lb', restTargetSec: 90 });
  assert.equal(JSON.parse(disk.get('settings')!).restTargetSec, 90);
  assert.deepEqual(seen, [false, true]);
  heal();
  // 다음 쓰기가 밀린 것까지 저장한다
  await st.saveSettings({ unit: 'lb', restTargetSec: 100 });
  assert.deepEqual(seen, [false, true, false]);
  assert.deepEqual(indexIds(), ['a', 'b', 'c', 'd']);
});

test('운동을 끝내는 중 어느 쓰기에서 꺼져도 운동은 한 곳에만 있다', async () => {
  let done = false;
  for (let n = 0; !done; n++) {
    seed(['a']);
    const { st } = await launch();
    await st.saveActive(mk('w'));
    crash = true;
    writesLeft = n;
    st.saveSession(mk('w', '끝'));
    await st.saveActive(null);
    done = !dead;
    const { data } = await launch();
    const saved = data.sessions.filter((s) => s.id === 'w').length;
    assert.equal(saved + (data.active?.id === 'w' ? 1 : 0), 1, `쓰기 ${n}번 뒤`);
    assert.equal(disk.has('activeSession'), saved === 0);
    assert.ok(n < 20);
  }
});

test('끝낸 운동을 저장하지 못했으면 새 운동이 그 자리를 덮지 않는다', async () => {
  const { st } = await launch();
  await st.saveActive(mk('w'));
  failWrite = (k) => k === 'session:w';
  st.saveSession(mk('w', '끝'));
  await st.saveActive(null);
  await st.saveActive(mk('x'));
  assert.equal(JSON.parse(disk.get('activeSession')!).id, 'w');
  heal();
  await st.retry();
  assert.equal(JSON.parse(disk.get('activeSession')!).id, 'x');
  assert.equal(JSON.parse(disk.get('session:w')!).post.note, '끝');
});

test('기록과 같은 id의 진행 중인 운동은 기록을 읽지 못했을 때 남긴다', async () => {
  disk.set('session:b', '{broken');
  disk.set('activeSession', JSON.stringify(mk('b')));
  const { st, data } = await launch();
  assert.equal(data.active?.id, 'b');
  await st.saveSession(mk('b', '끝'));
  assert.equal(disk.get('corrupt:session:b'), '{broken');
});

test('삭제하는 중 꺼지면 그 기록만 남거나 지워진다', async () => {
  for (let n = 0; n <= 2; n++) {
    seed(['a', 'b', 'c']);
    const { st } = await launch();
    crash = true;
    writesLeft = n;
    await st.removeSession('b');
    const { data } = await launch();
    assert.deepEqual(ids(data.sessions), n < 2 ? ['a', 'b', 'c'] : ['a', 'c']);
    assert.equal(data.unreadable, 0);
  }
});

// b는 양쪽에 있고 내용이 다르다
const NEW = () => backup([mk('b', '새것'), mk('x', '새것'), mk('y', '새것')]);

function assertOldOrNew(data: Awaited<ReturnType<typeof launch>>['data'], label: string): 'old' | 'new' {
  const isNew = data.settings.unit === 'lb';
  assert.deepEqual(ids(data.sessions), isNew ? ['b', 'x', 'y'] : ['a', 'b', 'c'], label);
  assert.ok(data.sessions.every((s) => s.post!.note === (isNew ? '새것' : '예전')), label);
  assert.equal(data.customExercises[0].id, isNew ? 'custom-new' : 'custom-old', label);
  assert.equal(data.programs[0].id, isNew ? 'p-new' : 'p-old', label);
  assert.equal(data.unreadable, 0, label);
  assert.deepEqual(indexIds(), ids(data.sessions), label);
  assert.deepEqual([...disk.keys()].filter((k) => k.startsWith('restore')), [], label);
  return isNew ? 'new' : 'old';
}

test('백업을 가져오면 전부 새 기록으로 바뀐다', async () => {
  const { st } = await launch();
  const data = await st.restore(NEW());
  assert.equal(assertOldOrNew(data, '바로'), 'new');
  assert.equal(assertOldOrNew((await launch()).data, '다시 켠 뒤'), 'new');
  assert.equal(disk.has('session:a'), false);
});

test('기록이 없는 백업과 50개가 넘는 백업도 가져온다', async () => {
  const { st } = await launch();
  const many = Array.from({ length: 120 }, (_, i) => mk(`m${i}`));
  assert.equal((await st.restore(backup(many))).sessions.length, 120);
  assert.equal((await st.restore(backup([]))).sessions.length, 0);
  assert.equal([...disk.keys()].filter((k) => k.startsWith('session:')).length, 0);
});

test('백업을 가져오는 중 어느 쓰기에서 꺼져도 전부 예전 것이거나 전부 새것이다', async () => {
  const seen: string[] = [];
  for (let n = 0; ; n++) {
    seed(['a', 'b', 'c']);
    const { st } = await launch();
    crash = true;
    writesLeft = n;
    const ok = await st.restore(NEW()).then(
      () => true,
      () => false,
    );
    seen.push(assertOldOrNew((await launch()).data, `쓰기 ${n}번 뒤`));
    if (ok) break;
    assert.ok(n < 200);
  }
  // 한 번 새것이 되면 그 뒤로는 계속 새것이다
  assert.ok(seen.includes('old') && seen.includes('new'));
  assert.equal(seen.lastIndexOf('old') + 1, seen.indexOf('new'));
});

test('이어서 옮기는 중에 또 꺼져도 새 기록이 된다', async () => {
  // 옮기기 직전에서 끊긴 상태를 만든다
  const { st } = await launch();
  failWrite = (k) => k === 'session:a';
  await assert.rejects(st.restore(NEW()), /이어서/);
  assert.ok(disk.has('restoreCommit'));
  const halfway = new Map(disk);
  for (let n = 0; ; n++) {
    disk = new Map(halfway);
    heal();
    crash = true;
    writesLeft = n;
    const ok = await createStorage().loadAll().then(
      () => true,
      () => false,
    );
    assert.equal(assertOldOrNew((await launch()).data, `쓰기 ${n}번 뒤`), 'new');
    if (ok) break;
    assert.ok(n < 200);
  }
});

test('가져오기의 쓰기 하나가 실패해도 앱은 예전 기록이나 새 기록 하나로 이어진다', async () => {
  for (let n = 0; ; n++) {
    seed(['a', 'b', 'c']);
    const { st } = await launch();
    let left = n;
    let failed = false;
    failWrite = () => !failed && left-- === 0 && (failed = true);
    const ok = await st.restore(NEW()).then(
      () => true,
      () => false,
    );
    heal();
    if (st.isOpen()) {
      // 이어서 쓴 기록이 예전 기록이나 새 기록과 함께 남는다
      await st.saveSession(mk('z', '이어서'));
      await st.removeSession('z');
    } else {
      await st.saveSession(mk('z', '막힘'));
      await st.loadAll();
      await st.retry();
    }
    assertOldOrNew((await launch()).data, `쓰기 ${n}번째 실패`);
    if (ok && !failed) break;
    assert.ok(n < 200);
  }
});

test('저장하지 못했다던 가져오기 표시가 실제로 남아 있어도 예전 기록에 뒤늦게 적용되지 않는다', async () => {
  const { st } = await launch();
  const set = localStorage.setItem;
  localStorage.setItem = (k, v) => {
    set(k, v);
    if (k === 'restoreCommit') throw new Error('적은 뒤 실패');
  };
  try {
    await assert.rejects(st.restore(NEW()), /그대로/);
  } finally {
    localStorage.setItem = set;
  }
  await st.saveSession(mk('d', '예전'));
  assert.deepEqual(ids((await launch()).data.sessions), ['a', 'b', 'c', 'd']);
});

test('백업을 가져와도 읽지 못한 기록의 원본은 따로 남는다', async () => {
  disk.set('session:a', '{a');
  disk.set('session:b', '{b');
  const { st } = await launch();
  const data = await st.restore(NEW());
  assert.equal(assertOldOrNew(data, '손상된 기록이 있을 때'), 'new');
  assert.equal(disk.get('corrupt:session:a'), '{a');
  assert.equal(disk.get('corrupt:session:b'), '{b');
});

test('예전 기록에 밀린 쓰기는 가져온 기록에 섞이지 않고, 알림도 꺼진다', async () => {
  const { st } = await launch();
  const seen: boolean[] = [];
  st.watchFailing((f) => seen.push(f));
  failWrite = (k) => k === 'session:d';
  await st.saveSession(mk('d'));
  heal();
  // 밀린 쓰기를 다시 하기 전에 가져온다
  await st.restore(NEW());
  await st.retry();
  assert.equal(assertOldOrNew((await launch()).data, '밀린 쓰기'), 'new');
  assert.deepEqual(seen, [false, true, false]);
});
