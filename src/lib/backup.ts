import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { BackupFile } from '../types';
import { parseBackup } from './backupFile';
import { dateKeyOf } from './profile';
import { DEFAULT_SETTINGS } from './storage';

/** 내용을 파일로 만들어 공유 창을 연다. 웹에서는 내려받는다. 공유 창은 파일을 실제로 저장했는지 알려 주지 않는다 */
async function shareFile(name: string, content: string, mimeType: string, dialogTitle: string): Promise<void> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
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
  file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle });
}

const stamp = (ts: number) => dateKeyOf(ts).replace(/-/g, '');

export function exportBackup(data: BackupFile): Promise<void> {
  return shareFile(`one-rm-backup-${stamp(data.exportedAt)}.json`, JSON.stringify(data, null, 2), 'application/json', '운동 기록 백업');
}

export function exportCsv(csv: string): Promise<void> {
  return shareFile(`one-rm-sets-${stamp(Date.now())}.csv`, csv, 'text/csv', '운동 기록 CSV');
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
  return parseBackup(text, DEFAULT_SETTINGS);
}
