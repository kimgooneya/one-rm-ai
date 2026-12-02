import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * 휴식이 끝나는 시각에 울리는 로컬 알림. 서버를 거치지 않고 기기 안에서 예약한다.
 * 웹에서는 같은 이름의 빈 함수(restNotification.web.ts)를 쓴다.
 */

const SOUND_FILE = 'rest-alarm.wav';
const NOTIFICATION_ID = 'rest-end';
const CHANNEL_ID = 'rest-alarm';

/** 운동 중 화면이 떠 있는지. 떠 있으면 앱이 직접 소리를 내므로 알림은 띄우지 않는다 */
let inApp = false;
let asked = false;

// 앱이 화면에 떠 있을 때 알림이 오면 호출된다. 앱이 뒤에 있을 때는 시스템이 바로 띄운다
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: !inApp,
    shouldShowList: !inApp,
    shouldPlaySound: !inApp,
    shouldSetBadge: false,
  }),
});

export function setInAppAlarm(on: boolean) {
  inApp = on;
}

async function ensurePermission(): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (asked || !cur.canAskAgain) return false;
  asked = true;
  const res = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } });
  return res.granted;
}

/** 알림 권한을 묻고 안드로이드 알림 채널을 만든다 */
export function prepareRestNotification() {
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: '휴식 종료 알람',
      importance: Notifications.AndroidImportance.HIGH,
      sound: SOUND_FILE,
    }).catch(() => {});
  }
  ensurePermission().catch(() => {});
}

// 예약과 취소가 뒤섞이지 않게 한 번에 하나씩 처리한다
let queue: Promise<void> = Promise.resolve();

/**
 * 휴식이 끝나는 시각(at)에 울릴 알림을 예약한다. 이전에 예약한 것과 이미 뜬 것은 지운다.
 * at이 null이거나 이미 지난 시각이면 지우기만 한다.
 */
export function scheduleRestNotification(at: number | null, body: string): Promise<void> {
  queue = queue
    .then(async () => {
      await Notifications.cancelScheduledNotificationAsync(NOTIFICATION_ID);
      await Notifications.dismissAllNotificationsAsync();
      if (at == null || at <= Date.now()) return;
      if (!(await ensurePermission())) return;
      await Notifications.scheduleNotificationAsync({
        identifier: NOTIFICATION_ID,
        content: { title: '휴식 끝', body, sound: SOUND_FILE },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL_ID },
      });
    })
    .catch((e) => console.warn('휴식 알림을 예약하지 못했습니다', e));
  return queue;
}
