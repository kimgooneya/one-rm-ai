import type { Muscle } from '../types';

/**
 * 인체 그림의 도형. 가로 100, 세로 240 좌표계에 몸의 왼쪽 절반(x < 50)만 적고
 * 나머지 절반은 좌우를 뒤집어 만든다. 곡선 없이 철판을 잘라 붙인 것처럼 각진 다각형만 쓴다.
 */
export const FIGURE_WIDTH = 100;
export const FIGURE_HEIGHT = 240;

export type FigureView = 'front' | 'back';

type Point = [number, number];

export interface FigurePlate {
  muscle: Muscle;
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

// 삼각근은 바깥쪽 조각이 측면이고, 안쪽 조각은 앞에서 보면 전면, 뒤에서 보면 후면이다
const SIDE_DELT: Point[] = [[25.6, 43.8], [22, 45.5], [19, 56], [23.5, 60.5], [26, 57]];
const INNER_DELT: Point[] = [[30.5, 41.5], [26.6, 43.3], [27, 55.6], [31, 50]];
const UPPER_ARM: Point[] = [[19, 62.5], [28, 63.5], [23.5, 85], [16.5, 84]];
const FOREARM: Point[] = [[15.3, 90], [22.6, 92.5], [17.3, 123], [10.6, 122]];

const HALF_PLATES: Record<FigureView, [Muscle, Point[]][]> = {
  front: [
    ['sideDelts', SIDE_DELT],
    ['frontDelts', INNER_DELT],
    // 가슴은 위에서부터 세 띠
    ['upperChest', [[32.5, 47], [49.2, 45], [49.2, 49.6], [32.4, 51.2]]],
    ['midChest', [[32.3, 52.4], [49.2, 50.8], [49.2, 56], [32.2, 57]]],
    ['lowerChest', [[32.1, 58.2], [49.2, 57.2], [49.2, 63], [40, 66.5], [32, 60.5]]],
    ['biceps', UPPER_ARM],
    ['forearms', FOREARM],
    // 복직근 세 칸
    ['abs', [[41.5, 69.5], [49.2, 66.5], [49.2, 78], [41, 79.5]]],
    ['abs', [[41, 81.5], [49.2, 80], [49.2, 92], [40.5, 93]]],
    ['abs', [[40.5, 95], [49.2, 94], [49.2, 110], [45, 108], [40.5, 102]]],
    ['obliques', [[32.5, 65], [39.5, 70], [38.5, 101], [36, 98]]],
    // 대퇴사두 바깥쪽과 안쪽, 그 안쪽의 내전근
    ['quads', [[31.5, 123], [39.3, 126.5], [39.6, 169], [35, 172], [30.3, 143]]],
    ['quads', [[40.7, 127], [44.2, 128.4], [44.6, 150], [44.5, 173], [40.9, 169]]],
    ['adductors', [[45.3, 128.9], [48, 130], [46.6, 152], [45.7, 162]]],
  ],
  back: [
    ['sideDelts', SIDE_DELT],
    ['rearDelts', INNER_DELT],
    // 승모근과 그 아래 등 중부(능형근 자리), 광배근, 기립근
    ['traps', [[45, 37.5], [49.2, 33], [49.2, 52.5], [38.5, 52.5], [32.5, 44]]],
    ['midBack', [[39.4, 53.8], [49.2, 53.8], [49.2, 74], [41, 56]]],
    ['lats', [[32.5, 62], [39.5, 57.5], [49.2, 78], [49.2, 99], [43, 103], [36, 93]]],
    ['erectors', [[43.5, 105], [49.2, 101.5], [49.2, 114], [43.5, 114]]],
    ['triceps', UPPER_ARM],
    ['forearms', FOREARM],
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
