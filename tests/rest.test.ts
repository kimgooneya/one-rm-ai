import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restEndsAt, restSecBefore, restState, restTargetFor, withDefaultRestTarget, withRestTarget } from '../src/lib/rest';
import type { Session, SetEntry, Settings } from '../src/types';

const T0 = 1_700_000_000_000;

function set(completedAt: number | null): SetEntry {
  return {
    id: String(Math.random()),
    type: 'work',
    weight: 100,
    reps: 5,
    rpe: null,
    done: completedAt != null,
    completedAt,
    restSec: null,
    tempo: '',
    failed: false,
    pain: '',
    note: '',
  };
}

function session(sets: Record<string, (number | null)[]>, restStoppedAt?: number | null): Session {
  return {
    id: 's',
    startedAt: T0,
    endedAt: null,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null, bodyWeight: null },
    post: null,
    restStoppedAt,
    exercises: Object.entries(sets).map(([exerciseId, times]) => ({
      id: `e-${exerciseId}`,
      exerciseId,
      variation: '',
      equipment: { belt: false, sleeves: false, straps: false, wraps: false },
      note: '',
      sets: times.map(set),
    })),
  };
}

const settings: Settings = { unit: 'kg', restTargetSec: 180 };

test('운동별 휴식 시간: 따로 정하지 않은 운동은 기본값을 쓴다', () => {
  const s = withRestTarget(settings, 'squat', 300);
  assert.equal(restTargetFor(s, 'squat'), 300);
  assert.equal(restTargetFor(s, 'curl'), 180);
  assert.equal(restTargetFor(s, null), 180);
  // 예전 설정에는 restByExercise가 없다
  assert.equal(restTargetFor(settings, 'squat'), 180);
});

test('운동별 휴식 시간: 한 운동을 바꿔도 다른 운동과 기본값은 그대로다', () => {
  const s = withRestTarget(withRestTarget(settings, 'squat', 300), 'curl', 60);
  assert.deepEqual(s.restByExercise, { squat: 300, curl: 60 });
  assert.equal(s.restTargetSec, 180);
  assert.equal(restTargetFor(withDefaultRestTarget(s, 120), 'squat'), 300);
});

test('휴식 시간은 30초에서 15분 사이로 제한한다', () => {
  assert.equal(restTargetFor(withRestTarget(settings, 'squat', 0), 'squat'), 30);
  assert.equal(restTargetFor(withRestTarget(settings, 'squat', 5000), 'squat'), 900);
  assert.equal(withDefaultRestTarget(settings, 0).restTargetSec, 30);
});

test('휴식 타이머: 완료한 세트가 없으면 흐르지 않는다', () => {
  const r = restState(session({ squat: [null, null] }), T0 + 60_000);
  assert.equal(r.since, null);
  assert.equal(r.running, false);
  assert.equal(r.elapsedSec, 0);
});

test('휴식 타이머: 마지막으로 완료한 세트부터 흐르고 그 세트의 운동을 따른다', () => {
  const r = restState(session({ squat: [T0, T0 + 200_000], curl: [T0 + 100_000, null] }), T0 + 245_000);
  assert.equal(r.since, T0 + 200_000);
  assert.equal(r.exerciseId, 'squat');
  assert.equal(r.running, true);
  assert.equal(r.elapsedSec, 45);
});

test('휴식 타이머: 휴식 중지를 누르면 0:00으로 멈춘다', () => {
  const ses = session({ squat: [T0, null] }, T0 + 90_000);
  for (const now of [T0 + 90_000, T0 + 500_000]) {
    const r = restState(ses, now);
    assert.equal(r.running, false);
    assert.equal(r.elapsedSec, 0);
  }
});

test('휴식 타이머: 휴식 중지 뒤에 세트를 완료하면 다시 0부터 흐른다', () => {
  const r = restState(session({ squat: [T0, T0 + 150_000] }, T0 + 90_000), T0 + 160_000);
  assert.equal(r.running, true);
  assert.equal(r.elapsedSec, 10);
});

test('세트에 기록할 휴식 시간: 휴식 중지를 눌렀으면 그때까지, 아니면 완료 시각까지', () => {
  assert.equal(restSecBefore(session({ squat: [null] }), T0 + 10_000, 'next'), null);
  assert.equal(restSecBefore(session({ squat: [T0, null] }), T0 + 150_000, 'next'), 150);
  assert.equal(restSecBefore(session({ squat: [T0, null] }, T0 + 90_000), T0 + 150_000, 'next'), 90);
});

test('알림을 예약할 시각: 마지막 세트 완료 시각에 그 운동의 휴식 시간을 더한다', () => {
  const s = withRestTarget(settings, 'curl', 60);
  assert.equal(restEndsAt(session({ squat: [T0, null] }), s), T0 + 180_000);
  assert.equal(restEndsAt(session({ squat: [T0], curl: [T0 + 50_000] }), s), T0 + 110_000);
});

test('알림을 예약할 시각: 쉬는 중이 아니면 없다', () => {
  assert.equal(restEndsAt(null, settings), null);
  assert.equal(restEndsAt(session({ squat: [null] }), settings), null);
  assert.equal(restEndsAt(session({ squat: [T0, null] }, T0 + 90_000), settings), null);
});
