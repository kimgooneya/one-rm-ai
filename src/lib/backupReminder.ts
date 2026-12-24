import type { Session } from '../types';
import { DAY_MS } from './calc';

/** 마지막으로 내보낸 지 이만큼 지나고 새 기록이 있으면 홈에서 알린다 */
export const REMIND_AFTER_DAYS = 14;
/** 한 번도 내보내지 않았으면 기록이 이만큼 쌓였을 때부터 알린다 */
export const REMIND_FIRST_SESSIONS = 3;

export interface BackupReminder {
  /** 마지막으로 내보낸 뒤 지난 날 수. 내보낸 적이 없으면 null */
  days: number | null;
  /** 아직 내보내지 않은 기록 수 */
  sessions: number;
}

/** 기록을 내보낼 때가 지났으면 홈에 보여 줄 내용, 아니면 null. React Native를 import하지 않는 순수 함수다 */
export function backupReminder(sessions: Session[], lastBackupAt: number | undefined, now: number): BackupReminder | null {
  if (lastBackupAt == null) {
    return sessions.length >= REMIND_FIRST_SESSIONS ? { days: null, sessions: sessions.length } : null;
  }
  if (now - lastBackupAt < REMIND_AFTER_DAYS * DAY_MS) return null;
  // 내보낼 때 진행 중이던 운동은 파일에 없으므로 끝난 시각으로 비교한다
  const newer = sessions.filter((s) => (s.endedAt ?? s.startedAt) > lastBackupAt).length;
  return newer > 0 ? { days: Math.floor((now - lastBackupAt) / DAY_MS), sessions: newer } : null;
}
