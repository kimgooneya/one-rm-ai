import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bodyDelta, dateKeyFromParts, dateKeyOf, fmtDelta, latestBody, replaceBodyRecord, upsertBodyRecord, withProfile } from '../src/lib/profile';
import type { BodyRecord, Session, Settings } from '../src/types';

const base: Settings = { unit: 'kg', restTargetSec: 180 };
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const NOW = at(2026, 12, 3);

function session(startedAt: number, bodyWeight?: number | null): Session {
  return {
    id: String(startedAt),
    startedAt,
    endedAt: startedAt + 1,
    pre: { sleepHours: null, fatigue: null, soreness: null, stress: null, bodyWeight },
    post: null,
    exercises: [],
  };
}

test('날짜: 없는 날짜와 오늘보다 뒤는 받지 않는다', () => {
  assert.equal(dateKeyOf(at(2026, 3, 5, 23)), '2026-03-05');
  assert.equal(dateKeyFromParts(2026, 12, 3, NOW), '2026-12-03');
  assert.equal(dateKeyFromParts(2026, 2, 28, NOW), '2026-02-28');
  assert.equal(dateKeyFromParts(2026, 2, 30, NOW), null);
  assert.equal(dateKeyFromParts(2026, 13, 1, NOW), null);
  assert.equal(dateKeyFromParts(2026, 12, 4, NOW), null);
  assert.equal(dateKeyFromParts(2026, null, 4, NOW), null);
});

test('몸 기록은 최신순으로 두고 같은 날짜는 적은 항목만 바꾼다', () => {
  let log: BodyRecord[] = [];
  log = upsertBodyRecord(log, { date: '2026-11-20', weight: 80, muscle: null });
  log = upsertBodyRecord(log, { date: '2026-12-01', weight: 79.2, muscle: 35 });
  log = upsertBodyRecord(log, { date: '2026-11-25', weight: null, muscle: 34.6 });
  assert.deepEqual(log.map((x) => x.date), ['2026-12-01', '2026-11-25', '2026-11-20']);
  // 같은 날 골격근량만 다시 적으면 체중은 남는다
  log = upsertBodyRecord(log, { date: '2026-12-01', weight: null, muscle: 35.4 });
  assert.deepEqual(log[0], { date: '2026-12-01', weight: 79.2, muscle: 35.4 });
  assert.equal(log.length, 3);
});

test('기록을 고치면 그 날짜의 기록을 통째로 바꾸고, 날짜를 옮기면 원래 것은 없어진다', () => {
  const log: BodyRecord[] = [
    { date: '2026-12-01', weight: 79.2, muscle: 35 },
    { date: '2026-11-20', weight: 80, muscle: 34.6 },
  ];
  // 골격근량을 비우고 고치면 지워진다
  assert.deepEqual(replaceBodyRecord(log, '2026-12-01', { date: '2026-12-01', weight: 79, muscle: null })[0], {
    date: '2026-12-01',
    weight: 79,
    muscle: null,
  });
  // 날짜를 옮긴다
  assert.deepEqual(replaceBodyRecord(log, '2026-12-01', { date: '2026-11-25', weight: 79.2, muscle: 35 }).map((x) => x.date), [
    '2026-11-25',
    '2026-11-20',
  ]);
  // 옮긴 날짜에 이미 기록이 있으면 그것을 대신한다
  assert.deepEqual(replaceBodyRecord(log, '2026-12-01', { date: '2026-11-20', weight: 79.2, muscle: null }), [
    { date: '2026-11-20', weight: 79.2, muscle: null },
  ]);
});

test('최근 값과 변화량은 그 항목을 적은 기록끼리 비교한다', () => {
  const log: BodyRecord[] = [
    { date: '2026-12-01', weight: 79.2, muscle: null },
    { date: '2026-11-25', weight: null, muscle: 34.6 },
    { date: '2026-11-20', weight: 80, muscle: 34.6 },
  ];
  assert.equal(latestBody(log, 'weight'), 79.2);
  assert.equal(latestBody(log, 'muscle'), 34.6);
  assert.equal(latestBody(undefined, 'weight'), null);
  assert.equal(bodyDelta(log, 0, 'weight'), -0.8);
  assert.equal(bodyDelta(log, 0, 'muscle'), null);
  assert.equal(bodyDelta(log, 1, 'muscle'), 0);
  assert.equal(bodyDelta(log, 2, 'weight'), null);
  assert.equal(fmtDelta(-0.8), '−0.8');
  assert.equal(fmtDelta(1.25), '+1.25');
  assert.equal(fmtDelta(0), '±0');
});

test('기록이 없으면 첫 실행으로 남겨 둔다', () => {
  assert.equal(withProfile(base, [], false, NOW), base);
});

test('기록이 있던 사용자는 첫 실행 화면을 건너뛰고 운동 전 체중을 날짜별 기록으로 옮긴다', () => {
  // 최신순. 가장 최근 기록에는 체중이 없다
  const sessions = [session(at(2026, 12, 1)), session(at(2026, 11, 28), 78.2), session(at(2026, 11, 20), 80)];
  assert.deepEqual(withProfile(base, sessions, false, NOW), {
    ...base,
    onboarded: true,
    bodyLog: [
      { date: '2026-11-28', weight: 78.2, muscle: null },
      { date: '2026-11-20', weight: 80, muscle: null },
    ],
  });
  // 진행 중인 운동만 있어도 쓰던 사람이다
  assert.deepEqual(withProfile(base, [], true, NOW), { ...base, onboarded: true, bodyLog: [] });
});

test('체중 하나만 두던 설정은 오늘 기록으로 옮긴다', () => {
  const sessions = [session(at(2026, 11, 28), 78.2)];
  // 프로필에서 고친 값이 마지막 운동 전 체중과 다르면 오늘 기록으로 더한다
  assert.deepEqual(withProfile({ ...base, onboarded: true, bodyWeight: 79 }, sessions, false, NOW), {
    ...base,
    onboarded: true,
    bodyLog: [
      { date: '2026-12-03', weight: 79, muscle: null },
      { date: '2026-11-28', weight: 78.2, muscle: null },
    ],
  });
  // 같으면 더하지 않는다
  assert.deepEqual(withProfile({ ...base, onboarded: true, bodyWeight: 78.2 }, sessions, false, NOW).bodyLog, [
    { date: '2026-11-28', weight: 78.2, muscle: null },
  ]);
});

test('이미 옮긴 설정은 건드리지 않는다', () => {
  const done: Settings = { ...base, onboarded: true, bodyLog: [] };
  assert.equal(withProfile(done, [session(at(2026, 11, 28), 80)], false, NOW), done);
});
