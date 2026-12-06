import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { BackupFile } from '../types';
import { readPrograms } from './program';
import { normalizeExercise } from './muscles';
import { DEFAULT_SETTINGS } from './storage';

export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('JSON 파일이 아닙니다.');
  }
  const d = data as Partial<BackupFile> | null;
  if (!d || d.app !== 'one-rm-ai' || !Array.isArray(d.sessions)) {
    throw new Error('이 앱에서 내보낸 백업 파일이 아닙니다.');
  }
  for (const s of d.sessions) {
    if (!s || typeof s.id !== 'string' || typeof s.startedAt !== 'number' || !Array.isArray(s.exercises)) {
      throw new Error('백업 파일의 운동 기록 형식이 올바르지 않습니다.');
    }
  }
  return {
    app: 'one-rm-ai',
    version: 1,
    exportedAt: typeof d.exportedAt === 'number' ? d.exportedAt : Date.now(),
    settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) },
    customExercises: Array.isArray(d.customExercises) ? d.customExercises.map(normalizeExercise) : [],
    sessions: d.sessions,
    // 예전 백업에는 없다
    programs: readPrograms(d.programs, (d as { routines?: unknown }).routines),
  };
}

export async function exportBackup(data: BackupFile): Promise<void> {
  const d = new Date(data.exportedAt);
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const name = `one-rm-backup-${stamp}.json`;
  const json = JSON.stringify(data, null, 2);

  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(json);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: '운동 기록 백업' });
}

/** 사용자가 취소하면 null */
export async function pickBackup(): Promise<BackupFile | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });
  if (res.canceled) return null;
  const asset = res.assets[0];
  const text = Platform.OS === 'web' && asset.file ? await asset.file.text() : await new File(asset.uri).text();
  return parseBackup(text);
}
