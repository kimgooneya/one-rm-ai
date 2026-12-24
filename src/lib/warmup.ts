import { platesFor, type Barbell } from './plates';
import { entrySet, setInsertIndex } from './program';
import type { ExerciseEntry, ExerciseMode, ProgramSet, Unit } from '../types';

/** 워밍업 세트를 만드는 순수 함수 모음. React Native를 import하지 않는다 */

/** 첫 본 세트 무게에 대한 비율과 횟수. 바벨 운동은 이 앞에 빈 바 10회가 붙는다 */
const STEPS: [ratio: number, reps: number][] = [
  [0.4, 5],
  [0.6, 3],
  [0.8, 1],
];
const BAR_REPS = 10;
/** 바벨이 아닌 운동의 무게를 맞추는 간격 */
const ROUND: Record<Unit, number> = { kg: 2.5, lb: 5 };

/**
 * 첫 본 세트 무게에서 계산한 워밍업 세트. 바벨 운동은 끼울 수 있는 무게로 맞춘다.
 * 바보다 가벼운 것, 앞 세트보다 무겁지 않은 것, 본 세트보다 가볍지 않은 것은 뺀다.
 * 그래서 본 세트가 가벼우면 세트가 적거나 없다.
 */
export function warmupSets(workWeight: number, unit: Unit, bar: Barbell | null): ProgramSet[] {
  const steps = STEPS.map(([ratio, reps]) => ({ raw: workWeight * ratio, reps }));
  const rounded = bar
    ? [
        { weight: bar.weight, reps: BAR_REPS },
        ...steps.filter((x) => x.raw >= bar.weight).map((x) => ({ weight: platesFor(x.raw, bar).weight, reps: x.reps })),
      ]
    : steps.map((x) => ({ weight: Math.round(x.raw / ROUND[unit]) * ROUND[unit], reps: x.reps }));
  const out: ProgramSet[] = [];
  let last = 0;
  for (const { weight, reps } of rounded) {
    if (weight <= last || weight >= workWeight) continue;
    out.push({ type: 'warmup', weight, reps, targetRpe: null });
    last = weight;
  }
  return out;
}

/**
 * 진행 중인 운동에 넣을 수 있는 워밍업 세트. 넣을 수 없으면 빈 목록이다.
 * 이미 워밍업이 있거나, 완료한 세트가 있거나, 첫 본 세트에 무게가 없으면 넣지 않는다.
 * 맨몸 운동(무게가 더한 무게뿐이다)과 시간 기준 운동에도 넣지 않는다.
 */
export function warmupsFor(entry: ExerciseEntry, mode: ExerciseMode, unit: Unit, bar: Barbell | null): ProgramSet[] {
  if (mode.bodyweight || mode.timed || entry.sets.some((s) => s.done || s.type === 'warmup')) return [];
  const weight = entry.sets[0]?.weight;
  return weight != null && weight > 0 ? warmupSets(weight, unit, bar) : [];
}

/** 워밍업 세트를 본 세트 앞에 넣은 운동. 계획값은 프로그램에서 불러온 세트처럼 채운다 */
export function withWarmups(entry: ExerciseEntry, warmups: ProgramSet[]): ExerciseEntry {
  const at = setInsertIndex(entry.sets, 'warmup');
  return {
    ...entry,
    sets: [...entry.sets.slice(0, at), ...warmups.map((x) => entrySet(x, x.weight)), ...entry.sets.slice(at)],
  };
}
