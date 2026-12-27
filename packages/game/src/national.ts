// ───────── 국가대표 · 국제대회 ─────────
// T-10-096 국적별로 돈다. 대한민국(국적 없는 옛 저장 포함)은 아래 AFC_NT·WORLD_NT 표와 BAL 전력 그대로 —
// 시드 RNG 소비 순서까지 예전과 같다. 다른 나라는 자기 연맹 표에서 상대를 뽑고, 대륙컵이 연맹마다 다르다.
import { CONFEDS, NATIONS, cupTrophy, NATIONAL_WINS } from '@offside/contracts/nations';
import { LAST_PHASE, scoreRate } from './data.js';
import { ovr } from './attributes.js';
import { clamp, ri, pick, chance, gauss, poisson, rnd } from './rng.js';
import { leagueOf, addStat, log, fameEff, atkOf, creOf, schedule } from './engine.js';
import { BAL } from './balance.js';
import type { GameState, NatTour } from './types.js';
import { isKorean, KR, nationOf, RIVAL, type Confed } from './nation.js';
import { grantSportsService } from './military.js';
import { gNationalText as L } from './i18n/ko/gNational.js';
// 진행 중에 만드는 문장은 세이브에 남으므로 유저가 바꾼 이름 없이 원래 이름으로(T-11-647).
import { tnBase as tn } from './i18n/names.js';

export const NT_THRESHOLD = 80;
const AFC_NT: [string, number][] = [
  ['일본', 77],
  ['이란', 74],
  ['호주', 73],
  ['사우디아라비아', 69],
  ['우즈베키스탄', 68],
  ['카타르', 68],
  ['이라크', 67],
  ['요르단', 67],
  ['UAE', 66],
  ['오만', 64],
  ['바레인', 63],
  ['중국', 62],
  ['태국', 61],
  ['베트남', 60],
  ['팔레스타인', 60],
  ['쿠웨이트', 58],
  ['키르기스스탄', 58],
];
const WORLD_NT: [string, number][] = [
  ['아르헨티나', 88],
  ['프랑스', 88],
  ['스페인', 88],
  ['잉글랜드', 86],
  ['브라질', 86],
  ['포르투갈', 85],
  ['네덜란드', 84],
  ['독일', 84],
  ['벨기에', 82],
  ['이탈리아', 82],
  ['크로아티아', 81],
  ['모로코', 81],
  ['우루과이', 80],
  ['콜롬비아', 80],
  ['덴마크', 80],
  ['스위스', 79],
  ['멕시코', 78],
  ['미국', 78],
  ['세네갈', 78],
  ['오스트리아', 78],
  ['노르웨이', 78],
  ['에콰도르', 77],
  ['튀르키예', 77],
  ['파라과이', 76],
  ['캐나다', 75],
  ['코트디부아르', 74],
  ['가나', 72],
  ['튀니지', 72],
  ['카메룬', 72],
  ['코스타리카', 70],
];
/**
 * 나라 전력 차를 얼마나 반영할지. 1이면 그대로, 0이면 모든 나라가 대한민국과 같은 전력이다. 발탁 문턱은 모든
 * 나라가 같고(사용자 결정), 전력은 A매치 상대·대회 성적에만 들어간다 — 강팀을 골라 트로피를 쓸어 담지
 * 않도록 절반만 반영한다(T-10-096 시뮬).
 */
export const NAT_STR_K = 0.5;

type NT = [string, number];
/** 한 선수의 대표팀 — 이름·전력(A·U-23)·연맹과 상대 표. */
interface NatSide {
  name: string;
  str: number;
  u23: number;
  conf: Confed;
  /** 연맹 상대 표(강한 순). 예선·대륙컵·친선전. */
  pool: NT[];
  /** 아시아 표(월드컵 조 편성 3포트·올림픽 조 편성에 섞이는 아시아 팀). */
  afc: NT[];
  /** 세계 강호 표(친선전·월드컵·올림픽). */
  world: NT[];
}
const byStr = (a: NT, b: NT) => b[1] - a[1];
const AFC_WITH_KR: NT[] = [...AFC_NT, [KR.ko, KR.str] as NT].sort(byStr);
/** 코파 아메리카는 북중미 팀을 초청한다 — 남미 표가 10팀뿐이라 북중미 상위 팀으로 채운다. */
const COPA_GUESTS = 8;
const sideCache = new Map<string, Omit<NatSide, 'str' | 'u23'>>();
export function natSide(s: GameState): NatSide {
  if (isKorean(s))
    return {
      name: KR.ko,
      str: BAL.koreaStr,
      u23: BAL.koreaU23,
      conf: 'AFC',
      pool: AFC_NT,
      afc: AFC_NT,
      world: WORLD_NT,
    };
  const n = nationOf(s);
  let base = sideCache.get(n.code);
  if (!base) {
    const others = (c: Confed) =>
      NATIONS.filter((x) => x.conf === c && x.code !== n.code)
        .map((x): NT => [x.ko, x.str])
        .sort(byStr);
    const afc = AFC_WITH_KR.filter(([k]) => k !== n.ko);
    const pool =
      n.conf === 'AFC'
        ? afc
        : n.conf === 'CONMEBOL'
          ? [...others('CONMEBOL'), ...others('CONCACAF').slice(0, COPA_GUESTS)].sort(byStr)
          : others(n.conf).slice(0, 17);
    base = {
      name: n.ko,
      conf: n.conf,
      pool,
      afc,
      world: WORLD_NT.filter(([k]) => k !== n.ko),
    };
    sideCache.set(n.code, base);
  }
  const d = (n.str - KR.str) * NAT_STR_K;
  return { ...base, str: BAL.koreaStr + d, u23: BAL.koreaU23 + d };
}
/** 월드컵·올림픽 본선 진출 확률. 대한민국은 BAL 값, 다른 나라는 전력에 따라. */
function qualP(s: GameState, what: 'wc' | 'olympic'): number {
  const base = what === 'wc' ? BAL.wcQual : BAL.olympicQual;
  if (isKorean(s)) return base;
  return clamp(base + (nationOf(s).str - KR.str) * (what === 'wc' ? 0.03 : 0.02), 0.1, 0.98);
}

export const HOSTS = {
  wc: {
    2026: '미국·캐나다·멕시코',
    2030: '스페인·포르투갈·모로코',
    2034: '사우디아라비아',
  } as Record<number, string>,
  asian: { 2027: '사우디아라비아' } as Record<number, string>,
  ag: { 2026: '일본 아이치·나고야', 2030: '카타르 도하', 2034: '사우디아라비아 리야드' } as Record<
    number,
    string
  >,
  olympic: { 2028: '미국 LA', 2032: '호주 브리즈번' } as Record<number, string>,
  euro: { 2028: '영국·아일랜드', 2032: '이탈리아·튀르키예' } as Record<number, string>,
  afcon: { 2027: '케냐·탄자니아·우간다' } as Record<number, string>,
};

/** 연맹별 대륙컵 — 4년에 한 번씩, 어느 나라든 같은 횟수다. */
const CONT_CUP: Record<
  Confed,
  { key: string; label: (y: number) => string; year: (y: number) => boolean }
> = {
  AFC: {
    key: 'asian',
    label: (y) => `${y} AFC 아시안컵${HOSTS.asian[y] ? ` (${HOSTS.asian[y]})` : ''}`,
    year: (y) => y % 4 === 3,
  },
  UEFA: {
    key: 'euro',
    label: (y) => `UEFA 유로 ${y}${HOSTS.euro[y] ? ` (${HOSTS.euro[y]})` : ''}`,
    year: (y) => y % 4 === 0,
  },
  CONMEBOL: {
    key: 'copa',
    label: (y) => `${y} 코파 아메리카`,
    year: (y) => y % 4 === 0,
  },
  CAF: {
    key: 'afcon',
    label: (y) => `${y} 아프리카 네이션스컵${HOSTS.afcon[y] ? ` (${HOSTS.afcon[y]})` : ''}`,
    year: (y) => y % 4 === 3,
  },
  CONCACAF: {
    key: 'gold',
    label: (y) => `${y} CONCACAF 골드컵`,
    year: (y) => y % 4 === 3,
  },
  OFC: {
    key: 'ofc',
    label: (y) => `${y} OFC 네이션스컵`,
    year: (y) => y % 4 === 0,
  },
};
/** T-11-543 올해 내 연맹의 대륙컵이 열리면 그 연맹(이벤트 문구가 대회 이름을 고른다), 아니면 null. */
export function contCupConf(s: GameState): Confed | null {
  const conf = natSide(s).conf;
  return CONT_CUP[conf].year(s.year) ? conf : null;
}
/** T-11-543 와일드카드(나이 제한을 넘은 선수) 제안에 답한 결과 플래그. true면 명단에 든다, false면 가지 않는다. */
export const oaFlag = (key: string, year: number) => `oa${key}${year}`;
/** 대표팀 트로피 이름들(대륙컵·월드컵·올림픽·아시안게임) — 기록의 club을 대표팀으로 적는 데 쓴다. */
export const NATIONAL_TROPHIES = new Set([...NATIONAL_WINS, '올림픽 은메달', '올림픽 동메달']);
/** 단계(phase)별 A매치 기간의 달 — 이름은 만들 때 지금 언어로 붙인다. */
const WINDOW_MONTHS: number[][] = [[], [9, 10], [11, 3]];

export function natInit(s: GameState) {
  s.nat = Object.assign(
    {
      caps: 0,
      goals: 0,
      assists: 0,
      tours: [],
      qual: { 2026: true },
      captain: false,
      debutYear: null,
    },
    s.nat || {},
  );
  s.mil = s.mil || {
    exempt: null,
    served: false,
    serving: false,
    left: 0,
    type: null,
    prevClub: null,
  };
}
const isQualYear = (y: number) => y % 4 === 0 || y % 4 === 1;
export const nextWC = (y: number) => y + ((2 - (y % 4) + 4) % 4 || 4);
const u23 = (t: [string, number]): [string, number] => [`${t[0]} U-23`, t[1] - 6];

/** 월드컵 명단 탈락 이벤트(moment-events.ts)에서 소집 거부를 선언했다 — flags.natQuit 해까지 A대표팀에 가지 않는다. */
export const natRefusing = (s: GameState): boolean =>
  typeof s.flags.natQuit === 'number' && s.year <= s.flags.natQuit;

export function callupScore(s: GameState): number {
  const S = s.season,
    form = S.apps ? S.ratingSum / S.apps : 6.6;
  return (
    ovr(s) +
    (form - 6.8) * 4 +
    leagueOf(s.leagueId).tier * 0.6 +
    fameEff(s) * 0.02 -
    (s.age >= 33 ? (s.age - 32) * 2 : 0)
  );
}

export interface IntlResult {
  /** 내 대표팀 이름(T-10-096). */
  team: string;
  comp: string;
  stage: string;
  opp: string;
  kg: number;
  og: number;
  res: string;
  pso: string | null;
  mins: number;
  g: number;
  a: number;
  rating: number | null;
}
/** 시즌 결산의 대회 결과 — 저장 기록(NatTour)에 대회 종류(wc·ag·asian·olympic)·경기·명단 제외 사유를 더한 것. */
export interface NatTourResult extends NatTour {
  key?: string;
  matches: IntlResult[];
  why?: string;
}
function simIntl(
  s: GameState,
  opp: [string, number],
  role: 'starter' | 'sub' | 'none',
  comp: string,
  stage = '',
  youth = false,
  teamBonus = 0,
): IntlResult {
  const side = natSide(s);
  const P = scoreRate(s),
    o = ovr(s),
    teamStr = (youth ? side.u23 : side.str) + teamBonus;
  let mins = 0;
  if (role === 'starter') mins = chance(0.82) ? 90 : ri(60, 85);
  else if (role === 'sub') mins = chance(0.6) ? ri(10, 35) : 0;
  const diff = teamStr + (mins ? (o - teamStr) * 0.12 * (mins / 90) : 0) - opp[1];
  const kg = poisson(clamp(1.3 + diff * 0.04, 0.25, 3.2)),
    og = poisson(clamp(1.1 - diff * 0.04, 0.2, 3.2));
  let g = 0,
    a = 0;
  if (mins) {
    g = Math.min(kg, poisson(P.goal * Math.exp((atkOf(s) - opp[1]) / 20) * (mins / 90)));
    a = Math.min(kg - g, poisson(P.assist * Math.exp((creOf(s) - opp[1]) / 20) * (mins / 90)));
  }
  let res = kg > og ? 'W' : kg < og ? 'L' : 'D';
  let pso: string | null = null;
  if (res === 'D' && stage) {
    const win = chance(0.5 + (s.pos === 'GK' && mins ? (s.attrs.def - 70) * 0.012 : 0));
    const w = ri(3, 5),
      l = w - ri(1, 2);
    pso = win ? `${w}-${l}` : `${l}-${w}`;
    res = win ? 'PW' : 'PL';
  }
  const win = res === 'W' || res === 'PW';
  const rating = mins
    ? clamp(
        Math.round(
          (6.3 +
            g * 0.9 +
            a * 0.5 +
            (o - teamStr) * 0.03 +
            (win ? 0.25 : res === 'D' ? 0 : -0.25) +
            gauss() * 0.3) *
            10,
        ) / 10,
        4.5,
        10,
      )
    : null;
  // 아시안게임·올림픽(U-23)은 A매치가 아니다 — 대회 기록(tours)에만 남기고 A매치 출전·골·도움에는 넣지 않는다.
  if (mins && !youth) {
    s.nat.caps++;
    s.nat.goals += g;
    s.nat.assists += a;
  }
  const rival = RIVAL[nationOf(s).code];
  if (rival && opp[0].startsWith(rival.opp) && win && mins) {
    addStat(s, 'fame', 3);
    log(s, L.rivalWin({ label: L.rivalLabel({ ko: rival.label }), g }), 'good');
  }
  return { team: side.name, comp, stage, opp: opp[0], kg, og, res, pso, mins, g, a, rating };
}
/** 대표팀·상대 이름을 지금 언어로 — 'X U-23'은 나라 이름만 옮긴다. */
function teamName(name: string): string {
  const t = tn(name);
  return t === name && name.endsWith(' U-23') ? `${tn(name.slice(0, -5))} U-23` : t;
}
export function scoreLine(m: IntlResult): string {
  return L.score({ team: teamName(m.team), kg: m.kg, og: m.og, opp: teamName(m.opp), pso: m.pso });
}

// T-11-258 대표팀 은퇴를 물을 수 있는 나이·A매치 수. 이벤트 문구(life-events.ts)는 게임 청크에 두고 판정만 여기 둔다
// — national.ts는 첫 화면 엔진 청크에 실린다.
export const NT_RETIRE_AGE = 31;
export const NT_RETIRE_CAPS = 10;
/** 대표팀 은퇴를 물을 수 있는지(아직 은퇴 안 함 · 나이 · A매치 수 · 올해 아직 안 물음). */
export function ntRetireAsk(s: GameState): boolean {
  return (
    !s.nat.retired &&
    s.age >= NT_RETIRE_AGE &&
    s.nat.caps >= NT_RETIRE_CAPS &&
    !s.flags['ntAsk' + s.year]
  );
}

export function natWindow(s: GameState) {
  natInit(s);
  if (leagueOf(s.leagueId).amateur || s.phase < 1 || s.phase > LAST_PHASE || s.nat.retired)
    return null;
  const months = WINDOW_MONTHS[s.phase] ?? [];
  const out = months.map((m) => natOne(s, L.windowName({ m }))).filter((x) => x !== null);
  return out.length ? out : null;
}
function natOne(s: GameState, name: string) {
  if (natRefusing(s)) return null;
  const sc = callupScore(s),
    thr = NT_THRESHOLD + gauss() * 1.2;
  if (s.injury > 0 || sc < thr)
    return s.nat.caps && sc >= thr - 4 ? { name, called: false as const } : null;
  const qual = isQualYear(s.year);
  const side = natSide(s);
  const comp = qual
    ? L.wcQual({ year: nextWC(s.year), region: CONFEDS[side.conf].region, conf: side.conf })
    : L.friendly;
  const role: 'starter' | 'sub' =
    sc >= 85 || s.nat.captain ? 'starter' : chance(0.45) ? 'starter' : 'sub';
  const pool = qual ? side.pool.slice(0, 14) : chance(0.55) ? side.world : side.pool.slice(0, 8);
  const o1 = pick(pool);
  let o2: [string, number];
  do o2 = pick(pool);
  while (o2 === o1);
  if (!s.nat.debutYear) {
    s.nat.debutYear = s.year;
    addStat(s, 'fame', 5);
    log(s, L.debut({ name }), 'big');
  }
  const games = [o1, o2].map((o) => simIntl(s, o, role, comp));
  addStat(s, 'cond', -6);
  games.forEach((m) =>
    log(s, L.matchLog({ comp, score: scoreLine(m), mins: m.mins, g: m.g, a: m.a })),
  );
  // T-11-258 베테랑은 소집을 마친 그 구간에 대표팀 은퇴를 한 시즌 한 번 고를 수 있다(체인이라 RNG를 쓰지 않는다).
  if (ntRetireAsk(s)) {
    s.flags['ntAsk' + s.year] = 1;
    schedule(s, 'nt-retire', 0, 2);
  }
  return { name, comp, called: true as const, role, games };
}

interface TournamentDef {
  label: (y: number) => string;
  youth: boolean;
  group: () => [string, number][];
  adv: (pts: number) => boolean;
  rounds: [string, [string, number][]][];
  trophy: string;
  bronze?: [string, number][];
}
function pickDistinct<T>(pool: T[], n: number): T[] {
  const p = pool.slice(),
    out: T[] = [];
  while (out.length < n && p.length) out.push(p.splice(Math.floor(rnd() * p.length), 1)[0]!);
  return out;
}
/** 대회 정의 — 대표팀(side)의 상대 표로 만든다. 대한민국은 예전 표 그대로다. */
const tourCache = new Map<string, Record<string, TournamentDef>>();
function tournaments(side: NatSide): Record<string, TournamentDef> {
  let defs = tourCache.get(side.name);
  if (!defs) tourCache.set(side.name, (defs = buildTournaments(side)));
  return defs;
}
function buildTournaments(side: NatSide): Record<string, TournamentDef> {
  const { pool, afc, world } = side;
  const cont = CONT_CUP[side.conf];
  return {
    wc: {
      label: (y) => `${y} FIFA 월드컵 (${HOSTS.wc[y] ?? '개최지 미정'})`,
      youth: false,
      group: () => [
        pick(world.slice(0, 10)),
        pick(world.slice(10, 22)),
        pick(world.slice(22).concat(afc.slice(3, 8))),
      ],
      adv: (pts) => pts >= 6 || (pts >= 4 && chance(0.9)) || (pts === 3 && chance(0.45)),
      rounds: [
        ['32강', world.slice(8, 30)],
        ['16강', world.slice(4, 22)],
        ['8강', world.slice(0, 14)],
        ['4강', world.slice(0, 9)],
        ['결승', world.slice(0, 6)],
      ],
      trophy: 'FIFA 월드컵 우승',
    },
    [cont.key]: {
      label: cont.label,
      youth: false,
      group: () => pickDistinct(pool.slice(4), 3),
      adv: (pts) => pts >= 4 || (pts === 3 && chance(0.6)),
      rounds: [
        ['16강', pool.slice(3, 12)],
        ['8강', pool.slice(1, 9)],
        ['4강', pool.slice(0, 6)],
        ['결승', pool.slice(0, 3)],
      ],
      trophy: cupTrophy(side.conf),
    },
    ag: {
      label: (y) => `${y} 아시안게임 (${HOSTS.ag[y] ?? '개최지 미정'})`,
      youth: true,
      group: () => pickDistinct(afc.slice(8), 3).map(u23),
      adv: (pts) => pts >= 4 || (pts === 3 && chance(0.6)),
      rounds: [
        ['16강', afc.slice(4, 14).map(u23)],
        ['8강', afc.slice(2, 10).map(u23)],
        ['4강', afc.slice(0, 6).map(u23)],
        ['결승', afc.slice(0, 3).map(u23)],
      ],
      trophy: '아시안게임 금메달',
    },
    olympic: {
      label: (y) => `${y} 올림픽 남자축구 (${HOSTS.olympic[y] ?? '개최지 미정'})`,
      youth: true,
      group: () =>
        [
          pick(world.slice(0, 10)),
          pick(world.slice(10, 24)),
          pick(afc.slice(0, 6).concat(world.slice(24))),
        ].map(u23),
      adv: (pts) => pts >= 6 || (pts >= 4 && chance(0.7)) || (pts === 3 && chance(0.2)),
      rounds: [
        ['8강', world.slice(0, 20).map(u23)],
        ['4강', world.slice(0, 10).map(u23)],
        ['결승', world.slice(0, 6).map(u23)],
      ],
      bronze: world.slice(0, 14).map(u23),
      trophy: '올림픽 금메달',
    },
  };
}

/** 23세 이하 대회(아시안게임 · 올림픽)에 뽑히는 선발 점수. */
export const YOUTH_CALLUP = 68;
/** 차출 협상이 필요한 대회: 협상 결과 플래그 접두어와, 협상 이벤트 없이 해외 구단이 허락할 확률. */
export const RELEASE: Record<string, { flag: string; p: () => number }> = {
  ag: { flag: 'agRel', p: () => BAL.agRelease },
  olympic: { flag: 'olyRel', p: () => BAL.olyRelease },
};

function squadRole(
  s: GameState,
  T: TournamentDef,
  key: string,
): { role: 'starter' | 'sub' | 'none'; why: string } {
  const sc = callupScore(s);
  if (leagueOf(s.leagueId).amateur && !T.youth) return { role: 'none', why: '' };
  if (s.nat.retired) return { role: 'none', why: L.whyRetired };
  if (s.injury > 0) return { role: 'none', why: L.whyInjury };
  if (T.youth) {
    const young = s.age <= 23;
    // T-11-543 와일드카드 제안(bigstage-events.ts oa-wildcard)에 답했으면 그대로 따른다 — 구단 허락까지 받은 뒤라 차출 협상도 없다.
    const oa = young ? undefined : s.flags[oaFlag(key, s.year)];
    if (oa === false) return { role: 'none', why: '' };
    if (oa === true) return { role: 'starter', why: L.whyWildcard };
    const need = young ? YOUTH_CALLUP : 84;
    if (sc < need + gauss() * 1.5) return { role: 'none', why: young ? L.whyCut : '' };
    // 아시안게임·올림픽 남자축구는 의무 차출 대회가 아니라 해외 구단은 거절할 수 있다(T-10-016 올림픽 추가).
    // 올림픽은 7~8월이라 유럽 프리시즌과 겹쳐 시즌 중인 아시안게임(9월)보다 조금 더 잘 보내 준다.
    const release = RELEASE[key];
    if (release) {
      const rel = s.flags[release.flag + s.year] as boolean | undefined;
      const ok = rel !== undefined ? rel : leagueOf(s.leagueId).tier <= 2 || chance(release.p());
      if (!ok) return { role: 'none', why: L.whyRefused };
    }
    return {
      role: sc >= need + 6 || !young ? 'starter' : chance(0.5) ? 'starter' : 'sub',
      why: young ? '' : L.whyWildcard,
    };
  }
  if (natRefusing(s)) return { role: 'none', why: L.whyQuit };
  if (sc < NT_THRESHOLD - 1 + gauss() * 1.2)
    return { role: 'none', why: s.nat.caps ? L.whyCut : '' };
  return { role: sc >= 85 || s.nat.captain ? 'starter' : chance(0.5) ? 'starter' : 'sub', why: '' };
}

/** 대회 성적별 명성(명단에 든 경우). 표에 없는 단계는 2. */
const TOUR_FAME: Record<string, number> = {
  '조별리그 탈락': 1,
  '32강': 3,
  '16강': 4,
  '8강': 7,
  '4강': 10,
  동메달: 10,
  '4위': 8,
  준우승: 12,
  은메달: 12,
  우승: 18,
  금메달: 18,
};
const won = (m: IntlResult) => m.res === 'W' || m.res === 'PW';

/** 조별리그 → 토너먼트를 치르고 최종 단계를 돌려준다. 올림픽 4강 탈락은 동메달 결정전을 치른다. */
function playBracket(
  T: TournamentDef,
  key: string,
  play: (opp: [string, number], stage: string) => IntlResult,
): string {
  // T-11-476 한 대회에서 이미 만난 나라는 토너먼트 상대로 다시 뽑지 않는다(난수 소비는 그대로 한 번).
  const met = new Set<string>();
  const next = (pool: [string, number][]) => {
    const left = pool.filter((o) => !met.has(o[0]));
    const opp = pick(left.length ? left : pool);
    met.add(opp[0]);
    return opp;
  };
  let pts = 0;
  for (const opp of T.group()) {
    met.add(opp[0]);
    const m = play(opp, '');
    pts += m.res === 'W' ? 3 : m.res === 'D' ? 1 : 0;
  }
  if (!T.adv(pts)) return '조별리그 탈락';
  let stage = '조별리그 탈락';
  for (const [name, pool] of T.rounds) {
    stage = name;
    const m = play(next(pool), name);
    if (name === '결승') return won(m) ? '우승' : '준우승';
    if (!won(m)) {
      if (key === 'olympic' && name === '4강')
        return won(play(next(T.bronze!), '동메달 결정전')) ? '동메달' : '4위';
      return stage;
    }
  }
  return stage;
}

function runTournament(s: GameState, key: string) {
  const T = tournaments(natSide(s))[key]!,
    y = s.year;
  const { role, why } = squadRole(s, T, key);
  const matches: IntlResult[] = [];
  const play = (opp: [string, number], stage: string) => {
    const m = simIntl(
      s,
      opp,
      role,
      T.label(y),
      stage,
      T.youth,
      key === 'ag' && isKorean(s) ? BAL.agKoreaBonus : 0,
    );
    matches.push(m);
    return m;
  };
  let stage = playBracket(T, key, play);
  if (key === 'olympic')
    stage = stage === '우승' ? '금메달' : stage === '준우승' ? '은메달' : stage;
  const inSquad = role !== 'none';
  const mine = matches.filter((m) => m.mins);
  const rec: NatTourResult = {
    year: y,
    key,
    name: T.label(y),
    stage,
    inSquad,
    why,
    apps: mine.length,
    goals: mine.reduce((t, m) => t + m.g, 0),
    matches,
  };
  s.nat.tours.push({ year: y, name: rec.name, stage, inSquad, apps: rec.apps, goals: rec.goals });
  const trophy =
    inSquad && (stage === '우승' || stage === '금메달')
      ? T.trophy
      : inSquad && key === 'olympic' && ['은메달', '동메달'].includes(stage)
        ? `올림픽 ${stage}`
        : null;
  if (inSquad) addStat(s, 'fame', TOUR_FAME[stage] ?? 2);
  grantSportsService(s, key, stage, inSquad);
  return { rec, trophy };
}

export function natSeasonEnd(s: GameState) {
  natInit(s);
  const y = s.year,
    out: NatTourResult[] = [],
    trophies: string[] = [];
  const side = natSide(s),
    cont = CONT_CUP[side.conf],
    region = CONFEDS[side.conf].region;
  const keys: string[] = [];
  if (y % 4 === 2 && s.nat.qual[y] !== false) keys.push('wc');
  // 아시안게임은 아시아 연맹 나라만. 대륙컵은 연맹마다 해가 다르다(아시안컵은 예전처럼 y % 4 === 3).
  if (y % 4 === 2 && side.conf === 'AFC') keys.push('ag');
  if (cont.year(y)) keys.push(cont.key);
  if (y % 4 === 0 && s.nat.qual[y] !== false) keys.push('olympic');
  if (y % 4 === 2 && s.nat.qual[y] === false)
    out.push({
      year: y,
      name: `${y} FIFA 월드컵`,
      stage: '본선 진출 실패',
      inSquad: false,
      apps: 0,
      goals: 0,
      matches: [],
    });
  if (y % 4 === 0 && s.nat.qual[y] === false)
    out.push({
      year: y,
      name: `${y} 올림픽 남자축구`,
      stage: '본선 진출 실패',
      inSquad: false,
      apps: 0,
      goals: 0,
      matches: [],
    });
  for (const k of keys) {
    const { rec, trophy } = runTournament(s, k);
    out.push(rec);
    if (trophy) trophies.push(trophy);
  }
  if (y % 4 === 1) {
    const ok = chance(qualP(s, 'wc'));
    s.nat.qual[y + 1] = ok;
    out.push({
      year: y,
      name: `${y + 1} 월드컵 ${region} 예선`,
      stage: ok ? '본선 진출 확정' : '본선 진출 실패',
      inSquad: false,
      apps: 0,
      goals: 0,
      matches: [],
    });
  }
  if (y % 4 === 3) {
    // 올림픽 아시아 예선(AFC U-23 아시안컵) — 한국은 1988~2020 10회 연속 진출, 2024 파리 예선 탈락.
    const ok = chance(qualP(s, 'olympic'));
    s.nat.qual[y + 1] = ok;
    out.push({
      year: y,
      name:
        side.conf === 'AFC'
          ? `${y + 1} 올림픽 아시아 예선 (AFC U-23 아시안컵)`
          : `${y + 1} 올림픽 ${region} 예선`,
      stage: ok ? '본선 진출 확정' : '본선 진출 실패',
      inSquad: false,
      apps: 0,
      goals: 0,
      matches: [],
    });
  }
  if (
    !s.nat.captain &&
    !s.nat.retired &&
    !natRefusing(s) &&
    s.nat.caps >= 40 &&
    ovr(s) >= 78 &&
    chance(0.35)
  ) {
    s.nat.captain = true;
    log(s, L.captain, 'big');
    addStat(s, 'fame', 6);
  }
  return { tours: out, trophies };
}

/** Tournament calendar, with qualification kept separate from squad selection. */
export function nationalCalendar(s: GameState) {
  const side = natSide(s),
    cont = CONT_CUP[side.conf];
  const defs = tournaments(side);
  const rows: {
    year: number;
    key: string;
    name: string;
    age: number;
    youth: boolean;
    qualified: boolean | undefined;
  }[] = [];
  for (let year = s.year; year < s.year + 4; year++) {
    const keys: string[] = [];
    if (year % 4 === 2) keys.push('wc');
    if (year % 4 === 2 && side.conf === 'AFC') keys.push('ag');
    if (cont.year(year)) keys.push(cont.key);
    if (year % 4 === 0) keys.push('olympic');
    for (const key of keys)
      rows.push({
        year,
        key,
        name: defs[key]!.label(year),
        age: s.age + year - s.year,
        youth: defs[key]!.youth,
        qualified: key === 'wc' || key === 'olympic' ? s.nat.qual[year] : undefined,
      });
  }
  return rows;
}
