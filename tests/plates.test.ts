import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  barSettingFor,
  barbellFor,
  defaultBarbell,
  platesFor,
  platesText,
  withBarSetting,
  withPlateToggled,
  withoutBarWeights,
} from '../src/lib/plates';
import type { Settings } from '../src/types';

const settings: Settings = { unit: 'kg', restTargetSec: 180 };
const kg = defaultBarbell(settings);
const lb = defaultBarbell({ ...settings, unit: 'lb' });

test('무거운 원판부터 한쪽에 끼울 원판을 고른다', () => {
  assert.deepEqual(platesFor(100, kg), { weight: 100, perSide: [25, 15], exact: true });
  assert.deepEqual(platesFor(182.5, kg), { weight: 182.5, perSide: [25, 25, 25, 5, 1.25], exact: true });
  assert.deepEqual(platesFor(20, kg), { weight: 20, perSide: [], exact: true });
  // 35 + 25 두 장이 아니라 무거운 것부터 45 + 10 + 5
  assert.deepEqual(platesFor(165, lb), { weight: 165, perSide: [45, 10, 5], exact: true });
});

test('딱 맞출 수 없으면 가장 가까운 무게를 낸다', () => {
  assert.deepEqual(platesFor(101, kg), { weight: 100, perSide: [25, 15], exact: false });
  assert.deepEqual(platesFor(101.75, kg), { weight: 102.5, perSide: [25, 15, 1.25], exact: false });
  // 위아래가 똑같이 가까우면 가벼운 쪽
  assert.equal(platesFor(101.25, kg).weight, 100);
  // 바보다 가벼우면 빈 바
  assert.deepEqual(platesFor(15, kg), { weight: 20, perSide: [], exact: false });
  assert.deepEqual(platesFor(60, { weight: 20, plates: [] }), { weight: 20, perSide: [], exact: false });
});

test('무거운 것부터 넣어 맞지 않으면 다른 조합을 찾는다', () => {
  assert.deepEqual(platesFor(80, { weight: 20, plates: [25, 20, 15] }), { weight: 80, perSide: [15, 15], exact: true });
  assert.equal(platesFor(30, { weight: 20, plates: [25, 20, 15] }).weight, 20);
  assert.equal(platesFor(44, { weight: 20, plates: [25, 20, 15] }).weight, 50);
});

test('소수 간격에서도 오차 없이 맞춘다', () => {
  for (let w = 20; w <= 400; w += 0.25) {
    const load = platesFor(w, kg);
    assert.equal(kg.weight + 2 * load.perSide.reduce((a, b) => a + b, 0), load.weight);
    assert.equal(load.exact, (w - 20) % 2.5 === 0, String(w));
    assert.ok(Math.abs(load.weight - w) <= 1.25);
  }
  assert.deepEqual(platesFor(20.4, { weight: 20, plates: [0.2, 0.1] }), { weight: 20.4, perSide: [0.2], exact: true });
});

test('원판을 한 줄로 쓴다', () => {
  assert.equal(platesText([25, 25, 10, 1.25]), '25×2 + 10 + 1.25');
  assert.equal(platesText([]), '');
});

test('운동별 바: 정하지 않으면 바벨 운동만 기본 바를 쓴다', () => {
  assert.equal(barbellFor(settings, 'squat')?.weight, 20);
  assert.equal(barbellFor(settings, 'leg-press'), null);
  assert.equal(barbellFor({ ...settings, barWeight: 15 }, 'squat')?.weight, 15);
  assert.equal(barbellFor(withBarSetting(settings, 'squat', 25), 'squat')?.weight, 25);
  assert.equal(barbellFor(withBarSetting(settings, 'squat', 'none'), 'squat'), null);
  assert.equal(barbellFor(withBarSetting(settings, 'custom-1', 'default'), 'custom-1')?.weight, 20);
  // 원래 값으로 돌아오면 고친 것을 지운다
  assert.deepEqual(withBarSetting(withBarSetting(settings, 'squat', 'none'), 'squat', 'default').barByExercise, {});
});

test('가진 원판을 넣고 빼도 무거운 것부터 남는다', () => {
  const without = withPlateToggled(settings, 20);
  assert.deepEqual(without.plates, [25, 15, 10, 5, 2.5, 1.25]);
  assert.deepEqual(withPlateToggled(without, 20).plates, [25, 20, 15, 10, 5, 2.5, 1.25]);
});

test('단위를 바꾸면 바와 원판의 숫자를 물려주지 않는다', () => {
  const before: Settings = { ...settings, barWeight: 15, plates: [10], barByExercise: { squat: 25, 'custom-1': 10, deadlift: 'none' } };
  const after: Settings = { ...withoutBarWeights(before), unit: 'lb' };
  assert.deepEqual(defaultBarbell(after), { weight: 45, plates: [45, 35, 25, 10, 5, 2.5] });
  // 바벨 운동인지는 남는다
  assert.equal(barbellFor(after, 'squat')?.weight, 45);
  assert.equal(barbellFor(after, 'custom-1')?.weight, 45);
  assert.equal(barSettingFor(after, 'deadlift'), 'none');
});
