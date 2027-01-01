// ───────── 시즌 종료 · 이적 시장 · 은퇴 · 저장 ─────────
import { CLUBS, clubRef, sameClub, type Club } from './data.js';
import { bookLoanMeeting, LOAN_RETURN_ID } from './loan-return.js';
import { lookCode } from './look-code.js';
import { BAL, leagueOpen } from './balance.js';
import { notePeakProfile, ovr, peakProfileOf } from './attributes.js';
import { clamp, ri, pick, rnd, weightedIndex, createRng, getActiveRng } from './rng.js';
import {
  leagueOf,
  clubsIn,
  clubLeague,
  clubLeagueId,
  fmtMoney,
  salaryFor,
  valueFor,
  fmtValue,
  addStat,
  addAttr,
  log,
  bloomTick,
  truePot,
  newSeason,
  finalRank,
  leagueTable,
  fameEff,
} from './engine.js';
import {
  seasonSetup,
  compGoals,
  seasonAwards,
  checkMilestones,
  retireMilestones,
} from './comps.js';
import { legendBand, legendBandName } from './legend-bands.js';
import { checkTitles, mainTitle, titleView, type TitleView } from './titles.js';
import { natInit, natSeasonEnd, NATIONAL_TROPHIES, type NatTourResult } from './national.js';
import {
  milDone,
  milSeasonEnd,
  milDue,
  milOptions,
  milEnlistMarket,
  acceptMilitary,
  isMilOption,
} from './military.js';
import { nationOf } from './nation.js';
import { detectCareerHighs } from './records.js';
import { noteMarket } from './playStyle.js';
import { movedWithClub, promoteClub, type Promotion } from './promotion.js';
import type { CareerFinish } from '@offside/contracts';
import { PRESEASON_RETIRE_AT } from '@offside/contracts/service-seasons';
import type {
  GameState,
  CareerRecord,
  HofEntry,
  LegendSource,
  MarketOption,
  MarketResult,
  OfferOption,
  RenewOption,
} from './types.js';
import { appendLocalHof } from './hof-store.js';
import { fitMiles } from './goal-lines.js';
import { ballonWinsOf, legendScore, legendSnapshot, legendTermsOf } from './legend.js';
import { gSeasonText as T } from './i18n/ko/gSeason.js';
// 진행 중에 만드는 문장은 세이브에 남으므로 유저가 바꾼 이름 없이 원래 이름으로(T-11-647).
import { tnBase as tn } from './i18n/names.js';
import { eraSeasonEnd, type EraNote } from './era.js';
import { careKeep, peakEndAge } from './care.js';
import { settleLegacy } from './legacy.js';

/** 시즌 결산 결과 — 결산 시트가 그린다. tours는 명단에 들었거나 경기가 없던(예선 결과) 대회와 우승 대회만. */
export interface SeasonEndResult {
  rec: CareerRecord;
  trophies: string[];
  awards: string[];
  notes: string[];
  gala: string[];
  tours: NatTourResult[];
  miles: string[];
  titles: TitleView[];
  /** T-10-110 K리그2 우승으로 구단이 승격했으면. 옛 세이브의 pending.res에는 없다. */
  promo?: Promotion | undefined;
  /** T-11-475 시대의 라이벌 소식(등장 · 이번 시즌 기록). 라이벌이 없거나 옛 세이브의 pending.res에는 없다. */
  era?: EraNote | undefined;
  /**
   * T-11-813 이 시즌 결산 직전 레전드 점수. 엔진은 채우지 않고 화면(app-core game-actions)이 endSeason 직전에 넣어
   * 시즌 결산에 '레전드 점수 +N'을 보인다. 옛 세이브의 pending.res에는 없다.
   */
  legendBefore?: number | undefined;
  /** T-11-990 이 시즌을 시작할 때의 OVR. legendBefore처럼 화면이 넣는다. 옛 세이브의 pending.res에는 없다. */
  ovrStart?: number | undefined;
  /** T-11-935 이번 해 넘기기에서 마지막(24세) 스카우트 재평가를 했으면 true. 결산이 등급 없는 안내 한 줄을 보인다. */
  rescoutEnd?: true | undefined;
}
/** 지난 시즌 대륙 챔피언이면 4년마다 열리는 FIFA 클럽 월드컵 결과(무작위 단계). 해당 없으면 null. */
function clubWorldCup(s: GameState, tier: number): string | null {
  if (s.year % 4 !== 1) return null;
  const champ = s.career.some(
    (r) =>
      r.year === s.year - 1 &&
      sameClub(r, clubRef(s.club)) &&
      r.honors.some((h) => /챔피언스(리그( 엘리트)?|컵) 우승/.test(h)),
  );
  if (!champ) return null;
  return pick(['조별리그 탈락', '16강', '8강', '4강', '준우승', '우승'].slice(tier >= 5 ? 2 : 0));
}

/** 이번 시즌 커리어 기록 한 줄(리그 + 컵·대륙 대회 합산). */
function seasonRecord(
  s: GameState,
  o: number,
  rank: number,
  avg: number,
  honors: string[],
): CareerRecord {
  const L = leagueOf(s.leagueId),
    S = s.season;
  const cg = compGoals(S);
  const comps = (S.comps || []).map((c) => ({
    name: c.name,
    stage: c.stage || '진행',
    apps: c.apps,
    g: c.g,
    a: c.a,
    type: c.type,
  }));
  return {
    year: s.year,
    age: s.age,
    ...clubRef(s.club),
    league: L.name,
    apps: S.apps + cg.apps,
    goals: S.goals + cg.g,
    assists: S.assists + cg.a,
    cs: S.cs,
    lgApps: S.apps,
    lgGoals: S.goals,
    rating: avg ? Math.round(avg * 100) / 100 : 0,
    rank,
    ovr: o,
    honors,
    pro: !L.amateur,
    comps,
    caps: s.nat.caps - (S.capsStart || 0),
    ...(s.loan ? { loan: true } : {}),
  } as CareerRecord;
}

/** 한 해를 넘긴다: 나이·연도, 늦게 피는 재능, 노쇠, 대학 연차·계약 연수, 컨디션·사기 회복. 마지막 재평가를 했으면 true. */
function nextYear(s: GameState, o: number): boolean {
  // T-11-513 이번 시즌에 받은 몸 관리는 해를 넘기기 전에 읽는다.
  const keep = careKeep(s);
  s.age++;
  s.year++;
  const scout = bloomTick(s);
  // T-11-428 커브 2는 조기 성장 30 · 대기만성 31세까지 버틴다(기본과 1년 차이).
  const peakEnd = peakEndAge(s);
  if (s.age > peakEnd) {
    const d = (s.age - peakEnd) * keep;
    addAttr(s, 'pac', -(1 + rnd() * 2) * d * 0.5);
    addAttr(s, 'phy', -(1 + rnd() * 2) * d * 0.4);
    for (const k of ['sho', 'pas', 'dri', 'def'] as const) addAttr(s, k, -rnd() * d * 0.35);
  }
  if (s.leagueId === 'uni') s.uniYears++;
  if (s.contract) s.contract.years--;
  s.peak = Math.max(s.peak, o);
  s.cond = Math.max(s.cond, 85);
  s.morale = Math.round((s.morale + 65) / 2);
  s.injury = Math.min(s.injury, 4);
  s.seasonStart = { ...s.attrs };
  s.seasonStartSub = { ...s.sub };
  return scout;
}

/** 시즌 정산: 순위·트로피·개인상 → 커리어 기록 → 이정표·칭호 → 병역 → 한 해 넘기기(RNG 순서). */
/** T-11-735 시즌 말 인기 스폰서 수입(만 원, 10 단위). 계약이 없으면 0. */
export const sponsorPay = (s: GameState): number =>
  s.contract ? Math.round((s.contract.salary * (fameEff(s) / 100) * BAL.fameSponsor) / 10) * 10 : 0;

export function endSeason(s: GameState): SeasonEndResult {
  natInit(s);
  const L = leagueOf(s.leagueId),
    S = s.season,
    o = ovr(s);
  // T-10-092 최고 OVR을 찍은 시즌 말 능력치를 남긴다 — 아래 노쇠 감소 전 값.
  notePeakProfile(s, o);
  if (!S.comps) seasonSetup(s, S);
  S.finalTable ??= leagueTable(s);
  const avg = S.apps ? S.ratingSum / S.apps : 0;
  const rank = finalRank(s);
  const trophies = [...(S.trophiesMid || [])],
    notes: string[] = [];

  if (rank === 1) trophies.push(`${L.name} 우승`);
  const cwc = clubWorldCup(s, L.tier);
  if (cwc) {
    notes.push(T.cwcNote({ stage: tn(cwc) }));
    if (cwc === '우승') trophies.push('FIFA 클럽 월드컵 우승');
  }
  const exemptBefore = s.mil.exempt;
  const nat = natSeasonEnd(s);
  trophies.push(...nat.trophies);
  // T-11-077 이번 대회로 병역 특례(체육요원 편입)를 받았으면 결산에도 알린다(로그에만 있으면 놓치기 쉽다).
  if (s.mil.exempt && !exemptBefore) notes.push(T.exemptNote({ what: tn(s.mil.exempt) }));
  const tours = nat.tours;

  const { awards, gala } = seasonAwards(s, { rank, avg, trophies, tours });
  trophies.forEach((t) =>
    s.trophies.push({
      year: s.year,
      t,
      ...(NATIONAL_TROPHIES.has(t) ? { club: nationOf(s).ko } : clubRef(s.club)),
    }),
  );
  awards.forEach((t) => s.awards.push({ year: s.year, t }));
  addStat(s, 'fame', trophies.length * 3 + awards.length * 4);
  // T-11-735 인기 스폰서 수입 — 인기가 높을수록 시즌이 끝날 때 연봉에 비례한 수입이 들어온다(RNG 없음).
  const sponsor = sponsorPay(s);
  if (sponsor > 0) {
    addStat(s, 'money', sponsor);
    notes.push(T.sponsorNote({ money: fmtMoney(sponsor) }));
  }

  const rec = seasonRecord(s, o, rank, avg, [...trophies, ...awards]);
  s.career.push(rec);
  rec.ch = detectCareerHighs(s, rec);
  const miles = checkMilestones(s, rec);
  const titles = checkTitles(s).map(titleView);
  log(
    s,
    T.seasonEnd({
      year: s.year,
      league: tn(L.name),
      rank,
      apps: rec.apps,
      goals: rec.goals,
      assists: rec.assists,
    }),
    'big',
  );
  // T-10-110 기록(K리그2 · 우승)을 남긴 뒤 승격을 확정한다 — 이어지는 이적 시장·재계약부터 K1 기준이다.
  const promo = promoteClub(s, rank);
  // T-11-475 라이벌은 따로 노는 난수원만 써서 아래 RNG 순서를 바꾸지 않는다.
  const era = eraSeasonEnd(s, o, awards);
  const mil = milSeasonEnd(s);
  if (mil) notes.push(mil);

  const rescoutEnd = nextYear(s, o);
  return {
    rec,
    trophies,
    awards,
    notes,
    gala,
    tours: tours.filter(
      (t) => t.inSquad || t.matches.length === 0 || t.stage === '우승' || t.stage === '금메달',
    ),
    miles,
    titles,
    promo,
    ...(era ? { era } : {}),
    ...(rescoutEnd ? { rescoutEnd: true as const } : {}),
  };
}

// ───────── 이적 시장 ─────────
// T-10-009: 스카우트·에이전트가 붙여 주는 "갈 수 있는 가장 강한 유럽 클럽". 전력 값이 촘촘해져(리그당 팀 증가)
// 상한에 딱 맞는 클럽이 늘 있으므로 상한을 1 낮춰 예전 평균 간격을 맞춘다(유럽 진출률 기준선 유지). 같은 전력의
// 클럽이 여러 리그에 생겼으므로, 최고 전력 동률 리그 중 하나를 리그 자금력(wealth) 비례로 고른다 —
// CLUBS 순서면 에레디비시가, 상위 리그 우선이면 PL이 늘 이겨 PL 진출률이 26%/52%로 틀어졌다(기준 35%).
function bestEuropeClub(s: GameState, cap: number, taken: Club[]): Club | undefined {
  const cands = CLUBS.filter(
    (c) =>
      leagueOf(c.leagueId).tier >= 4 &&
      leagueOpen(leagueOf(c.leagueId)) &&
      c.str <= cap &&
      !taken.includes(c) &&
      c.id !== s.club.id,
  );
  if (!cands.length) return undefined;
  const top = Math.max(...cands.map((c) => c.str));
  const perLeague = [
    ...new Map(cands.filter((c) => c.str === top).map((c) => [c.leagueId, c] as const)).values(),
  ];
  const w = (c: Club) => leagueOf(c.leagueId).wealth;
  const i = weightedIndex(perLeague, w);
  return perLeague[i >= 0 ? i : perLeague.length - 1];
}
/** 오퍼가 하나도 없을 때 재기 도전으로 내려가는 리그(두 단계 아래). */
const DOWN: Record<string, string> = {
  j1: 'k2',
  mls: 'k1',
  ere: 'k1',
  l1: 'j1',
  bl: 'ere',
  sa: 'l1',
  ll: 'bl',
  pl: 'sa',
  csl: 'k2',
  spl: 'k1',
  bra: 'k1',
  por: 'k1',
};
/** 고교 · 대학 선수에게는 제의가 오지 않는 먼 리그(T-10-016 MLS, T-11-457 사우디 · 중국 · 브라질). */
const FAR_FROM_AMATEUR = new Set(['mls', 'spl', 'csl', 'bra']);
/** T-11-457 사우디 · 중국은 MLS처럼 주로 베테랑에게 제의한다. */
const RICH = new Set(['spl', 'csl']);
/** T-11-737 가장 센 구단의 전력 — 제의 하한 · 가중치 중심의 상한. */
const TOP_STR = Math.max(...CLUBS.map((c) => c.str));
/** 마지막으로 뛴(군 복무가 아닌) 시즌 기록. */
const lastPlayed = (s: GameState) => s.career.filter((r) => !r.mil).pop();
export function makeOffers(s: GameState) {
  const last = lastPlayed(s);
  const o = ovr(s);
  const value =
    o +
    clamp(((last ? last.rating : 6.8) - 6.8) * 4, -4, 5) +
    fameEff(s) * 0.04 -
    (s.age >= 31 ? (s.age - 30) * 1.2 : 0);
  const am = leagueOf(s.leagueId).amateur;
  const eligible = (floor: number) =>
    CLUBS.filter(
      (c) =>
        !clubLeague(c, s).amateur &&
        leagueOpen(clubLeague(c, s)) &&
        c.id !== s.club.id &&
        c.str <= value + 2 &&
        c.str >= floor &&
        (!am ||
          (clubLeague(c, s).tier <= (value >= 66 ? 4 : 3) && !FAR_FROM_AMATEUR.has(c.leagueId))) &&
        (clubLeague(c, s).tier < 4 || leagueOf(s.leagueId).tier >= 4 || c.str <= value - 3),
    );
  // T-11-737 평가값이 최상위 구단보다 훨씬 높아도(OVR 99 + 좋은 평점 + 인기) 제의가 0개가 되지 않게, 하한은 최상위 구단
  // 전력 - 6까지만 올린다. 전엔 평가값 101을 넘으면 후보가 비어 재계약밖에 없었다(라운지 '로마 감옥').
  // T-11-925 그 폭(기본 6)을 밸런스로 넓히면 최상위 선수에게 오는 구단이 빅클럽 몇 곳에 몰리지 않는다(건의 vox_9570).
  let pool = eligible(Math.min(value - 14, TOP_STR - BAL.offerEliteFloor));
  // 고교·대학은 갈 수 있는 리그가 정해져 있어 너무 잘 크면 하한에 걸려 후보가 빈다. 그때는 하한 없이
  // 갈 수 있는 구단 중 센 곳부터 오게 한다(전엔 K3 최약체 입단 테스트로 떨어졌다).
  if (am && !pool.length) pool = eligible(-Infinity);
  // T-10-016 MLS는 팀이 30개라 그대로 두면 오퍼를 쓸어 간다. 실제처럼 주로 30대 베테랑에게 오게 한다.
  const pull = (c: Club) =>
    c.leagueId === 'mls' && s.age < 30
      ? BAL.mlsYoungPull
      : RICH.has(c.leagueId) && s.age < 28
        ? BAL.richYoungPull
        : c.leagueId === 'bra'
          ? BAL.braPull
          : 1;
  const center = Math.min(value - 3, TOP_STR);
  // T-11-925 가중치 폭(기본 20)과 이미 뛴 구단 배수(기본 1)는 밸런스로 연다. 뽑기마다 난수 한 번은 그대로다(하한을 넓혀
  // 후보가 늘면 제의 수 n이 커질 수 있다 — 기본값에선 예전과 같다). 이미 뛴 구단은 임대 시즌을 빼고 센다. clubId가 없는
  // 옛 시즌 기록(T-10-066 전)은 구단 이름으로 맞춘다.
  const playedRecs = s.career.filter((r) => r.pro && !r.mil && !r.loan);
  const played = new Set(playedRecs.map((r) => r.clubId ?? r.club));
  const wt = (c: (typeof CLUBS)[number]) =>
    pull(c) *
    Math.exp(-((c.str - center) ** 2) / BAL.offerSpread) *
    (played.has(c.id) || played.has(c.name) ? BAL.offerPlayedMult : 1);
  const n = Math.min(pool.length, value >= 60 ? ri(1, 3) : ri(0, 2));
  const chosen: (typeof CLUBS)[number][] = [];
  for (let i = 0; i < n; i++) {
    chosen.push(pool.splice(Math.max(0, weightedIndex(pool, wt)), 1)[0]!);
  }
  if (s.flags.scouted) {
    const eu = bestEuropeClub(s, value + 1, chosen);
    if (eu) chosen.push(eu);
    s.flags.scouted = false;
  }
  if (s.flags.agent) {
    const eu = bestEuropeClub(s, value + 2, chosen);
    if (eu) chosen.push(eu);
    s.flags.agent = false;
  }
  let coach: (typeof CLUBS)[number] | null = null;
  if (s.flags.coachOffer) {
    const tier = leagueOf(s.leagueId).tier;
    coach =
      CLUBS.filter(
        (c) =>
          !clubLeague(c, s).amateur &&
          leagueOpen(clubLeague(c, s)) &&
          c.id !== s.club.id &&
          !chosen.includes(c) &&
          Math.abs(clubLeague(c, s).tier - tier) <= 1,
      ).sort((a, b) => Math.abs(a.str - (value + 1)) - Math.abs(b.str - (value + 1)))[0] ?? null;
    s.flags.coachOffer = false;
  }
  const list: OfferOption[] = chosen.map((c) => offerFrom(s, c));
  if (coach) list.push({ ...offerFrom(s, coach), role: T.roleCoach, trust: 3 });
  return list.sort((a, b) => b.str - a.str);
}
/** T-11-045 이 선수의 은퇴 나이(이 나이가 되는 시장에서 은퇴). 옛 저장·프리시즌 선수는 41세. */
export const retireAge = (s: Pick<GameState, 'retireAt'>): number =>
  s.retireAt ?? PRESEASON_RETIRE_AT;
/**
 * T-11-045 베테랑 나이: 이적 제의는 1년 계약만(은퇴 나이를 넘겨 계약이 남지 않는다), 재계약은 지난 시즌 활약으로.
 * 프리시즌 은퇴 나이와 같은 41이지만 다른 값이다 — 프리시즌 선수는 이 나이에 은퇴하므로 시즌 1부터의 선수만 닿는다.
 */
const VETERAN_AGE = 41;
const isVeteran = (s: GameState) => s.age >= VETERAN_AGE;
/**
 * T-11-045 베테랑 재계약: 기존 재계약 능력 기준(전력 차 7 이내)에 더해 지난(비군복무) 시즌 출전·평균 평점(6.8 = 오퍼 평가의 보통 시즌).
 * 시뮬(4,000커리어, 끝까지 뛰는 정책)에서 41세 도달자의 약 20%가 45세까지 뛰고 은퇴 나이가 41~45세에 고르게 퍼진다
 * (docs/analysis/retire-age-45-sim-2026-10-02.md).
 */
export const VETERAN_RENEW = { apps: 10, rating: 6.8 } as const;
function veteranSeasonOk(s: GameState): boolean {
  const last = lastPlayed(s);
  return !!last && last.apps >= VETERAN_RENEW.apps && last.rating >= VETERAN_RENEW.rating;
}

export function offerFrom(s: GameState, c: (typeof CLUBS)[number]): OfferOption {
  const o = ovr(s),
    old = s.age >= 31;
  const d = o - c.str;
  const leagueId = clubLeagueId(c, s);
  return {
    kind: 'offer',
    clubId: c.id,
    name: c.name,
    leagueId,
    str: c.str,
    years: Math.max(
      1,
      Math.min(ri(old ? 1 : 2, old ? 2 : 5), isVeteran(s) ? 1 : 5, retireAge(s) - s.age),
    ),
    salary: Math.round((salaryFor(leagueId, o) * (0.85 + rnd() * 0.35)) / 10) * 10,
    role: d >= 1 ? T.roleStarter : d >= -5 ? T.roleRotation : T.roleBench,
    fee:
      s.contract && s.contract.years > 0
        ? Math.round((marketValue(s) * (0.9 + rnd() * 0.5)) / 100) * 100
        : 0,
  };
}

export function marketValue(s: GameState) {
  return valueFor(leagueOf(s.leagueId).amateur ? 'k2' : s.leagueId, ovr(s), s.age);
}
/** 병역이 시장을 막는 경우(복무 중 · 입영 확정 · 입영 기한)의 시장. 해당 없으면 null. */
function militaryMarket(s: GameState): MarketResult | null {
  if (s.mil.serving)
    return {
      options: [
        {
          kind: 'serve',
          name: T.serveName,
          desc: T.serveDesc({ left: s.mil.left }),
        },
      ],
      note: T.serveNote,
      canRetire: false,
    };
  const enlist = milEnlistMarket(s);
  if (enlist) return enlist;
  if (milDue(s))
    return {
      options: milOptions(s),
      note: T.dueNote({ age: s.age }),
      canRetire: s.age >= 32,
    };
  return null;
}

type Shelf = { options: MarketOption[]; note: string };

/** 기존 재계약 정책. 조기 제안은 RNG 사본으로 기간만 읽어 성장·경기 난수열을 진행시키지 않는다. */
function renewalYears(s: GameState, preview = false): number {
  if (s.age >= 31) return 1;
  return preview ? 2 + Math.floor(createRng(getActiveRng().getState().seed).next() * 3) : ri(2, 4);
}

function renewalSalary(s: GameState, o: number): number {
  return Math.round((salaryFor(s.leagueId, o) * (1 + s.trust * 0.03)) / 10) * 10;
}

/** 38~40세 공백과 41세 이상 매년 성적 심사는 그대로 둔다. */
function earlyRenewalEligible(s: GameState, o: number): boolean {
  return (
    !s.retired &&
    !leagueOf(s.leagueId).amateur &&
    !s.mil.serving &&
    !s.mil.accepted &&
    !s.mil.armyNext &&
    !milDue(s) &&
    s.contract?.years === 1 &&
    s.age < 38 &&
    o >= s.club.str - 7
  );
}

/** 조기 제안은 해당 연도·구단·잔여기간에만 쓸 수 있다(중복·오래된 계약서 방어). */
export function canAcceptRenewal(s: GameState, opt: RenewOption): boolean {
  const e = opt.extension;
  if (!e) return true; // 옛 저장의 만료 재계약 의미를 유지한다.
  return (
    earlyRenewalEligible(s, ovr(s)) &&
    e.clubId === s.club.id &&
    e.year === s.year &&
    Number.isInteger(e.years) &&
    e.years > 0 &&
    opt.years === 1 + e.years &&
    opt.years <= retireAge(s) - s.age
  );
}

/** 고3 졸업: 프로 입단 제의 + 대학 진학. */
function highSchoolShelf(offers: MarketOption[]): Shelf {
  return {
    note: offers.length ? T.hsNoteOffers : T.hsNoteNone,
    options: [
      ...offers,
      {
        kind: 'uni',
        name: T.uniName,
        desc: T.uniDesc,
      },
    ],
  };
}

/** 대학: 제의 + 잔류(4학년 전까지). 졸업반에 제의가 없으면 K3 입단 테스트(OVR 46 이상). */
function universityShelf(s: GameState, offers: MarketOption[], o: number): Shelf {
  let note = T.uniNote({ years: s.uniYears });
  const options = [...offers];
  if (s.uniYears < 4)
    options.push({
      kind: 'stay',
      name: T.uniStayName,
      desc: T.uniStayDesc({ year: s.uniYears + 1 }),
    });
  if (!offers.length && s.uniYears >= 4) {
    if (o >= 46) {
      const c = clubsIn('k3').sort((a, b) => a.str - b.str)[0]!;
      options.push({ ...offerFrom(s, c), role: T.roleTrial, years: 1 });
      note = T.trialNote;
    } else note = T.gradNote;
  }
  return { options, note };
}

/**
 * 프로: 계약 중이면 잔류 + 제의, 만료면 재계약(전력 차 7 이내·38세 미만) + 제의, 아무것도 없으면 하부 리그 재기 도전.
 * T-11-045 41세(밸런스 veteranRenewAge)부터(은퇴 나이가 더 높은 선수만 닿는다)는 지난 시즌에 뛴 만큼 1년 재계약(VETERAN_RENEW).
 */
function proShelf(
  s: GameState,
  offers: MarketOption[],
  o: number,
  leagueId: string,
  promoted: boolean,
): Shelf {
  const options: MarketOption[] = [];
  if (s.contract && s.contract.years > 0) {
    const contract = s.contract;
    options.push({
      kind: 'stay',
      name: T.stayName({ club: tn(s.club.name) }),
      desc: promoted
        ? T.stayDescPromoted({
            league: tn(leagueOf(s.leagueId).name),
            salary: fmtMoney(contract.salary),
            years: contract.years,
          })
        : T.stayDesc({ salary: fmtMoney(contract.salary), years: contract.years }),
    });
    if (earlyRenewalEligible(s, o)) {
      const extra = Math.min(renewalYears(s, true), retireAge(s) - s.age - contract.years);
      if (extra > 0)
        options.push({
          kind: 'renew',
          name: T.extendName({ club: tn(s.club.name) }),
          years: contract.years + extra,
          salary: renewalSalary(s, o),
          desc: T.extendDesc,
          extension: { years: extra, clubId: s.club.id, year: s.year },
        });
    }
    options.push(...offers);
    return {
      options,
      note: T.contractLeftNote({ club: tn(s.club.name), years: contract.years }),
    };
  }
  // 성적으로 재계약하는 나이. 기본(41)은 38~40세 공백을 그대로 두고, 낮추면 그 나이부터 같은 기준을 쓴다.
  const veteran = s.age >= BAL.veteranRenewAge;
  if (o >= s.club.str - 7 && (veteran ? veteranSeasonOk(s) : s.age < 38)) {
    const sal = renewalSalary(s, o);
    options.push({
      kind: 'renew',
      name: T.renewName({ club: tn(s.club.name) }),
      years: Math.min(renewalYears(s), Math.max(1, retireAge(s) - s.age)),
      salary: sal,
      desc: veteran ? T.renewVeteranDesc : '',
    });
  }
  options.push(...offers);
  if (!options.length && s.age < 31) {
    const down = DOWN[leagueId] ?? 'k3';
    const c = clubsIn(down, s).sort((a, b) => Math.abs(a.str - o) - Math.abs(b.str - o))[0];
    if (c && o >= c.str - 10) options.push({ ...offerFrom(s, c), role: T.roleComeback, years: 1 });
  }
  return { options, note: T.faNote };
}

/** 시즌 뒤 이적 시장: 병역 → 이적 제의 → 단계별(고교·대학·프로) 선택지 → 병역 선택지 → 은퇴 가능 여부(RNG 순서). */
export function market(s: GameState): MarketResult {
  natInit(s);
  // T-11-257 임대 중에 입대가 정해지면 원소속 구단으로 먼저 돌아간다(상무가 원소속 구단을 기억하게).
  if (s.loan && (s.mil.accepted || s.mil.armyNext || milDue(s))) endLoan(s, false);
  const L = leagueOf(s.leagueId),
    o = ovr(s);
  const mil = militaryMarket(s);
  if (mil) return mil;
  const offers = makeOffers(s);
  // T-10-110 방금 구단이 승격했다 — 잔류·재계약은 새 리그 조건이고, 선수가 떠나도 구단의 승격은 그대로다.
  const promoted = movedWithClub(s);
  const { options, note: shelfNote } =
    s.leagueId === 'hs'
      ? highSchoolShelf(offers)
      : s.leagueId === 'uni'
        ? universityShelf(s, offers, o)
        : s.loan
          ? loanShelf(s, offers, o)
          : proShelf(s, offers, o, L.id, promoted);
  if (loanEligible(s)) options.push(...loanOffers(s, o));
  const note = promoted
    ? T.promotedNote({ club: tn(s.club.name), league: tn(L.name), note: shelfNote })
    : shelfNote;
  if (!L.amateur) options.push(...milOptions(s));
  const lastUni = s.leagueId === 'uni' && s.uniYears >= 4;
  const canRetire =
    s.age >= MIN_RETIRE_AGE &&
    ((!L.amateur && (s.age >= 30 || L.tier === 0 || !options.length)) || lastUni);
  // Before 25, a lower-league trial keeps an offerless career playable.
  if (!options.length && s.age < MIN_RETIRE_AGE) {
    const c = clubsIn('k3', s).sort((a, b) => a.str - b.str)[0]!;
    options.push({ ...offerFrom(s, c), role: T.roleTrial, years: 1 });
  }
  if (s.age >= retireAge(s)) {
    return {
      options: [],
      note: T.retireAgeNote({ age: s.age }),
      canRetire: true,
    };
  }
  const forced = !options.length && (!L.amateur || lastUni);
  return {
    options: forced ? [] : options,
    note: forced ? T.noTeamNote : isVeteran(s) ? T.veteranNote({ note, age: retireAge(s) }) : note,
    canRetire: canRetire || forced,
  };
}

export function acceptOption(
  s: GameState,
  opt: MarketOption,
  /** 이번 이적 시장의 선택지 전부(플레이 성향 — 제의를 뿌리친 잔류를 센다). */
  options: readonly MarketOption[] = [],
): { text: string; ok?: boolean; reopen?: boolean } | null {
  if (opt.kind === 'renew' && !canAcceptRenewal(s, opt)) return null;
  noteMarket(s, opt, options);
  if (isMilOption(opt)) return acceptMilitary(s, opt);
  const returnedFromLoan =
    !!s.loan && (opt.kind === 'stay' || opt.kind === 'renew') && opt.loanBack;
  if (s.loan) {
    // 임대를 마친 시장: 복귀(잔류·재계약)는 원소속 구단으로, 다른 선택은 원소속 구단을 떠난다.
    if (returnedFromLoan) endLoan(s, loanWentWell(s));
    else s.loan = undefined;
  }
  if (opt.kind === 'offer' && opt.loan === 'out') startLoan(s, opt);
  else if (opt.kind === 'uni') {
    const c = pick(clubsIn('uni'));
    // T-10-034: 마친 학년 수. endSeason이 시즌마다 1씩 올린다 — 1로 시작하면 3시즌 만에 4학년 졸업이 됐다.
    s.leagueId = 'uni';
    s.club = { ...c };
    s.uniYears = 0;
    s.trust = 0;
    log(s, T.enrolled({ club: tn(c.name) }), 'big');
  } else if (opt.kind === 'renew') {
    s.contract = { years: opt.years, salary: opt.salary };
    addStat(s, 'trust', 1);
    log(
      s,
      opt.extension
        ? T.renewExtLog({
            club: tn(s.club.name),
            ext: opt.extension.years,
            total: opt.years,
            salary: fmtMoney(opt.salary),
          })
        : T.renewLog({ club: tn(s.club.name), years: opt.years, salary: fmtMoney(opt.salary) }),
      'big',
    );
  } else if (opt.kind === 'offer') {
    const c = CLUBS.find((x) => x.id === opt.clubId)!;
    const from = s.club.name,
      wasAm = leagueOf(s.leagueId).amateur;
    // T-10-110 승강한 구단이면 이 커리어의 지금 리그로(오퍼를 만들 때와 같다).
    s.leagueId = clubLeagueId(c, s);
    s.club = { ...c };
    s.trust = opt.trust || 0;
    s.contract = { years: opt.years, salary: opt.salary };
    addStat(s, 'fame', Math.max(1, leagueOf(s.leagueId).tier * 1.5));
    log(
      s,
      wasAm
        ? T.signLog({
            club: tn(c.name),
            league: tn(leagueOf(s.leagueId).name),
            years: opt.years,
            salary: fmtMoney(opt.salary),
          })
        : opt.fee
          ? T.transferPaidLog({
              from: tn(from),
              club: tn(c.name),
              league: tn(leagueOf(s.leagueId).name),
              fee: fmtValue(opt.fee),
              years: opt.years,
              salary: fmtMoney(opt.salary),
            })
          : T.transferFreeLog({
              from: tn(from),
              club: tn(c.name),
              league: tn(leagueOf(s.leagueId).name),
              years: opt.years,
              salary: fmtMoney(opt.salary),
            }),
      'big',
    );
  }
  s.season = newSeason(s);
  s.phase = 0;
  if (returnedFromLoan) bookLoanMeeting(s, LOAN_RETURN_ID);
  return null;
}

// ───────── 임대 (T-11-257) ─────────
/** 임대를 마친 시즌이 잘 풀렸는지(출전·평점). 복귀하면 감독 신뢰가 오르고, 임대 구단이 완전 이적을 제안한다. */
export const LOAN_GOOD = { apps: 15, rating: 6.8 } as const;
function loanWentWell(s: GameState): boolean {
  const last = lastPlayed(s);
  return !!last && !!last.loan && last.apps >= LOAN_GOOD.apps && last.rating >= LOAN_GOOD.rating;
}
/** 지난 시즌에 임대를 요청했고 원소속 구단 계약이 남은 프로 선수. 입대 기한이 임대 중에 오지 않을 때만. */
export function loanEligible(s: GameState): boolean {
  return (
    s.flags.loanReq === s.year - 1 &&
    !s.loan &&
    !!s.contract &&
    s.contract.years > 0 &&
    !leagueOf(s.leagueId).amateur &&
    !s.mil.serving &&
    !s.mil.accepted &&
    !s.mil.armyNext &&
    (milDone(s) || s.age < 27)
  );
}
/** 임대 제의: 같은 등급 이하 리그에서 지금 실력으로 뛸 수 있는 구단 1~2곳. 연봉은 원소속 구단 계약 그대로다. */
function loanOffers(s: GameState, o: number): OfferOption[] {
  const tier = leagueOf(s.leagueId).tier;
  const pool = CLUBS.filter(
    (c) =>
      !clubLeague(c, s).amateur &&
      leagueOpen(clubLeague(c, s)) &&
      c.id !== s.club.id &&
      c.leagueId !== 'mls' &&
      !RICH.has(c.leagueId) &&
      clubLeague(c, s).tier <= tier &&
      c.str <= o + 1 &&
      c.str >= o - 8,
  );
  const wt = (c: Club) => Math.exp(-((c.str - (o - 2)) ** 2) / 12);
  const out: OfferOption[] = [];
  for (let i = Math.min(2, pool.length); i > 0; i--) {
    const c = pool.splice(Math.max(0, weightedIndex(pool, wt)), 1)[0]!;
    out.push({
      ...offerFrom(s, c),
      loan: 'out',
      years: 1,
      salary: s.contract!.salary,
      fee: 0,
      role: T.roleLoan,
    });
  }
  return out;
}
/** 임대를 마친 시장: 원소속 구단 복귀(계약이 끝났으면 재계약) · 잘 풀렸으면 임대 구단 완전 이적 · 다른 제의. */
function loanShelf(s: GameState, offers: MarketOption[], o: number): Shelf {
  const parent = s.loan!.club;
  const good = loanWentWell(s);
  const options: MarketOption[] = [];
  if (s.contract && s.contract.years > 0) {
    const p = { salary: fmtMoney(s.contract.salary), years: s.contract.years };
    options.push({
      kind: 'stay',
      loanBack: true,
      name: T.loanBackName({ club: tn(parent.name) }),
      desc: good ? T.loanBackGood(p) : T.stayDesc(p),
    });
  } else if (o >= parent.str - 7 && s.age < 38) {
    options.push({
      kind: 'renew',
      loanBack: true,
      name: T.loanBackRenewName({ club: tn(parent.name) }),
      years: Math.min(renewalYears(s), Math.max(1, retireAge(s) - s.age)),
      salary: renewalSalary(s, o),
      desc: '',
    });
  }
  const host = CLUBS.find((c) => c.id === s.club.id);
  if (good && host) options.push({ ...offerFrom(s, host), loan: 'buy', role: T.roleLoanBuy });
  options.push(...offers.filter((x) => x.kind !== 'offer' || x.clubId !== parent.id));
  return { options, note: T.loanEndNote({ club: tn(parent.name), host: tn(s.club.name) }) };
}
function startLoan(s: GameState, opt: OfferOption) {
  const c = CLUBS.find((x) => x.id === opt.clubId)!;
  const from = s.club.name;
  s.loan = { club: { ...s.club }, leagueId: s.leagueId, year: s.year };
  s.leagueId = clubLeagueId(c, s);
  s.club = { ...c };
  s.trust = 1;
  log(
    s,
    T.loanLog({ from: tn(from), club: tn(c.name), league: tn(leagueOf(s.leagueId).name) }),
    'big',
  );
}
function endLoan(s: GameState, good: boolean) {
  const parent = s.loan!.club;
  s.club = { ...parent };
  // 임대 동안 원소속 구단이 리그를 옮겼을 수도 있다(상무 복귀와 같다).
  s.leagueId = clubLeagueId(parent, s);
  s.trust = good ? 2 : 0;
  s.loan = undefined;
  log(s, T.loanBackLog({ club: tn(parent.name) }), 'big');
}

// ───────── 은퇴 · 명예의 전당 ─────────
type LegendKey = keyof ReturnType<typeof legendTermsOf>;
/** 레전드 점수 항목 이름(지금 언어). */
const legendLabel = (k: LegendKey): string =>
  ({
    goals: T.lgGoals,
    assists: T.lgAssists,
    cs: T.lgCs,
    apps: T.lgApps,
    trophies: T.lgTrophies,
    awards: T.lgAwards,
    caps: T.lgCaps,
    peak: T.lgPeak,
    ballonWin: T.lgBallonWin,
    ballonRank: T.lgBallonRank,
    wc: T.lgWc,
    century: T.lgCentury,
    control: T.lgControl,
  })[k];
export interface LegendBreakdownItem {
  key: string;
  label: string;
  value: number;
}
/** legendScore()를 구성하는 각 항의 값을 그대로 나열한다 — 총합은 legendScore()와 항상 같다
 * (반올림도 legendScore()와 동일하게 마지막에 한 번만 적용). T-10-002 은퇴 리포트용. */
export function legendScoreBreakdown(s: LegendSource): {
  items: LegendBreakdownItem[];
  total: number;
} {
  const terms = legendTermsOf(s);
  const items: LegendBreakdownItem[] = Object.entries(terms)
    .map(([key, value]) => ({ key, label: legendLabel(key as LegendKey), value }))
    .filter((it) => it.value !== 0);
  return { items, total: legendScore(s) };
}
/** Earliest retirement, shared by the engine and both clients. */
export const MIN_RETIRE_AGE = 25;
/** Apply the retirement transition before projecting or persisting its result. */
function applyRetirement(s: GameState): number {
  if (s.age < MIN_RETIRE_AGE) throw new Error('RETIREMENT_AGE_LOCKED');
  s.retired = true;
  retireMilestones(s);
  // T-11-733 은퇴 유산은 칭호 판정 전에 정한다(금 · 레전드 등급 칭호).
  settleLegacy(s);
  const score = legendScore(s);
  checkTitles(s, { score });
  log(s, T.retireLog({ age: s.age }), 'big');
  return score;
}

/** T-11-992 은퇴 상세에 남길 결말 기록. 고를 팀이 없던 시장에서 은퇴했으면 noOffer다. 기록 칸이 없는 옛 커리어는 비운다. */
function finishOf(s: GameState): CareerFinish | undefined {
  if (!s.fin) return undefined;
  const p = s.pending;
  const why =
    s.age >= retireAge(s)
      ? 'age'
      : p?.type === 'market' && p.m && !p.m.options.length
        ? 'noOffer'
        : 'own';
  return { why, ...s.fin, inj: s.fin.inj.slice(-40) };
}

/** Entry projection has no storage effects. An explicit date supports deterministic callers. */
export function buildHofEntry(
  s: GameState,
  score: number,
  isPublic = false,
  date?: string,
): HofEntry {
  const t = s.career.reduce((a, r) => ({ g: a.g + r.goals, a: a.a + r.assists, p: a.p + r.apps }), {
    g: 0,
    a: 0,
    p: 0,
  });
  const entry: HofEntry = {
    nation: nationOf(s).code,
    name: s.name,
    pos: s.pos,
    ...(s.dpos && { dpos: s.dpos }),
    number: s.number,
    peak: s.peak,
    age: s.age,
    apps: t.p,
    goals: t.g,
    assists: t.a,
    trophies: s.trophies.length,
    awards: s.awards.length,
    caps: s.nat.caps,
    ballon: ballonWinsOf(s),
    lastClub: s.club.name,
    lastClubId: s.club.id,
    ...(s.look ? { look: lookCode(s.look) } : {}),
    score,
    title: mainTitle(s)?.id,
    date: date ?? new Date().toISOString().slice(0, 10),
    id: s.cid,
    detail: { ...legendSnapshot(s, fitMiles(s.miles ?? [], s.career)), fin: finishOf(s) },
    profile: s.peakProfile ?? peakProfileOf(s, s.peak - ovr(s)),
    pot: Math.round(truePot(s)),
    potFlow: {
      ...(s.origin && { origin: s.origin }),
      boost: s.flags.potBonus ?? 0,
      // T-11-408 강화로 오른 몫(나머지는 트레이너 · 스토리 이벤트).
      lv: s.boost?.lv ?? 0,
      bal: s.bal?.v ?? 0,
    },
    public: isPublic,
  };
  return entry;
}

/** State transition + entry creation; application adapters decide when to persist the entry. */
export function retirementEntry(s: GameState, isPublic = false, date?: string): HofEntry {
  const score = applyRetirement(s);
  return buildHofEntry(s, score, isPublic, date);
}

/** Compatibility entry point for existing engine/simulator callers. */
export function retire(s: GameState, isPublic = false): HofEntry {
  const entry = retirementEntry(s, isPublic);
  appendLocalHof(entry);
  return entry;
}
export function legendTitle(score: number, dpos: string | null | undefined): string {
  return legendBandName(legendBand(score, dpos).id);
}
