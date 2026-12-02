export type SetType = 'warmup' | 'work' | 'top' | 'backoff' | 'drop' | 'amrap';

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'biceps'
  | 'triceps'
  | 'calves'
  | 'core'
  | 'other';

export interface Exercise {
  id: string;
  name: string;
  muscle: MuscleGroup;
  custom?: boolean;
}

export interface SetEntry {
  id: string;
  type: SetType;
  weight: number | null;
  reps: number | null;
  /** 6–10, 0.5 단위 */
  rpe: number | null;
  done: boolean;
  completedAt: number | null;
  /** 직전 세트 완료 후 이 세트 완료까지 걸린 시간(초). 자동 기록 */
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
}

/** 운동 시작 전 입력 */
export interface PreCheck {
  sleepHours: number | null;
  /** 1(좋음)–5(나쁨) */
  fatigue: number | null;
  soreness: number | null;
  stress: number | null;
  bodyWeight: number | null;
}

/** 운동 종료 후 입력 */
export interface PostCheck {
  /** 1–10 */
  sessionRpe: number | null;
  note: string;
}

/** 운동 시작 전에 정하는 오늘의 계획. 자동으로 만들어 주지 않고 직접 적는다 */
export interface SessionPlan {
  /** 세션 공통 목표 RPE. 세트별 실제 RPE와는 별개다 */
  targetRpe: number | null;
  /** 주기화 메모. 예: 근비대 블록 / 3주차 / 하체 */
  block: string;
  week: string;
  day: string;
}

export interface Session {
  id: string;
  startedAt: number;
  endedAt: number | null;
  pre: PreCheck;
  post: PostCheck | null;
  /** 예전 기록과 백업 파일에는 없다 */
  plan?: SessionPlan;
  /**
   * 진행 중인 운동에서 "휴식 중지"를 눌러 휴식 타이머를 멈춘 시각.
   * 그 뒤에 세트를 완료하면 타이머가 다시 흐른다. 저장이 끝난 기록에는 없다.
   */
  restStoppedAt?: number | null;
  exercises: ExerciseEntry[];
}

export type Unit = 'kg' | 'lb';

export interface Settings {
  unit: Unit;
  /** 휴식 타이머의 기본 시간(초) */
  restTargetSec: number;
  /** 운동(exerciseId)마다 따로 정한 휴식 시간(초). 여기 없는 운동은 기본값을 쓴다. 예전 설정과 백업에는 없다 */
  restByExercise?: Record<string, number>;
  /** 화면 테마. 'system'은 기기의 화면 모드를 따른다. 예전 설정과 백업에는 없고, 없으면 어두운 테마다 */
  theme?: ThemeSetting;
  /** 지난번보다 올릴 때 한 번에 더하는 무게(증량 폭). 없으면 단위별 기본값을 쓴다. 예전 설정과 백업에는 없다 */
  weightStep?: number;
}

export type ThemeSetting = 'system' | 'dark' | 'light';

export interface BackupFile {
  app: 'one-rm-ai';
  version: 1;
  exportedAt: number;
  settings: Settings;
  customExercises: Exercise[];
  sessions: Session[];
}
