import type { Equipment, Exercise, Muscle, MuscleGroup, SetType } from '../types';

/** 큰 구분과 그 안의 자세한 부위. 화면에는 여기 적힌 순서로 나온다 */
export const MUSCLE_GROUPS: { group: MuscleGroup; label: string; muscles: [Muscle, string][] }[] = [
  { group: 'chest', label: '가슴', muscles: [['upperChest', '윗가슴'], ['midChest', '가운데 가슴'], ['lowerChest', '아랫가슴']] },
  { group: 'back', label: '등', muscles: [['traps', '승모근'], ['lats', '광배근'], ['midBack', '등 중부'], ['erectors', '기립근']] },
  { group: 'shoulders', label: '어깨', muscles: [['frontDelts', '전면 삼각근'], ['sideDelts', '측면 삼각근'], ['rearDelts', '후면 삼각근']] },
  { group: 'arms', label: '팔', muscles: [['biceps', '이두'], ['triceps', '삼두'], ['forearms', '전완']] },
  { group: 'core', label: '코어', muscles: [['abs', '복직근'], ['obliques', '복사근']] },
  {
    group: 'legs',
    label: '하체',
    muscles: [['quads', '대퇴사두'], ['hamstrings', '햄스트링'], ['glutes', '둔근'], ['adductors', '내전근'], ['calves', '종아리']],
  },
  { group: 'other', label: '기타', muscles: [['other', '기타']] },
];

export const GROUP_ORDER = MUSCLE_GROUPS.map((g) => g.group);
export const GROUP_LABEL = Object.fromEntries(MUSCLE_GROUPS.map((g) => [g.group, g.label])) as Record<MuscleGroup, string>;
export const GROUP_MUSCLES = Object.fromEntries(
  MUSCLE_GROUPS.map((g) => [g.group, g.muscles.map(([m]) => m)]),
) as Record<MuscleGroup, Muscle[]>;

export const MUSCLE_LABEL = Object.fromEntries(MUSCLE_GROUPS.flatMap((g) => g.muscles)) as Record<Muscle, string>;
export const MUSCLE_ORDER = MUSCLE_GROUPS.flatMap((g) => g.muscles.map(([m]) => m));
/** 자세한 부위가 드는 큰 구분 */
export const GROUP_OF = Object.fromEntries(
  MUSCLE_GROUPS.flatMap((g) => g.muscles.map(([m]) => [m, g.group])),
) as Record<Muscle, MuscleGroup>;

/** 부위 목록이 걸치는 큰 구분 (정해진 순서) */
export function groupsOf(muscles: readonly Muscle[]): MuscleGroup[] {
  return GROUP_ORDER.filter((g) => muscles.some((m) => GROUP_OF[m] === g));
}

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

/** 부위는 MUSCLE_ORDER 순서로 쓴다. 세트를 부위마다 하나씩 세므로 크게 쓰이는 부위만 넣는다 */
const e = (id: string, name: string, ...muscles: Muscle[]): Exercise => ({ id, name, muscles });
/** 맨몸 운동 */
const bw = (x: Exercise): Exercise => ({ ...x, bodyweight: true });

/**
 * 기본 운동 중 바벨로 하는 것. 무게 창에 원판을 보여 주고 워밍업을 빈 바부터 만든다.
 * 바가 제각각인 운동(스컬 크러셔의 EZ 바 등)은 넣지 않는다. 운동 옵션에서 운동마다 바꿀 수 있다.
 */
export const BARBELL_EXERCISES: ReadonlySet<string> = new Set([
  'squat',
  'front-squat',
  'deadlift',
  'sumo-deadlift',
  'romanian-deadlift',
  'hip-thrust',
  'bench-press',
  'incline-bench-press',
  'close-grip-bench-press',
  'overhead-press',
  'barbell-row',
  'barbell-curl',
]);

export const BUILTIN_EXERCISES: Exercise[] = [
  e('squat', '스쿼트', 'quads', 'glutes'),
  e('front-squat', '프론트 스쿼트', 'quads', 'glutes'),
  e('leg-press', '레그 프레스', 'quads', 'glutes'),
  e('leg-extension', '레그 익스텐션', 'quads'),
  e('lunge', '런지', 'quads', 'glutes'),
  e('bulgarian-split-squat', '불가리안 스플릿 스쿼트', 'quads', 'glutes'),
  e('deadlift', '데드리프트', 'erectors', 'hamstrings', 'glutes'),
  e('sumo-deadlift', '스모 데드리프트', 'erectors', 'hamstrings', 'glutes', 'adductors'),
  e('romanian-deadlift', '루마니안 데드리프트', 'hamstrings', 'glutes'),
  e('leg-curl', '레그 컬', 'hamstrings'),
  e('hip-thrust', '힙 쓰러스트', 'glutes'),
  e('bench-press', '벤치 프레스', 'midChest', 'triceps'),
  e('incline-bench-press', '인클라인 벤치 프레스', 'upperChest', 'frontDelts', 'triceps'),
  e('dumbbell-bench-press', '덤벨 벤치 프레스', 'midChest', 'triceps'),
  bw(e('dips', '딥스', 'lowerChest', 'triceps')),
  e('chest-fly', '체스트 플라이', 'midChest'),
  e('overhead-press', '오버헤드 프레스', 'frontDelts', 'triceps'),
  e('dumbbell-shoulder-press', '덤벨 숄더 프레스', 'frontDelts', 'triceps'),
  e('lateral-raise', '사이드 레터럴 레이즈', 'sideDelts'),
  e('face-pull', '페이스 풀', 'midBack', 'rearDelts'),
  bw(e('pull-up', '풀업', 'lats', 'biceps')),
  e('lat-pulldown', '랫 풀다운', 'lats', 'biceps'),
  e('barbell-row', '바벨 로우', 'lats', 'midBack', 'biceps'),
  e('dumbbell-row', '덤벨 로우', 'lats', 'midBack', 'biceps'),
  e('seated-row', '시티드 로우', 'lats', 'midBack', 'biceps'),
  e('barbell-curl', '바벨 컬', 'biceps'),
  e('dumbbell-curl', '덤벨 컬', 'biceps'),
  e('hammer-curl', '해머 컬', 'biceps', 'forearms'),
  e('triceps-pushdown', '트라이셉스 푸시다운', 'triceps'),
  e('skull-crusher', '스컬 크러셔', 'triceps'),
  e('close-grip-bench-press', '클로즈 그립 벤치 프레스', 'midChest', 'triceps'),
  e('calf-raise', '카프 레이즈', 'calves'),
  { ...bw(e('plank', '플랭크', 'abs', 'obliques')), timed: true },
  bw(e('hanging-leg-raise', '행잉 레그 레이즈', 'abs')),
  bw(e('ab-wheel', '앱 휠', 'abs')),
];
