import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIGURE_MUSCLES, FIGURE_PLATES } from '../src/data/bodyFigure';
import { MUSCLE_ORDER } from '../src/data/exercises';

test('기타를 뺀 모든 부위가 인체 그림과 그 아래 목록에 있다', () => {
  const drawn = new Set([...FIGURE_PLATES.front, ...FIGURE_PLATES.back].map((p) => p.muscle));
  const listed = [...FIGURE_MUSCLES.front, ...FIGURE_MUSCLES.back];
  const expected = MUSCLE_ORDER.filter((m) => m !== 'other');
  assert.deepEqual([...drawn].sort(), [...expected].sort());
  assert.deepEqual([...listed].sort(), [...expected].sort());
});

test('목록에 적은 부위는 같은 쪽 그림에 그려져 있다', () => {
  for (const view of ['front', 'back'] as const) {
    const drawn = new Set(FIGURE_PLATES[view].map((p) => p.muscle));
    for (const m of FIGURE_MUSCLES[view]) assert.ok(drawn.has(m), `${view}: ${m}`);
  }
});
