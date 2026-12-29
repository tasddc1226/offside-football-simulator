// T-11-1001 집중 훈련(시즌 3 카드 강화의 새 방식). zod가 없는 서브패스(`@offside/contracts/focus-training`)라 웹 · 앱 · 서버가 같은
// 표를 읽는다. 켜는 키는 밸런스 focusTraining(기본 0)이고, 꺼져 있으면 card-enhance.ts의 지금 방식이 그대로 돈다.
// - 코치 한 명을 골라 이어서 친다. 결과는 넷이다: 대성공(+2) · 성공(+1) · 유지 · 하락(훈련이 끝난다).
// - 단계는 칠 때마다 카드에 바로 적힌다. 멈추기는 훈련을 닫을 뿐이고, 하락하면 시작 단계 기준(focusFallTo)으로 내려간다.
// - 집중력 · 남은 집중 · 연속으로 못 오른 횟수는 카드에 남아 다음 훈련에도 이어지고, 주인이 바뀌면 모두 0이 된다.
// 판정은 서버만 한다. 화면은 서버가 준 FocusNext(확률 · 비용)를 그대로 그리고 그대로 돌려보낸다. 표의 값은 확정값이라 운영 배율
// (enhanceRateScale)을 받지 않는다. 비용에는 enhanceCostScale과 새 구단주 할인이 그대로 붙는다.
import {
  ENHANCE_COSTS,
  ENHANCE_MAX,
  ROOKIE_ENHANCE_LEVELS,
  type EnhanceRules,
  type EnhanceTier,
} from './card-enhance.js';

export const FOCUS_COACHES = ['steady', 'comeback', 'burst'] as const;
export type FocusCoach = (typeof FOCUS_COACHES)[number];

/** 네 결과. 난수 구간 · 화면 막대의 순서이기도 하다. */
export const FOCUS_KINDS = ['great', 'up', 'keep', 'down'] as const;
export type FocusKind = (typeof FOCUS_KINDS)[number];

/** 훈련이 끝난 이유(하락 · 10번을 다 침 · 가장 높은 단계). */
export const FOCUS_ENDS = ['down', 'tries', 'max'] as const;
export type FocusEnd = (typeof FOCUS_ENDS)[number];

/** 마지막으로 친 뒤 이만큼 지나면 그때 단계로 훈련이 닫힌다. */
export const FOCUS_RUN_TTL_MS = 24 * 60 * 60_000;

export type FocusCoachRule = {
  /** 단계(0~9)별 성공 · 대성공 · 하락(첫 시도) 확률(%). 나머지는 유지다. */
  up: readonly number[];
  great: readonly number[];
  down: readonly number[];
  /** 유지될 때마다 다음 성공 확률에 더해지는 배율과 쌓이는 횟수 상한(역전형). */
  stackMul: number;
  stackMax: number;
  /** 오른 뒤에 하락하면 시작 단계를 지킨다(안정형). */
  guard: boolean;
};

export const FOCUS_RULES = {
  /** 한 훈련에 칠 수 있는 횟수. */
  maxTries: 10,
  /** 첫 시도에만 붙는 코치비(시작 단계 0~9, 만 원). */
  fee: [0, 20_000, 40_000, 100_000, 400_000, 900_000, 2_500_000, 3_000_000, 4_000_000, 8_000_000],
  /** 집중력이 다 차는 칸 수, 유지 · 하락에 차는 칸 수. */
  focusMax: 7,
  focusKeep: 1,
  focusDown: 2,
  /** 집중 상태로 치는 횟수와 그동안 성공 · 대성공에 곱하는 배율(하락은 0). */
  zoneTries: 2,
  zoneUp: 1.5,
  /** 단계(0~9)마다 이만큼 연속으로 못 오르면 다음 시도는 확정 성공. */
  sure: [15, 15, 15, 15, 15, 15, 15, 15, 20, 25],
  /** 이번 훈련에서 한 단계 오를 때마다 하락 확률에 더하는 값(%p). */
  rise: 2,
  /** 대성공이 올리는 단계 수. */
  greatStep: 2,
  /** 최고 OVR 구간별 성공 · 대성공 배율. */
  tier: { normal: 1, high: 0.81, top: 0.68 },
  coach: {
    steady: {
      up: [88, 71, 54, 37, 23, 16, 11, 8, 5, 5],
      great: [2, 2, 1, 1, 1, 1, 0, 0, 0, 0],
      down: [0, 2, 3, 4, 5, 5, 5, 5, 5, 5],
      stackMul: 0,
      stackMax: 0,
      guard: true,
    },
    comeback: {
      up: [84, 69, 50, 31, 17, 11, 9, 5, 3, 3],
      great: [2, 2, 1, 1, 1, 1, 0, 0, 0, 0],
      down: [0, 2, 3, 5, 6, 6, 6, 6, 6, 6],
      stackMul: 0.3,
      stackMax: 3,
      guard: false,
    },
    burst: {
      up: [74, 54, 42, 30, 19, 13, 8, 6, 5, 4],
      great: [8, 7, 5, 4, 3, 2, 2, 1, 0, 0],
      down: [0, 3, 4, 6, 8, 8, 8, 8, 8, 8],
      stackMul: 0,
      stackMax: 0,
      guard: false,
    },
  },
} as const satisfies {
  coach: Record<FocusCoach, FocusCoachRule>;
  tier: Record<EnhanceTier, number>;
  [k: string]: unknown;
};

const coachOf = (coach: FocusCoach): FocusCoachRule => FOCUS_RULES.coach[coach];
/** 연속으로 못 오른 횟수의 상한(가장 큰 확정 횟수). */
export const FOCUS_MISS_MAX = Math.max(...FOCUS_RULES.sure);

/** 카드에 남는 상태. 훈련이 끝나도 이어진다. */
export type FocusCard = {
  /** 집중력(0~6). 7칸이 차면 0으로 돌아가고 zone이 2가 된다. */
  focus: number;
  /** 남은 집중 상태 시도 수(0이면 집중 상태가 아니다). */
  zone: number;
  /** 연속으로 못 오른 횟수. */
  miss: number;
};
/** 훈련 하나의 상태. */
export type FocusRunState = {
  start: number;
  level: number;
  /** 연속으로 유지된 횟수(역전형만 쌓인다). */
  stack: number;
  tries: number;
};
/** 네 결과의 확률(만분율, 합 10000). */
export type FocusOdds = Record<FocusKind, number>;

/** 확정 성공까지 남은 횟수. 0이면 이번 시도가 확정 성공이다. */
export const focusSureLeft = (level: number, miss: number): number =>
  Math.max(0, (FOCUS_RULES.sure[level] ?? Infinity) - miss);
export const focusSure = (level: number, miss: number): boolean =>
  level < ENHANCE_MAX && focusSureLeft(level, miss) === 0;

/** 이번 시도의 네 결과 확률. 화면에 보이는 값과 판정이 같도록 정수 %로 자른다. +10이면 유지 100%. */
export function focusOdds(
  coach: FocusCoach,
  tier: EnhanceTier,
  run: Pick<FocusRunState, 'start' | 'level' | 'stack'>,
  card: Pick<FocusCard, 'zone' | 'miss'>,
): FocusOdds {
  const c = coachOf(coach);
  const { level } = run;
  if (level >= ENHANCE_MAX) return { great: 0, up: 0, keep: 10_000, down: 0 };
  const t = FOCUS_RULES.tier[tier];
  let great = Math.round(c.great[level]! * t) * 100;
  // 확정 성공: 대성공 몫은 평소 그대로이고 나머지는 모두 성공이다. 집중 상태의 배율은 붙지 않는다.
  if (focusSure(level, card.miss)) return { great, up: 10_000 - great, keep: 0, down: 0 };
  let up = Math.max(1, Math.round(c.up[level]! * (1 + run.stack * c.stackMul) * t)) * 100;
  let down = (c.down[level]! + FOCUS_RULES.rise * Math.max(0, level - run.start)) * 100;
  up = Math.min(up, 10_000 - great);
  down = Math.min(down, 10_000 - great - up);
  if (card.zone > 0) {
    great = Math.round((great * FOCUS_RULES.zoneUp) / 100) * 100;
    up = Math.min(10_000 - great, Math.round((up * FOCUS_RULES.zoneUp) / 100) * 100);
    down = 0;
  }
  return { great, up, keep: 10_000 - great - up - down, down };
}

/** 하락하면 끝나는 단계. */
export const focusFallTo = (coach: FocusCoach, start: number, level: number): number =>
  coachOf(coach).guard && level > start ? start : Math.max(0, start - 1);

/** 이번 시도 비용(만 원). 훈련 첫 시도에만 코치비를 더하고, 새 구단주 할인은 둘을 더한 값에 붙는다. +10이면 null. */
export function focusCost(
  level: number,
  first: boolean,
  r: Pick<EnhanceRules, 'costScale'> & Pick<Partial<EnhanceRules>, 'rookie'>,
): number | null {
  const base = ENHANCE_COSTS[level];
  if (base === undefined) return null;
  const sum = base + (first ? FOCUS_RULES.fee[level]! : 0);
  const rookie = r.rookie && level < ROOKIE_ENHANCE_LEVELS ? r.rookie.scale : 1;
  return Math.max(100, Math.round((sum * r.costScale * rookie) / 100) * 100);
}

/** roll [0, 10000) → 결과. 막대의 왼쪽부터 대성공 · 성공 · 유지 · 하락이다. */
export const focusKindOf = (o: FocusOdds, roll: number): FocusKind =>
  roll < o.great
    ? 'great'
    : roll < o.great + o.up
      ? 'up'
      : roll < o.great + o.up + o.keep
        ? 'keep'
        : 'down';

/** 카드에 남는 값의 다음 상태. 확정 성공 시도는 남은 집중을 쓰지 않는다. */
export function focusCardNext(card: FocusCard, kind: FocusKind, sure: boolean): FocusCard {
  const inZone = card.zone > 0;
  const zone = inZone && !sure ? card.zone - 1 : card.zone;
  if (kind === 'great' || kind === 'up') return { focus: card.focus, zone, miss: 0 };
  const miss = Math.min(FOCUS_MISS_MAX, card.miss + 1);
  if (inZone) return { focus: card.focus, zone, miss };
  const focus = card.focus + (kind === 'keep' ? FOCUS_RULES.focusKeep : FOCUS_RULES.focusDown);
  return focus >= FOCUS_RULES.focusMax
    ? { focus: 0, zone: FOCUS_RULES.zoneTries, miss }
    : { focus, zone, miss };
}

/** 결과를 적용한 다음 상태(서버 판정). end가 있으면 훈련이 끝났다. */
export function focusApply(
  coach: FocusCoach,
  run: FocusRunState,
  card: FocusCard,
  kind: FocusKind,
): { run: FocusRunState; card: FocusCard; end: FocusEnd | null } {
  const next = focusCardNext(card, kind, focusSure(run.level, card.miss));
  const tries = run.tries + 1;
  let { level, stack } = run;
  if (kind === 'great' || kind === 'up') {
    level = focusUpTo(level, kind);
    stack = 0;
  } else if (kind === 'keep') stack = Math.min(coachOf(coach).stackMax, stack + 1);
  else {
    level = focusFallTo(coach, run.start, level);
    stack = 0;
  }
  const end =
    kind === 'down'
      ? 'down'
      : level >= ENHANCE_MAX
        ? 'max'
        : tries >= FOCUS_RULES.maxTries
          ? 'tries'
          : null;
  return { run: { start: run.start, level, stack, tries }, card: next, end };
}

/** 대성공 · 성공이 닿는 단계. */
export const focusUpTo = (level: number, kind: 'great' | 'up'): number =>
  Math.min(ENHANCE_MAX, level + (kind === 'great' ? FOCUS_RULES.greatStep : 1));

/** 이번 시도로 닿을 수 있는 가장 높은 단계(컵 명단 OVR 상한을 미리 잴 때 쓴다). */
export const focusTopTo = (level: number, o: FocusOdds): number =>
  focusUpTo(level, o.great > 0 ? 'great' : 'up');

/** 화면이 그대로 그리는 '다음 시도' 한 번. 시도를 보낼 때 cost와 odds를 그대로 돌려보낸다. */
export type FocusNext = {
  odds: FocusOdds;
  /** 집중 상태 · 유지로 쌓인 배율 · 이번 훈련에서 커진 하락을 빼고 본 확률(바뀐 까닭을 보여 줄 때). */
  base: FocusOdds;
  /** 이번이 확정 성공인가. */
  sure: boolean;
  /** 이번 시도에 집중 상태가 붙는가(확정 성공이면 남은 집중이 있어도 false). */
  zone: boolean;
  /** 내는 돈 전부(만 원)와 그중 코치비. */
  cost: number;
  fee: number;
  /** 새 구단주 할인이 붙었을 때만: 할인 전 값. */
  listCost?: number | undefined;
  /** 결과별로 닿는 단계. */
  greatTo: number;
  upTo: number;
  fallTo: number;
};

/** 다음 시도 한 번을 만든다(서버 조회 · 판정이 함께 쓴다). +10이면 null. */
export function focusNext(
  coach: FocusCoach,
  tier: EnhanceTier,
  run: FocusRunState,
  card: FocusCard,
  r: Pick<EnhanceRules, 'costScale'> & Pick<Partial<EnhanceRules>, 'rookie'>,
): FocusNext | null {
  const { level, start, tries } = run;
  const cost = focusCost(level, tries === 0, r);
  const list = focusCost(level, tries === 0, { costScale: r.costScale });
  if (cost === null || list === null) return null;
  const sure = focusSure(level, card.miss);
  return {
    odds: focusOdds(coach, tier, run, card),
    base: focusOdds(coach, tier, { start: level, level, stack: 0 }, { zone: 0, miss: 0 }),
    sure,
    zone: card.zone > 0 && !sure,
    cost,
    fee: cost - focusCost(level, false, r)!,
    ...(list > cost ? { listCost: list } : {}),
    greatTo: focusUpTo(level, 'great'),
    upTo: focusUpTo(level, 'up'),
    fallTo: focusFallTo(coach, start, level),
  };
}

/** 새로 시작하는 훈련의 처음 상태. */
export const focusFreshRun = (level: number): FocusRunState => ({
  start: level,
  level,
  stack: 0,
  tries: 0,
});

// ───────── 지금 방식의 게이지와 옮기기 ─────────
// 켜면 카드 게이지(enhance_gauge)를 횟수로, 끄면 횟수를 게이지로 읽는다. 카드를 칠 때 옮긴 값을 쓰고 원래 값은 0으로 비워 두 번
// 옮겨지지 않는다. 가득 찬 쪽은 어느 방향으로도 확정 성공이 그대로 남는다.

/** 밸런스에서 게이지 최대치를 0으로 꺼 두었을 때 쓰는 최대치(지금 방식의 실패 8번). */
export const FOCUS_GAUGE_FALLBACK = 8;
const gaugeMaxOf = (max: number | undefined) => (max && max > 0 ? max : FOCUS_GAUGE_FALLBACK);

/** 게이지 → 연속으로 못 오른 횟수. 그 단계 횟수에 게이지 비율을 곱해 올림한다. */
export function focusMissFromGauge(level: number, gauge: number, gaugeMax?: number): number {
  const need = FOCUS_RULES.sure[level];
  if (need === undefined || !(gauge > 0)) return 0;
  return Math.min(need, Math.ceil((gauge / gaugeMaxOf(gaugeMax)) * need - 1e-9));
}

/** 연속으로 못 오른 횟수 → 게이지(되돌리기). 그 단계 횟수에 대한 비율을 게이지 최대치에 곱해 올림한다. */
export function focusGaugeFromMiss(level: number, miss: number, gaugeMax?: number): number {
  const need = FOCUS_RULES.sure[level];
  if (need === undefined || !(miss > 0)) return 0;
  const max = gaugeMaxOf(gaugeMax);
  return Math.min(max, Math.ceil((miss / need) * max - 1e-9));
}
