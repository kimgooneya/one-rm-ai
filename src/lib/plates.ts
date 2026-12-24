import { BARBELL_EXERCISES } from '../data/exercises';
import type { BarSetting, Settings, Unit } from '../types';

/**
 * 바벨에 끼울 원판을 계산하는 순수 함수 모음. React Native를 import하지 않는다.
 * 원판은 크기마다 넉넉히 있다고 본다. 가진 개수는 세지 않는다.
 */

/** 바 하나와 끼울 수 있는 원판 크기들 */
export interface Barbell {
  weight: number;
  plates: readonly number[];
}

const DEFAULT_BAR: Record<Unit, number> = { kg: 20, lb: 45 };
const DEFAULT_PLATES: Record<Unit, readonly number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};
/** 설정에서 고를 수 있는 원판 크기 */
export const PLATE_OPTIONS: Record<Unit, readonly number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25, 1, 0.5],
  lb: [45, 35, 25, 10, 5, 2.5, 1.25],
};

/** 설정의 기본 바와 가진 원판. 정하지 않았으면 단위별 기본값 */
export function defaultBarbell(settings: Settings): Barbell {
  return {
    weight: settings.barWeight ?? DEFAULT_BAR[settings.unit],
    plates: settings.plates ?? DEFAULT_PLATES[settings.unit],
  };
}

const baseBar = (exerciseId: string): BarSetting => (BARBELL_EXERCISES.has(exerciseId) ? 'default' : 'none');

/** 이 운동에 정해진 바. 따로 정하지 않은 운동은 기본 바벨 운동이면 기본 바, 아니면 바벨 아님 */
export function barSettingFor(settings: Settings, exerciseId: string): BarSetting {
  return settings.barByExercise?.[exerciseId] ?? baseBar(exerciseId);
}

/** 이 운동에 쓰는 바와 원판. 바벨 운동이 아니면 null */
export function barbellFor(settings: Settings, exerciseId: string): Barbell | null {
  const bar = barSettingFor(settings, exerciseId);
  if (bar === 'none') return null;
  const base = defaultBarbell(settings);
  return bar === 'default' ? base : { ...base, weight: bar };
}

/** 한 운동의 바만 바꾼 설정. 원래 값과 같아지면 지워, 고친 운동만 남게 한다 */
export function withBarSetting(settings: Settings, exerciseId: string, bar: BarSetting): Settings {
  const next = { ...settings.barByExercise };
  if (bar === baseBar(exerciseId)) delete next[exerciseId];
  else next[exerciseId] = bar;
  return { ...settings, barByExercise: next };
}

/** 가진 원판에서 크기 하나를 넣거나 뺀 설정 */
export function withPlateToggled(settings: Settings, plate: number): Settings {
  const cur = defaultBarbell(settings).plates;
  const plates = cur.includes(plate) ? cur.filter((p) => p !== plate) : [...cur, plate].sort((a, b) => b - a);
  return { ...settings, plates };
}

/**
 * 무게 단위를 바꿀 때 바와 원판의 숫자를 지운 설정. kg 숫자를 lb로 읽지 않게 한다.
 * 운동별 바는 무게만 기본 바로 되돌리고, 바벨 운동인지는 남긴다.
 */
export function withoutBarWeights(settings: Settings): Settings {
  const bars = Object.entries(settings.barByExercise ?? {}).map(([id, bar]) => [id, bar === 'none' ? bar : 'default'] as const);
  return { ...settings, barWeight: undefined, plates: undefined, barByExercise: Object.fromEntries(bars) };
}

export interface PlateLoad {
  /** 원판으로 만들 수 있는 가장 가까운 무게. 딱 맞출 수 있으면 목표 무게 그대로다 */
  weight: number;
  /** weight를 만들 때 한쪽에 끼울 원판(무거운 것부터) */
  perSide: number[];
  exact: boolean;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/**
 * 목표 무게를 만들 때 한쪽에 끼울 원판. 무거운 원판부터 넣을 수 있는 만큼 넣는다.
 * 그렇게 해서 딱 맞지 않으면 덜 넣어 본다(25·20·15만 있을 때 한쪽 30은 15 두 장).
 * 만들 수 없는 무게면 가장 가까운 무게를 내고, 위아래가 똑같이 가까우면 가벼운 쪽이다.
 */
export function platesFor(target: number, bar: Barbell): PlateLoad {
  // 소수 오차가 쌓이지 않게 1/1000 단위의 정수로 바꾸고, 원판 크기의 최대공약수를 한 칸으로 센다
  const milli = (v: number) => Math.round(v * 1000);
  const plates = bar.plates.map(milli).filter((p) => p > 0).sort((a, b) => b - a);
  const side = milli((target - bar.weight) / 2);
  if (side <= 0 || plates.length === 0) return { weight: bar.weight, perSide: [], exact: side === 0 };

  const cell = plates.reduce(gcd);
  const sizes = plates.map((p) => p / cell);
  const max = Math.ceil(side / cell) + sizes[0];
  // can[k][n]: k번째부터의 작은 원판들로 n칸을 채울 수 있는지
  const can: boolean[][] = [Array.from({ length: max + 1 }, (_, n) => n === 0)];
  for (const size of [...sizes].reverse()) {
    const row = [...can[0]];
    for (let n = size; n <= max; n++) row[n] = row[n] || row[n - size];
    can.unshift(row);
  }

  let best = 0;
  for (let n = 1; n <= max; n++) {
    if (can[0][n] && Math.abs(n * cell - side) < Math.abs(best * cell - side)) best = n;
  }
  const perSide: number[] = [];
  let left = best;
  sizes.forEach((size, k) => {
    let count = Math.floor(left / size);
    while (!can[k + 1][left - count * size]) count--;
    for (let i = 0; i < count; i++) perSide.push(plates[k] / 1000);
    left -= count * size;
  });
  return { weight: bar.weight + (best * cell * 2) / 1000, perSide, exact: best * cell === side };
}

/** 25×2 + 10 + 1.25 */
export function platesText(perSide: readonly number[]): string {
  return [...new Set(perSide)]
    .map((p) => {
      const count = perSide.filter((v) => v === p).length;
      return count > 1 ? `${p}×${count}` : String(p);
    })
    .join(' + ');
}
