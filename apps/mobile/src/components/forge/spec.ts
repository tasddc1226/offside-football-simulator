// T-11-1001 집중 훈련 그림의 치수와 재질표. 규칙도 화면도 모르는 순수 값이라 셰이더 · 카드 지도 · 장면이 함께 쓴다.
// 좌표: 카드 가로 1, 세로 1.36, 놓인 면 y=0. 받침과 망치 그림(assets/forge)은 같은 카메라와 등으로 미리 그려 두었다.

/** 방패 모양 꼭짓점(0~1). 가운데를 기준으로 좌우가 같다. */
export const SHAPE: readonly (readonly [number, number])[] = [
  [0, 0.115],
  [0.156, 0.115],
  [0.24, 0.046],
  [0.5, 0],
  [0.76, 0.046],
  [0.844, 0.115],
  [1, 0.115],
  [0.99, 0.8],
  [0.896, 0.893],
  [0.5, 1],
  [0.104, 0.893],
  [0.01, 0.8],
];
export const CAM = { dist: 6.5, card: 212, sp: Math.sin(Math.PI / 3), cp: 0.5, foc: 212 * 6.5 };
export const LAMP = [-2.1, 4.3, -1.5] as const;
/** 카드 지도 크기(px)와, 그림을 그리는 좌표(640 x 870)에서의 배율. */
export const MAP = { w: 512, h: 696, W: 640, H: 870, k: 0.8 };

/** 단계 색(게임 강화 단계 색). */
export const STAGE = [
  '#000000',
  '#35d68a',
  '#58bdff',
  '#ff6a2b',
  '#9a6bff',
  '#ffd76a',
  '#f2c84b',
  '#ff3b4e',
  '#4d7bff',
  '#ffd21f',
  '#fff1a8',
] as const;

export type Grain = readonly [number, number, number, number];
export type Material = {
  base: string;
  ink: string;
  /** 거칠기 · 금속 · 두께 · 모서리. */
  rough: number;
  metal: number;
  th: number;
  bev: number;
  /** 결: 가로 배율, 세로 배율, 세기, 각도. */
  g: Grain;
  /** 글자: 칠 · 새김 · 돋움. */
  txt: 'paint' | 'cut' | 'raise';
};
const m = (
  base: string,
  ink: string,
  rough: number,
  metal: number,
  th: number,
  bev: number,
  g: Grain,
  txt: Material['txt'],
): Material => ({ base, ink, rough, metal, th, bev, g, txt });
/** +0 ~ +10 재질: 종이, 흑피 쇠, 거친 쇠, 깎은 쇠, 두드린 테, 결, 열로 물들인 단, 빗줄, 마름모, 검은 쇠, 구슬 연마. */
export const SPEC: readonly Material[] = [
  m('#b9ad92', '#2c2a24', 0.97, 0, 0.012, 0, [9, 12, 0.5, 0.2], 'paint'),
  m('#4a4642', '#d9cfb6', 0.86, 0.55, 0.03, 0.003, [14, 18, 0.95, 0], 'paint'),
  m('#8b8f91', '#1a1917', 0.6, 1, 0.036, 0.004, [60, 1.6, 0.8, 0.72], 'paint'),
  m('#a2a5a5', '#171614', 0.47, 1, 0.045, 0.007, [26, 26, 0.12, 0], 'cut'),
  m('#b0b2b2', '#151412', 0.42, 1, 0.052, 0.009, [70, 1.2, 0.22, 0], 'cut'),
  m('#c0c2c1', '#141210', 0.34, 1, 0.058, 0.01, [80, 0.8, 0.26, 0], 'cut'),
  m('#a9adae', '#131210', 0.3, 1, 0.07, 0.013, [0.8, 80, 0.26, 0], 'cut'),
  m('#83878a', '#f0eadb', 0.36, 1, 0.08, 0.015, [0.8, 80, 0.2, 0], 'cut'),
  m('#565c62', '#f0eadb', 0.3, 1, 0.09, 0.017, [80, 0.8, 0.16, 0], 'cut'),
  m('#211f1e', '#ddd3ba', 0.34, 1, 0.104, 0.019, [30, 30, 0.12, 0], 'raise'),
  m('#f0cf82', '#14110c', 0.2, 1, 0.135, 0.024, [40, 40, 0.05, 0], 'cut'),
];

/** 정해진 순서의 난수(단계마다 긁힘 · 얼룩 자리가 늘 같다). */
export const rng = (seed: number) => {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
