// ───────── 시드 기반 PRNG (mulberry32) ─────────
// 풀타임 원본은 전역 rnd = Math.random 을 그대로 썼습니다. 이 포트는 저장 가능한 시드 상태를 가진
// mulberry32 제너레이터로 대체해, 같은 시드 + 같은 선택이면 항상 같은 커리어가 재현되도록 합니다.

export interface RngState {
  seed: number;
}

export function createRng(seed: number) {
  let a = seed >>> 0;
  const next = (): number => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    getState(): RngState {
      return { seed: a >>> 0 };
    },
    setState(state: RngState) {
      a = state.seed >>> 0;
    },
  };
}

export type Rng = ReturnType<typeof createRng>;

/** 새 게임을 시작할 때 쓰는 무작위 시드(비결정적: 여기서만 Math.random을 허용). */
export function freshSeed(): number {
  return (Math.random() * 0xffffffff) >>> 0;
}

// ───────── 현재 활성 RNG (게임 인스턴스 하나당 하나) ─────────
let active: Rng = createRng(freshSeed());

export function setActiveRng(rng: Rng) {
  active = rng;
}
export function getActiveRng(): Rng {
  return active;
}

// ───────── 저널 밖 난수 감시 (데일리 시드 챌린지 PR-0) ─────────
// 데일리 판은 기록한 입력(저널)만으로 서버에서 다시 돌려 같은 결과가 나와야 한다. 화면 · 연출이 게임 RNG를 한 번이라도
// 쓰면 그 뒤 난수가 모두 밀리므로, 데일리 판은 입력 하나를 적용하는 동안만 RNG를 열고 그 밖의 소비를 이 감시로 잡는다.
// 감시가 없으면(일반 커리어 · 시뮬레이터) 아무것도 하지 않아 난수 순서 · 결과가 그대로다.
let fence: (() => void) | null = null;
/** 게임 RNG를 쓸 때마다 부를 감시를 건다(null이면 끈다). daily.ts가 저널 밖 소비를 잡는 데 쓴다. */
export function setRngFence(f: (() => void) | null): void {
  fence = f;
}

export const rnd = (): number => {
  if (fence) fence();
  return active.next();
};
import { hashStr } from './hash.js';
export { careerKey, hashStr } from './hash.js';
export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const ri = (a: number, b: number): number => Math.floor(a + rnd() * (b - a + 1));
export function pick<T>(a: readonly T[]): T {
  return a[Math.floor(rnd() * a.length)] as T;
}
export const chance = (p: number): boolean => rnd() < p;
/**
 * 화면 문구(이벤트 본문 등)를 그릴 때 고르는 값. 일반 커리어는 pick과 같다(게임 RNG 소비 — 예전 그대로). 데일리 판은 문구를 몇 번
 * 그리든 재현이 같아야 하므로 게임 RNG를 쓰지 않고 그날 시드 · 연도 · key의 해시로 정한다(언어마다 후보 수가 같아 같은 칸).
 */
export function textPick<T>(
  s: { daily?: { seed: number } | undefined; year: number },
  key: string,
  a: readonly T[],
): T {
  if (!s.daily) return pick(a);
  return a[hashStr(`daily:${s.daily.seed}:${s.year}:${key}`) % a.length] as T;
}
/** 가중 룰렛 — 난수 하나로 weight 비율에 따라 칸 번호를 고른다. 부동소수 오차로 끝까지 못 고르면 -1(부르는 쪽이 정한다). */
export function weightedIndex<T>(list: readonly T[], weight: (x: T) => number): number {
  let x = rnd() * list.reduce((t, c) => t + weight(c), 0);
  return list.findIndex((c) => (x -= weight(c)) <= 0);
}
/** 정규분포 난수(Box–Muller). r: 난수원 — 화면 연출(드래그 슛)은 게임 RNG 대신 Math.random을 넘긴다. */
export function gauss(r: () => number = rnd): number {
  let u = 0,
    v = 0;
  while (!u) u = r();
  while (!v) v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
export function poisson(l: number): number {
  if (l <= 0) return 0;
  const L = Math.exp(-l);
  let k = 0,
    p = 1;
  do {
    k++;
    p *= rnd();
  } while (p > L);
  return k - 1;
}
