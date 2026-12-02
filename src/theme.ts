/**
 * 디자인 방향 "철과 초크". 규칙과 이유는 .claude/skills/one-rm-design/SKILL.md 에 있다.
 * 철 · 초크 · 열 세 가지 재료만 쓴다. 어두운 테마는 철 바탕에 초크 글자,
 * 밝은 테마는 초크 바탕에 철 글자로 두 재료의 자리만 바꾼다.
 */
import type { ImageStyle, TextStyle, ViewStyle } from 'react-native';

export type ThemeName = 'dark' | 'light';

interface Palette {
  /** 바탕과 그 위의 면, 괘선 */
  bg: string;
  card: string;
  cardAlt: string;
  border: string;
  /** 글자. text로 칠한 면이 화면에서 가장 눈에 띄는 면이다 */
  text: string;
  sub: string;
  faint: string;
  /** text 색이나 열 색으로 칠한 면 위에 쓰는 글자색 */
  ink: string;
  /** 열: 강도, 신기록, 휴식 끝, 되돌릴 수 없는 동작에만 쓴다 */
  heat: string;
  warn: string;
  /** RPE 7대와 9대. sub → rpe7 → warn → rpe9 → heat 순으로 달아오른다 */
  rpe7: string;
  rpe9: string;
  /** 시트 뒤를 가리는 막 */
  scrim: string;
}

const palettes: Record<ThemeName, Palette> = {
  // 철 바탕(푸른 기가 없는 따뜻한 검정)에 초크 글자(순백이 아닌 분필색)
  dark: {
    bg: '#0D0C0B',
    card: '#191816',
    cardAlt: '#272522',
    border: '#36332E',
    text: '#F2EDE3',
    sub: '#A8A297',
    faint: '#6E6960',
    ink: '#0D0C0B',
    heat: '#FF5A2A',
    warn: '#F2B24C',
    rpe7: '#E6D5A8',
    rpe9: '#FF8A3D',
    scrim: 'rgba(0,0,0,0.6)',
  },
  // 초크 바탕(순백이 아닌 분필색)에 철 글자. 열 색은 밝은 바탕에서 읽히도록 한 단계 어둡게 둔다
  light: {
    bg: '#F2EDE3',
    card: '#E9E3D7',
    cardAlt: '#DED7C9',
    border: '#CBC3B4',
    text: '#191816',
    sub: '#5F5A50',
    faint: '#8E887C',
    ink: '#F2EDE3',
    heat: '#D8431A',
    warn: '#A8690A',
    rpe7: '#7D6A3A',
    rpe9: '#C2560F',
    scrim: 'rgba(25,24,22,0.45)',
  },
};

/**
 * 지금 테마의 색. applyTheme이 값을 바꿔 넣으므로, 그릴 때마다 읽어야 한다.
 * 모듈 최상위의 상수에 담아 두면 테마가 바뀌어도 따라오지 않는다(스타일은 아래 themed로 만든다).
 */
export const c: Palette = { ...palettes.dark };

let current: ThemeName = 'dark';
let version = 0;

/** 테마를 바꾼다. App.tsx가 화면을 그리기 직전에 부르고, 그 아래 화면이 모두 다시 그려진다 */
export function applyTheme(name: ThemeName) {
  if (name === current) return;
  current = name;
  Object.assign(c, palettes[name]);
  version++;
}

type Styles = Record<string, ViewStyle | TextStyle | ImageStyle>;

/**
 * 테마를 따르는 스타일 모음. StyleSheet.create 대신 쓴다.
 * 스타일을 읽을 때 테마가 바뀌어 있으면 그때 다시 만든다.
 */
export function themed<T extends Styles>(make: () => T): T {
  let built = make();
  let builtAt = version;
  return new Proxy({} as T, {
    get(_, key) {
      if (builtAt !== version) {
        built = make();
        builtAt = version;
      }
      return built[key as keyof T];
    },
  });
}

/** 모서리 반경. 둥근 알약 모양을 피하고 원판과 장부처럼 각지게 둔다 */
export const r = { sm: 4, md: 6, sheet: 12 };

/** 숫자 전용 글꼴. 한글 글리프가 없으므로 숫자와 라틴 문자에만 쓴다 */
export const f = {
  num: 'BarlowCondensed_600SemiBold',
  numBold: 'BarlowCondensed_700Bold',
};

/** RPE가 높을수록 식은 색에서 달아오른 주황으로 */
export function rpeColor(rpe: number | null): string {
  if (rpe == null) return c.faint;
  if (rpe < 7) return c.sub;
  if (rpe < 8) return c.rpe7;
  if (rpe < 9) return c.warn;
  if (rpe < 10) return c.rpe9;
  return c.heat;
}
