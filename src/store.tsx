import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BUILTIN_EXERCISES } from './data/exercises';
import { resumeSession } from './lib/duration';
import { newId } from './lib/format';
import { applyModeEdits, modeOf, withModeEdit } from './lib/mode';
import { applyMuscleEdits, cleanMuscles } from './lib/muscles';
import { plannedSet } from './lib/plan';
import { withProfile } from './lib/profile';
import * as storage from './lib/storage';
import type {
  BackupFile,
  Exercise,
  ExerciseEntry,
  ExerciseMode,
  MuscleGroup,
  PostCheck,
  PreCheck,
  Session,
  SetEntry,
  Settings,
} from './types';

interface Store {
  ready: boolean;
  settings: Settings;
  setSettings: (s: Settings) => void;
  exercises: Exercise[];
  exerciseById: (id: string) => Exercise | undefined;
  exerciseName: (id: string) => string;
  addCustomExercise: (name: string, muscles: MuscleGroup[], mode: ExerciseMode) => Exercise;
  /** 직접 추가한 운동의 이름을 바꾼다. 지난 기록에도 새 이름으로 보인다 */
  renameCustomExercise: (exerciseId: string, name: string) => void;
  /** 직접 추가한 운동을 운동 선택 목록에서 지운다. 지난 기록에는 이름이 남는다 */
  deleteCustomExercise: (exerciseId: string) => void;
  /** 운동의 부위와 기록 방식(맨몸, 시간 기준)을 고친다. null이면 고친 것을 지워 원래대로 되돌린다 */
  setExerciseSetup: (exerciseId: string, setup: { muscles: MuscleGroup[]; mode: ExerciseMode } | null) => void;
  /** 최신순 */
  sessions: Session[];
  active: Session | null;
  /** exercises는 지난 운동에서 복사한 오늘의 계획. 없으면 빈 운동으로 시작한다 */
  startSession: (pre: PreCheck, exercises: ExerciseEntry[]) => void;
  updateActive: (fn: (s: Session) => Session) => void;
  finishSession: (post: PostCheck) => string | null;
  discardActive: () => void;
  /** 저장된 기록을 고친 내용으로 바꾼다. 세트가 없는 운동은 버린다 */
  updateSession: (session: Session) => void;
  deleteSession: (id: string) => void;
  buildBackup: () => BackupFile;
  restoreBackup: (data: BackupFile) => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider가 없습니다');
  return s;
}

export function newSet(prev?: SetEntry): SetEntry {
  return {
    id: newId(),
    type: prev?.type ?? 'work',
    weight: prev?.weight ?? null,
    reps: prev?.reps ?? null,
    ...(prev?.holdSec != null ? { holdSec: prev.holdSec } : {}),
    rpe: null,
    done: false,
    completedAt: null,
    restSec: null,
    tempo: prev?.tempo ?? '',
    failed: false,
    pain: '',
    note: '',
  };
}

export function newEntry(exerciseId: string, template?: ExerciseEntry): ExerciseEntry {
  return {
    id: newId(),
    exerciseId,
    variation: template?.variation ?? '',
    equipment: template?.equipment ?? { belt: false, sleeves: false, straps: false, wraps: false },
    note: '',
    // 지난 기록이 있으면 그때의 세트 구성(유형, 무게, 횟수)을 계획으로 미리 채운다
    sets: template?.sets.length ? template.sets.map(plannedSet) : [newSet()],
  };
}

const byNewest = (a: Session, b: Session) => b.startedAt - a.startedAt;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettingsState] = useState<Settings>(storage.DEFAULT_SETTINGS);
  const [custom, setCustom] = useState<Exercise[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [active, setActive] = useState<Session | null>(null);
  const activeRef = useRef<Session | null>(null);
  const sessionsRef = useRef<Session[]>([]);
  activeRef.current = active;
  sessionsRef.current = sessions;

  useEffect(() => {
    storage
      .loadAll()
      .then((d) => {
        const sorted = d.sessions.sort(byNewest);
        // 프로필이 생기기 전부터 쓰던 기기면 설정을 지금 형식으로 맞춰 저장한다
        const next = withProfile(d.settings, sorted, !!d.active, Date.now());
        if (next !== d.settings) storage.saveSettings(next).catch((e) => console.error('저장 실패', e));
        setSettingsState(next);
        setCustom(d.customExercises);
        setSessions(sorted);
        setActive(d.active);
      })
      .catch((e) => console.error('기록을 불러오지 못했습니다', e))
      .finally(() => setReady(true));
  }, []);

  const persist = (p: Promise<unknown>) => p.catch((e) => console.error('저장 실패', e));

  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    persist(storage.saveSettings(s));
  }, []);

  const exercises = useMemo(
    () => applyModeEdits(applyMuscleEdits([...BUILTIN_EXERCISES, ...custom], settings.musclesByExercise), settings.modeByExercise),
    [custom, settings.musclesByExercise, settings.modeByExercise],
  );
  const exerciseMap = useMemo(() => new Map(exercises.map((x) => [x.id, x])), [exercises]);
  const exerciseById = useCallback((id: string) => exerciseMap.get(id), [exerciseMap]);
  const exerciseName = useCallback((id: string) => exerciseMap.get(id)?.name ?? '삭제된 운동', [exerciseMap]);

  const addCustomExercise = useCallback(
    (name: string, muscles: MuscleGroup[], mode: ExerciseMode) => {
      const ex: Exercise = {
        id: `custom-${newId()}`,
        name: name.trim(),
        muscles: cleanMuscles(muscles),
        custom: true,
        ...(mode.bodyweight ? { bodyweight: true } : {}),
        ...(mode.timed ? { timed: true } : {}),
      };
      const next = [...custom, ex];
      setCustom(next);
      persist(storage.saveCustomExercises(next));
      return ex;
    },
    [custom],
  );

  const patchCustomExercise = useCallback(
    (exerciseId: string, patch: Partial<Exercise>) => {
      const next = custom.map((x) => (x.id === exerciseId ? { ...x, ...patch } : x));
      setCustom(next);
      persist(storage.saveCustomExercises(next));
    },
    [custom],
  );

  const renameCustomExercise = useCallback(
    (exerciseId: string, name: string) => {
      if (name.trim()) patchCustomExercise(exerciseId, { name: name.trim() });
    },
    [patchCustomExercise],
  );

  const deleteCustomExercise = useCallback(
    (exerciseId: string) => patchCustomExercise(exerciseId, { deleted: true }),
    [patchCustomExercise],
  );

  const setExerciseSetup = useCallback(
    (exerciseId: string, setup: { muscles: MuscleGroup[]; mode: ExerciseMode } | null) => {
      const muscles = { ...settings.musclesByExercise };
      if (setup) muscles[exerciseId] = cleanMuscles(setup.muscles);
      else delete muscles[exerciseId];
      // 기록 방식은 원래 방식과 다를 때만 적어 둔다
      const base = modeOf([...BUILTIN_EXERCISES, ...custom].find((x) => x.id === exerciseId));
      const modes = withModeEdit(settings.modeByExercise, exerciseId, setup?.mode ?? base, base);
      setSettings({ ...settings, musclesByExercise: muscles, modeByExercise: modes });
    },
    [settings, setSettings, custom],
  );

  const writeActive = useCallback((s: Session | null) => {
    activeRef.current = s;
    setActive(s);
    persist(storage.saveActive(s));
  }, []);

  const startSession = useCallback(
    (pre: PreCheck, exercises: ExerciseEntry[]) => {
      writeActive({ id: newId(), startedAt: Date.now(), endedAt: null, pre, post: null, exercises });
    },
    [writeActive],
  );

  const updateActive = useCallback(
    (fn: (s: Session) => Session) => {
      if (activeRef.current) writeActive(fn(activeRef.current));
    },
    [writeActive],
  );

  const finishSession = useCallback(
    (post: PostCheck) => {
      const cur = activeRef.current;
      if (!cur) return null;
      // 완료 표시하지 않은 세트와 빈 운동은 저장하지 않는다
      const exercises = cur.exercises
        .map((x) => ({ ...x, sets: x.sets.filter((s) => s.done) }))
        .filter((x) => x.sets.length > 0);
      // 휴식 타이머 상태는 진행 중에만 쓰므로 기록에는 남기지 않는다
      // 일시 중지한 채로 끝냈으면 멈춰 있던 시간까지 빼고 저장한다
      const now = Date.now();
      const { restStoppedAt: _rest, ...kept } = resumeSession(cur, now);
      const done: Session = { ...kept, exercises, endedAt: now, post };
      const next = [done, ...sessionsRef.current].sort(byNewest);
      sessionsRef.current = next;
      setSessions(next);
      persist(storage.saveSession(done, next.map((s) => s.id)).then(() => storage.saveActive(null)));
      activeRef.current = null;
      setActive(null);
      return done.id;
    },
    [],
  );

  const discardActive = useCallback(() => writeActive(null), [writeActive]);

  const updateSession = useCallback((session: Session) => {
    if (!sessionsRef.current.some((s) => s.id === session.id)) return;
    const edited: Session = { ...session, exercises: session.exercises.filter((x) => x.sets.length > 0) };
    const next = sessionsRef.current.map((s) => (s.id === edited.id ? edited : s)).sort(byNewest);
    sessionsRef.current = next;
    setSessions(next);
    persist(storage.saveSession(edited, next.map((s) => s.id)));
  }, []);

  const deleteSession = useCallback((id: string) => {
    const next = sessionsRef.current.filter((s) => s.id !== id);
    sessionsRef.current = next;
    setSessions(next);
    persist(storage.removeSession(id, next.map((s) => s.id)));
  }, []);

  const buildBackup = useCallback(
    (): BackupFile => ({
      app: 'one-rm-ai',
      version: 1,
      exportedAt: Date.now(),
      settings,
      customExercises: custom,
      sessions: sessionsRef.current,
    }),
    [settings, custom],
  );

  const restoreBackup = useCallback(async (data: BackupFile) => {
    const sorted = [...data.sessions].sort(byNewest);
    const restored = { ...data, settings: withProfile(data.settings, sorted, false, Date.now()) };
    await storage.replaceAll(restored, sessionsRef.current.map((s) => s.id));
    setSettingsState(restored.settings);
    setCustom(data.customExercises);
    setSessions(sorted);
  }, []);

  const value: Store = {
    ready,
    settings,
    setSettings,
    exercises,
    exerciseById,
    exerciseName,
    addCustomExercise,
    renameCustomExercise,
    deleteCustomExercise,
    setExerciseSetup,
    sessions,
    active,
    startSession,
    updateActive,
    finishSession,
    discardActive,
    updateSession,
    deleteSession,
    buildBackup,
    restoreBackup,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
