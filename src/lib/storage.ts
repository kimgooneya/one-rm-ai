import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BackupFile, Exercise, Program, Session, Settings } from '../types';
import { normalizeExercise } from './muscles';
import { readPrograms } from './program';

// 세션은 하나씩 별도 키로 저장한다. 안드로이드는 키 하나의 값이 약 2MB를 넘으면 읽지 못한다.
const K_SETTINGS = 'settings';
const K_CUSTOM = 'customExercises';
const K_INDEX = 'sessionIndex';
const K_ACTIVE = 'activeSession';
const K_PROGRAMS = 'programs';
const sessionKey = (id: string) => `session:${id}`;

export const DEFAULT_SETTINGS: Settings = { unit: 'kg', restTargetSec: 180 };

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await AsyncStorage.getItem(key);
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export interface Loaded {
  settings: Settings;
  customExercises: Exercise[];
  sessions: Session[];
  active: Session | null;
  programs: Program[];
}

export async function loadAll(): Promise<Loaded> {
  const [settings, customExercises, index, active, programs, legacy] = await Promise.all([
    readJson<Settings>(K_SETTINGS, DEFAULT_SETTINGS),
    readJson<Exercise[]>(K_CUSTOM, []),
    readJson<string[]>(K_INDEX, []),
    readJson<Session | null>(K_ACTIVE, null),
    readJson<unknown>(K_PROGRAMS, []),
    // 프로그램을 루틴이라 부르던 때의 키
    readJson<unknown>('routines', []),
  ]);
  const pairs = index.length ? await AsyncStorage.multiGet(index.map(sessionKey)) : [];
  const sessions: Session[] = [];
  for (const [, raw] of pairs) {
    if (!raw) continue;
    try {
      sessions.push(JSON.parse(raw) as Session);
    } catch {
      // 손상된 항목은 건너뛴다
    }
  }
  return { settings: { ...DEFAULT_SETTINGS, ...settings }, customExercises: customExercises.map(normalizeExercise), sessions, active, programs: readPrograms(programs, legacy) };
}

export const saveSettings = (s: Settings) => AsyncStorage.setItem(K_SETTINGS, JSON.stringify(s));

export const saveCustomExercises = (list: Exercise[]) => AsyncStorage.setItem(K_CUSTOM, JSON.stringify(list));

export const savePrograms = (list: Program[]) => AsyncStorage.setItem(K_PROGRAMS, JSON.stringify(list));

export async function saveActive(session: Session | null): Promise<void> {
  if (session) await AsyncStorage.setItem(K_ACTIVE, JSON.stringify(session));
  else await AsyncStorage.removeItem(K_ACTIVE);
}

export async function saveSession(session: Session, allIds: string[]): Promise<void> {
  await AsyncStorage.setItem(sessionKey(session.id), JSON.stringify(session));
  await AsyncStorage.setItem(K_INDEX, JSON.stringify(allIds));
}

export async function removeSession(id: string, remainingIds: string[]): Promise<void> {
  await AsyncStorage.setItem(K_INDEX, JSON.stringify(remainingIds));
  await AsyncStorage.removeItem(sessionKey(id));
}

/** 저장된 기록을 백업 파일 내용으로 전부 교체한다 */
export async function replaceAll(data: BackupFile, oldIds: string[]): Promise<void> {
  await AsyncStorage.multiRemove(oldIds.map(sessionKey));
  if (data.sessions.length) {
    await AsyncStorage.multiSet(data.sessions.map((s) => [sessionKey(s.id), JSON.stringify(s)]));
  }
  await AsyncStorage.setItem(K_INDEX, JSON.stringify(data.sessions.map((s) => s.id)));
  await saveSettings(data.settings);
  await saveCustomExercises(data.customExercises);
  await savePrograms(data.programs ?? []);
}
