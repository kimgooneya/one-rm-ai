import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIGURE_PLATES } from '../src/data/bodyFigure';
import { GROUP_OF, MUSCLE_GROUPS, MUSCLE_ORDER } from '../src/data/exercises';

test('기타를 뺀 모든 자세한 부위가 인체 그림에 있다', () => {
  const drawn = new Set([...FIGURE_PLATES.front, ...FIGURE_PLATES.back].map((p) => p.muscle));
  const expected = MUSCLE_ORDER.filter((m) => m !== 'other');
  assert.deepEqual([...drawn].sort(), [...expected].sort());
});

test('자세한 부위는 큰 구분 하나에만 든다', () => {
  assert.equal(new Set(MUSCLE_ORDER).size, MUSCLE_ORDER.length);
  for (const g of MUSCLE_GROUPS) for (const [m] of g.muscles) assert.equal(GROUP_OF[m], g.group);
  assert.equal(GROUP_OF.other, 'other');
});
