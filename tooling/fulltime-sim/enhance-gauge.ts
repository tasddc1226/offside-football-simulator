// T-11-934 강화 게이지(실패 누적 → 확정 성공) 시뮬레이션. contracts card-enhance.ts의 판정(enhanceOutcomeGauge)과 기대 비용
// (enhanceExpectedCostGauge)을 그대로 써서 후보 값별로 단계 기대 시도 · 비용, 구단주 예산 구간별 4주 결과, 강화 가치 대비 비용을 낸다.
//
// 실행: pnpm --filter @offside/fulltime-sim exec tsx enhance-gauge.ts [구단주 수]
// 환경: SEED(기본 2026)
// 예산 구간(주당 강화 지출)은 2026-12-14 운영 2주 원장 조사값: 상위 100명 평균 약 5,160억 · 강화한 구단주 중앙값 75억 · 보통 구단주 수입 10억.
import {
  ENHANCE_MAX,
  enhanceCost,
  enhanceExpectedCost,
  enhanceExpectedCostGauge,
  enhanceGaugeOf,
  enhanceOutcomeGauge,
  enhanceValue,
  type EnhanceRules,
} from '../../packages/contracts/src/card-enhance.js';

const OWNERS = +(process.argv[2] ?? 2000);
let seed = +(process.env.SEED ?? 2026) >>> 0;
const rand = () => {
  // mulberry32
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Cand = { name: string; from: number; step: number; max: number };
const CANDS: Cand[] = [
  { name: '끔(지금)', from: 5, step: 0, max: 0 },
  { name: 'A +5부터 · 실패 5번', from: 5, step: 1, max: 5 },
  { name: 'B +5부터 · 실패 8번', from: 5, step: 1, max: 8 },
  { name: 'C +5부터 · 실패 10번', from: 5, step: 1, max: 10 },
  { name: 'E +4부터 · 실패 8번', from: 4, step: 1, max: 8 },
];

const rulesOf = (c: Cand): EnhanceRules => {
  const gauge = enhanceGaugeOf(c.from, c.step, c.max);
  return { open: true, costScale: 1, rateScale: 1, ...(gauge ? { gauge } : {}) };
};

const eok = (man: number) => Math.round(man / 10_000).toLocaleString('en-US');
const pct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(0)}%`;

// 1) 단계별 기대 시도 · 비용(0 → 목표, 내려간 단계를 다시 올리는 몫 포함). 일반 구간(<90).
console.log('\n### 1. 0 → 목표 기대 시도 수 · 비용(억, 일반 카드)\n');
const targets = [5, 6, 7, 8, 9, 10];
console.log(`| 후보 | ${targets.map((t) => `+${t} 시도 · 비용`).join(' | ')} |`);
console.log(`|---|${targets.map(() => '---').join('|')}|`);
const base = targets.map((t) => enhanceExpectedCost(t));
for (const c of CANDS) {
  const r = rulesOf(c);
  const cells = targets.map((t, i) => {
    const e = enhanceExpectedCostGauge(t, r);
    const d = e.cost / base[i]!.cost - 1;
    return `${e.tries.toFixed(1)} · ${eok(e.cost)}${c.max ? ` (${pct(d)})` : ''}`;
  });
  console.log(`| ${c.name} | ${cells.join(' | ')} |`);
}

// 2) 강화 가치(판매가 · 구단 가치에 더하는 값, 기본 표 기대 비용의 절반 — 게이지와 상관없이 고정) 대비 실제 기대 비용.
// 강화해서 파는 일이 남지 않으려면 비용 > 강화 가치(비율 > 1)여야 한다.
console.log(
  '\n### 2. 기대 비용 ÷ 강화 가치(enhanceValue, 고정). 1보다 커야 강화 후 판매로 돈이 남지 않아요\n',
);
console.log(`| 후보 | ${targets.map((t) => `+${t}`).join(' | ')} |`);
console.log(`|---|${targets.map(() => '---').join('|')}|`);
for (const c of CANDS) {
  const r = rulesOf(c);
  const cells = targets.map((t) =>
    (enhanceExpectedCostGauge(t, r).cost / enhanceValue(t)).toFixed(2),
  );
  console.log(`| ${c.name} | ${cells.join(' | ')} |`);
}

// 3) 예산 구간별 4주: 카드 한 장씩 목표(+8)까지 올리고 다음 카드로. 단계 · 게이지는 카드마다 따로.
type Tier = { name: string; weekly: number };
const TIERS: Tier[] = [
  { name: '상위 100명(주 5,160억)', weekly: 51_600_000 },
  { name: '강화한 구단주 중앙값(주 75억)', weekly: 750_000 },
  { name: '보통 구단주(주 10억)', weekly: 100_000 },
];
const WEEKS = 4;
const TARGET = 8;

function runOwner(r: EnhanceRules, budget: number) {
  let left = budget;
  let level = 0;
  let fails = 0;
  let gauge = 0;
  let reached = 0;
  let sure = 0;
  let tries = 0;
  let enhValue = 0;
  for (;;) {
    const cost = enhanceCost(level, r);
    if (cost === null || left < cost) break;
    left -= cost;
    tries++;
    const out = enhanceOutcomeGauge(level, fails, gauge, Math.floor(rand() * 10_000), r);
    if (out.sure) sure++;
    level = out.to;
    fails = out.fails;
    gauge = out.gauge;
    if (level >= TARGET) {
      reached++;
      enhValue += enhanceValue(level);
      level = 0;
      fails = 0;
      gauge = 0;
    }
  }
  enhValue += enhanceValue(level);
  return { reached, sure, tries, enhValue, spent: budget - left, last: level };
}

console.log(
  `\n### 3. 예산 구간별 ${WEEKS}주(카드를 +${TARGET}까지 한 장씩, 구단주 ${OWNERS}명 평균)\n`,
);
console.log(
  '| 예산 | 후보 | +8 카드 수 | 확정 성공 수 | 생긴 강화 가치(억) | 자금 1억당 강화 가치 |',
);
console.log('|---|---|---|---|---|---|');
for (const t of TIERS) {
  for (const c of CANDS) {
    const r = rulesOf(c);
    seed = +(process.env.SEED ?? 2026) >>> 0;
    let reached = 0;
    let sure = 0;
    let value = 0;
    let spent = 0;
    for (let i = 0; i < OWNERS; i++) {
      const o = runOwner(r, t.weekly * WEEKS);
      reached += o.reached;
      sure += o.sure;
      value += o.enhValue;
      spent += o.spent;
    }
    console.log(
      `| ${t.name} | ${c.name} | ${(reached / OWNERS).toFixed(2)} | ${(sure / OWNERS).toFixed(1)} | ${eok(value / OWNERS)} | ${(value / spent).toFixed(3)} |`,
    );
  }
}

// 4) 한 단계 안에서의 운: +7 → +8 한 단계(일반)에 쓴 비용의 분포(하위 · 중앙 · 상위 10% · 1%).
console.log(
  '\n### 4. +7 카드가 +8이 될 때까지 쓴 비용(억, 내려간 단계를 다시 올리는 몫 포함, 1만 번)\n',
);
console.log('| 후보 | 평균 | p50 | p90 | p99 | 최대 |');
console.log('|---|---|---|---|---|---|');
for (const c of CANDS) {
  const r = rulesOf(c);
  seed = +(process.env.SEED ?? 2026) >>> 0;
  const xs: number[] = [];
  for (let i = 0; i < 10_000; i++) {
    let level = 7;
    let fails = 0;
    let gauge = 0;
    let spent = 0;
    while (level < 8) {
      spent += enhanceCost(level, r)!;
      const out = enhanceOutcomeGauge(level, fails, gauge, Math.floor(rand() * 10_000), r);
      level = out.to;
      fails = out.fails;
      gauge = out.gauge;
    }
    xs.push(spent);
  }
  xs.sort((a, b) => a - b);
  const q = (p: number) => eok(xs[Math.min(xs.length - 1, Math.floor(xs.length * p))]!);
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  console.log(
    `| ${c.name} | ${eok(mean)} | ${q(0.5)} | ${q(0.9)} | ${q(0.99)} | ${eok(xs.at(-1)!)} |`,
  );
}
void ENHANCE_MAX;
