import type { MuscleGroup } from '../types';

/**
 * 인체 그림의 도형. 가로 100, 세로 240 좌표계에 몸의 왼쪽 절반(x < 50)만 적고
 * 나머지 절반은 좌우를 뒤집어 만든다. 곡선 없이 철판을 잘라 붙인 것처럼 각진 다각형만 쓴다.
 */
export const FIGURE_WIDTH = 100;
export const FIGURE_HEIGHT = 240;

export type FigureView = 'front' | 'back';

type Point = [number, number];

export interface FigurePlate {
  muscle: MuscleGroup;
  /** SVG polygon의 points 값 */
  points: string;
}

const toPoints = (pts: Point[]) => pts.map(([x, y]) => `${x},${y}`).join(' ');
const mirror = (pts: Point[]): Point[] => pts.map(([x, y]) => [FIGURE_WIDTH - x, y]);
const both = (pts: Point[]) => [toPoints(pts), toPoints(mirror(pts))];

// 몸의 바탕. 근육 조각 사이로 보이는 철판이다
const HEAD: Point[] = [
  [44, 3],
  [56, 3],
  [60, 10],
  [59, 22],
  [54, 29],
  [46, 29],
  [41, 22],
  [40, 10],
];

const HALF_TORSO: Point[] = [
  [50, 28],
  [45, 28],
  [44, 36],
  [30, 40],
  [29, 60],
  [34, 98],
  [30, 117],
  [30, 122],
  [50, 128],
];

const HALF_ARM: Point[] = [
  [30, 40],
  [21, 44],
  [17.5, 56],
  [14.5, 88],
  [9, 126],
  [7, 135],
  [10, 143],
  [16, 141],
  [17, 128],
  [23.5, 91],
  [29.5, 62],
];

const HALF_LEG: Point[] = [
  [30, 117],
  [28.5, 139],
  [32.5, 176],
  [31.5, 197],
  [36.5, 226],
  [32, 237],
  [46, 237],
  [45.5, 226],
  [47, 197],
  [46, 176],
  [49.5, 127],
  [44, 118],
];

/** 바탕 도형의 points 값 목록. 앞뒤 그림이 같은 바탕을 쓴다 */
export const FIGURE_BASE: string[] = [toPoints(HEAD), ...both(HALF_TORSO), ...both(HALF_ARM), ...both(HALF_LEG)];

const HALF_PLATES: Record<FigureView, [MuscleGroup, Point[]][]> = {
  front: [
    ['shoulders', [[30.5, 41.5], [22, 45.5], [19, 56], [23.5, 60.5], [31, 50]]],
    ['chest', [[32.5, 47], [49.2, 45], [49.2, 63], [40, 66.5], [32, 60.5]]],
    ['biceps', [[19, 62.5], [28, 63.5], [23.5, 85], [16.5, 84]]],
    // 복직근 세 칸과 옆구리
    ['core', [[41.5, 69.5], [49.2, 66.5], [49.2, 78], [41, 79.5]]],
    ['core', [[41, 81.5], [49.2, 80], [49.2, 92], [40.5, 93]]],
    ['core', [[40.5, 95], [49.2, 94], [49.2, 110], [45, 108], [40.5, 102]]],
    ['core', [[32.5, 65], [39.5, 70], [38.5, 101], [36, 98]]],
    // 대퇴사두 바깥쪽과 안쪽
    ['quads', [[31.5, 123], [39.3, 126.5], [39.6, 169], [35, 172], [30.3, 143]]],
    ['quads', [[40.7, 127], [48, 130], [46.6, 152], [44.5, 173], [40.9, 169]]],
  ],
  back: [
    ['shoulders', [[30.5, 41.5], [22, 45.5], [19, 56], [23.5, 60.5], [31, 50]]],
    // 승모근, 광배근, 기립근
    ['back', [[45, 37.5], [49.2, 33], [49.2, 74], [41, 56], [32.5, 44]]],
    ['back', [[32.5, 62], [39.5, 57.5], [49.2, 78], [49.2, 99], [43, 103], [36, 93]]],
    ['back', [[43.5, 105], [49.2, 101.5], [49.2, 114], [43.5, 114]]],
    ['triceps', [[19, 62.5], [28, 63.5], [23.5, 85], [16.5, 84]]],
    ['glutes', [[32, 117.5], [49.2, 117.5], [48.6, 133], [40, 137.5], [31.5, 131]]],
    // 햄스트링 바깥쪽과 안쪽
    ['hamstrings', [[30.6, 135], [39.3, 140], [39.6, 169], [35, 172], [30.3, 146]]],
    ['hamstrings', [[40.7, 140], [48, 136], [46.6, 152], [44.5, 173], [40.9, 169]]],
    // 비복근 바깥쪽과 안쪽
    ['calves', [[33.5, 181], [39.3, 181], [39.3, 209], [35.5, 206], [33, 197]]],
    ['calves', [[40.7, 181], [45, 181], [45.5, 197], [43.5, 206], [40.7, 209]]],
  ],
};

function plates(view: FigureView): FigurePlate[] {
  return HALF_PLATES[view].flatMap(([muscle, pts]) => both(pts).map((points) => ({ muscle, points })));
}

/** 앞뒤 그림의 근육 조각 */
export const FIGURE_PLATES: Record<FigureView, FigurePlate[]> = { front: plates('front'), back: plates('back') };

/** 그림마다 보이는 부위. 어깨는 양쪽에 다 보이지만 앞 그림 쪽에 적는다 */
export const FIGURE_MUSCLES: Record<FigureView, MuscleGroup[]> = {
  front: ['chest', 'shoulders', 'biceps', 'core', 'quads'],
  back: ['back', 'triceps', 'glutes', 'hamstrings', 'calves'],
};
