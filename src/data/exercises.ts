import type { Equipment, Exercise, MuscleGroup, SetType } from '../types';

export const MUSCLE_LABEL: Record<MuscleGroup, string> = {
  chest: '가슴',
  back: '등',
  shoulders: '어깨',
  quads: '대퇴사두',
  hamstrings: '햄스트링',
  glutes: '둔근',
  biceps: '이두',
  triceps: '삼두',
  calves: '종아리',
  core: '코어',
  other: '기타',
};

export const MUSCLE_ORDER = Object.keys(MUSCLE_LABEL) as MuscleGroup[];

export const SET_TYPE_LABEL: Record<SetType, string> = {
  warmup: '워밍업',
  work: '본세트',
  top: '탑세트',
  backoff: '백오프',
  drop: '드롭',
  amrap: 'AMRAP',
};

export const SET_TYPE_SHORT: Record<SetType, string> = {
  warmup: 'W',
  work: '본',
  top: '탑',
  backoff: '백',
  drop: '드',
  amrap: 'A',
};

export const SET_TYPES = Object.keys(SET_TYPE_LABEL) as SetType[];

export const EQUIPMENT: [keyof Equipment, string][] = [
  ['belt', '벨트'],
  ['sleeves', '무릎 슬리브'],
  ['wraps', '손목 랩'],
  ['straps', '스트랩'],
];

/** RPE 값과 그때 남은 여유 횟수 */
export const RPE_OPTIONS: [number, string][] = [
  [6, '4회 이상 여유'],
  [6.5, '3~4회 여유'],
  [7, '3회 여유'],
  [7.5, '2~3회 여유'],
  [8, '2회 여유'],
  [8.5, '1~2회 여유'],
  [9, '1회 여유'],
  [9.5, '될 듯 말 듯'],
  [10, '더 못 함'],
];

export const RPE_VALUES = RPE_OPTIONS.map(([v]) => v);

/** 부위는 MUSCLE_LABEL에 적힌 순서로 쓴다. 세트를 부위마다 하나씩 세므로 크게 쓰이는 부위만 넣는다 */
const e = (id: string, name: string, ...muscles: MuscleGroup[]): Exercise => ({ id, name, muscles });
/** 맨몸 운동 */
const bw = (x: Exercise): Exercise => ({ ...x, bodyweight: true });

export const BUILTIN_EXERCISES: Exercise[] = [
  e('squat', '스쿼트', 'quads', 'glutes'),
  e('front-squat', '프론트 스쿼트', 'quads', 'glutes'),
  e('leg-press', '레그 프레스', 'quads', 'glutes'),
  e('leg-extension', '레그 익스텐션', 'quads'),
  e('lunge', '런지', 'quads', 'glutes'),
  e('bulgarian-split-squat', '불가리안 스플릿 스쿼트', 'quads', 'glutes'),
  e('deadlift', '데드리프트', 'back', 'hamstrings', 'glutes'),
  e('sumo-deadlift', '스모 데드리프트', 'back', 'hamstrings', 'glutes'),
  e('romanian-deadlift', '루마니안 데드리프트', 'hamstrings', 'glutes'),
  e('leg-curl', '레그 컬', 'hamstrings'),
  e('hip-thrust', '힙 쓰러스트', 'glutes'),
  e('bench-press', '벤치 프레스', 'chest', 'triceps'),
  e('incline-bench-press', '인클라인 벤치 프레스', 'chest', 'shoulders', 'triceps'),
  e('dumbbell-bench-press', '덤벨 벤치 프레스', 'chest', 'triceps'),
  bw(e('dips', '딥스', 'chest', 'triceps')),
  e('chest-fly', '체스트 플라이', 'chest'),
  e('overhead-press', '오버헤드 프레스', 'shoulders', 'triceps'),
  e('dumbbell-shoulder-press', '덤벨 숄더 프레스', 'shoulders', 'triceps'),
  e('lateral-raise', '사이드 레터럴 레이즈', 'shoulders'),
  e('face-pull', '페이스 풀', 'back', 'shoulders'),
  bw(e('pull-up', '풀업', 'back', 'biceps')),
  e('lat-pulldown', '랫 풀다운', 'back', 'biceps'),
  e('barbell-row', '바벨 로우', 'back', 'biceps'),
  e('dumbbell-row', '덤벨 로우', 'back', 'biceps'),
  e('seated-row', '시티드 로우', 'back', 'biceps'),
  e('barbell-curl', '바벨 컬', 'biceps'),
  e('dumbbell-curl', '덤벨 컬', 'biceps'),
  e('hammer-curl', '해머 컬', 'biceps'),
  e('triceps-pushdown', '트라이셉스 푸시다운', 'triceps'),
  e('skull-crusher', '스컬 크러셔', 'triceps'),
  e('close-grip-bench-press', '클로즈 그립 벤치 프레스', 'chest', 'triceps'),
  e('calf-raise', '카프 레이즈', 'calves'),
  { ...bw(e('plank', '플랭크', 'core')), timed: true },
  bw(e('hanging-leg-raise', '행잉 레그 레이즈', 'core')),
  bw(e('ab-wheel', '앱 휠', 'core')),
];
