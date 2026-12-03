import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPaused, pauseSession, resumeSession, sessionDurationSec, splitHoursMinutes, withDuration } from '../src/lib/duration';
import { restState } from '../src/lib/rest';
import type { Session, SetEntry } from '../src/types';

const T0 = 1_700_000_000_000;
const MIN = 60_000;

function doneSet(completedAt: number): SetEntry {
  return {
    id: 'v',
    type: 'work',
    weight: 100,
    reps: 5,
    rpe: null,
    done: true,
    completedAt,
    restSec: null,
    tempo: '',
    failed: false,
    pain: '',
    note: '',
  };
}

function session(patch: Partial<Session> = {}): Session {
  return {
    id: 's',
    startedAt: T0,
    endedAt: null,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null },
    post: null,
    exercises: [],
    ...patch,
  };
}

test('운동 시간: 진행 중이면 지금까지, 끝났으면 끝난 시각까지', () => {
  assert.equal(sessionDurationSec(session(), T0 + 10 * MIN), 600);
  assert.equal(sessionDurationSec(session({ endedAt: T0 + 30 * MIN })), 1800);
  assert.equal(sessionDurationSec(session()), null);
});

test('운동 시간: 일시 중지한 동안은 흐르지 않는다', () => {
  const paused = pauseSession(session(), T0 + 10 * MIN);
  assert.equal(isPaused(paused), true);
  assert.equal(sessionDurationSec(paused, T0 + 25 * MIN), 600);
  const resumed = resumeSession(paused, T0 + 25 * MIN);
  assert.equal(isPaused(resumed), false);
  assert.equal(resumed.pausedMs, 15 * MIN);
  assert.equal(sessionDurationSec(resumed, T0 + 30 * MIN), 900);
});

test('운동 시간: 여러 번 멈춘 시간은 더해진다', () => {
  let ses = resumeSession(pauseSession(session(), T0 + 5 * MIN), T0 + 10 * MIN);
  ses = resumeSession(pauseSession(ses, T0 + 20 * MIN), T0 + 22 * MIN);
  assert.equal(ses.pausedMs, 7 * MIN);
  assert.equal(sessionDurationSec({ ...ses, endedAt: T0 + 60 * MIN }), 53 * 60);
});

test('일시 중지: 이미 멈춰 있으면 그대로, 멈춰 있지 않으면 다시 시작해도 그대로', () => {
  const paused = pauseSession(session(), T0 + MIN);
  assert.equal(pauseSession(paused, T0 + 2 * MIN), paused);
  const running = session();
  assert.equal(resumeSession(running, T0 + MIN), running);
});

test('일시 중지: 흐르던 휴식 타이머도 끝낸다', () => {
  const resting = session({
    exercises: [{ id: 'e', exerciseId: 'squat', variation: '', equipment: { belt: false, sleeves: false, straps: false, wraps: false }, note: '', sets: [doneSet(T0 + MIN)] }],
  });
  assert.equal(restState(resting, T0 + 2 * MIN).running, true);
  const paused = pauseSession(resting, T0 + 2 * MIN);
  assert.equal(restState(paused, T0 + 3 * MIN).running, false);
  // 쉬는 중이 아니면 휴식 상태는 건드리지 않는다
  assert.equal(pauseSession(session(), T0 + MIN).restStoppedAt, undefined);
});

test('운동 시간 고치기: 시작 시각은 두고 끝난 시각을 옮긴다', () => {
  const edited = withDuration(session({ endedAt: T0 + 30 * MIN }), 45 * 60);
  assert.equal(edited.startedAt, T0);
  assert.equal(sessionDurationSec(edited), 45 * 60);
  // 멈춰 둔 시간이 있는 기록도 고친 시간이 그대로 나온다
  const withPause = withDuration(session({ endedAt: T0 + 60 * MIN, pausedMs: 10 * MIN }), 20 * 60);
  assert.equal(sessionDurationSec(withPause), 20 * 60);
});

test('시간과 분으로 나누기', () => {
  assert.deepEqual(splitHoursMinutes(3725), { hours: 1, minutes: 2 });
  assert.deepEqual(splitHoursMinutes(59), { hours: 0, minutes: 0 });
});
