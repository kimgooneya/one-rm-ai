import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BUILTIN_EXERCISES } from './data/exercises';
import { resumeSession } from './lib/duration';
import { newId } from './lib/format';
import { applyModeEdits, modeOf, withModeEdit } from './lib/mode';
import { applyMuscleEdits, cleanMuscles } from './lib/muscles';
import { plannedSet } from './lib/plan';
import { withProfile } from './lib/profile';
import { DEFAULT_SETTINGS, storage } from './lib/storage';
import type { DamagedPart, Loaded } from './lib/storage';
import type {
  BackupFile,
  Exercise,
  ExerciseEntry,
  ExerciseMode,
  Muscle,
  PostCheck,
  PreCheck,
  Program,
  Session,
  SetEntry,
  Settings,
} from './types';

interface Store {
  /** 기록을 불러왔는지. 불러오지 못했거나 백업을 옮기는 동안에는 false다 */
  ready: boolean;
  /** 기록을 불러오지 못했다. 다시 불러오기 전에는 아무것도 저장하지 않는다 */
  loadFailed: boolean;
  reload: () => void;
  /** 불러올 때 읽지 못한 것. 없으면 null */
  lost: { sessions: number; parts: DamagedPart[] } | null;
  dismissLost: () => void;
  /** 기기에 있지만 읽지 못한 기록의 수. 알림을 닫아도 남고, 내보낸 파일에는 들어가지 않는다 */
  unreadable: number;
  /** 화면에는 있지만 아직 기기에 저장하지 못한 것이 있다 */
  saveFailed: boolean;
  retrySave: () => void;
  settings: Settings;
  setSettings: (s: Settings) => void;
  exercises: Exercise[];
  exerciseById: (id: string) => Exercise | undefined;
  exerciseName: (id: string) => string;
  addCustomExercise: (name: string, muscles: Muscle[], mode: ExerciseMode) => Exercise;
  /** 직접 추가한 운동의 이름을 바꾼다. 지난 기록에도 새 이름으로 보인다 */
  renameCustomExercise: (exerciseId: string, name: string) => void;
  /** 직접 추가한 운동을 운동 선택 목록에서 지운다. 지난 기록에는 이름이 남는다 */
  deleteCustomExercise: (exerciseId: string) => void;
  /** 운동의 부위와 기록 방식(맨몸, 시간 기준)을 고친다. null이면 고친 것을 지워 원래대로 되돌린다 */
  setExerciseSetup: (exerciseId: string, setup: { muscles: Muscle[]; mode: ExerciseMode } | null) => void;
  /** 최신순 */
  sessions: Session[];
  active: Session | null;
  /** exercises는 지난 운동에서 복사한 오늘의 계획. 없으면 빈 운동으로 시작한다 */
  startSession: (pre: PreCheck, exercises: ExerciseEntry[], from?: { programIds: string[] }) => void;
  updateActive: (fn: (s: Session) => Session) => void;
  /** programUpdates는 오늘 바뀐 구성을 반영하기로 한 프로그램 */
  finishSession: (post: PostCheck, programUpdates?: Program[]) => string | null;
  discardActive: () => void;
  /** 저장된 기록을 고친 내용으로 바꾼다. 세트가 없는 운동은 버린다 */
  updateSession: (session: Session) => void;
  deleteSession: (id: string) => void;
  programs: Program[];
  /** 프로그램을 새로 넣거나 같은 id의 프로그램을 바꾼다 */
  saveProgram: (program: Program) => void;
  deleteProgram: (id: string) => void;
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
    // 앞 세트에 목표 RPE가 있으면 더하는 세트도 같은 목표로 시작한다
    ...(prev?.plannedRpe != null ? { plannedRpe: prev.plannedRpe } : null),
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
  const [loadFailed, setLoadFailed] = useState(false);
  const [lost, setLost] = useState<Store['lost']>(null);
  const [unreadable, setUnreadable] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [custom, setCustom] = useState<Exercise[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [active, setActive] = useState<Session | null>(null);
  const activeRef = useRef<Session | null>(null);
  const sessionsRef = useRef<Session[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const programsRef = useRef<Program[]>([]);
  activeRef.current = active;
  sessionsRef.current = sessions;
  programsRef.current = programs;

  const show = useCallback((d: Loaded) => {
    const sorted = d.sessions.sort(byNewest);
    // 읽지 못한 것이 있어도 쓰던 기기다. 첫 실행 화면을 띄우지 않는다
    const used = !!d.active || d.unreadable > 0 || d.damaged.length > 0;
    // 프로필이 생기기 전부터 쓰던 기기면 설정을 지금 형식으로 맞춰 저장한다
    const next = withProfile(d.settings, sorted, used, Date.now());
    if (next !== d.settings) storage.saveSettings(next);
    setSettingsState(next);
    setCustom(d.customExercises);
    setSessions(sorted);
    setActive(d.active);
    setPrograms(d.programs);
    setUnreadable(d.unreadable);
    setLost(d.unreadable || d.damaged.length ? { sessions: d.unreadable, parts: d.damaged } : null);
    setLoadFailed(false);
    setReady(true);
  }, []);

  const reload = useCallback(() => {
    setLoadFailed(false);
    storage
      .loadAll()
      .then(show)
      .catch((e) => {
        console.error('기록을 불러오지 못했습니다', e);
        setLoadFailed(true);
      });
  }, [show]);

  useEffect(reload, [reload]);
  useEffect(() => storage.watchFailing(setSaveFailed), []);

  // 저장하지 못한 것이 있으면 다음 입력을 기다리지 않고 가끔 다시 써 본다
  useEffect(() => {
    if (!saveFailed) return;
    const t = setInterval(() => storage.retry(), 10000);
    return () => clearInterval(t);
  }, [saveFailed]);

  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    storage.saveSettings(s);
  }, []);

  const exercises = useMemo(
    () => applyModeEdits(applyMuscleEdits([...BUILTIN_EXERCISES, ...custom], settings.musclesByExercise), settings.modeByExercise),
    [custom, settings.musclesByExercise, settings.modeByExercise],
  );
  const exerciseMap = useMemo(() => new Map(exercises.map((x) => [x.id, x])), [exercises]);
  const exerciseById = useCallback((id: string) => exerciseMap.get(id), [exerciseMap]);
  const exerciseName = useCallback((id: string) => exerciseMap.get(id)?.name ?? '삭제된 운동', [exerciseMap]);

  const addCustomExercise = useCallback(
    (name: string, muscles: Muscle[], mode: ExerciseMode) => {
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
      storage.saveCustomExercises(next);
      return ex;
    },
    [custom],
  );

  const patchCustomExercise = useCallback(
    (exerciseId: string, patch: Partial<Exercise>) => {
      const next = custom.map((x) => (x.id === exerciseId ? { ...x, ...patch } : x));
      setCustom(next);
      storage.saveCustomExercises(next);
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
    (exerciseId: string, setup: { muscles: Muscle[]; mode: ExerciseMode } | null) => {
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
    storage.saveActive(s);
  }, []);

  const startSession = useCallback(
    (pre: PreCheck, exercises: ExerciseEntry[], from?: { programIds: string[] }) => {
      writeActive({ id: newId(), startedAt: Date.now(), endedAt: null, pre, post: null, ...from, exercises });
    },
    [writeActive],
  );

  const writePrograms = useCallback((next: Program[]) => {
    programsRef.current = next;
    setPrograms(next);
    storage.savePrograms(next);
  }, []);

  const saveProgram = useCallback(
    (program: Program) => {
      const cur = programsRef.current;
      writePrograms(cur.some((r) => r.id === program.id) ? cur.map((r) => (r.id === program.id ? program : r)) : [...cur, program]);
    },
    [writePrograms],
  );

  const deleteProgram = useCallback(
    (id: string) => writePrograms(programsRef.current.filter((r) => r.id !== id)),
    [writePrograms],
  );

  const updateActive = useCallback(
    (fn: (s: Session) => Session) => {
      if (activeRef.current) writeActive(fn(activeRef.current));
    },
    [writeActive],
  );

  const finishSession = useCallback(
    (post: PostCheck, programUpdates?: Program[]) => {
      const cur = activeRef.current;
      if (!cur) return null;
      if (programUpdates?.length) {
        writePrograms(programsRef.current.map((r) => programUpdates.find((u) => u.id === r.id) ?? r));
      }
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
      // 기록이 저장된 뒤에만 진행 중인 운동이 비워진다(순서는 storage가 지킨다)
      storage.saveSession(done);
      storage.saveActive(null);
      activeRef.current = null;
      setActive(null);
      return done.id;
    },
    [writePrograms],
  );

  const discardActive = useCallback(() => writeActive(null), [writeActive]);

  const updateSession = useCallback((session: Session) => {
    if (!sessionsRef.current.some((s) => s.id === session.id)) return;
    const edited: Session = { ...session, exercises: session.exercises.filter((x) => x.sets.length > 0) };
    const next = sessionsRef.current.map((s) => (s.id === edited.id ? edited : s)).sort(byNewest);
    sessionsRef.current = next;
    setSessions(next);
    storage.saveSession(edited);
  }, []);

  const deleteSession = useCallback((id: string) => {
    const next = sessionsRef.current.filter((s) => s.id !== id);
    sessionsRef.current = next;
    setSessions(next);
    storage.removeSession(id);
  }, []);

  const buildBackup = useCallback(
    (): BackupFile => ({
      app: 'one-rm-ai',
      version: 1,
      exportedAt: Date.now(),
      settings,
      customExercises: custom,
      sessions: sessionsRef.current,
      programs,
    }),
    [settings, custom, programs],
  );

  const restoreBackup = useCallback(async (data: BackupFile) => {
    const sorted = [...data.sessions].sort(byNewest);
    const restored = { ...data, settings: withProfile(data.settings, sorted, false, Date.now()) };
    // 옮기는 동안 화면에서 예전 기록을 고치지 못하게 막아 둔다
    setReady(false);
    try {
      show(await storage.restore(restored));
    } catch (e) {
      if (storage.isOpen()) setReady(true);
      else setLoadFailed(true);
      throw e;
    }
  }, [show]);

  const value: Store = {
    ready,
    loadFailed,
    reload,
    lost,
    dismissLost: () => setLost(null),
    unreadable,
    saveFailed,
    retrySave: () => void storage.retry(),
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
    programs,
    saveProgram,
    deleteProgram,
    buildBackup,
    restoreBackup,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
