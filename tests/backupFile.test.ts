import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GROUP_MUSCLES } from '../src/data/exercises';
import { parseBackup } from '../src/lib/backupFile';
import type { Settings } from '../src/types';

const DEFAULTS: Settings = { unit: 'kg', restTargetSec: 180 };
const EXPORTED = new Date(2026, 11, 1, 9).getTime();

const set = (patch: object = {}) => ({
  id: 'v1',
  type: 'work',
  weight: 100,
  reps: 5,
  rpe: 8,
  done: true,
  completedAt: EXPORTED - 1000,
  restSec: 180,
  tempo: '',
  failed: false,
  pain: '',
  note: '',
  ...patch,
});
const entry = (patch: object = {}) => ({
  id: 'e1',
  exerciseId: 'squat',
  variation: '',
  equipment: { belt: true, sleeves: false, straps: false, wraps: false },
  note: '',
  sets: [set()],
  ...patch,
});
const session = (patch: object = {}) => ({
  id: 's1',
  startedAt: EXPORTED - 3600_000,
  endedAt: EXPORTED - 1000,
  pre: { sleepHours: 7, fatigue: 2, soreness: 2, stress: 1 },
  post: { sessionRpe: 8, note: '' },
  exercises: [entry()],
  ...patch,
});
const file = (patch: object = {}) => ({
  app: 'one-rm-ai',
  version: 1,
  exportedAt: EXPORTED,
  settings: { unit: 'lb', restTargetSec: 120 },
  customExercises: [],
  sessions: [session()],
  programs: [],
  ...patch,
});
const parse = (data: unknown) => parseBackup(JSON.stringify(data), DEFAULTS);

test('지금 형식의 파일은 그대로 읽는다', () => {
  const out = parse(file());
  assert.equal(out.version, 1);
  assert.deepEqual(out.sessions, [session()]);
  assert.equal(out.settings.unit, 'lb');
});

test('번호가 없는 파일은 1로 읽고, 앱이 모르는 높은 번호는 업데이트하라고 알린다', () => {
  assert.equal(parse(file({ version: undefined })).sessions.length, 1);
  assert.throws(() => parse(file({ version: 2 })), /앱을 업데이트/);
  assert.throws(() => parse(file({ version: '1' })), /형식 번호/);
  assert.throws(() => parse(file({ version: 0 })), /형식 번호/);
});

test('JSON이 아니거나 다른 앱의 파일은 거절한다', () => {
  assert.throws(() => parseBackup('기록', DEFAULTS), /JSON 파일이 아닙니다/);
  for (const v of [null, [], 'x', { app: 'other', sessions: [] }]) assert.throws(() => parse(v), /이 앱에서 내보낸/);
});

test('가져온 뒤의 내보낸 날은 파일을 내보낸 시각이고 지금을 넘지 않는다', () => {
  assert.equal(parse(file({ settings: { lastBackupAt: 5 } })).settings.lastBackupAt, EXPORTED);
  const before = Date.now();
  const future = parse(file({ exportedAt: before + 1e9 })).settings.lastBackupAt!;
  assert.ok(future >= before && future <= Date.now());
  // 내보낸 시각을 모르면 내보낸 적이 없는 것으로 둔다
  assert.equal('lastBackupAt' in parse(file({ exportedAt: undefined, settings: { lastBackupAt: 5 } })).settings, false);
});

test('예전 백업: 루틴, 부위 하나짜리 운동, 없던 항목을 지금 형식으로 읽는다', () => {
  const out = parse({
    app: 'one-rm-ai',
    exportedAt: EXPORTED,
    customExercises: [{ id: 'custom-1', name: '케이블 플라이', muscle: 'chest', custom: true }],
    routines: [{ id: 'r1', name: '상체', items: [{ exerciseId: 'bench-press', sets: [{ type: 'work', reps: 5 }] }] }],
    programs: [{ id: 'p1', name: '차례', routineIds: ['r1'] }],
    sessions: [
      {
        id: 'old',
        startedAt: EXPORTED - 1e9,
        plan: { targetRpe: 8, block: '', week: '', day: '' },
        pre: { sleepHours: 7, fatigue: null, soreness: null, stress: null, bodyWeight: 78 },
        exercises: [{ id: 'e', exerciseId: 'squat', sets: [{ id: 'v', type: 'work', weight: 100, reps: 5, done: true }] }],
      },
    ],
  });
  assert.deepEqual(out.customExercises[0].muscles, GROUP_MUSCLES.chest);
  assert.deepEqual(out.programs, [
    { id: 'r1', name: '상체', items: [{ exerciseId: 'bench-press', variation: '', sets: [{ type: 'work', reps: 5, weight: null, targetRpe: null }] }] },
  ]);
  const old = out.sessions[0];
  assert.equal(old.pre.bodyWeight, 78);
  assert.equal(old.endedAt, null);
  assert.equal(old.post, null);
  assert.equal(old.exercises[0].equipment.belt, false);
  assert.equal(old.exercises[0].sets[0].tempo, '');
  assert.equal(out.settings.restTargetSec, 180);
});

test('모양이 틀린 기록은 버리지 않고 파일을 거절하며 어디가 틀렸는지 알린다', () => {
  const cases: [object, RegExp][] = [
    [{ sessions: undefined }, /운동 기록/],
    [{ sessions: [session(), null] }, /운동 기록 2/],
    [{ sessions: [session({ startedAt: 1e300 })] }, /시작 시각/],
    [{ sessions: [session({ pre: 'x' })] }, /운동 전 입력/],
    [{ sessions: [session({ exercises: {} })] }, /운동 기록 1의 운동/],
    [{ sessions: [session({ exercises: [entry({ sets: null })] })] }, /운동 1의 세트/],
    [{ sessions: [session({ exercises: [entry({ equipment: [] })] })] }, /장비/],
    [{ sessions: [session({ exercises: [entry({ sets: [set(), set({ weight: '100' })] })] })] }, /운동 1, 세트 2의 무게/],
    [{ sessions: [session({ exercises: [entry({ sets: [set({ type: 'giant' })] })] })] }, /유형/],
    [{ sessions: [session({ exercises: [entry({ sets: [set({ note: { a: 1 } })] })] })] }, /메모/],
    [{ sessions: [session({ exercises: [entry({ sets: [set({ done: undefined })] })] })] }, /완료 표시/],
    [{ sessions: [session({ exercises: [entry({ sets: [set({ plannedReps: '5' })] })] })] }, /plannedReps/],
    [{ customExercises: {} }, /추가한 운동/],
    [{ customExercises: [{ id: 'c' }] }, /추가한 운동 1의 이름/],
    [{ programs: [{ id: 'p', name: '상체', items: [{ exerciseId: 'squat' }] }] }, /프로그램 상체, 운동 1의 세트/],
  ];
  for (const [patch, message] of cases) assert.throws(() => parse(file(patch)), message);
});

test('id가 겹치는 기록이 있으면 거절한다', () => {
  assert.throws(() => parse(file({ sessions: [session(), session({ startedAt: 1 })] })), /운동 기록 2의 id가 다른 기록과 겹침/);
});

test('설정이 객체가 아니거나 항목의 모양이 틀리면 거절한다', () => {
  for (const settings of ['kg', [], 3]) assert.throws(() => parse(file({ settings })), /설정/);
  assert.throws(() => parse(file({ settings: { unit: 'stone' } })), /무게 단위/);
  assert.throws(() => parse(file({ settings: { deloadDismissedAt: '어제' } })), /가벼운 주/);
  assert.equal(parse(file({ settings: { deloadDismissedAt: 5 } })).settings.deloadDismissedAt, 5);
  assert.throws(() => parse(file({ settings: { bodyLog: {} } })), /몸 기록/);
  assert.throws(() => parse(file({ settings: { bodyLog: [{ date: 1, weight: 70 }] } })), /몸 기록 1의 날짜/);
  assert.throws(() => parse(file({ settings: { modeByExercise: { squat: 1 } } })), /기록 방식/);
  // 없는 설정과 null은 기본값이 된다
  assert.equal(parse(file({ settings: undefined })).settings.unit, 'kg');
  assert.equal(parse(file({ settings: { restTargetSec: null } })).settings.restTargetSec, 180);
});

test('바와 원판 설정은 모양이 맞으면 그대로 두고 틀리면 거절한다', () => {
  const file = (settings: object) => JSON.stringify({ app: 'one-rm-ai', version: 1, exportedAt: EXPORTED, sessions: [], settings });
  const good = { barWeight: 15, plates: [20, 1.25], barByExercise: { squat: 25, 'leg-press': 'none', custom: 'default' } };
  const read = parseBackup(file(good), DEFAULTS).settings;
  assert.deepEqual({ barWeight: read.barWeight, plates: read.plates, barByExercise: read.barByExercise }, good);
  for (const broken of [{ barWeight: '20' }, { plates: 20 }, { plates: ['20'] }, { plates: [0] }, { barByExercise: { squat: 'ez' } }, { barByExercise: [] }]) {
    assert.throws(() => parseBackup(file(broken), DEFAULTS), /가져오지 않았습니다/, JSON.stringify(broken));
  }
});

test('묶음 id는 그대로 두고 글자가 아니면 거절한다', () => {
  const file = (groupId: unknown) => {
    const pre = {};
    const entry = { id: 'e', exerciseId: 'squat', sets: [], groupId };
    const programs = [{ id: 'p', name: '상체', items: [{ exerciseId: 'squat', variation: '', sets: [], groupId }] }];
    return { entry, programs, base: { app: 'one-rm-ai', version: 1, exportedAt: EXPORTED, settings: {} }, session: { id: 's', startedAt: EXPORTED, pre, exercises: [entry] } };
  };
  const good = file('g');
  const read = parseBackup(JSON.stringify({ ...good.base, sessions: [good.session], programs: good.programs }), DEFAULTS);
  assert.equal(read.sessions[0].exercises[0].groupId, 'g');
  assert.equal(read.programs![0].items[0].groupId, 'g');
  for (const broken of [1, '', {}]) {
    const x = file(broken);
    assert.throws(() => parseBackup(JSON.stringify({ ...x.base, sessions: [x.session] }), DEFAULTS), /운동 1의 묶음/);
    assert.throws(() => parseBackup(JSON.stringify({ ...x.base, sessions: [], programs: x.programs }), DEFAULTS), /운동 1의 묶음/);
  }
});
