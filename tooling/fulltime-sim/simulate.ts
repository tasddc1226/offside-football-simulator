// 풀타임(fulltime) 원본 analysis/simulate.js 를 포팅한 TS 시뮬레이션 러너.
// 포트된(ported) 게임 엔진(packages/game) ES 모듈을 그대로 import 해서, DOM/UI 없이
// N개의 랜덤(또는 "스마트") 정책 커리어를 은퇴까지 헤드리스로 돌리고
// 커리어별 CSV + 집계 JSON 을 저장한다. 원본과 동일한 정책 로직을 그대로 옮겼다.
//
// 실행: tsx simulate.ts [커리어 수] [정책: random|smart] [태그]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LEAGUES,
  typesFor,
  TRAITS,
  DPOS,
  DETAILS_OF,
  POS,
  ATTR_KEYS,
  LAST_PHASE,
  newGame,
  resolveChoice,
  leagueOf,
  ovr,
  endSeason,
  market,
  acceptOption,
  retire,
  legendScore,
  legendTitle,
  eventById,
  playPhase,
  investCost,
  INVESTS,
} from '@offside/game/index';
import { pick, ri, rnd, createRng, setActiveRng, freshSeed } from '@offside/game/rng';
import { setLatestBalance } from '@offside/game/balance';
import { claimSeasonAdBonus } from '@offside/game/adBonus';
import { tryPrime } from '@offside/game/prime';
import { AUCTION, buyLot } from '@offside/game/auction';
import { milDone } from '@offside/game/military';
import { BODY_DEFAULT, BODY_LIMITS } from '../../packages/contracts/src/body.js';
import type { EventDef, GameState, MarketOption, OfferOption } from '@offside/game/types';

// ───────── Node 환경에 localStorage 스텁 (retire()/HOF 저장용, season.ts 는 이미 try/catch 로 감싸지만 예외 비용을 피한다) ─────────
if (typeof (globalThis as Record<string, unknown>).localStorage === 'undefined') {
  const mem = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
}

/** 답에 따라 아시안게임 · 올림픽 차출이 갈리는 장면(MILPOL). */
const CALLUP_EVENTS = new Set(['ag-release', 'oly-release', 'oa-wildcard']);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// STRICT=1: 커리어 하나라도 예외가 나면 즉시 실패한다.
// SEED=<정수>: 같은 시드면 같은 결과(코드 변경 전후를 잡음 없이 비교할 때).
// MILPOL=1: 병역이 남은 선수가 차출 장면에서 차출을 고른다(병역 특례 비율을 비교할 때).
// BALANCE=<json 파일>: 그 밸런스 값으로 돌린다 — 어드민 초안의 values(또는 {values}) 그대로(T-10-016).
const DETAIL = !!process.env.DPOS;
// T-11-012 INVEST=1: 자금으로 자기 투자를 한다(다치거나 지쳤으면 메디컬, 사기가 낮으면 멘탈, 아니면 약점 보강 특훈 —
// 비용의 두 배 이상 있을 때만). 없으면 예전처럼 투자하지 않는다(RNG 소비도 같다).
const INVEST = process.env.INVEST === '1';
// T-11-720 AD_BONUS=1: 앱 시즌 결산 광고 보너스(선수 자금)를 매 시즌 받는다. 난수를 쓰지 않아 끄면 예전과 같다.
const AD_BONUS = process.env.AD_BONUS === '1';
// T-11-733 PRIME=1: 시즌 시작마다 전성기 연장을 시도한다(자금이 있을 때). 끄면 예전과 같다(RNG를 쓰지 않는다).
const PRIME = process.env.PRIME === '1';
// T-11-735 AUCTION=1: 시즌 시작마다 살 수 있는 경매품을 모두 산다(자금이 있을 때). 끄면 예전과 같다.
const AUCTION_ON = process.env.AUCTION === '1';
// T-11-018 운영 유저에 맞춘 정책. RETIRE_AGE=<나이>: 그 나이부터 스스로 은퇴(기본 35 — 41이면 강제 은퇴까지 뛴다).
// MG=<0~1>: 원터치 미니게임 장면(페널티킥·1대1·승부차기)을 손으로 가린 것처럼 이 확률로 성공한다(능력치 확률 대신).
// MG가 없으면 예전처럼 난수로 판정한다(RNG 소비도 같다).
const RETIRE_AGE = +(process.env.RETIRE_AGE || 35);
const MG = process.env.MG === undefined ? null : +process.env.MG;
const mgRoll = (E: EventDef, idx: number): number | undefined =>
  MG === null || !E.choices[idx]?.mg ? undefined : rnd() < MG ? 0 : 0.999999;
// T-10-096 NATION=<국가 코드>: 그 국적으로 만든 선수. BODY=tall|short|heavy|light|default: 포지션 기본 체격
// (BODY_DEFAULT)에서 한쪽 끝으로 간 체격. 둘 다 없으면 예전 선수 그대로(RNG 소비도 같다).
const NATION = process.env.NATION;
// T-11-045 RETIRE_AT=<나이>: 그 서비스 시즌에 만든 선수(은퇴 나이 — 시즌 1은 45). 없으면 프리시즌 선수(41세).
const RETIRE_AT = process.env.RETIRE_AT ? +process.env.RETIRE_AT : undefined;
const BODY = process.env.BODY as 'tall' | 'short' | 'heavy' | 'light' | 'default' | undefined;
function bodyFor(pos: keyof typeof BODY_DEFAULT) {
  if (!BODY) return undefined;
  const d = BODY_DEFAULT[pos];
  const L = BODY_LIMITS;
  const fit = (h: number, w: number) => {
    const lo = Math.ceil(L.bmi.min * (h / 100) ** 2),
      hi = Math.floor(L.bmi.max * (h / 100) ** 2);
    return { h, w: Math.min(L.weight.max, Math.max(L.weight.min, lo, Math.min(hi, w))) };
  };
  if (BODY === 'tall') return fit(L.height.max, Math.round(d.w * (L.height.max / d.h) ** 2));
  if (BODY === 'short') return fit(L.height.min, Math.round(d.w * (L.height.min / d.h) ** 2));
  if (BODY === 'heavy') return fit(d.h, L.weight.max);
  if (BODY === 'light') return fit(d.h, L.weight.min);
  return { ...d };
}
const master = process.env.SEED ? createRng(+process.env.SEED) : null;
const nextSeed = () => (master ? (master.next() * 0x100000000) >>> 0 : freshSeed());
if (process.env.BALANCE) {
  const raw = JSON.parse(fs.readFileSync(process.env.BALANCE, 'utf8'));
  setLatestBalance({ version: 1, values: raw.values ?? raw });
}

type Agg = Record<string, number | Record<string, number> | Record<string, Record<string, number>>>;

function newAgg(): Agg {
  return {
    errors: 0,
    ev: {},
    evOk: {},
    evChoice: {},
    awards: {},
    trophies: {},
    endings: {},
    mil: {},
    title: {},
    ovrByAge: {},
    nByAge: {},
    tierByAge: {},
    roleByAge: {},
    peakByPos: {},
    nByPos: {},
    firstLeague: {},
    maxLeague: {},
    retireReason: {},
    ballonBest: {},
    repeats: 0,
    distinct: 0,
    tours: {},
    miles: {},
    capsBin: {},
    legendBin: {},
    moneyBin: {},
    condLow: 0,
    blocks: 0,
    injBlocks: 0,
    benchSeasons: 0,
    proSeasons: 0,
    // T-10-110 K2 우승 승격
    k2Seasons: 0,
    k2Wins: 0,
    promotions: 0,
    promoStay: 0,
    promoK1Seasons: 0,
    promoK1Apps: 0,
    promoK1Goals: 0,
  };
}
const inc = (o: Record<string, number>, k: string | number, v = 1) => {
  o[k] = (o[k] || 0) + v;
};
const inc2 = (
  o: Record<string, Record<string, number>>,
  k: string | number,
  kk: string | number,
  v = 1,
) => {
  o[k] = o[k] || {};
  o[k][kk] = (o[k][kk] || 0) + v;
};

interface Row {
  [k: string]: string | number;
}

function run(N: number, policy: 'random' | 'smart'): { rows: Row[]; agg: Agg } {
  const audit =
    process.env.FAIRNESS === '1'
      ? {
          severe: 0,
          mismatches: 0,
          bands: Object.fromEntries(
            [60, 70, 80].map((p) => [p, { n: 0, ok: 0, expected: 0, variance: 0 }]),
          ),
        }
      : null;
  const smart = policy === 'smart';
  const A = newAgg();
  const rows: Row[] = [];
  let s_cur: GameState | null = null;

  for (let iter = 0; iter < N; iter++) {
    setActiveRng(createRng(nextSeed()));
    const pos = pick(['FW', 'MF', 'DF', 'GK'] as const);
    // 세부 포지션 없이 만드는 옛 방식이라 세부 포지션 전용 유형(T-11-844 공격수 윙어)은 고르지 않는다.
    const type = pick(typesFor(pos)).id;
    const trait = pick(TRAITS).id;
    // T-10-091 DPOS=1: 세부 포지션을 고른 시즌 1 선수(주력 능력치는 그 포지션의 기본값).
    const dpos = DETAIL ? pick(DETAILS_OF[pos]) : undefined;
    const seed = nextSeed();
    const extra = { nation: NATION, body: bodyFor(pos), retireAt: RETIRE_AT };
    const s = dpos
      ? newGame(
          {
            name: 'SIM',
            number: 9,
            pos,
            dpos,
            foot: '오른발',
            focus: DPOS[dpos].focus,
            trait,
            ...extra,
          },
          seed,
        )
      : newGame({ name: 'SIM', number: 9, pos, foot: '오른발', type, trait, ...extra }, seed);
    const pot0 = s.pot;
    const seen: Record<string, 1> = {};
    let events = 0,
      evOk = 0,
      injuries = 0;
    let proDebutAge: number | null = null,
      euAge: number | null = null,
      retireReason = 'age35';
    const clubs = new Set<string>();

    try {
      for (let y = 0; y < 30 && !s.retired; y++) {
        if (PRIME) tryPrime(s);
        if (AUCTION_ON) for (let i = 0; i < AUCTION.lots; i++) buyLot(s, i);
        for (let ph = 0; ph <= LAST_PHASE; ph++) {
          s.training = pickTraining(s);
          if (INVEST) s.invest = pickInvest(s);
          // T-10-046: 화면과 같은 game/turn.ts playPhase로 진행한다(칭호 판정 포함 — 전에는 빠져 있었다).
          const { block: b, condBeforeMatches, ev: e } = playPhase(s);
          if (b) {
            (A.blocks as number)++;
            if (condBeforeMatches < 40) (A.condLow as number)++;
            if (b.injured) {
              injuries++;
              if (audit) audit.severe += b.hl.filter((h) => h.includes('심각한 부상')).length;
              (A.injBlocks as number)++;
            }
          }
          if (e) {
            const E = eventById(e)!;
            const idx = pickChoice(s, E);
            const r = resolveChoice(s, e, idx, mgRoll(E, idx));
            if (audit && E.choices[idx]?.fail && !E.choices[idx]?.mg) {
              if (r.ok !== r.roll < r.p) audit.mismatches++;
              const band = audit.bands[Math.round(100 * r.p)];
              if (band) {
                band.n++;
                band.ok += Number(r.ok);
                band.expected += r.p;
                band.variance += r.p * (1 - r.p);
              }
            }
            events++;
            if (r.ok) evOk++;
            if (seen[e]) (A.repeats as number)++;
            else {
              seen[e] = 1;
              (A.distinct as number)++;
            }
            inc(A.ev as Record<string, number>, e);
            if (r.ok) inc(A.evOk as Record<string, number>, e);
            inc2(A.evChoice as Record<string, Record<string, number>>, e, idx);
          }
        }
        const res = endSeason(s);
        if (AD_BONUS) claimSeasonAdBonus(s, res.rec.year);
        const rec = res.rec,
          L = LEAGUES.find((l) => l.name === rec.league);
        if (rec.pro) {
          (A.proSeasons as number)++;
          if (L && rec.apps < L.matches * 0.3) (A.benchSeasons as number)++;
          if (proDebutAge === null && rec.apps) proDebutAge = rec.age;
        }
        if (L && L.tier >= 4 && euAge === null) euAge = rec.age;
        if (rec.league === 'K리그2') {
          (A.k2Seasons as number)++;
          if (rec.rank === 1) (A.k2Wins as number)++;
        }
        if (res.promo) (A.promotions as number)++;
        if (rec.league === 'K리그1' && rec.clubId && s.leagueMoves?.[rec.clubId] === 'k1') {
          (A.promoK1Seasons as number)++;
          (A.promoK1Apps as number) += rec.apps;
          (A.promoK1Goals as number) += rec.goals;
        }
        clubs.add(rec.club);
        inc(A.ovrByAge as Record<string, number>, rec.age, rec.ovr);
        inc(A.nByAge as Record<string, number>, rec.age);
        inc2(A.tierByAge as Record<string, Record<string, number>>, rec.age, L ? L.tier : -1);
        res.tours.forEach((t) => {
          if (t.inSquad)
            inc(
              A.tours as Record<string, number>,
              t.name.replace(/^\d+ /, '').replace(/ \(.*/, '') + ':' + t.stage,
            );
        });
        s_cur = s;
        let m = market(s),
          g = 0;
        while (true) {
          if (!m.options.length) {
            retireReason = 'noOffers';
            retire(s);
            break;
          }
          if (
            m.canRetire &&
            (s.age >= RETIRE_AGE ||
              (s.age >= 28 && !m.options.some(realJob)) ||
              !m.options.some(anyJob))
          ) {
            retireReason = s.age >= RETIRE_AGE ? 'age35' : 'washout';
            retire(s);
            break;
          }
          const opt = pickOption(s, m);
          const r = acceptOption(s, opt, m.options);
          if (res.promo && !s.retired && s.club.name === res.promo.club) (A.promoStay as number)++;
          if (r?.reopen && g++ < 5) {
            m = market(s);
            continue;
          }
          break;
        }
      }
      if (!s.retired) {
        retireReason = 'cap';
        retire(s);
      }
    } catch (err) {
      // STRICT=1: 첫 오류에서 멈춘다(리팩터링 검증·CI). 아니면 세고 넘어가되 첫 오류는 스택을 남긴다.
      if (process.env.STRICT) throw err;
      if (!(A.errors as number)++) console.error('[sim] 첫 오류 (이후는 개수만 셉니다)', err);
      continue;
    }

    const pro = s.career.filter((r) => r.pro);
    const T = pro.reduce((a, r) => ({ p: a.p + r.apps, g: a.g + r.goals, a: a.a + r.assists }), {
      p: 0,
      g: 0,
      a: 0,
    });
    const maxTier = Math.max(
      0,
      ...s.career.map((r) => (LEAGUES.find((l) => l.name === r.league) || { tier: 0 }).tier),
    );
    const first = pro[0] ? pro[0].league : 'none';
    const ballonBest = (s.ballon || []).reduce((b, x) => Math.min(b, x.rank), 99);
    const score = legendScore(s),
      title = legendTitle(score, s.dpos);
    s.trophies.forEach((t) => inc(A.trophies as Record<string, number>, t.t));
    s.awards.forEach((t) => inc(A.awards as Record<string, number>, t.t));
    (s.storyLog || []).forEach((x) =>
      inc(A.endings as Record<string, number>, x.name + ':' + x.ending),
    );
    (s.miles || []).forEach((x) =>
      inc(
        A.miles as Record<string, number>,
        x.t
          .replace(/\(.*\)/, '')
          .replace(/ · .*/, '')
          .replace(/^.* (홈구장에서 은퇴 경기|레전드 헌정)$/, '$1'),
      ),
    );
    inc(
      A.mil as Record<string, number>,
      s.mil.exempt
        ? 'exempt:' + s.mil.exempt
        : s.mil.served
          ? 'served:' + s.mil.type
          : s.mil.serving
            ? 'serving'
            : 'none',
    );
    inc(A.title as Record<string, number>, title);
    inc(A.peakByPos as Record<string, number>, pos, s.peak);
    inc(A.nByPos as Record<string, number>, pos);
    inc(A.firstLeague as Record<string, number>, first);
    inc(A.maxLeague as Record<string, number>, maxTier);
    inc(A.retireReason as Record<string, number>, retireReason);
    inc(
      A.ballonBest as Record<string, number>,
      ballonBest === 99 ? 'none' : ballonBest === 1 ? '1' : ballonBest <= 10 ? '2-10' : '11-30',
    );
    inc(
      A.capsBin as Record<string, number>,
      s.nat.caps === 0
        ? '0'
        : s.nat.caps < 30
          ? '1-29'
          : s.nat.caps < 70
            ? '30-69'
            : s.nat.caps < 100
              ? '70-99'
              : '100+',
    );
    inc(A.legendBin as Record<string, number>, Math.floor(score / 100) * 100);
    inc(
      A.moneyBin as Record<string, number>,
      s.money < 1e4 ? '<1억' : s.money < 1e5 ? '1-10억' : s.money < 1e6 ? '10-100억' : '100억+',
    );

    rows.push({
      pos,
      dpos: dpos ?? '',
      type,
      trait,
      pot: pot0,
      peak: s.peak,
      retireAge: s.age,
      seasons: s.career.length,
      proSeasons: pro.length,
      proDebutAge: proDebutAge ?? '',
      euAge: euAge ?? '',
      firstLeague: first,
      maxTier,
      clubs: clubs.size,
      apps: T.p,
      goals: T.g,
      assists: T.a,
      caps: s.nat.caps,
      ntGoals: s.nat.goals,
      trophies: s.trophies.length,
      awards: s.awards.length,
      ballon: s.awards.filter((x) => x.t === '발롱도르').length,
      ballonBest: ballonBest === 99 ? '' : ballonBest,
      fifpro: s.awards.filter((x) => x.t === 'FIFPRO 월드 11').length,
      wc: s.trophies.filter((x) => x.t === 'FIFA 월드컵 우승').length,
      ucl: s.trophies.filter((x) => x.t === 'UEFA 챔피언스리그 우승').length,
      mil: s.mil.exempt ? 'exempt' : s.mil.served ? s.mil.type! : 'none',
      events,
      evOk,
      injuries,
      money: Math.round(s.money),
      fameEnd: Math.round(s.fame),
      legend: score,
      title,
      retireReason,
    });
  }
  if (audit) console.log(JSON.stringify(audit));
  return { rows, agg: A };

  // ── 정책 (analysis/simulate.js 의 pickTraining / value / pickChoice / pickOption / anyJob / realJob 그대로 이식) ──
  function pickTraining(s: GameState): string {
    if (!smart) return s.cond < 45 ? 'rest' : pick(ATTR_KEYS);
    if (s.cond < 55) return 'rest';
    return [...ATTR_KEYS]
      .filter((k) => (POS[s.pos].w[k] ?? 0) >= 0.1)
      .sort(
        (a, b) =>
          s.attrs[a] - (POS[s.pos].w[a] ?? 0) * 40 - (s.attrs[b] - (POS[s.pos].w[b] ?? 0) * 40),
      )[0]!;
  }
  function pickInvest(s: GameState): string {
    const want = s.injury > 0 || s.cond < 50 ? 'medical' : s.morale < 45 ? 'mental' : 'weak';
    const d = INVESTS.find((x) => x.id === want)!;
    return s.money >= investCost(s, d) * 2 ? want : 'none';
  }
  function value(x: GameState): number {
    const S = x.season || ({} as GameState['season']);
    return (
      ovr(x) * 3 +
      ((x.flags && x.flags.potBonus) || 0) * 3 +
      x.fame * 0.15 +
      x.morale * 0.08 +
      x.trust * 1.2 +
      x.cond * 0.03 +
      Math.log10(Math.max(1, x.money)) * 2 +
      (S.goals || 0) * 0.5 +
      (S.assists || 0) * 0.3 +
      (S.cs || 0) * 0.3 -
      x.injury * 0.8 +
      (x.nat ? x.nat.caps * 0.2 : 0) +
      (x.flags && x.flags.scouted ? 2 : 0) +
      (x.awards ? x.awards.length * 3 : 0)
    );
  }
  function pickChoice(s: GameState, E: EventDef): number {
    // MILPOL=1: 병역이 남은 대한민국 선수는 차출 장면에서 나갈 확률이 가장 높은 선택을 한다. value()에는 병역 특례가 없어서
    // 기본 정책은 차출을 거의 다 거절한다 — 특례 비율을 재는 비교에는 이 정책을 함께 본다.
    if (process.env.MILPOL === '1' && CALLUP_EVENTS.has(E.id) && !milDone(s)) {
      const p = E.choices.map((c) => (c.fail && c.p ? c.p(s) : -1));
      return p.indexOf(Math.max(...p));
    }
    if (!smart) return ri(0, E.choices.length - 1);
    const snap = JSON.stringify(s);
    let best = 0,
      bv = -1e9;
    E.choices.forEach((_, i) => {
      let v = 0;
      for (let k = 0; k < 8; k++) {
        const x = JSON.parse(snap) as GameState;
        resolveChoice(x, E.id, i, mgRoll(E, i));
        v += value(x);
      }
      if (v > bv) {
        bv = v;
        best = i;
      }
    });
    return best;
  }
  function pickOption(s: GameState, m: { options: MarketOption[] }): MarketOption {
    const milO =
      m.options.find((o) => o.kind === 'sangmu' && o.due) ||
      m.options.find((o) => o.kind === 'serve') ||
      (smart ? m.options.find((o) => o.kind === 'sangmu' && s.age >= 25) : undefined);
    if (milO) return milO;
    const offers = m.options.filter((o): o is OfferOption => o.kind === 'offer');
    const stay = m.options.find((o) => o.kind === 'stay' || o.kind === 'renew');
    if (smart) {
      const good = offers.filter((o) => o.role !== '벤치 경쟁').sort((a, b) => b.str - a.str)[0];
      if (good && (!stay || good.str > s.club.str + 1)) return good;
      return (
        stay || good || offers[0] || m.options.find((o) => o.kind !== 'sangmu') || m.options[0]!
      );
    }
    const best = offers.sort((a, b) => b.str - a.str)[0];
    return best && (!stay || best.str > s.club.str + 2)
      ? best
      : stay || m.options.find((o) => o.kind !== 'sangmu') || m.options[0]!;
  }
  function anyJob(o: MarketOption): boolean {
    return (
      ['offer', 'renew', 'stay', 'uni', 'sangmu', 'army', 'serve'] as MarketOption['kind'][]
    ).includes(o.kind);
  }
  function realJob(o: MarketOption): boolean {
    if (o.kind === 'sangmu' || o.kind === 'army' || o.kind === 'serve') return true;
    const L =
      o.kind === 'offer' ? LEAGUES.find((l) => l.id === o.leagueId) : leagueOf(s_cur!.leagueId);
    return !!L && L.tier >= 1 && anyJob(o);
  }
}

async function main() {
  const N = +(process.argv[2] || 20000);
  const policy = (process.argv[3] || 'random') as 'random' | 'smart';
  const tag = process.argv[4] || 'ts-port';
  const outDir = path.join(__dirname, 'results', tag);
  fs.mkdirSync(outDir, { recursive: true });
  const t0 = Date.now();
  const { rows, agg } = run(N, policy);
  const cols = Object.keys(rows[0]!);
  fs.writeFileSync(
    path.join(outDir, `careers-${policy}.csv`),
    [cols.join(','), ...rows.map((r) => cols.map((c) => r[c]).join(','))].join('\n'),
  );
  const out: Record<string, unknown> = {
    n: rows.length,
    policy,
    secs: (Date.now() - t0) / 1000,
    ...agg,
  };
  fs.writeFileSync(path.join(outDir, `aggregate-${policy}.json`), JSON.stringify(out, null, 1));
  console.log(
    `[${tag}] ${rows.length} careers (${policy}) in ${((Date.now() - t0) / 1000).toFixed(1)}s, errors ${agg.errors}`,
  );
}

await main();
