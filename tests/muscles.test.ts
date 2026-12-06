import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILTIN_EXERCISES } from '../src/data/exercises';
import { applyMuscleEdits, cleanMuscles, normalizeExercise, toggleMuscle } from '../src/lib/muscles';
import type { Exercise } from '../src/types';

test('부위 목록을 정해진 순서로 맞추고 비면 기타가 된다', () => {
  assert.deepEqual(cleanMuscles(['glutes', 'lats', 'glutes']), ['lats', 'glutes']);
  assert.deepEqual(cleanMuscles(['other', 'midChest']), ['midChest']);
  assert.deepEqual(cleanMuscles(['모르는 부위']), ['other']);
  assert.deepEqual(cleanMuscles([]), ['other']);
  assert.deepEqual(cleanMuscles(undefined), ['other']);
});

test('자세한 부위를 나누기 전의 값은 그 구분의 부위 전부로 바꾼다', () => {
  assert.deepEqual(cleanMuscles(['chest', 'triceps']), ['upperChest', 'midChest', 'lowerChest', 'triceps']);
  assert.deepEqual(cleanMuscles(['back', 'hamstrings', 'glutes']), ['traps', 'lats', 'midBack', 'erectors', 'hamstrings', 'glutes']);
  assert.deepEqual(cleanMuscles(['shoulders']), ['frontDelts', 'sideDelts', 'rearDelts']);
  assert.deepEqual(cleanMuscles(['core']), ['abs', 'obliques']);
  // 이름이 그대로인 부위는 그대로다
  assert.deepEqual(cleanMuscles(['quads', 'calves', 'biceps']), ['biceps', 'quads', 'calves']);
});

test('부위 칩을 누르면 더하거나 빼고, 기타는 혼자만 남는다', () => {
  assert.deepEqual(toggleMuscle(['hamstrings'], 'lats'), ['lats', 'hamstrings']);
  assert.deepEqual(toggleMuscle(['lats', 'hamstrings'], 'lats'), ['hamstrings']);
  assert.deepEqual(toggleMuscle(['other'], 'midChest'), ['midChest']);
  assert.deepEqual(toggleMuscle(['midChest', 'triceps'], 'other'), ['other']);
  // 마지막 하나를 빼면 기타가 된다
  assert.deepEqual(toggleMuscle(['midChest'], 'midChest'), ['other']);
});

test('부위를 하나만 두던 때의 운동을 지금 형식으로 맞춘다', () => {
  const old = { id: 'custom-1', name: '케이블 크런치', muscle: 'core', custom: true } as unknown as Exercise;
  assert.deepEqual(normalizeExercise(old), { id: 'custom-1', name: '케이블 크런치', muscles: ['abs', 'obliques'], custom: true });
  const now: Exercise = { id: 'custom-2', name: '굿모닝', muscles: ['erectors', 'hamstrings'], custom: true };
  assert.deepEqual(normalizeExercise(now), now);
});

test('사용자가 고친 부위를 운동 목록에 입힌다', () => {
  const list: Exercise[] = [
    { id: 'deadlift', name: '데드리프트', muscles: ['hamstrings'] },
    { id: 'squat', name: '스쿼트', muscles: ['quads'] },
  ];
  assert.equal(applyMuscleEdits(list, undefined), list);
  const edited = applyMuscleEdits(list, { deadlift: ['hamstrings', 'glutes', 'erectors'] });
  assert.deepEqual(edited[0].muscles, ['erectors', 'hamstrings', 'glutes']);
  assert.deepEqual(edited[1].muscles, ['quads']);
});

test('기본 운동의 부위는 정해진 순서로 하나 이상 적혀 있다', () => {
  for (const x of BUILTIN_EXERCISES) assert.deepEqual(x.muscles, cleanMuscles(x.muscles), x.name);
  const deadlift = BUILTIN_EXERCISES.find((x) => x.id === 'deadlift')!;
  assert.deepEqual(deadlift.muscles, ['erectors', 'hamstrings', 'glutes']);
});
