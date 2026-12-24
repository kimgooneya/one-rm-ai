import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planFromProgram } from '../src/lib/program';
import type { Program, ProgramSet, Session, SetEntry, SetType, Settings } from '../src/types';

const settings: Settings = { unit: 'kg', restTargetSec: 180 };
const STEP = 2.5;
const rs = (weight: number, type: SetType = 'work', reps = 5, targetRpe: number | null = 8): ProgramSet => ({ type, reps, weight, targetRpe });
const make = (sets: ProgramSet[]): Program => ({ id: 'p', name: '하체', items: [{ exerciseId: 'squat', variation: '', sets }] });

type Strip = (s: SetEntry) => SetEntry;
/** 한 주에 한 번씩 한다. weeks는 주마다 건너뛸 세트 번호. 돌려주는 값은 주마다 미리 채워진 무게 */
function simulate(sets: ProgramSet[] | ((week: number) => ProgramSet[]), weeks: number[][], strip: Strip = (s) => s): (number | null)[][] {
  const sessions: Session[] = [];
  return weeks.map((skip, week) => {
    const [plan] = planFromProgram(make(typeof sets === 'function' ? sets(week) : sets), sessions, settings, () => false);
    const saved = plan.sets.filter((_, i) => !skip.includes(i)).map((s) => strip({ ...s, done: true, completedAt: 1, rpe: s.plannedRpe ?? null }));
    const pre = { sleepHours: null, fatigue: null, soreness: null, stress: null };
    sessions.unshift({ id: `s${week}`, startedAt: week + 1, endedAt: week + 2, pre, post: null, exercises: [{ ...plan, sets: saved }] });
    return plan.sets.map((s) => s.weight);
  });
}

/** 세트마다 한 만큼만 오른 무게. 건너뛴 주에는 오르지 않는다 */
const line = (sets: ProgramSet[], weeks: number[][]) =>
  weeks.map((_, week) => sets.map((s, i) => s.weight! + STEP * weeks.slice(0, week).filter((skip) => !skip.includes(i)).length));

const SHAPES: Record<string, ProgramSet[]> = {
  '점점 올리는 세트': [rs(60), rs(80), rs(100)],
  '좁게 올리는 세트': [rs(95), rs(100), rs(105)],
  '탑 세트와 백오프': [rs(120, 'top', 1), rs(90, 'backoff', 5, 7), rs(80, 'backoff', 5, 7)],
  '본 세트와 백오프, 횟수가 같고 목표 RPE 없음': [rs(100, 'work', 5, null), rs(80, 'backoff', 5, null)],
  '본 세트와 드롭': [rs(100, 'work', 5, null), rs(60, 'drop', 10, null)],
  '본 세트와 AMRAP': [rs(100, 'work', 5, null), rs(90, 'amrap', 5, null)],
};

test('어느 세트를 건너뛰어도 세트마다 제 무게에서 이어진다', () => {
  for (const [name, sets] of Object.entries(SHAPES)) {
    for (let i = 0; i < sets.length; i++) {
      // 셋째 주에 한 번, 첫 주에, 두 주 이어서
      for (const weeks of [[[], [], [i], [], [], []], [[i], [], [], []], [[], [i], [i], [], []]]) {
        assert.deepEqual(simulate(sets, weeks), line(sets, weeks), `${name}, ${i + 1}번째, ${JSON.stringify(weeks)}`);
      }
    }
  }
});

test('무게와 목표가 같은 세트는 하나를 건너뛰어도 모두 함께 오른다', () => {
  const sets = [rs(100), rs(100), rs(100)];
  for (const i of [0, 1, 2]) {
    assert.deepEqual(simulate(sets, [[], [i], [], []]), [100, 102.5, 105, 107.5].map((w) => [w, w, w]));
  }
});

test('계획 무게가 없는 예전 기록은 수행한 무게로 어느 세트인지 가린다', () => {
  const strip: Strip = ({ plannedWeight: _w, ...s }) => s;
  const sets = SHAPES['점점 올리는 세트'];
  for (const i of [0, 1, 2]) {
    const weeks = [[], [i], [], []];
    assert.deepEqual(simulate(sets, weeks, strip), line(sets, weeks));
  }
});

test('한 적이 없는 백오프는 본 세트 무게가 아니라 프로그램의 무게다', () => {
  const work = rs(100, 'work', 5, null);
  const weeks = simulate((week) => (week === 0 ? [work, work] : [work, work, rs(70, 'backoff', 5, null)]), [[], [2], []]);
  assert.deepEqual(weeks.map((w) => w[2]), [undefined, 70, 70]);
  // 목표까지 바뀌어 짝이 없을 때도 마찬가지다
  const changed = simulate((week) => (week === 0 ? [work] : [rs(80, 'amrap', 5, null), rs(70, 'drop', 5, null)]), [[], []]);
  assert.deepEqual(changed[1], [80, 70]);
});

test('프로그램에서 세트를 빼거나 더해도 지난 무게에서 이어진다', () => {
  const straight = (n: number) => Array.from({ length: n }, () => rs(60));
  assert.deepEqual(simulate((week) => straight(week < 2 ? 3 : 2), [[], [], [], []]).slice(2), [[65, 65], [67.5, 67.5]]);
  assert.deepEqual(simulate((week) => straight(week < 2 ? 2 : 3), [[], [], [], []]).slice(2), [[65, 65, 65], [67.5, 67.5, 67.5]]);
});
