/**
 * 디자인 방향 "철과 초크". 규칙과 이유는 .claude/skills/one-rm-design/SKILL.md 에 있다.
 * 철(바탕) · 초크(글자, 완료, 주요 동작) · 열(강도) 세 가지 재료만 쓴다.
 */
export const c = {
  // 철: 푸른 기가 없는 따뜻한 검정
  bg: '#0D0C0B',
  card: '#191816',
  cardAlt: '#272522',
  border: '#36332E',
  // 초크: 순백이 아닌 분필색
  text: '#F2EDE3',
  sub: '#A8A297',
  faint: '#6E6960',
  /** 초크색 바탕 위에 쓰는 글자색 */
  ink: '#0D0C0B',
  // 열: 강도, 신기록, 휴식 끝, 되돌릴 수 없는 동작에만 쓴다
  heat: '#FF5A2A',
  warn: '#F2B24C',
};

/** 모서리 반경. 둥근 알약 모양을 피하고 원판과 장부처럼 각지게 둔다 */
export const r = { sm: 4, md: 6, sheet: 12 };

/** 숫자 전용 글꼴. 한글 글리프가 없으므로 숫자와 라틴 문자에만 쓴다 */
export const f = {
  num: 'BarlowCondensed_600SemiBold',
  numBold: 'BarlowCondensed_700Bold',
};

/** RPE가 높을수록 식은 초크색에서 달아오른 주황으로 */
export function rpeColor(rpe: number | null): string {
  if (rpe == null) return c.faint;
  if (rpe < 7) return c.sub;
  if (rpe < 8) return '#E6D5A8';
  if (rpe < 9) return c.warn;
  if (rpe < 10) return '#FF8A3D';
  return c.heat;
}
