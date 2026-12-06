import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinDuration, joinWeight, splitDigits, splitDuration, splitWeight, withDigit } from '../src/lib/wheel';

test('무게를 정수 칸과 소수 칸으로 나누고 되돌린다', () => {
  for (const w of [0, 20, 62.5, 61.25, 100.75, 999.75]) {
    const { whole, frac } = splitWeight(w);
    assert.equal(joinWeight(whole, frac), w);
  }
});

test('무게가 없으면 0, 간격에 없는 값은 가까운 칸, 범위를 넘으면 끝 칸', () => {
  assert.deepEqual(splitWeight(null), { whole: 0, frac: 0 });
  assert.deepEqual(splitWeight(62.3), { whole: 62, frac: 1 });
  assert.deepEqual(splitWeight(62.9), { whole: 63, frac: 0 });
  assert.deepEqual(splitWeight(5000), { whole: 999, frac: 3 });
});

test('무게의 정수 부분을 자리마다 나누고 한 자리만 바꾼다', () => {
  assert.deepEqual(splitDigits(105), [1, 0, 5]);
  assert.deepEqual(splitDigits(60), [0, 6, 0]);
  assert.deepEqual(splitDigits(5000), [9, 9, 9]);
  assert.equal(withDigit(105, 0, 2), 205);
  assert.equal(withDigit(105, 1, 2), 125);
  assert.equal(withDigit(105, 2, 0), 100);
});

test('시간을 분 칸과 초 칸으로 나누고 되돌린다', () => {
  for (const sec of [0, 30, 90, 185, 900]) {
    const d = splitDuration(sec);
    assert.equal(joinDuration(d.min, d.sec), sec);
  }
  assert.deepEqual(splitDuration(150), { min: 2, sec: 6 });
  assert.deepEqual(splitDuration(92), { min: 1, sec: 6 });
});
