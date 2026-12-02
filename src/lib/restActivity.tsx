/**
 * 휴식 타이머 실시간 현황(다이내믹 아일랜드와 잠금 화면)은 아이폰에만 있다.
 * 아이폰용 구현은 restActivity.ios.tsx에 있고, 웹과 안드로이드는 이 빈 함수를 쓴다.
 * 확장자를 .ts로 바꾸면 안 된다. 번들러가 .ts를 .ios.tsx보다 먼저 찾아서 아이폰에서도 이 파일을 쓰게 된다.
 */

export interface RestActivityInfo {
  /** 휴식을 시작한 시각(ms) */
  startedAt: number;
  /** 휴식 시간이 다 되는 시각(ms) */
  endsAt: number;
  /** 운동 이름 */
  name: string;
  /** 운동 이름 아래에 적는 설명. 예: 휴식 2:00 */
  detail: string;
}

export function syncRestActivity(_info: RestActivityInfo | null): void {}
