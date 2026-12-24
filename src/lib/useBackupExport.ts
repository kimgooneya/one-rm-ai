import { useEffect, useRef } from 'react';
import { useStore } from '../store';
import { exportBackup } from './backup';

/** 백업 파일을 내보내고 내보낸 날을 설정에 적는 함수를 준다. 설정과 홈 화면이 함께 쓴다 */
export function useBackupExport(): () => Promise<void> {
  const { settings, setSettings, buildBackup } = useStore();
  const latest = useRef(settings);
  latest.current = settings;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return async () => {
    const data = buildBackup();
    await exportBackup(data);
    // 공유 창이 떠 있는 동안 바뀐 설정을 되돌리지 않도록 지금 설정에 더한다.
    // 그새 화면이 사라졌으면 최신 설정을 알 수 없으므로 적지 않는다(알림이 한 번 더 뜰 뿐이다)
    if (mounted.current) setSettings({ ...latest.current, lastBackupAt: data.exportedAt });
  };
}
