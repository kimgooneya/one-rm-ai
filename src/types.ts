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

export interface Session {
  id: string;
  startedAt: number;
  endedAt: number | null;
  pre: PreCheck;
  post: PostCheck | null;
  exercises: ExerciseEntry[];
}

export type Unit = 'kg' | 'lb';

export interface Settings {
  unit: Unit;
  /** 휴식 타이머의 목표 시간(초) */
  restTargetSec: number;
}

export interface BackupFile {
  app: 'one-rm-ai';
  version: 1;
  exportedAt: number;
  settings: Settings;
  customExercises: Exercise[];
  sessions: Session[];
}
