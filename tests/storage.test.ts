import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import type { BackupFile, Session } from '../src/types';
import { createStorage } from '../src/lib/storage';
import type { Step } from './asyncStorageFakes';
import { dead, fakes, fault, heal, steps } from './asyncStorageFakes';

console.error = () => {};

const mk = (id: string, note = '', size = 0): Session =>
  ({ id, startedAt: id.charCodeAt(0), endedAt: 1, pre: {}, post: { sessionRpe: null, note }, exercises: [], ...(size ? { pad: 'x'.repeat(size) } : {}) }) as unknown as Session;

const backup = (sessions: Session[]): BackupFile => ({
  app: 'one-rm-ai',
  version: 1,
  exportedAt: 0,
  settings: { unit: 'lb', restTargetSec: 60, onboarded: true },
  customExercises: [{ id: 'custom-new', name: '새 운동', muscles: [], custom: true }],
  sessions,
  programs: [{ id: 'p-new', name: '새 프로그램', items: [] }],
});

const ids = (list: Session[]) => list.map((s) => s.id).sort();
const succeeds = (p: Promise<unknown>) =>
  p.then(
    () => true,
    () => false,
  );

/** n번째 단계부터 len개를 실패시키고, gap개를 더 한 뒤로는 then으로 한다. only가 있으면 그 종류의 단계만 센다 */
function failSteps(n: number, len: number, then: 'ok' | 'kill' = 'ok', only?: Step['kind'], gap = 0) {
  let i = 0;
  fault.step = (s) => {
    if (only && s.kind !== only) return 'ok';
    const at = i++;
    if (at < n) return 'ok';
    if (at < n + len) return 'fail';
    if (at < n + len + gap) return 'ok';
    return then;
  };
}

for (const fake of fakes)
  describe(`저장소(${fake.name})`, () => {
    const { disk } = fake;
    const indexIds = () => (JSON.parse(disk.get('sessionIndex') ?? '[]') as string[]).sort();
    const json = (key: string) => JSON.parse(disk.get(key)!);

    /** 앱을 끄고 새로 켠 저장소. 아직 불러오지 않았다 */
    function restart() {
      heal();
      fake.relaunch();
      return createStorage();
    }

    /** 앱을 다시 켠다 */
    async function launch() {
      const st = restart();
      const data = await st.loadAll();
      await st.retry();
      return { st, data };
    }

    /** 예전 버전이 저장해 둔 모양 그대로 */
    function seed(sessionIds: string[], size = 0) {
      disk.clear();
      disk.set('settings', JSON.stringify({ unit: 'kg', restTargetSec: 180, onboarded: true }));
      disk.set('customExercises', JSON.stringify([{ id: 'custom-old', name: '예전 운동', muscles: [], custom: true }]));
      disk.set('programs', JSON.stringify([{ id: 'p-old', name: '예전 프로그램', items: [] }]));
      disk.set('sessionIndex', JSON.stringify(sessionIds));
      for (const id of sessionIds) disk.set(`session:${id}`, JSON.stringify(mk(id, '예전', size)));
    }

    beforeEach(() => {
      fake.install();
      heal();
      fake.relaunch();
      seed(['a', 'b', 'c']);
    });

    test('예전 버전이 저장한 값을 그대로 읽고, 다시 켤 때는 쓰지 않는다', async () => {
      const keys = disk.keys();
      const { data } = await launch();
      assert.deepEqual(ids(data.sessions), ['a', 'b', 'c']);
      assert.equal(data.settings.unit, 'kg');
      assert.equal(data.programs[0].id, 'p-old');
      assert.equal(data.unreadable, 0);
      assert.deepEqual(data.damaged, []);
      assert.deepEqual(disk.keys(), [...keys, 'rejectedReads']);
      await launch();
      assert.deepEqual(steps, []);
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

    test('색인에는 있는데 값이 없는 기록은 켤 때마다 읽지 못한 것으로 센다', async () => {
      disk.set('sessionIndex', '["a","b","c","gone"]');
      const { st, data } = await launch();
      assert.equal(data.unreadable, 1);
      await st.saveSession(mk('d'));
      assert.deepEqual(indexIds(), ['a', 'b', 'c', 'd', 'gone']);
      assert.equal((await launch()).data.unreadable, 1);
    });

    test('기록 하나의 읽기가 한 번 거절돼도 다시 켜면 돌아온다', async () => {
      seed(['a', 'b', 'c'], 1100);
      await launch();
      const st = restart();
      fault.read = (k) => k === 'session:b';
      await assert.rejects(st.loadAll());
      // 실패한 채로 쓰려 해도 막힌다
      await st.saveSettings({ unit: 'lb', restTargetSec: 1 });
      const { st: next, data } = await launch();
      assert.deepEqual(ids(data.sessions), ['a', 'b', 'c']);
      assert.equal(data.unreadable, 0);
      await next.saveSettings({ unit: 'lb', restTargetSec: 60 });
      assert.deepEqual(ids((await launch()).data.sessions), ['a', 'b', 'c']);
      // 한 번 돌아왔으면 다음에 또 거절돼도 처음처럼 기회를 준다
      const again = restart();
      fault.read = (k) => k === 'session:b';
      await assert.rejects(again.loadAll());
      assert.equal((await launch()).data.unreadable, 0);
    });

    test('다시 켜도 거절되는 기록은 빼고 시작한다', async () => {
      seed(['a', 'b', 'c'], 1100);
      await launch();
      for (const opens of [false, true, true]) {
        const st = restart();
        fault.read = (k) => k === 'session:b';
        if (!opens) {
          await assert.rejects(st.loadAll());
          continue;
        }
        const data = await st.loadAll();
        assert.deepEqual(ids(data.sessions), ['a', 'c']);
        assert.equal(data.unreadable, 1);
        await st.saveSettings({ unit: 'lb', restTargetSec: 60 });
        assert.deepEqual(indexIds(), ['a', 'b', 'c']);
      }
    });

    for (const [name, fail] of [
      ['모든 읽기', () => true],
      ['설정', (k: string) => k === 'settings'],
      ['색인', (k: string) => k === 'sessionIndex'],
      ['모든 기록', (k: string) => k.startsWith('session:')],
    ] as [string, (k: string) => boolean][]) {
      test(`불러오기 실패(${name})는 쓰기를 막고, 다시 켜면 모두 있다`, async () => {
        seed(['a', 'b', 'c'], 1100);
        disk.set('settings', JSON.stringify({ unit: 'kg', restTargetSec: 180 }).padEnd(1100));
        disk.set('sessionIndex', '["a","b","c"]'.padEnd(1100));
        await launch();
        const st = restart();
        fault.read = fail;
        await assert.rejects(st.loadAll());
        assert.equal(st.isOpen(), false);
        heal();
        await st.saveSettings({ unit: 'lb', restTargetSec: 1 });
        await st.saveSession(mk('d'));
        await st.saveActive(mk('e'));
        await st.removeSession('a');
        await assert.rejects(st.restore(backup([mk('x')])));
        assert.deepEqual(steps, []);
        // 웹에서는 바로 다시 불러올 수 있고, 아이폰에서는 값을 못 읽은 채로 열지 않는다
        if (await succeeds(st.loadAll())) assert.deepEqual(indexIds(), ['a', 'b', 'c']);
        else assert.equal(fake.name, 'ios');
        const { st: next, data } = await launch();
        assert.deepEqual(ids(data.sessions), ['a', 'b', 'c']);
        assert.equal(data.settings.unit, 'kg');
        await next.saveSession(mk('d'));
        assert.deepEqual(indexIds(), ['a', 'b', 'c', 'd']);
      });
    }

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

    test('원본을 남기는 중 어디서 실패하거나 꺼져도 원본이나 새 값이 있다', async () => {
      for (const raw of ['{broken', '{broken'.padEnd(1100)]) {
        for (let n = 0; n < 12; n++) {
          for (const [len, gap] of [[0, 0], [1, 0], [2, 0], [3, 0], [1, 1], [1, 2], [2, 1], [2, 2]]) {
            seed(['a']);
            disk.set('settings', raw);
            const { st } = await launch();
            failSteps(n, len, 'kill', undefined, gap);
            for (let i = 0; i < 5; i++) await st.saveSettings({ unit: 'lb', restTargetSec: 60 });
            fake.relaunch();
            const label = `${n}부터 ${len}번 실패, ${gap}개 뒤 꺼짐`;
            assert.ok(disk.get('settings') === raw || disk.get('corrupt:settings') === raw, label);
            if (disk.get('settings') !== raw) assert.equal(json('settings').unit, 'lb', label);
          }
        }
      }
    });

    test('기다리지 않고 잇달아 써도 마지막 값이 남는다', async () => {
      const { st } = await launch();
      const all: Promise<void>[] = [];
      for (let i = 0; i < 30; i++) all.push(st.saveActive(mk('w', String(i))));
      for (const id of ['d', 'e', 'f']) all.push(st.saveSession(mk(id)));
      all.push(st.removeSession('d'), st.removeSession('a'));
      await Promise.all(all);
      assert.equal(json('activeSession').post.note, '29');
      assert.deepEqual(indexIds(), ['b', 'c', 'e', 'f']);
      assert.equal(disk.has('session:d'), false);
    });

    test('저장에 실패하면 한 번만 알리고, 실패한 것이 모두 저장돼야 알림이 꺼진다', async () => {
      const { st } = await launch();
      const seen: boolean[] = [];
      st.watchFailing((f) => seen.push(f));
      fault.step = (s) => (s.key === 'session:d' ? 'fail' : 'ok');
      await st.saveSession(mk('d'));
      // 다른 것이 저장돼도 d는 아직 저장되지 않았다
      await st.saveSettings({ unit: 'lb', restTargetSec: 60 });
      await st.saveSettings({ unit: 'lb', restTargetSec: 90 });
      assert.equal(json('settings').restTargetSec, 90);
      assert.deepEqual(seen, [false, true]);
      heal();
      // 다음 쓰기가 밀린 것까지 저장한다
      await st.saveSettings({ unit: 'lb', restTargetSec: 100 });
      assert.deepEqual(seen, [false, true, false]);
      assert.deepEqual(indexIds(), ['a', 'b', 'c', 'd']);
    });

    // 검토 1번: 목록 파일을 쓰다 실패한 뒤의 재시도가 저장되지 않은 것을 저장됐다고 했다
    test('운동을 끝내는 중 어디서 몇 번 실패하고 꺼져도 운동은 한 곳에만 있고, 저장됐다고 했으면 기록에 있다', async () => {
      const many = Array.from({ length: 80 }, (_, i) => `mdx0k3${String(i).padStart(3, '0')}abcdef`);
      for (const [list, size] of [
        [['a'], 0],
        [['a'], 1100],
        [many, 0],
        [many, 1100],
      ] as [string[], number][]) {
        for (let n = 0; n < 14; n++) {
          // Infinity는 목록 파일 쓰기만 계속 실패하는 경우다(저장 공간이 거의 없을 때)
          for (const len of [0, 1, 2, 3, 4, 5, Infinity]) {
            seed(list, size);
            const { st } = await launch();
            await st.saveActive(mk('w', '진행', size));
            let failing = false;
            st.watchFailing((f) => (failing = f));
            failSteps(n, len, len ? 'ok' : 'kill', len === Infinity ? 'manifest' : undefined);
            st.saveSession(mk('w', '끝', size));
            await st.saveActive(null);
            for (let i = 0; i < 6; i++) {
              // 알림이 꺼진 바로 그때 앱이 꺼진다
              if (!failing) break;
              await st.retry();
            }
            const acked = !failing && !dead;
            const label = `기록 ${list.length}개, 크기 ${size}, ${n}부터 ${len}번 실패`;
            const { data } = await launch();
            const saved = data.sessions.filter((s) => s.id === 'w').length;
            assert.equal(saved + (data.active?.id === 'w' ? 1 : 0), 1, label);
            if (acked) assert.equal(saved, 1, label);
            assert.equal(data.sessions.length, list.length + saved, label);
            assert.equal(data.unreadable, 0, label);
          }
        }
      }
    });

    // 검토 1번: 진행 중인 운동이 1024자를 넘거나 다시 짧아질 때
    test('진행 중인 운동은 저장됐다고 했으면 그 값이, 아니면 앞의 값이라도 남는다', async () => {
      for (const [from, to] of [
        [0, 1100],
        [1100, 0],
        [1100, 1200],
      ]) {
        for (let n = 0; n < 5; n++) {
          for (let len = 0; len < 4; len++) {
            for (const then of ['ok', 'kill'] as const) {
              seed(['a']);
              disk.set('activeSession', JSON.stringify(mk('w', '앞', from)));
              const { st } = await launch();
              let failing = false;
              st.watchFailing((f) => (failing = f));
              failSteps(n, len, then);
              await st.saveActive(mk('w', '뒤', to));
              if (failing) await st.saveActive(mk('w', '뒤', to));
              const acked = !failing && !dead;
              const { data } = await launch();
              const note = data.active?.post?.note;
              const label = `${from}→${to}, ${n}부터 ${len}번 실패 뒤 ${then}`;
              assert.ok(note === '뒤' || (!acked && note === '앞'), `${label}: ${note}`);
            }
          }
        }
      }
    });

    test('쓰다 실패한 색인이 실제로는 적혔어도, 그 기록을 지운 뒤 읽지 못했다고 하지 않는다', async () => {
      for (let n = 0; n < 8; n++) {
        for (let len = 1; len < 6; len++) {
          const { st } = await launch();
          failSteps(n, len);
          await st.saveSession(mk('d'));
          await st.removeSession('d');
          heal();
          await st.retry();
          const { data } = await launch();
          assert.deepEqual(ids(data.sessions), ['a', 'b', 'c']);
          assert.equal(data.unreadable, 0, `${n}부터 ${len}번 실패`);
        }
      }
    });

    test('끝낸 운동을 저장하지 못했으면 새 운동이 그 자리를 덮지 않는다', async () => {
      const { st } = await launch();
      await st.saveActive(mk('w'));
      fault.step = (s) => (s.key === 'session:w' ? 'fail' : 'ok');
      st.saveSession(mk('w', '끝'));
      await st.saveActive(null);
      await st.saveActive(mk('x'));
      assert.equal(json('activeSession').id, 'w');
      heal();
      await st.retry();
      assert.equal(json('activeSession').id, 'x');
      assert.equal(json('session:w').post.note, '끝');
    });

    test('기록과 같은 id의 진행 중인 운동은 기록을 읽지 못했을 때 남긴다', async () => {
      disk.set('session:b', '{broken');
      disk.set('activeSession', JSON.stringify(mk('b')));
      const { st, data } = await launch();
      assert.equal(data.active?.id, 'b');
      await st.saveSession(mk('b', '끝'));
      assert.equal(disk.get('corrupt:session:b'), '{broken');
    });

    // 검토 4번: 지우다 꺼지면 "1개를 읽지 못했습니다"가 켤 때마다 나왔다
    test('삭제하는 중 어디서 실패하거나 꺼져도 그 기록만 남거나 지워지고, 읽지 못했다고 하지 않는다', async () => {
      for (const size of [0, 1100]) {
        for (let n = 0; n < 10; n++) {
          for (let len = 0; len < 4; len++) {
            seed(['a', 'b', 'c'], size);
            const { st } = await launch();
            let failing = false;
            st.watchFailing((f) => (failing = f));
            failSteps(n, len, len ? 'ok' : 'kill');
            await st.removeSession('b');
            if (failing && n % 2) await st.retry();
            const gone = !failing && !dead;
            const label = `크기 ${size}, ${n}부터 ${len}번 실패`;
            for (let again = 0; again < 2; again++) {
              const { data } = await launch();
              assert.deepEqual(ids(data.sessions).filter((id) => id !== 'b'), ['a', 'c'], label);
              if (gone) assert.equal(data.sessions.length, 2, label);
              assert.equal(data.unreadable, 0, label);
              assert.deepEqual(indexIds(), ids(data.sessions), label);
            }
          }
        }
      }
    });

    // b는 양쪽에 있고 내용이 다르다
    const NEW = () => backup([mk('b', '새것'), mk('x', '새것'), mk('y', '새것', 1100)]);

    function assertOldOrNew(data: Awaited<ReturnType<typeof launch>>['data'], label: string): 'old' | 'new' {
      const isNew = data.settings.unit === 'lb';
      assert.deepEqual(ids(data.sessions), isNew ? ['b', 'x', 'y'] : ['a', 'b', 'c'], label);
      assert.ok(data.sessions.every((s) => s.post!.note === (isNew ? '새것' : '예전')), label);
      assert.equal(data.customExercises[0].id, isNew ? 'custom-new' : 'custom-old', label);
      assert.equal(data.programs[0].id, isNew ? 'p-new' : 'p-old', label);
      assert.equal(data.unreadable, 0, label);
      assert.deepEqual(indexIds(), ids(data.sessions), label);
      assert.deepEqual(disk.keys().filter((k) => k.startsWith('restore')), [], label);
      return isNew ? 'new' : 'old';
    }

    test('백업을 가져오면 전부 새 기록으로 바뀐다', async () => {
      const { st } = await launch();
      assert.equal(assertOldOrNew(await st.restore(NEW()), '바로'), 'new');
      assert.equal(assertOldOrNew((await launch()).data, '다시 켠 뒤'), 'new');
      assert.equal(disk.has('session:a'), false);
    });

    test('기록이 없는 백업과 50개가 넘는 백업도 가져온다', async () => {
      const { st } = await launch();
      const many = Array.from({ length: 120 }, (_, i) => mk(`m${i}`));
      assert.equal((await st.restore(backup(many))).sessions.length, 120);
      assert.equal((await st.restore(backup([]))).sessions.length, 0);
      assert.equal(disk.keys().filter((k) => k.startsWith('session:')).length, 0);
    });

    // 검토 5번: 마지막 단계에서 꺼지면 다시 시도하는 화면이 한 번 나왔다. launch는 한 번에 불러오지 못하면 실패한다
    test('백업을 가져오는 중 어디서 꺼져도 전부 예전 것이거나 전부 새것이고, 한 번에 불러온다', async () => {
      const seen: string[] = [];
      for (let n = 0; ; n++) {
        seed(['a', 'b', 'c'], 1100);
        const { st } = await launch();
        failSteps(n, 0, 'kill');
        const ok = await succeeds(st.restore(NEW()));
        seen.push(assertOldOrNew((await launch()).data, `${n}단계 뒤`));
        if (ok) break;
        assert.ok(n < 200);
      }
      // 한 번 새것이 되면 그 뒤로는 계속 새것이다
      assert.ok(seen.includes('old') && seen.includes('new'));
      assert.equal(seen.lastIndexOf('old') + 1, seen.indexOf('new'));
    });

    // 검토 5번: 기록이 많아 가져오기 표시가 1024자를 넘을 때만 생겼다
    test('기록이 많은 백업의 끝 무렵에 꺼지거나 실패해도 한 번에 새 기록을 불러온다', async () => {
      const many = backup(Array.from({ length: 80 }, (_, i) => mk(`mdx0k3${String(i).padStart(3, '0')}abcdef`, '새것')));
      const { st } = await launch();
      heal();
      await st.restore(many);
      const total = steps.length;
      for (let n = total - 10; n < total; n++) {
        for (const len of [0, 1]) {
          seed(['a', 'b', 'c']);
          const { st: next } = await launch();
          failSteps(n, len, len ? 'ok' : 'kill');
          await succeeds(next.restore(many));
          const { data } = await launch();
          assert.equal(data.sessions.length, 80, `${total}단계 중 ${n}`);
          assert.equal(data.unreadable, 0);
        }
      }
    });

    test('이어서 옮기는 중에 또 꺼져도 새 기록이 된다', async () => {
      seed(['a', 'b', 'c'], 1100);
      const { st } = await launch();
      // 다 써 둔 바로 뒤에 끊긴다
      let committed = false;
      fault.step = (s) => {
        if (committed && s.kind !== 'manifest') return 'kill';
        committed ||= s.key === 'restoreCommit';
        return 'ok';
      };
      assert.equal(await succeeds(st.restore(NEW())), false);
      const halfway = disk.save();
      for (let n = 0; ; n++) {
        disk.restore(halfway);
        const next = restart();
        failSteps(n, 0, 'kill');
        const ok = await succeeds(next.loadAll().then(() => next.retry()));
        assert.equal(assertOldOrNew((await launch()).data, `${n}단계 뒤`), 'new');
        if (ok && !dead) break;
        if (n > 60) break;
      }
    });

    test('가져오기의 어느 단계가 몇 번 실패해도 예전 기록이나 새 기록 하나로 이어진다', async () => {
      for (const len of [1, 2, 3, 5]) {
        for (let n = 0; n < 40; n++) {
          seed(['a', 'b', 'c'], 1100);
          const { st } = await launch();
          failSteps(n, len);
          await succeeds(st.restore(NEW()));
          const label = `${n}부터 ${len}번 실패`;
          // 막혔으면 화면의 "다시 시도"를 누른다
          for (let i = 0; !st.isOpen() && i < 7; i++) await succeeds(st.loadAll());
          assert.ok(st.isOpen(), label);
          heal();
          // 이어서 쓴 기록이 함께 남고, 다시 켜도 뒤늦게 뒤집히지 않는다
          const unit = json('settings').unit;
          await st.saveSession(mk('z', '이어서'));
          const { st: next, data } = await launch();
          assert.ok(ids(data.sessions).includes('z'), label);
          assert.equal(data.settings.unit, unit, label);
          await next.removeSession('z');
          assertOldOrNew((await launch()).data, label);
        }
      }
    });

    test('가져오기에서 새 값을 옮기다 읽기가 거절돼도 새 기록을 잃지 않는다', async () => {
      const { st } = await launch();
      // 메모리에 남은 값으로 넘어가지 않게, 써 두기만 하고 앱을 다시 켠다
      let committed = false;
      fault.step = (s) => {
        if (committed && s.kind !== 'manifest') return 'kill';
        committed ||= s.key === 'restoreCommit';
        return 'ok';
      };
      await succeeds(st.restore(NEW()));
      const next = restart();
      fault.read = (k) => k === 'restore:session:x';
      await assert.rejects(next.loadAll());
      heal();
      await succeeds(next.loadAll());
      assert.equal(assertOldOrNew((await launch()).data, '다시 켠 뒤'), 'new');
    });

    test('저장하지 못했다던 가져오기 표시가 실제로 남아 있어도 예전 기록에 뒤늦게 적용되지 않는다', async () => {
      const { st } = await launch();
      // 표시를 적은 바로 다음 단계가 실패한다
      let after = false;
      fault.step = (s) => {
        if (after) {
          after = false;
          return 'fail';
        }
        after = s.key === 'restoreCommit';
        return 'ok';
      };
      await succeeds(st.restore(NEW()));
      heal();
      if (!st.isOpen()) await st.loadAll();
      const unit = json('settings').unit;
      await st.saveSession(mk('d', '예전'));
      const { data } = await launch();
      assert.equal(data.settings.unit, unit);
      assert.ok(ids(data.sessions).includes('d'));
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

    // 검토 6번: 끝낸 운동이 저장되기 전에 가져오면 그 운동이 진행 중인 것으로 되살아났다
    test('저장하지 못한 내용이 있으면 백업을 가져오지 않는다', async () => {
      const { st } = await launch();
      await st.saveActive(mk('w'));
      fault.step = (s) => (s.key === 'session:w' ? 'fail' : 'ok');
      st.saveSession(mk('w', '끝'));
      await st.saveActive(null);
      await assert.rejects(st.restore(NEW()), /저장하지 못한 내용/);
      assert.equal(st.isOpen(), true);
      const { data } = await launch();
      assert.deepEqual(ids(data.sessions), ['a', 'b', 'c']);
      assert.equal(data.active?.id, 'w');
    });

    test('밀린 쓰기를 가져오기 직전에 저장할 수 있으면 저장하고 가져온다', async () => {
      const { st } = await launch();
      await st.saveActive(mk('w'));
      fault.step = (s) => (s.key === 'session:w' ? 'fail' : 'ok');
      st.saveSession(mk('w', '끝'));
      await st.saveActive(null);
      heal();
      const data = await st.restore(NEW());
      assert.equal(data.active, null);
      assert.equal(assertOldOrNew(data, '가져온 뒤'), 'new');
    });

    test('아무렇게나 쓰고 실패하고 꺼져도, 저장됐다고 한 것은 모두 남는다', async () => {
      let seedNo = 1;
      const rnd = (n: number) => {
        seedNo = (seedNo * 48271) % 2147483647;
        return seedNo % n;
      };
      for (let round = 0; round < 1500; round++) {
        seed(['a', 'b'], rnd(2) * 1100);
        /** 기록마다 다시 켰을 때 나와도 되는 메모들. null은 없음 */
        const allowed = new Map<string, Set<string | null>>([
          ['a', new Set(['예전'])],
          ['b', new Set(['예전'])],
        ]);
        let { st } = await launch();
        for (let life = 0; life < 3; life++) {
          let failing = false;
          st.watchFailing((f) => (failing = f));
          fault.step = (): 'ok' | 'fail' | 'kill' => {
            const x = rnd(100);
            return x < 25 ? 'fail' : x < 27 ? 'kill' : 'ok';
          };
          for (let i = 0; i < 12 && !dead; i++) {
            const id = ['a', 'b', 'c', 'd'][rnd(4)];
            const note = rnd(4) ? `${round}.${life}.${i}` : null;
            const set = allowed.get(id) ?? new Set<string | null>([null]);
            // 마지막에 쓴 값이 맨 뒤에 오게 한다
            set.delete(note);
            allowed.set(id, set.add(note));
            await (note === null ? st.removeSession(id) : st.saveSession(mk(id, note, rnd(2) * 1100)));
            // 알림이 꺼져 있으면 마지막 값만 나와야 한다. 다른 id의 마지막 값도 이미 저장됐다
            if (!failing && !dead) {
              for (const [key, set] of allowed) allowed.set(key, new Set([[...set].at(-1)!]));
            }
          }
          const next = await launch();
          st = next.st;
          assert.equal(next.data.unreadable, 0, `${round}`);
          for (const [id, set] of allowed) {
            const got = next.data.sessions.find((s) => s.id === id)?.post?.note ?? null;
            assert.ok(set.has(got), `${round}.${life} ${id}: ${got} / ${[...set]}`);
            allowed.set(id, new Set([got]));
          }
        }
      }
    });
  });
