import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILTIN_EXERCISES } from '../src/data/exercises';
import { DAY_MS, WEEK_MS, bestE1rm, e1rm, groupStats, periodSummary, weekStart } from '../src/lib/calc';
import { DEFAULT_DIGEST_OPTIONS, DIGEST_QUESTIONS, MAX_DIGEST_EXERCISES, digestSessions, periodDigest, sessionDigest } from '../src/lib/digest';
import type { DigestSource } from '../src/lib/digest';
import { fmtInt, fmtNum } from '../src/lib/format';
import type { Exercise, ExerciseEntry, Session, SetEntry, Settings } from '../src/types';

// 수요일 낮. 주의 중간이라 하루 이틀 전 기록이 같은 주에 든다
const NOW = new Date(2026, 11, 23, 12).getTime();
const ALL = { ...DEFAULT_DIGEST_OPTIONS, includeNotes: true, includePain: true };

let n = 0;
function set(weight: number | null, reps: number | null, rpe: number | null, extra: Partial<SetEntry> = {}): SetEntry {
  return { id: `set-${n++}`, type: 'work', weight, reps, rpe, done: true, completedAt: null, restSec: null, tempo: '', failed: false, pain: '', note: '', ...extra };
}

function entry(exerciseId: string, sets: SetEntry[], extra: Partial<ExerciseEntry> = {}): ExerciseEntry {
  return { id: `entry-${n++}`, exerciseId, variation: '', equipment: { belt: false, sleeves: false, straps: false, wraps: false }, note: '', sets, ...extra };
}

function session(startedAt: number, exercises: ExerciseEntry[], extra: Partial<Session> = {}): Session {
  return {
    id: `session-${n++}`,
    startedAt,
    endedAt: startedAt + 3600_000,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null },
    post: null,
    exercises,
    ...extra,
  };
}

function source(sessions: Session[], custom: Exercise[] = [], settings: Partial<Settings> = {}): DigestSource {
  const map = new Map([...BUILTIN_EXERCISES, ...custom].map((x) => [x.id, x]));
  return {
    sessions,
    settings: { unit: 'kg', restTargetSec: 180, ...settings },
    exerciseById: (id) => map.get(id),
    exerciseName: (id) => map.get(id)?.name ?? '삭제된 운동',
  };
}

const lineWith = (text: string, part: string) => text.split('\n').find((x) => x.includes(part)) ?? assert.fail(`"${part}"가 든 줄이 없음\n${text}`);

test('기간 요약의 숫자는 calc.ts의 결과와 같다', () => {
  const sessions = [
    session(NOW - DAY_MS, [entry('squat', [set(60, 5, null, { type: 'warmup' }), set(110, 5, 8), set(110, 5, 9)])]),
    session(NOW - WEEK_MS, [entry('squat', [set(115, 5, 8)])]),
    session(NOW - 2 * WEEK_MS, [entry('squat', [set(100, 5, 8)]), entry('bench-press', [set(80, 5, 6)])]),
  ];
  const src = source(sessions);
  const text = periodDigest(src, 4, NOW);
  const sum = periodSummary(sessions, 0, NOW);
  assert.ok(lineWith(text, '- 운동 3회').includes(`평균 60분, 본운동 ${sum.sets}세트, 볼륨 ${fmtInt(sum.volume)}kg`));
  const v = (w: number) => fmtNum(e1rm(w, 5, 8));
  const line = lineWith(text, '- e1RM 1');
  assert.ok(line.includes(`${v(100)}(12/9)→${v(110)}(12/22)`), line);
  assert.ok(line.includes(`최고 ${fmtNum(bestE1rm(sessions, 'squat'))}(12/16)`), line);
  // 하체 유효 세트: 주별로 calc.ts의 값과 같고, 첫 기록이 있는 주부터 적는다
  const weekly = [2, 1, 0].map((ago) => {
    const from = weekStart(NOW) - ago * WEEK_MS;
    return groupStats(sessions, src.exerciseById, from, from + WEEK_MS).legs?.effectiveSets ?? 0;
  });
  assert.deepEqual(weekly, [1, 1, 2]);
  assert.ok(text.includes(`- 하체: ${weekly.join(', ')}`));
  assert.ok(lineWith(text, '유효 세트가 없는 부위').includes('가슴'));
  assert.ok(text.includes('앱의 첫 기록이 2026.12.09'));
});

test('기간 밖의 기록은 넣지 않는다', () => {
  const recent = session(NOW - DAY_MS, [entry('squat', [set(100, 5, 8)])]);
  const old = session(NOW - 6 * WEEK_MS, [entry('deadlift', [set(150, 5, 8)])]);
  assert.deepEqual(digestSessions([recent, old], 4, NOW), [recent]);
  assert.ok(!periodDigest(source([recent, old]), 4, NOW).includes('데드리프트'));
  assert.ok(periodDigest(source([recent, old]), 8, NOW).includes('데드리프트'));
});

test('목표와 수행의 차이, 미달, 실패, 증량 보류 까닭을 적는다', () => {
  const sets = [
    set(100, 5, 9, { plannedRpe: 8, plannedReps: 5 }),
    set(100, 4, 8, { plannedRpe: 8, plannedReps: 5 }),
    set(100, 0, 10, { plannedRpe: 8, plannedReps: 5, failed: true }),
    set(100, 5, null, { plannedRpe: 8, plannedReps: 5 }),
  ];
  const line = lineWith(periodDigest(source([session(NOW, [entry('squat', sets)])]), 4, NOW), '- 전체 목표 비교');
  assert.ok(line.includes('수행−목표 RPE 평균 +1(3세트 중 2세트 초과)'), line);
  assert.ok(line.includes('계획 미달 2/4세트'), line);
  assert.ok(line.includes('실패 1세트'), line);
  assert.ok(line.includes('증량 보류(실패 1, 횟수 미달 1, 목표 RPE 초과 1, RPE 기록 없음 1)'), line);
});

test('메모와 통증은 켰을 때만 들어간다', () => {
  const x = session(
    NOW,
    [entry('squat', [set(100, 5, 8, { note: '세트메모', pain: '무릎안쪽' })], { note: '운동메모' })],
    { post: { sessionRpe: 8, note: '세션\n메모' } },
  );
  const src = source([x]);
  for (const make of [(o = DEFAULT_DIGEST_OPTIONS) => periodDigest(src, 4, NOW, o), (o = DEFAULT_DIGEST_OPTIONS) => sessionDigest(src, x, o)]) {
    const plain = make();
    for (const secret of ['세트메모', '운동메모', '세션 메모', '무릎안쪽']) {
      assert.ok(!plain.includes(secret), secret);
      assert.ok(make(ALL).includes(secret), secret);
    }
    assert.ok(plain.includes('메모와 통증 기록은 이 요약에 넣지 않음'));
    const notesOnly = make({ ...DEFAULT_DIGEST_OPTIONS, includeNotes: true });
    assert.ok(notesOnly.includes('세트메모') && !notesOnly.includes('무릎안쪽'));
    const painOnly = make({ ...DEFAULT_DIGEST_OPTIONS, includePain: true });
    assert.ok(painOnly.includes('무릎안쪽') && !painOnly.includes('메모:') && !painOnly.includes('세트메모'));
  }
});

test('id는 어떤 요약에도 들어가지 않는다', () => {
  const x = session(NOW, [entry('squat', [set(100, 5, 8)], { programId: 'program-1' })], { programIds: ['program-1'] });
  for (const text of [periodDigest(source([x]), 4, NOW, ALL), sessionDigest(source([x]), x, ALL)]) {
    for (const id of [x.id, x.exercises[0].id, x.exercises[0].sets[0].id, 'squat', 'program-1']) assert.ok(!text.includes(id), id);
  }
});

test('기록이 없으면 없다고 적는다', () => {
  const text = periodDigest(source([]), 12, NOW);
  assert.ok(text.includes('이 기간에 저장된 운동 기록이 없음'));
  assert.ok(text.includes('체중: 이 기간에 기록 없음'));
  assert.ok(!text.includes('0세트'));
});

test('자료가 적거나 빠졌으면 밝힌다', () => {
  const text = periodDigest(source([session(NOW, [entry('squat', [set(100, 5, null)])], { endedAt: null })]), 4, NOW);
  for (const part of ['기록이 1회뿐이라', '운동 시간 기록 없음', '수면 기록 없음', '피로도 기록 없음', '세션 RPE 기록 없음', '1회뿐이라 추이 없음', '함께 적은 세트 없음', '계획값 있는 세트 없음', 'RPE를 적지 않은 1세트']) {
    assert.ok(text.includes(part), part);
  }
});

test('맨몸 운동과 시간 기준 운동은 e1RM 대신 최다 횟수와 최장 시간을 적는다', () => {
  const at = (ts: number, reps: number, holdSec: number) =>
    session(ts, [entry('pull-up', [set(null, reps, 8), set(10, 5, 8)]), entry('plank', [set(null, null, 8, { holdSec, plannedHoldSec: 60 })])]);
  const now = at(NOW, 10, 75);
  const src = source([now, at(NOW - WEEK_MS, 8, 45)]);
  const text = periodDigest(src, 4, NOW);
  assert.ok(text.includes('한 세트 최다 횟수 8회(12/16)→10회(12/23), 최고 10회(12/23), 추가 무게 최고 10kg'));
  assert.ok(text.includes('한 세트 최장 시간 0:45(12/16)→1:15(12/23)'));
  assert.ok(text.includes('계획 미달 1/2세트'));
  assert.ok(!text.includes('- e1RM 1') && !text.includes('- e1RM 없음'));
  const one = sessionDigest(src, now);
  assert.ok(one.includes('맨몸 × 10 @8') && one.includes('+10kg × 5 @8') && one.includes('맨몸 × 1:15 @8'));
  assert.ok(!one.includes(', e1RM '));
});

test('지운 운동도 이름이 남고, 목록에 없는 운동도 깨지지 않는다', () => {
  const custom: Exercise = { id: 'custom-1', name: '케이블 크런치', muscles: ['abs'], custom: true, deleted: true };
  const x = session(NOW, [entry('custom-1', [set(40, 10, 8)]), entry('custom-gone', [set(20, 10, 8)])]);
  for (const text of [periodDigest(source([x], [custom]), 4, NOW), sessionDigest(source([x], [custom]), x)]) {
    assert.ok(text.includes('케이블 크런치') && text.includes('삭제된 운동'));
    assert.ok(!text.includes('undefined') && !text.includes('NaN'));
  }
});

test('체중은 기간 안의 기록으로 변화를 적는다', () => {
  const bodyLog = [
    { date: '2026-12-20', weight: 78.4, muscle: null },
    { date: '2026-12-10', weight: null, muscle: 35 },
    { date: '2026-12-01', weight: 79, muscle: null },
    { date: '2026-01-01', weight: 90, muscle: null },
  ];
  assert.ok(periodDigest(source([], [], { bodyLog }), 4, NOW).includes('체중: 79kg(2026.12.01)→78.4kg(2026.12.20) −0.6'));
});

test('기록 하나의 요약은 세트를 모두 적고 바로 앞 기록을 붙인다', () => {
  const prev = session(NOW - WEEK_MS, [entry('squat', [set(100, 5, 8)])]);
  const x = session(NOW, [
    entry('squat', [set(60, 5, null, { type: 'warmup' }), set(105, 5, 9, { plannedRpe: 8, restSec: 180 })], { variation: '로우바' }),
    entry('bench-press', [set(80, 5, 8)]),
  ]);
  // 나중 기록은 지난번으로 쓰지 않는다
  const later = session(NOW + DAY_MS, [entry('squat', [set(200, 5, 8)])]);
  const text = sessionDigest(source([later, x, prev]), x);
  assert.ok(text.includes('[스쿼트] 로우바'));
  assert.ok(text.includes('1) 워밍업 60kg × 5 @-'));
  assert.ok(text.includes('2) 본세트 105kg × 5 @9 · 휴식 3:00 · 목표 RPE 8 초과 · 증량 보류(목표 RPE 초과)'));
  assert.ok(text.includes(`- 지난번 2026.12.16: 100kg × 5 @8, e1RM ${fmtNum(e1rm(100, 5, 8))}`));
  assert.ok(text.includes('지난번: 이전 기록 없음'));
  assert.ok(!text.includes('200kg'));
});

test('나중에 생긴 필드가 없는 예전 기록도 요약한다', () => {
  // 세트 메모와 통증 같은 선택 항목, 계획값, 버틴 시간이 없던 기록
  const old = { id: 'o', type: 'work', weight: 100, reps: 5, rpe: 8, done: true, completedAt: null, restSec: null } as unknown as SetEntry;
  const x = session(NOW, [entry('squat', [old])], { pre: { sleepHours: 7, fatigue: 2, soreness: 2, stress: 2, bodyWeight: 80 } });
  for (const text of [periodDigest(source([x]), 4, NOW, ALL), sessionDigest(source([x]), x, ALL)]) {
    assert.ok(text.includes('100kg × 5 @8'));
    assert.ok(!text.includes('undefined') && !text.includes('NaN'));
  }
});

test('질문을 고르면 그 질문이 들어가고 기본은 첫 번째다', () => {
  const x = session(NOW, [entry('squat', [set(100, 5, 8)])]);
  assert.ok(periodDigest(source([x]), 4, NOW).includes(DIGEST_QUESTIONS[0].period));
  for (const q of DIGEST_QUESTIONS) {
    assert.ok(periodDigest(source([x]), 4, NOW, { ...DEFAULT_DIGEST_OPTIONS, question: q.id }).includes(q.period));
    assert.ok(sessionDigest(source([x]), x, { ...DEFAULT_DIGEST_OPTIONS, question: q.id }).includes(q.session));
  }
});

test('바쁜 12주도 4,000자를 넘지 않고, 줄인 운동 수를 밝힌다', () => {
  // 주 5회, 한 번에 6개 운동, 운동마다 5세트. 35개 운동을 돌아가며 쓴다
  const sessions: Session[] = [];
  for (let day = 0; day < 12 * 7; day++) {
    const at = NOW - day * DAY_MS;
    if (day % 7 >= 5) continue;
    const exercises = Array.from({ length: 6 }, (_, i) => {
      const ex = BUILTIN_EXERCISES[(day * (i % 2 ? 1 : 5) + i * 7) % BUILTIN_EXERCISES.length];
      return entry(
        ex.id,
        Array.from({ length: 5 }, (_, k) =>
          set(102.5 + (day % 9) * 2.5, ex.timed ? null : 5 + (k % 3), [7.5, 8, 9, null, 10][(k + day) % 5], {
            holdSec: ex.timed ? 60 + day : null,
            plannedHoldSec: ex.timed ? 90 : null,
            plannedReps: ex.timed ? null : 6,
            plannedRpe: 8,
            failed: (k + day) % 11 === 0,
            note: '무릎이 안쪽으로 모이지 않게 천천히 내려가기. '.repeat(10),
            pain: '왼쪽 어깨 앞쪽이 뻐근함. '.repeat(10),
          }),
        ),
      );
    });
    sessions.push(session(at, exercises, { pre: { sleepHours: 6.5, fatigue: 3, soreness: 3, stress: 2 }, post: { sessionRpe: 8, note: '' } }));
  }
  const bodyLog = [
    { date: '2026-12-20', weight: 78.4, muscle: null },
    { date: '2026-10-10', weight: 79.2, muscle: null },
  ];
  const src = source(sessions, [], { bodyLog });
  const text = periodDigest(src, 12, NOW);
  assert.ok(text.length < 4000, `${text.length}자`);
  const total = new Set(sessions.flatMap((x) => x.exercises.map((e) => e.exerciseId))).size;
  assert.ok(total > MAX_DIGEST_EXERCISES);
  assert.ok(text.includes(`그 밖에 ${total - MAX_DIGEST_EXERCISES}개 운동`));
  assert.ok(text.includes(`${MAX_DIGEST_EXERCISES}. `) && !text.includes(`\n${MAX_DIGEST_EXERCISES + 1}. `));
  // 메모와 통증을 켜도 끝없이 길어지지 않는다
  const all = periodDigest(src, 12, NOW, ALL);
  assert.ok(all.includes('개 중 최근 10개'));
  assert.ok(all.length < 7000, `${all.length}자`);
  console.log(`기본 ${text.length}자, 메모와 통증 포함 ${all.length}자`);
});
