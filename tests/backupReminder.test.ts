import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backupReminder } from '../src/lib/backupReminder';
import { DAY_MS } from '../src/lib/calc';
import type { Session } from '../src/types';

const NOW = new Date(2026, 11, 24, 12).getTime();
const session = (startedAt: number, endedAt: number | null = startedAt + 3600_000): Session => ({
  id: String(startedAt),
  startedAt,
  endedAt,
  pre: { sleepHours: null, fatigue: null, soreness: null, stress: null },
  post: null,
  exercises: [],
});
const daysAgo = (d: number) => NOW - d * DAY_MS;

test('내보낸 적이 없으면 기록이 3개일 때부터 알린다', () => {
  const three = [1, 2, 3].map((d) => session(daysAgo(d)));
  assert.equal(backupReminder([], undefined, NOW), null);
  assert.equal(backupReminder(three.slice(1), undefined, NOW), null);
  assert.deepEqual(backupReminder(three, undefined, NOW), { days: null, sessions: 3 });
});

test('내보낸 지 14일이 지나고 새 기록이 있을 때만 알린다', () => {
  const sessions = [session(daysAgo(1)), session(daysAgo(30))];
  assert.equal(backupReminder(sessions, daysAgo(14) + 1, NOW), null);
  assert.deepEqual(backupReminder(sessions, daysAgo(14), NOW), { days: 14, sessions: 1 });
  assert.equal(backupReminder([session(daysAgo(30))], daysAgo(20), NOW), null);
});

test('내보낼 때 진행 중이던 운동은 아직 내보내지 않은 기록이다', () => {
  const last = daysAgo(15);
  assert.deepEqual(backupReminder([session(last - 1000, last + 1000)], last, NOW), { days: 15, sessions: 1 });
});
