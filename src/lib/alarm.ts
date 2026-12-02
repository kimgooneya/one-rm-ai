import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { prepareRestNotification } from './restNotification';

/**
 * 휴식이 끝났음을 알리는 방법은 두 가지다.
 * - 운동 중 화면이 떠 있으면 앱이 직접 소리를 낸다(이 파일).
 * - 다른 화면이나 다른 앱을 보고 있거나 화면이 잠겨 있으면 미리 예약해 둔 로컬 알림이 울린다(restNotification.ts).
 */

let player: AudioPlayer | null = null;

/** 알람 소리를 미리 불러 두고 알림 권한을 묻는다. 운동 중 화면이 열릴 때 부른다 */
export function prepareRestAlarm() {
  if (player) return;
  try {
    // 무음 스위치가 켜져 있어도 울리고, 듣고 있던 음악은 끊지 않는다
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' }).catch(() => {});
    player = createAudioPlayer(require('../../assets/rest-alarm.wav'));
  } catch (e) {
    console.warn('알람 소리를 불러오지 못했습니다', e);
  }
  prepareRestNotification();
}

/** 휴식 시간이 지났을 때 울리는 알람(삐 소리 세 번) */
export function playRestAlarm() {
  prepareRestAlarm();
  if (!player) return;
  try {
    player.seekTo(0).catch(() => {});
    player.play();
  } catch (e) {
    console.warn('알람을 울리지 못했습니다', e);
  }
}
