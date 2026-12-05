// T-11-853 프리미엄 스카우트 천장 시뮬레이션. 게임의 generateCandidates(프리미엄 식)와 contracts의 천장 규칙(scoutPityView)을
// 그대로 써서 구단주 한 명이 프리미엄 스카우트권을 N장 쓸 때의 S 후보 수 · 잠재력 분포를 시즌 2 규칙(20 · 70)과 시즌 3 규칙
// (15 · 50 · S 확정 하한 92)으로 나란히 센다. 천장 카운트는 서버 SQL과 같은 규칙(보이는 후보 3명 중 S가 있으면 hit)이다.
//
// 실행: tsx premium-scout.ts [구단주 수(기본 4000)] [장수(기본 250)]
// 환경: SEED(기본 2026), BALANCE(밸런스 값 JSON, 기본 시즌 2 운영값 {"potMean":77,"premiumSMult":3})
import { applyBalance } from '@offside/game/balance';
import { generateCandidates } from '@offside/game/candidates';
import { scoutOdds } from '@offside/game/premiumScout';
import { gradeOf } from '@offside/game/stats';
import {
  scoutPityOf,
  scoutPityView,
  type ScoutPity,
  type ScoutPityCap,
} from '../../packages/contracts/src/cup.js';

const OWNERS = +(process.argv[2] ?? 4000);
const TICKETS = +(process.argv[3] ?? 250);
let seed = +(process.env.SEED ?? 2026) >>> 0;
const BALANCE = process.env.BALANCE
  ? JSON.parse(process.env.BALANCE)
  : { potMean: 77, premiumSMult: 3 };
applyBalance(BALANCE);

const next = () => {
  // mulberry32 — 구단주 · 장마다 다른 스카우트 시드.
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
};

type Tally = {
  s: number;
  sures: number;
  elites: number;
  pots: number[];
  surePots: number[];
  firstS: number[];
  hit96: number;
};

function run(cap: ScoutPityCap, start: number): Tally {
  seed = start;
  const t: Tally = { s: 0, sures: 0, elites: 0, pots: [], surePots: [], firstS: [], hit96: 0 };
  for (let o = 0; o < OWNERS; o++) {
    const p: ScoutPity = { used: 0, streak: 0, elites: 0 };
    let first = 0;
    for (let k = 1; k <= TICKETS; k++) {
      const sd = next();
      const mode = scoutPityView(p, cap).next;
      const base = generateCandidates('MF', ['pas', 'dri'], 'CM', sd, 3, true);
      const hit = base.some((c) => gradeOf(c.potential.value) === 'S');
      const got =
        mode === 'normal'
          ? base
          : generateCandidates('MF', ['pas', 'dri'], 'CM', sd, 3, mode, cap.floor);
      // 서버 spendScout와 같은 순서: elite가 먼저, 그다음 sure, 아니면 hit로 streak.
      if (mode === 'elite') {
        p.elites++;
        p.streak = 0;
        t.elites++;
      } else if (mode === 'sure') {
        p.streak = 0;
        t.sures++;
      } else p.streak = hit ? 0 : p.streak + 1;
      p.used++;
      for (const c of got) {
        const v = c.potential.value;
        if (gradeOf(v) !== 'S') continue;
        t.s++;
        t.pots.push(v);
        if (v >= 96) t.hit96++;
        if (c.pity === 'sure') t.surePots.push(v);
        if (!first) first = k;
      }
    }
    t.firstS.push(first || TICKETS + 1);
  }
  return t;
}

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const hist = (a: number[]) => {
  const h: Record<number, number> = {};
  for (const v of a) h[v] = (h[v] ?? 0) + 1;
  return Object.entries(h)
    .map(([k, n]) => `${k}:${pct(n / a.length)}`)
    .join(' ');
};

const odds = scoutOdds('CM');
console.log(`밸런스 ${JSON.stringify(BALANCE)} · 구단주 ${OWNERS} × ${TICKETS}장 · SEED ${seed}`);
console.log(
  `scoutOdds: 일반 S ${pct(odds.normal.S)} · 프리미엄 후보 S ${pct(odds.sure.S)} · 장당 S(3명 중 하나) ${pct(1 - (1 - odds.sure.S) ** 3)}`,
);
const start = seed;
for (const [name, cap] of [
  ['시즌 2 (20 · 70)', scoutPityOf(2)],
  ['시즌 3 (15 · 50 · 하한 92)', scoutPityOf(3)],
] as const) {
  const t = run(cap, start);
  const n = OWNERS * TICKETS;
  console.log(`\n${name}`);
  console.log(
    `  장당 S 후보 ${(t.s / n).toFixed(4)}명 · 100장당 ${((t.s / n) * 100).toFixed(1)}명 · 특급(96 천장) ${((t.elites / n) * 100).toFixed(2)}명/100장 · S 확정 천장 ${((t.sures / n) * 100).toFixed(2)}번/100장`,
  );
  console.log(
    `  S 후보 평균 잠재력 ${mean(t.pots).toFixed(2)} · 96 비율 ${pct(t.hit96 / t.s)} · 첫 S까지 평균 ${mean(t.firstS).toFixed(2)}장`,
  );
  console.log(`  S 후보 분포 ${hist(t.pots)}`);
  if (t.surePots.length) console.log(`  S 확정 후보 분포 ${hist(t.surePots)}`);
}
