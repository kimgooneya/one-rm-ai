// 웹에는 로컬 알림이 없다. 휴식 알람은 화면이 떠 있을 때 나는 소리뿐이다(alarm.ts).

export function setInAppAlarm(_on: boolean) {}

export function prepareRestNotification() {}

export function scheduleRestNotification(_at: number | null, _body: string): Promise<void> {
  return Promise.resolve();
}
