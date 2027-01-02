// T-11-396 디자인 토큰 정본. 웹(apps/web/src/tokens.css, design-tokens.test.ts가 만든다)과 앱(apps/mobile/src/theme)이
// 이 파일 하나를 따른다. 색은 OFFSIDE 팔레트(잔디 · 금색) 그대로, 쓰는 규칙은 docs/operations/design-system.md.
// 값을 바꾸면 `-u`로 tokens.css를 다시 만든다.

export const LIGHT = {
  /** 화면 바탕(콘텐츠 시트). */
  bg: '#eef1ec',
  /** 카드 · 묶음 목록. */
  surface: '#ffffff',
  /** 카드 안 칸 · 입력 칸 · 막대 바탕. */
  surface2: '#f0f2ef',
  ink: '#101512',
  muted: '#56605a',
  /** 가장 흐린 글자(자리 표시 · 비활성). 본문에는 쓰지 않는다. */
  faint: '#87918b',
  line: '#dfe3de',
  /** 누를 수 있는 옅은 면(보조 버튼 · 칩 · 세그먼트 바탕) — 바탕 · 카드 어디에 놓아도 된다. */
  fill: 'rgba(16,21,18,0.07)',
  /** 고른 세그먼트 칸. */
  segOn: '#ffffff',
  /** 떠 있는 제어기(탭바 · 도구 버튼)의 유리 면과 가장자리. 콘텐츠에는 쓰지 않는다. */
  glass: 'rgba(255,255,255,0.78)',
  glassEdge: 'rgba(255,255,255,0.9)',
  /** 화면 위 그라운드 면. */
  pitch: '#1b4230',
  pitch2: '#2b6348',
  chalk: 'rgba(255,255,255,0.13)',
  onPitch: '#f3f7f2',
  /** 그라운드 위 보조 글자. */
  onPitch2: '#d5e2d8',
  /** 초록 그라운드 위 금색 글자 — 두 테마 모두 대비 4.5:1 이상. */
  pitchAccent: '#f0b437',
  /** 다음에 누를 버튼 · 진행 막대 · 보상. 글자색으로는 쓰지 않는다(accentText). */
  accent: '#f0b437',
  accentText: '#7c5208',
  /** accent 위 글자. */
  accentInk: '#231700',
  /** 고른 것 · 링크 · 작은 채운 버튼. 라이트는 초록, 다크는 금색. */
  tint: '#1c4a35',
  onTint: '#ffffff',
  /** 고른 칸의 면. 테두리 tint와 함께 쓴다. 안 고른 칸(fill · surface2)과 한눈에 나뉘는 초록이다(T-11-1020). */
  tintFill: '#cfe6d8',
  good: '#1a7049',
  bad: '#b3382e',
  warn: '#8a5708',
  /** 시세 오름 · 내림(국내 증권 관례: 빨강 · 파랑). */
  up: '#b3382e',
  down: '#1e5f9e',
  /** 기본 엠블럼 바깥선(T-10-063). */
  crestHalo: 'rgba(20,32,26,0.16)',
  /** 탭바에서 고른 탭(tint와 같다). */
  tabOn: '#1c4a35',
  /** 시트 뒤 어두운 막. */
  scrim: 'rgba(8,14,11,0.5)',
  /** T-11-479b 구간 진행 중계 배경: scrim과 같은 색을 불투명하게(뒤 화면의 결과를 가린다, 밝은 테마에서도 하얗게 번쩍이지 않게). */
  scrimSolid: '#080e0b',
  /** 칭호 등급 색 — 희귀 · 영웅 · 전설. 일반은 muted. */
  r2: '#1e5f9e',
  r3: '#7336b0',
  r4: '#7c5208',
};
export const DARK: typeof LIGHT = {
  bg: '#0c110e',
  surface: '#18201b',
  surface2: '#232c26',
  ink: '#f1f5f1',
  muted: '#a0aba3',
  faint: '#6c776f',
  line: '#2b342e',
  fill: 'rgba(255,255,255,0.1)',
  segOn: '#545b56',
  glass: 'rgba(44,54,48,0.78)',
  glassEdge: 'rgba(255,255,255,0.2)',
  pitch: '#1b4230',
  pitch2: '#2b6348',
  chalk: 'rgba(255,255,255,0.13)',
  onPitch: '#f3f7f2',
  onPitch2: '#d5e2d8',
  pitchAccent: '#f0b437',
  accent: '#f0b437',
  accentText: '#f0b437',
  accentInk: '#231700',
  tint: '#f0b437',
  onTint: '#231700',
  tintFill: '#32321e',
  good: '#5ccb97',
  bad: '#ff8a7d',
  warn: '#f0b75a',
  up: '#ff8a7d',
  down: '#7fc0ff',
  crestHalo: 'rgba(238,244,239,0.3)',
  tabOn: '#f0b437',
  scrim: 'rgba(0,0,0,0.6)',
  /** T-11-479b 구간 진행 중계 배경: scrim과 같은 색을 불투명하게(뒤 화면의 결과를 가린다, 밝은 테마에서도 하얗게 번쩍이지 않게). */
  scrimSolid: '#080e0b',
  r2: '#7fc0ff',
  r3: '#c8a0f7',
  r4: '#f0b437',
};
export type Colors = typeof LIGHT;

/** 모서리 반경(px). 카드 · 묶음 목록은 lg, 카드 안 칸 · 입력은 md, 아이콘 타일은 sm, 시트 · 그라운드 아래는 xl, 버튼 · 칩은 pill. */
export const RADIUS = { xs: 7, sm: 10, md: 16, lg: 26, xl: 34, pill: 999 } as const;

/** 누르는 것의 높이(px). 아무리 작아도 눌리는 자리는 44. */
export const SIZE = { touch: 44, btn: 50, cta: 58, row: 52, tabbar: 62 } as const;

/** 간격(px). 4px 격자 + 반단계(2 · 6 · 10 · 14, T-11-895a). 반단계는 촘촘한 칩 · 행 안쪽에만 쓴다. 웹 --space-1_5 등. */
export const SPACE = {
  '0_5': 2,
  1: 4,
  '1_5': 6,
  2: 8,
  '2_5': 10,
  3: 12,
  '3_5': 14,
  4: 16,
  5: 24,
  6: 32,
} as const;

/** 역할 간격(px, T-11-895a). 화면 좌우 여백 · 따로 정하지 않은 블록 사이 · 글줄 사이. 웹 --gap-gutter 등. */
export const GAP = { gutter: 16, component: 12, text: 6 } as const;

/** 겹침 층(z-index, T-11-895a). 위로 갈수록 크다. 웹 --z-sticky 등. */
export const Z = { sticky: 10, tabbar: 20, sheet: 60, fx: 80, toast: 90 } as const;

/** 글자 크기(rem, 1rem = 16px). 애플 HIG 글자 단계와 같은 이름 · 크기. 11px보다 작은 글자는 쓰지 않는다. */
export const FONT = {
  /** 11 · 탭 이름 · 아주 작은 표시(이보다 작은 글자는 없다) */
  caption2: 0.6875,
  /** 12 · 칩 · 배지 */
  caption: 0.75,
  /** 13 · 각주 · 보조 설명 */
  label: 0.8125,
  /** 15 · 목록 보조 줄 · 작은 버튼 */
  body2: 0.9375,
  /** 16 · 촘촘한 본문 */
  body1: 1,
  /** 17 · 본문 · 카드 제목(h3, 카드 안 h2) · 설정 · 목록 제목 · 버튼 */
  body: 1.0625,
  /** 20 · 큰 숫자 · 빈 화면 제목. 카드 제목에는 쓰지 않는다 */
  title3: 1.25,
  /** 22 · 팝업 제목(카드 밖 h2) */
  title2: 1.375,
  /** 28 · 화면 제목(h1) */
  title1: 1.75,
  /** 34 · 큰 제목 */
  display: 2.125,
} as const;

/** surface2 → surface-2, onPitch → on-pitch. r2처럼 한 글자 뒤 숫자는 그대로(웹 --r2). */
const kebab = (k: string) =>
  k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`).replace(/([a-z]{2,})(\d)/, '$1-$2');
const vars = (c: Colors, indent: string) =>
  Object.entries(c)
    .map(([k, v]) => `${indent}--${kebab(k)}: ${v};`)
    .join('\n');

/** 카드에는 그림자를 쓰지 않는다(면 색으로 나눈다). 떠 있는 제어기만 --float. */
const SHADOW = {
  light: 'none',
  dark: 'none',
  float: '0 8px 28px rgba(8, 14, 11, 0.18)',
};

/** 웹 tokens.css 본문. 다크는 시스템 설정(고르지 않았을 때)과 data-theme='dark' 두 갈래에 같은 값을 넣는다.
 * .night은 테마와 상관없이 늘 어두운 연출 장면(집중 훈련)의 틀에 붙인다. 안의 공용 부품이 다크 값으로 그려진다. */
export function tokensCss(): string {
  const dark = (indent: string) =>
    [`${indent}color-scheme: dark;`, vars(DARK, indent), `${indent}--shadow: ${SHADOW.dark};`].join(
      '\n',
    );
  const scale = [
    ...Object.entries(RADIUS).map(([k, v]) => `  --radius-${k}: ${v}px;`),
    ...Object.entries(SIZE).map(([k, v]) => `  --size-${k}: ${v}px;`),
    ...Object.entries(SPACE).map(([k, v]) => `  --space-${k}: ${v}px;`),
    ...Object.entries(GAP).map(([k, v]) => `  --gap-${k}: ${v}px;`),
    ...Object.entries(Z).map(([k, v]) => `  --z-${k}: ${v};`),
    ...Object.entries(FONT).map(([k, v]) => `  --fs-${k}: ${v}rem;`),
  ].join('\n');
  return `/* T-11-396 packages/app-core/src/design-tokens.ts가 만든 파일이에요. 손으로 고치지 말고 그 파일을 고친 뒤
   pnpm --filter @offside/app-core exec vitest run design-tokens -u 로 다시 만들어요. */
:root {
${vars(LIGHT, '  ')}
  --shadow: ${SHADOW.light};
  --float: ${SHADOW.float};
${scale}
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme='light']) {
${dark('    ')}
  }
}
:root[data-theme='dark'],
.night {
${dark('  ')}
}
`;
}
