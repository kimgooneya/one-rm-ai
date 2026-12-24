export type SetType = 'warmup' | 'work' | 'top' | 'backoff' | 'drop' | 'amrap';

/** 부위의 큰 구분 */
export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'legs' | 'other';

/** 자세한 부위. 큰 구분마다 어떤 부위가 드는지는 data/exercises.ts의 MUSCLE_GROUPS에 있다 */
export type Muscle =
  | 'upperChest'
  | 'midChest'
  | 'lowerChest'
  | 'traps'
  | 'lats'
  | 'midBack'
  | 'erectors'
  | 'frontDelts'
  | 'sideDelts'
  | 'rearDelts'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'abs'
  | 'obliques'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'adductors'
  | 'calves'
  | 'other';

export interface Exercise {
  id: string;
  name: string;
  /** 이 운동으로 세트를 세는 자세한 부위. 하나 이상이고, 부위마다 세트를 하나씩 센다 */
  muscles: Muscle[];
  custom?: boolean;
  /** 맨몸 운동. 세트의 무게는 몸에 더한 무게이고(음수면 덜어 준 보조 무게), 없거나 0이면 맨몸이다 */
  bodyweight?: boolean;
  /** 버틴 시간으로 적는 운동(등척성). 세트에 횟수 대신 holdSec을 적는다 */
  timed?: boolean;
  /** 사용자가 지운 운동. 운동 선택 목록에서만 빠지고, 지난 기록에 이름과 부위가 남도록 저장은 해 둔다 */
  deleted?: boolean;
}

/** 운동의 기록 방식. 운동 선택 창에서 운동마다 고른다 */
export interface ExerciseMode {
  bodyweight: boolean;
  timed: boolean;
}

export interface SetEntry {
  id: string;
  type: SetType;
  weight: number | null;
  reps: number | null;
  /** 시간 기준 운동에서 횟수 대신 적는 버틴 시간(초). 예전 기록과 횟수로 적는 세트에는 없다 */
  holdSec?: number | null;
  /** 6–10, 0.5 단위 */
  rpe: number | null;
  done: boolean;
  completedAt: number | null;
  /**
   * 직전 세트 완료 후 이 세트 완료까지 걸린 시간(초). 자동 기록.
   * 묶음(슈퍼세트)에서 같은 바퀴의 앞 운동에서 바로 넘어온 세트는 쉰 것이 아니라서 null이다
   */
  restSec: number | null;
  tempo: string;
  failed: boolean;
  pain: string;
  note: string;
  /**
   * 지난 기록에서 불러올 때 정해진 계획값. 직접 추가한 세트와 예전 기록에는 없다.
   * 무게와 횟수를 고쳐도 바뀌지 않는다.
   */
  plannedWeight?: number | null;
  plannedReps?: number | null;
  /** 목표 RPE. 프로그램에서 불러오거나 운동 중에 직접 고른다. 수행 RPE(rpe)를 적어도 바뀌지 않는다. 예전 기록에는 없다 */
  plannedRpe?: number | null;
  plannedHoldSec?: number | null;
}

export interface Equipment {
  belt: boolean;
  sleeves: boolean;
  straps: boolean;
  wraps: boolean;
}

export interface ExerciseEntry {
  id: string;
  exerciseId: string;
  /** 예: 로우바, 정지, 와이드 그립 */
  variation: string;
  equipment: Equipment;
  note: string;
  sets: SetEntry[];
  /** 이 운동을 불러온 프로그램. 직접 더한 운동과 예전 기록에는 없다 */
  programId?: string;
  /** 프로그램에서 이 운동에 따로 정한 증량 폭. 없으면 설정의 기본 증량 폭을 쓴다 */
  weightStep?: number;
  /** 묶음(슈퍼세트). 이웃한 운동들이 같은 값을 가지면 한 묶음이다(lib/superset.ts). 짝이 없으면 묶지 않은 것과 같다. 예전 기록에는 없다 */
  groupId?: string;
}

/** 운동 시작 전 입력 */
export interface PreCheck {
  sleepHours: number | null;
  /** 1(좋음)–5(나쁨) */
  fatigue: number | null;
  soreness: number | null;
  stress: number | null;
  /** 예전 기록에만 있다. 지금은 운동 전에 적지 않고 프로필의 몸 기록(Settings.bodyLog)에 적는다 */
  bodyWeight?: number | null;
}

/** 운동 종료 후 입력 */
export interface PostCheck {
  /** 1–10 */
  sessionRpe: number | null;
  note: string;
}

export interface Session {
  id: string;
  startedAt: number;
  endedAt: number | null;
  pre: PreCheck;
  post: PostCheck | null;
  /**
   * 진행 중인 운동에서 "휴식 중지"를 눌러 휴식 타이머를 멈춘 시각.
   * 그 뒤에 세트를 완료하면 타이머가 다시 흐른다. 저장이 끝난 기록에는 없다.
   */
  restStoppedAt?: number | null;
  /** 진행 중인 운동에서 운동 시간을 일시 중지한 시각. 멈춰 있지 않으면 없다. 저장이 끝난 기록에는 없다 */
  pausedAt?: number | null;
  /** 일시 중지해 둔 시간의 합(ms). 운동 시간에서 뺀다. 예전 기록에는 없다 */
  pausedMs?: number;
  /** 이 운동을 시작할 때 불러온 프로그램들. 운동 중에 그 프로그램의 운동을 모두 지워도 남는다. 예전 기록에는 없다 */
  programIds?: string[];
  exercises: ExerciseEntry[];
}

/** 프로그램의 세트 하나. 무게는 그 운동의 지난 기록이 없을 때만 쓰는 시작값이다 */
export interface ProgramSet {
  type: SetType;
  reps: number | null;
  weight: number | null;
  targetRpe: number | null;
  /** 시간 기준 운동의 목표 시간(초). 그런 운동의 세트에만 있다 */
  holdSec?: number | null;
}

export interface ProgramItem {
  exerciseId: string;
  variation: string;
  sets: ProgramSet[];
  /** 이 운동의 증량 폭. 없으면 설정의 기본 증량 폭, 0이면 올리지 않는다 */
  weightStep?: number;
  /** 묶음(슈퍼세트). ExerciseEntry의 groupId와 같은 규칙이다. 예전 프로그램에는 없다 */
  groupId?: string;
}

/** 운동 묶음 하나. "상체", "팔", "Day 1" */
export interface Program {
  id: string;
  name: string;
  items: ProgramItem[];
}

export type Unit = 'kg' | 'lb';

/** 운동에 쓰는 바: 설정의 기본 바, 바벨 아님, 또는 따로 정한 바 무게 */
export type BarSetting = 'default' | 'none' | number;

export interface Settings {
  unit: Unit;
  /** 휴식 타이머의 기본 시간(초) */
  restTargetSec: number;
  /** 운동(exerciseId)마다 따로 정한 휴식 시간(초). 여기 없는 운동은 기본값을 쓴다. 예전 설정과 백업에는 없다 */
  restByExercise?: Record<string, number>;
  /**
   * 운동(exerciseId)마다 사용자가 고친 부위. 여기 없는 운동은 원래 부위를 쓴다. 예전 설정과 백업에는 없다.
   * 자세한 부위를 나누기 전에 저장된 값(chest, back 등)이 남아 있을 수 있어 cleanMuscles를 거쳐 읽는다
   */
  musclesByExercise?: Record<string, Muscle[]>;
  /** 운동(exerciseId)마다 사용자가 고친 기록 방식(맨몸, 시간 기준). 여기 없는 운동은 원래 방식을 쓴다. 예전 설정과 백업에는 없다 */
  modeByExercise?: Record<string, ExerciseMode>;
  /** 화면 테마. 'system'은 기기의 화면 모드를 따른다. 예전 설정과 백업에는 없고, 없으면 어두운 테마다 */
  theme?: ThemeSetting;
  /** 지난번보다 올릴 때 한 번에 더하는 무게(증량 폭). 없으면 단위별 기본값을 쓴다. 예전 설정과 백업에는 없다 */
  weightStep?: number;
  /** 기본 바 무게. 없으면 단위별 기본값(20kg, 45lb)을 쓴다. 예전 설정과 백업에는 없다 */
  barWeight?: number;
  /** 가진 원판 크기(무거운 것부터). 없으면 단위별 기본값을 쓴다. 예전 설정과 백업에는 없다 */
  plates?: number[];
  /** 운동(exerciseId)마다 따로 정한 바. 여기 없는 운동은 원래 값(lib/plates.ts의 barSettingFor)을 쓴다. 예전 설정과 백업에는 없다 */
  barByExercise?: Record<string, BarSetting>;
  /** 프로필의 키(cm). 예전 설정과 백업에는 없다 */
  height?: number | null;
  /** 날짜별 체중과 골격근량(최신순, 날짜마다 하나). 예전 설정과 백업에는 없다(withProfile이 채운다) */
  bodyLog?: BodyRecord[];
  /** 체중을 하나만 두던 때의 값. 불러올 때 bodyLog로 옮기고 지운다 */
  bodyWeight?: number | null;
  /** 첫 실행 화면을 마쳤는지. 예전 설정과 백업에는 없다(lib/profile.ts의 withProfile이 채운다) */
  onboarded?: boolean;
  /** 백업 파일을 마지막으로 내보낸 시각. 백업을 가져오면 그 파일을 내보낸 시각이다. 예전 설정과 백업에는 없다 */
  lastBackupAt?: number;
  /** 가벼운 주 제안을 마지막으로 닫은 시각. 예전 설정과 백업에는 없다 */
  deloadDismissedAt?: number;
}

/** 어느 날 잰 몸. 숫자는 표시 단위(unit) 그대로이고 적지 않은 항목은 null이다 */
export interface BodyRecord {
  /** 기기 현지 시간의 날짜, YYYY-MM-DD */
  date: string;
  weight: number | null;
  /** 골격근량 */
  muscle: number | null;
}

export type ThemeSetting = 'system' | 'dark' | 'light';

export interface BackupFile {
  app: 'one-rm-ai';
  version: 1;
  exportedAt: number;
  settings: Settings;
  customExercises: Exercise[];
  sessions: Session[];
  /** 예전 백업에는 없다 */
  programs?: Program[];
}
