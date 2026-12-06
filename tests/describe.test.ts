import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryTags, sessionExerciseNames, setDetails, setSummary } from '../src/lib/describe';
import type { ExerciseEntry, Session, SetEntry } from '../src/types';

function set(patch: Partial<SetEntry> = {}): SetEntry {
  return {
    id: 's',
    type: 'work',
    weight: 100,
    reps: 5,
    rpe: 8,
    done: true,
    completedAt: 1000,
    restSec: null,
    tempo: '',
    failed: false,
    pain: '',
    note: '',
    ...patch,
  };
}

function entry(patch: Partial<ExerciseEntry> = {}): ExerciseEntry {
  return {
    id: 'e',
    exerciseId: 'squat',
    variation: '',
    equipment: { belt: false, sleeves: false, straps: false, wraps: false },
    note: '',
    sets: [],
    ...patch,
  };
}

test('setSummary는 무게와 횟수를 한 줄로 쓰고 빈 값은 -로 둔다', () => {
  assert.equal(setSummary(set({ weight: 102.5 }), 'kg'), '102.5kg × 5');
  assert.equal(setSummary(set({ weight: null, reps: null }), 'lb'), '-lb × -');
});

test('setDetails는 입력된 항목만 정해진 순서로 낸다', () => {
  assert.deepEqual(setDetails(set(), 'kg'), []);
  assert.deepEqual(
    setDetails(set({ restSec: 185, tempo: '3-1-1-0', failed: true, pain: '무릎', note: '느림' }), 'kg'),
    ['휴식 3:05', '템포 3-1-1-0', '실패', '통증: 무릎', '느림'],
  );
});

test('setDetails는 계획과 다르게 수행한 세트에만 계획값을 붙인다', () => {
  assert.deepEqual(setDetails(set({ plannedWeight: 100, plannedReps: 5 }), 'kg'), []);
  assert.deepEqual(setDetails(set({ reps: 4, plannedWeight: 100, plannedReps: 5 }), 'kg'), ['계획 100kg × 5']);
  // 계획값이 한쪽만 있으면 나머지는 수행값으로 채운다
  assert.deepEqual(setDetails(set({ weight: 105, plannedWeight: 100 }), 'kg'), ['계획 100kg × 5']);
  // 완료하지 않은 세트는 계획과 비교하지 않는다
  assert.deepEqual(setDetails(set({ done: false, reps: 4, plannedReps: 5 }), 'kg'), []);
});

test('setDetails는 수행 RPE를 적은 세트에 목표 RPE를 붙이고, 넘었으면 초과라고 적는다', () => {
  assert.deepEqual(setDetails(set({ plannedRpe: 8 }), 'kg'), ['목표 RPE 8']);
  assert.deepEqual(setDetails(set({ plannedRpe: 8, rpe: 9 }), 'kg'), ['목표 RPE 8 초과']);
  // 수행 RPE를 적기 전에는 RPE 칸에 목표가 보이므로 붙이지 않는다
  assert.deepEqual(setDetails(set({ plannedRpe: 8, rpe: null }), 'kg'), []);
});

test('entryTags는 변형 뒤에 사용한 장비를 정해진 순서로 붙인다', () => {
  assert.equal(entryTags(entry()), '');
  assert.equal(
    entryTags(entry({ variation: '로우바', equipment: { belt: true, sleeves: false, straps: true, wraps: true } })),
    '로우바 · 벨트 · 손목 랩 · 스트랩',
  );
});

test('sessionExerciseNames는 같은 운동을 한 번만 낸다', () => {
  const session: Session = {
    id: 'a',
    startedAt: 0,
    endedAt: null,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null, bodyWeight: null },
    post: null,
    exercises: [entry({ exerciseId: 'squat' }), entry({ exerciseId: 'bench' }), entry({ exerciseId: 'squat' })],
  };
  assert.deepEqual(sessionExerciseNames(session, (id) => id.toUpperCase()), ['SQUAT', 'BENCH']);
});
