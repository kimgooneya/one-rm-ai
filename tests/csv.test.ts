import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILTIN_EXERCISES } from '../src/data/exercises';
import { sessionsToCsv } from '../src/lib/csv';
import type { ExerciseEntry, Session, SetEntry } from '../src/types';

const START = new Date(2026, 11, 3, 18, 5).getTime();

function set(patch: Partial<SetEntry> = {}): SetEntry {
  return {
    id: 's',
    type: 'work',
    weight: 100,
    reps: 5,
    rpe: 10,
    done: true,
    completedAt: START,
    restSec: null,
    tempo: '',
    failed: false,
    pain: '',
    note: '',
    ...patch,
  };
}

function session(exerciseId: string, sets: SetEntry[], patch: Partial<ExerciseEntry> = {}, note = '', startedAt = START): Session {
  return {
    id: 'x',
    startedAt,
    endedAt: startedAt + 1,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null },
    post: { sessionRpe: null, note },
    exercises: [
      { id: 'e', exerciseId, variation: '', equipment: { belt: false, sleeves: false, straps: false, wraps: false }, note: '', sets, ...patch },
    ],
  };
}

const byId = (id: string) => BUILTIN_EXERCISES.find((x) => x.id === id);
const csv = (...sessions: Session[]) => sessionsToCsv(sessions, 'kg', byId, (id) => byId(id)?.name ?? '삭제된 운동');
/** 머리글을 뺀 줄들 */
const rows = (...sessions: Session[]) => csv(...sessions).split('\r\n').slice(1, -1);

test('BOM과 한국어 머리글로 시작하고 줄은 CRLF로 끝난다', () => {
  assert.equal(
    csv(),
    '\uFEFF날짜,시작 시각,운동,세트 번호,세트 유형,무게,단위,횟수,버틴 시간(초),목표 RPE,수행 RPE,추정 1RM,휴식(초),템포,실패,통증,세트 메모,변형,운동 메모,세션 메모,묶음\r\n',
  );
});

test('완료한 세트마다 한 줄이고 세트 번호는 화면과 같다', () => {
  const out = rows(
    session('squat', [
      set({ type: 'warmup', weight: 60 }),
      set({ done: false }),
      set({ type: 'top', weight: 122.5, plannedRpe: 8, rpe: 8.5, restSec: 180, tempo: '3-1-1-0', failed: true }),
    ], { variation: '로우바' }),
  );
  assert.deepEqual(out, [
    '2026-12-03,18:05,스쿼트,1,워밍업,60,kg,5,,,10,,,,,,,로우바,,,',
    '2026-12-03,18:05,스쿼트,3,탑세트,122.5,kg,5,,8,8.5,148.7,180,3-1-1-0,실패,,,로우바,,,',
  ]);
});

test('오래된 기록부터 적는다', () => {
  const out = rows(session('squat', [set()]), session('squat', [set()], {}, '', START - 86400_000));
  assert.deepEqual(out.map((r) => r.slice(0, 10)), ['2026-12-02', '2026-12-03']);
});

test('쉼표, 따옴표, 줄바꿈이 든 글자는 따옴표로 감싼다', () => {
  const out = csv(session('squat', [set({ note: '무릎, "살짝"' })], { note: '첫 줄\n둘째 줄' }));
  assert.ok(out.endsWith(',"무릎, ""살짝""",,"첫 줄\n둘째 줄",,\r\n'));
});

test('수식으로 읽힐 글자는 막고 음수 무게는 숫자로 둔다', () => {
  const [row] = rows(session('squat', [set({ weight: -20, pain: '-무릎', note: '=HYPERLINK("a","b")' })], { variation: '@x', note: '+1' }, '\t=1'));
  assert.equal(row, `2026-12-03,18:05,스쿼트,1,본세트,-20,kg,5,,,10,,,,,'-무릎,"'=HYPERLINK(""a"",""b"")",'@x,'+1,'\t=1,`);
});

test('맨몸 운동과 시간 기준 운동은 추정 1RM을 비운다', () => {
  const [added, bare] = rows(session('pull-up', [set({ weight: 10 }), set({ weight: null })]));
  assert.equal(added, '2026-12-03,18:05,풀업,1,본세트,10,kg,5,,,10,,,,,,,,,,');
  assert.equal(bare, '2026-12-03,18:05,풀업,2,본세트,,kg,5,,,10,,,,,,,,,,');
  const [hold] = rows(session('plank', [set({ weight: null, reps: null, holdSec: 75, rpe: null })]));
  assert.equal(hold, '2026-12-03,18:05,플랭크,1,본세트,,kg,,75,,,,,,,,,,,,');
});

test('운동 목록에 없는 운동도 빠뜨리지 않는다', () => {
  assert.match(rows(session('gone', [set()]))[0], /,삭제된 운동,1,/);
});

test('묶어서 한 운동은 묶음 칸의 번호가 같다', () => {
  const [a] = session('squat', [set()], { groupId: 'g' }).exercises;
  const [b] = session('plank', [set()], { groupId: 'g' }).exercises;
  const [alone] = session('deadlift', [set()], { groupId: 'left' }).exercises;
  const out = rows({ ...session('squat', []), exercises: [a, b, alone] });
  assert.deepEqual(out.map((r) => r.slice(r.lastIndexOf(',') + 1)), ['1', '1', '']);
});
