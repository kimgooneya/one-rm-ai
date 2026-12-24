import assert from 'node:assert/strict';
import { test } from 'node:test';
import { todayReason, todayWeight } from '../src/lib/autoreg';
import { e1rm, weightFor } from '../src/lib/calc';
import type { SetEntry } from '../src/types';

let n = 0;
/** 끝낸 세트 */
function done(weight: number | null, reps: number | null, rpe: number | null, extra: Partial<SetEntry> = {}): SetEntry {
  n++;
  return { id: `s${n}`, type: 'work', weight, reps, rpe, done: true, completedAt: n, restSec: null, tempo: '', failed: false, pain: '', note: '', ...extra };
}
/** 아직 하지 않은 세트. 계획한 무게와 횟수가 칸에 들어 있다 */
function todo(weight: number | null, reps: number | null, plannedRpe: number | null, extra: Partial<SetEntry> = {}): SetEntry {
  return done(weight, reps, null, { done: false, completedAt: null, plannedWeight: weight, plannedReps: reps, plannedRpe, ...extra });
}

const BAR = { weight: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25] };
const base = { mode: { bodyweight: false, timed: false }, bar: BAR, step: 2.5, unitStep: 2.5, lastWeight: null };
const advise = (sets: SetEntry[], o: Partial<Parameters<typeof todayWeight>[2]> = {}) => todayWeight(sets, sets.length - 1, { ...base, ...o });
const weightOf = (sets: SetEntry[], o: Partial<Parameters<typeof todayWeight>[2]> = {}) => {
  const a = advise(sets, o);
  return a.kind === 'change' ? a.weight : a.kind;
};

test('오늘 세트가 힘들었으면 남은 세트를 끼울 수 있는 무게로 낮춰 권한다', () => {
  const a = advise([done(120, 3, 9.5), todo(115, 5, 8)]);
  assert.ok(a.kind === 'change');
  const raw = weightFor(e1rm(120, 3, 9.5), 5, 8)!;
  assert.equal(a.raw, raw);
  assert.equal(a.weight, 107.5);
  assert.ok(Math.abs(a.weight - raw) <= 1.25);
  assert.equal(a.cappedAt, null);
  assert.equal(todayReason(a, 'kg'), '오늘 120kg × 3 @9.5 → 추정 1RM 132.3kg, 5회 @8이면 107.3kg');
});

test('오늘 세트가 가벼웠으면 올려 권한다. 바벨이 아니면 지금 무게에서 증량 폭 단위로 움직인다', () => {
  // 100kg 5회 @7 → 5회 @8은 103kg쯤
  assert.equal(weightOf([done(100, 5, 7), todo(100, 5, 8)]), 102.5);
  assert.equal(weightOf([done(101, 5, 7), todo(101, 5, 8)], { bar: null }), 103.5);
});

test('근거로 쓸 수 없는 세트뿐이면 지난번 기준 추천에 맡긴다', () => {
  const next = todo(115, 5, 8);
  assert.equal(weightOf([next]), 'none');
  assert.equal(weightOf([done(120, 3, null), next]), 'none', 'RPE 없음');
  assert.equal(weightOf([done(120, 3, 6.5), next]), 'none', '너무 쉬움');
  assert.equal(weightOf([done(60, 15, 9), next]), 'none', '12회 초과');
  assert.equal(weightOf([done(60, 5, 9, { type: 'warmup' }), next]), 'none', '워밍업');
  assert.equal(weightOf([done(80, 5, 10, { type: 'drop' }), next]), 'none', '드롭 세트');
});

test('목표 횟수와 목표 RPE가 모두 있는 본운동 세트에만 권한다', () => {
  const first = done(120, 3, 9.5);
  assert.equal(weightOf([first, todo(115, 5, null)]), 'none');
  assert.equal(weightOf([first, todo(115, null, 8)]), 'none');
  assert.equal(weightOf([first, todo(60, 15, 8)]), 'none');
  assert.equal(weightOf([first, todo(60, 5, 8, { type: 'warmup' })]), 'none');
  assert.equal(weightOf([first, todo(80, 5, 8, { type: 'drop' })]), 'none');
});

test('맨몸 운동과 시간 기준 운동에는 권하지 않는다', () => {
  const sets = [done(20, 5, 10), todo(20, 5, 7)];
  assert.equal(weightOf(sets, { mode: { bodyweight: true, timed: false } }), 'none');
  assert.equal(weightOf(sets, { mode: { bodyweight: false, timed: true } }), 'none');
});

test('차이가 한 칸보다 작거나 2%보다 작으면 그대로 둔다', () => {
  assert.equal(weightOf([done(100, 5, 8), todo(100, 5, 8)]), 'keep');
  // 1.5kg쯤의 차이는 2.5kg 한 칸보다 작다
  assert.equal(weightOf([done(100, 5, 8.5), todo(100, 5, 8)]), 'keep');
  // 작은 원판이 있어도 RPE 0.5만큼의 차이로는 움직이지 않는다
  assert.equal(weightOf([done(100, 5, 8.5), todo(100, 5, 8)], { bar: { weight: 20, plates: [20, 10, 5, 2.5, 1.25, 0.5] } }), 'keep');
});

test('가장 최근에 끝낸 세트를 근거로 쓴다', () => {
  const a = advise([done(120, 3, 8), done(105, 5, 9.5), todo(105, 5, 8)]);
  assert.ok(a.kind === 'change' && a.from.weight === 105 && a.weight < 105);
  // 줄 순서와 다르게 끝냈어도 끝낸 시각을 본다
  const b = advise([done(105, 5, 9.5, { completedAt: 9999 }), done(120, 3, 8), todo(105, 5, 8)]);
  assert.ok(b.kind === 'change' && b.from.weight === 105);
});

test('RPE를 적은 실패 세트로는 낮추기만 한다', () => {
  const a = advise([done(120, 2, 9, { failed: true }), todo(115, 5, 8)]);
  assert.ok(a.kind === 'change' && a.weight < 115);
  assert.equal(a.oneRm, e1rm(120, 2, 10));
  assert.ok(todayReason(a, 'kg').includes('120kg × 2 실패'));
  assert.equal(weightOf([done(120, 5, 10, { failed: true }), todo(100, 5, 8)]), 'keep');
});

test('RPE를 적지 않은 실패가 있으면 그 전 세트로 올리지 않는다', () => {
  assert.equal(weightOf([done(100, 5, 7), done(100, 0, null, { failed: true }), todo(100, 5, 8)]), 'keep');
  assert.equal(weightOf([done(100, 5, 7), done(100, 3, null, { failed: true }), todo(100, 5, 8)]), 'keep');
});

test('계획보다 5%보다 많이 올리거나 10%보다 많이 낮추지 않고, 눌러도 더 움직이지 않는다', () => {
  const up = [done(150, 5, 8), todo(100, 5, 8)];
  const a = advise(up);
  assert.ok(a.kind === 'change' && a.weight === 105 && a.cappedAt === 0.05);
  assert.ok(todayReason(a, 'kg').endsWith('한 번에 5%까지만 올림'));
  assert.equal(weightOf([up[0], { ...up[1], weight: 105 }]), 'keep');

  const down = [done(70, 5, 10), todo(100, 5, 8)];
  const b = advise(down);
  assert.ok(b.kind === 'change' && b.weight === 90 && b.cappedAt === 0.1);
  assert.equal(weightOf([down[0], { ...down[1], weight: 90 }]), 'keep');
  // 사용자가 한도보다 더 낮췄으면 도로 올리라고 하지 않는다
  assert.equal(weightOf([down[0], { ...down[1], weight: 80 }]), 'keep');
});

test('가벼운 운동도 한 칸은 움직일 수 있다', () => {
  // 5%는 1.5kg이라 한 칸보다 작다
  assert.equal(weightOf([done(30, 5, 6.5), done(30, 8, 7), todo(30, 5, 9)], { bar: null }), 32.5);
});

test('증량 폭이 0인 운동은 올리지 않고 낮추기만 한다', () => {
  assert.equal(weightOf([done(100, 5, 7), todo(100, 5, 8)], { step: 0 }), 'keep');
  assert.equal(weightOf([done(100, 5, 10), todo(100, 5, 8)], { step: 0 }), 95);
});

test('무게가 빈 세트는 계산한 무게를 권하고, 올리는 한도는 지난번 기준 추천에서 잰다', () => {
  const empty = todo(null, 8, 8);
  assert.equal(weightOf([done(120, 3, 9), empty]), 100);
  assert.equal(weightOf([done(120, 3, 9), empty], { lastWeight: 90 }), 92.5);
});

test('횟수를 고쳤으면 고친 횟수로 계산하고 한도도 그 횟수에 맞춘다', () => {
  // 5회를 계획했다가 10회로 바꿨다. 10회 무게는 10%보다 많이 가볍다
  const a = advise([done(100, 5, 8), todo(100, 5, 8, { reps: 10 })]);
  assert.ok(a.kind === 'change' && a.reps === 10 && a.cappedAt == null);
  assert.ok(a.weight < 90);
});

test('끼울 원판이 없으면 권하지 않는다', () => {
  assert.equal(weightOf([done(120, 3, 9.5), todo(115, 5, 8)], { bar: { weight: 20, plates: [] } }), 'none');
});

test('정해 둔 바보다 가벼운 무게를 쓰면 빈 바로 올리지 않고 아무것도 권하지 않는다', () => {
  assert.equal(weightOf([done(15, 10, 7), todo(15, 5, 8)], { lastWeight: 15 }), 'none');
  assert.equal(weightOf([done(15, 10, 7), todo(null, 5, 8)]), 'none');
  assert.equal(weightOf([done(20, 10, 7), todo(17.5, 5, 9)]), 'none');
  // 5회 20kg 계획을 12회로 바꿔 한도가 빈 바보다 가볍다
  assert.notEqual(advise([done(20, 5, 7), todo(null, 12, 8, { plannedWeight: 20, plannedReps: 5 })]).kind, 'change');
  // 권할 무게가 빈 바보다 가볍다
  assert.equal(weightOf([done(22.5, 3, 9), todo(null, 12, 7)]), 'none');
  // 15kg 바로 정해 두면 권한다
  assert.equal(weightOf([done(15, 10, 7), todo(15, 5, 8)], { bar: { ...BAR, weight: 15 } }), 17.5);
});

test('든 무게를 정해 둔 바와 원판으로 만들 수 없으면 권하지 않는다', () => {
  assert.equal(weightOf([done(101, 5, 10), todo(100, 5, 7)]), 'none');
});

test('끼울 수 있는 무게로 맞추면서도 올리는 한도를 넘지 않는다', () => {
  // 82.5의 5%는 86.6이라 87.5가 아니라 85
  assert.equal(weightOf([done(120, 5, 8), todo(82.5, 5, 8)]), 85);
  assert.equal(weightOf([done(120, 5, 8), todo(82.5, 5, 8)], { bar: null }), 85);
  for (const bar of [BAR, { weight: 20, plates: [20, 10] }, { weight: 20, plates: [25, 20] }, { weight: 45, plates: [45, 35, 25, 10, 5, 2.5] }, null]) {
    const unit = bar ? 2 * Math.min(...bar.plates) : 2.5;
    for (let planned = 15; planned <= 200; planned += 2.5) {
      for (const lifted of [40, 85, 140, 185]) {
        const a = advise([done(lifted, 5, 7), todo(planned, 5, 9)], { bar });
        if (a.kind === 'change') assert.ok(a.weight <= planned + Math.max(unit, planned * 0.05) + 1e-9, `${planned} → ${a.weight}`);
      }
    }
  }
});
