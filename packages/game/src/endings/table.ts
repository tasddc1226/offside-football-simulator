// ───────── 선수 엔딩 표 ─────────
// 엔딩 하나 = 한 줄이다: id, 분류, 층, 흔한 정도, 조건 겸 문장에 넣을 값. 문구는 i18n/{ko,en,ja,zh}/gEndings.ts의 같은 id에 있다.
//
// 새 엔딩을 넣는 법
//  1. 네 언어의 gEndings.ts에 `id`(이름)와 `id_l`(문장)을 쓴다.
//  2. 아래에 row(...) 한 줄을 더한다. 조건에 안 맞으면 거짓을, 맞으면 문장에 넣을 값을 돌려준다.
//  3. 시뮬레이션으로 겹치기 전 비율(%)을 재서 `common`에 적는다. 작을수록 자주 뽑힌다(index.ts).
// id는 도감 · 저장값이 될 수 있으므로 한 번 배포하면 바꾸거나 다른 뜻으로 다시 쓰지 않는다.
import { DERBY_PAIRS } from '../derby.js';
import { clubIdOf } from '@offside/contracts/club-names';
import { getLocale } from '@offside/contracts/i18n';
import type { GEndingsMsgs } from '../i18n/ko/gEndings.js';
import { gAuctionText } from '../i18n/ko/gAuction.js';
import { tn } from '../i18n/names.js';
import { sameClub } from '../data.js';
import {
  ACLE_WIN,
  AMERICAS_WIN,
  AWARD,
  SECOND_CONT_WIN,
  TOP_CONT_WIN,
  UCL_WIN,
  type EndingFacts,
  type ProSeason,
  type Win,
} from './facts.js';

type Texts = GEndingsMsgs;
export type EndingId = Exclude<keyof Texts, `${string}_l`>;
type LineArg<K extends EndingId> = Texts[`${K}_l`] extends (p: infer P) => string ? P : never;

/** 분류(목록 · 도감에서 묶는 이름). */
export type EndingCat =
  | 'club'
  | 'start'
  | 'world'
  | 'trophy'
  | 'nation'
  | 'gk'
  | 'df'
  | 'mf'
  | 'fw'
  | 'award'
  | 'time'
  | 'young'
  | 'military'
  | 'story'
  | 'choice';
/**
 * 1 = 한 커리어에 한 번 있기도 어려운 일. 맞으면 언제나 먼저다.
 * 2 = 선수의 삶을 한마디로 말하는 모양. 3 = 어느 한 해나 숫자 하나. 2와 3은 함께 겨루고 2가 더 잘 뽑힌다.
 */
export type EndingLayer = 1 | 2 | 3;

export interface EndingDef {
  id: EndingId;
  cat: EndingCat;
  layer: EndingLayer;
  /** 겹치기 전, 이 조건에 맞는 커리어의 비율(%, 자동 플레이로 잰 값을 반올림). 비율이 아니라 뽑히는 정도를 정하는 숫자다. */
  common: number;
  /** 맞으면 문장에 넣을 값, 아니면 null. */
  match: (f: EndingFacts) => object | null;
}

const rows: EndingDef[] = [];
function row<K extends EndingId>(
  id: K,
  cat: EndingCat,
  layer: EndingLayer,
  common: number,
  match: (f: EndingFacts) => LineArg<K> | false | null | undefined,
): void {
  rows.push({ id, cat, layer, common, match: (f) => (match(f) || null) as object | null });
}

const max = <T>(xs: readonly T[], f: (x: T) => number): T | undefined =>
  xs.reduce<T | undefined>((m, x) => (m === undefined || f(x) > f(m) ? x : m), undefined);
/** 겹치지 않게 이은 목록. 문장에만 쓰이고 고르는 규칙에는 들어가지 않는다. */
const names = (xs: readonly string[]) => {
  const u = [...new Set(xs)];
  const lang = getLocale();
  if (lang === 'ja' || lang === 'zh') return u.join('、');
  if (lang === 'ko' || u.length < 2) return u.join(', ');
  return `${u.slice(0, -1).join(', ')} and ${u.at(-1)}`;
};
const pt = (r: number) => r.toFixed(1);
/** 이웃한 두 시즌. */
const pairs = (xs: readonly ProSeason[]) => xs.slice(1).map((b, i) => [xs[i]!, b] as const);
/** 리그에서 가장 오래 뛴 구단. */
const mainIn = (rs: readonly ProSeason[]) => {
  const n = new Map<string, number>();
  for (const r of rs) n.set(r.C, (n.get(r.C) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]![0];
};
const total = (rs: readonly ProSeason[], k: 'apps' | 'goals' | 'assists' | 'cs') =>
  rs.reduce((n, r) => n + r[k], 0);
/** 조건에 맞는 시즌이 해를 거르지 않고 이어진 가장 긴 구간. */
const streak = (xs: readonly ProSeason[], ok: (r: ProSeason) => boolean) => {
  let run: ProSeason[] = [],
    best: ProSeason[] = [];
  for (const r of xs) {
    run = !ok(r) ? [] : run.length && r.year === run.at(-1)!.year + 1 ? [...run, r] : [r];
    if (run.length > best.length) best = run;
  }
  return best;
};
const lastYear = (f: EndingFacts) => f.last?.year ?? 0;
const isWing = (f: EndingFacts) => ['LB', 'RB'].includes(f.dpos ?? '');
/** 이미 이야기에 있는 결말의 저장값. */
const S = {
  wall: '끝내 넘어선 벽', // i18n-ignore 저장값(스토리 결말)
  mate: '라이벌에서 동료로', // i18n-ignore 저장값(스토리 결말)
  cheer: '데뷔전을 응원하는 사람', // i18n-ignore 저장값(스토리 결말)
  tip: '편지에 그린 첫 패스', // i18n-ignore 저장값(스토리 결말)
  heart: '진심은 통한다', // i18n-ignore 저장값(스토리 결말)
  skill: '실력이 곧 해명', // i18n-ignore 저장값(스토리 결말)
  tag: '지워지지 않는 꼬리표', // i18n-ignore 저장값(스토리 결말)
  go: '은사와 함께', // i18n-ignore 저장값(스토리 결말)
  stay: '홀로서기', // i18n-ignore 저장값(스토리 결말)
  sick: '향수병', // i18n-ignore 저장값(스토리 결말)
  fit: '완벽한 적응', // i18n-ignore 저장값(스토리 결말)
  dream: '이루지 못한 꿈', // i18n-ignore 저장값(스토리 결말)
} as const;
/** 커리어 이정표 저장값의 첫머리. */
const M = {
  wc: '월드컵 본선 출전', // i18n-ignore 저장값(이정표)
  wcGoal: '월드컵 본선 득점', // i18n-ignore 저장값(이정표)
  ntDebut: 'A매치 데뷔', // i18n-ignore 저장값(이정표)
  captain: '국가대표팀 주장', // i18n-ignore 저장값(이정표)
  ntFarewell: 'A대표팀 은퇴 경기', // i18n-ignore 저장값(이정표)
} as const;
const WC = 'FIFA 월드컵'; // i18n-ignore 저장값(대회)
const WC_WIN = 'FIFA 월드컵 우승'; // i18n-ignore 저장값(트로피)
const CWC_WIN = 'FIFA 클럽 월드컵 우승'; // i18n-ignore 저장값(트로피)
const AG_GOLD = '아시안게임 금메달'; // i18n-ignore 저장값(트로피)
const BALLON = '발롱도르'; // i18n-ignore 저장값(상 이름)
const isMedal = (w: Win) => /메달$/.test(w.t); // i18n-ignore 저장값(트로피)
const isOlympic = (w: Win) => /^올림픽 /.test(w.t); // i18n-ignore 저장값(트로피)

// ── 확정 8개 ──────────────────────────────────────────────
row(
  'one',
  'club',
  2,
  14,
  (f) => f.clubs.length === 1 && f.n >= 8 && { club: f.main!.C, n: f.n, apps: f.apps },
);
row(
  'short',
  'time',
  2,
  15,
  (f) => f.age <= 30 && f.apps > 0 && { age: f.age, n: f.n, apps: f.apps },
);
row(
  'rehab',
  'story',
  2,
  4.5,
  (f) => !!f.rehab && f.afterRehabApps >= 30 && { y: f.rehab.year, apps: f.afterRehabApps },
);
row('notro', 'trophy', 2, 3.5, (f) => !f.wins.length && f.n >= 8 && { n: f.n, apps: f.apps });
row('late', 'time', 2, 17, (f) => {
  const p = f.peakRow;
  return (
    !!p &&
    p.age >= 31 &&
    f.top === f.d.peak &&
    f.own.some((r) => r.year === p.year) && {
      age: p.age,
      club: p.C,
      ovr: f.d.peak,
      at20: f.ovrAt(20),
    }
  );
});
row('climb', 'start', 2, 18, (f) => {
  const a = f.first,
    b = f.big[0];
  return a?.tier === 0 && !!b && { l1: a.L, c1: a.C, l2: b.L, c2: b.C, k: b.year - a.year };
});
row(
  'nomad',
  'club',
  2,
  30,
  (f) =>
    f.clubs.length >= 7 && {
      first: f.first!.C,
      k: f.clubs.length,
      club: f.main!.n >= 2 ? f.main!.C : undefined,
      n: f.main!.n,
    },
);
row(
  'cap0',
  'nation',
  2,
  17,
  (f) =>
    f.caps === 0 &&
    !f.natWins.length &&
    f.n >= 8 && { apps: f.apps, k: f.main!.apps, club: f.main!.C },
);

// ── 한 팀 · 돌아온 팀 ─────────────────────────────────────
row(
  'oneCup',
  'club',
  2,
  6,
  (f) =>
    f.clubs.length === 1 &&
    f.n >= 8 &&
    f.leagueWins.length >= 2 && { club: f.main!.C, n: f.n, k: f.leagueWins.length },
);
row(
  'oneNat',
  'club',
  2,
  8,
  (f) =>
    f.clubs.length === 1 &&
    f.n >= 8 &&
    !f.sangmu.length &&
    f.caps >= 40 && { club: f.main!.C, caps: f.caps },
);
row('upTogether', 'club', 2, 8, (f) => {
  const p = pairs(f.own).find(
    ([a, b]) =>
      sameClub(a, b) &&
      b.tier > a.tier &&
      b.year === a.year + 1 &&
      f.leagueWins.some((w) => w.year === a.year),
  );
  if (!p) return null;
  const [a, b] = p;
  const stay = f.own.filter((r) => sameClub(r, a) && r.year > a.year && r.lid === b.lid);
  return { y: a.year, club: a.C, l1: a.L, l2: b.L, apps: total(stay, 'apps') };
});
row(
  'firstHome',
  'club',
  1,
  0.5,
  (f) =>
    f.stints.length >= 3 &&
    sameClub(f.first!, f.last!) && { club: f.last!.C, k: f.clubs.length - 1 },
);
row('again', 'club', 2, 8, (f) => {
  for (let i = 0; i < f.stints.length; i++) {
    const end = f.own[f.stints[i]![1]]!;
    const back = f.stints.slice(i + 1).find(([s]) => sameClub(f.own[s]!, end));
    if (back) return { club: f.own[back[0]]!.C, y1: end.year, y2: f.own[back[0]]!.year };
  }
  return null;
});
row('homeLeague', 'world', 2, 12, (f) => {
  const a = f.first,
    b = f.last;
  if (!a || !b || a.country !== b.country || sameClub(a, b)) return null;
  const k = f.own.filter((r) => r.country !== a.country).length;
  return k >= 2 && { l1: a.L, k, l2: b.L, club: b.C };
});
row('twoTeams', 'club', 2, 0.5, (f) => {
  const [a, b] = f.clubs;
  return (
    f.clubs.length === 2 &&
    !f.sangmu.length &&
    a!.n >= 4 &&
    b!.n >= 4 && { c1: a!.C, a1: a!.apps, c2: b!.C, a2: b!.apps }
  );
});
row(
  'decade',
  'club',
  2,
  17,
  (f) =>
    f.clubs.length > 1 &&
    f.main!.n >= 10 && { club: f.main!.C, n: f.main!.n, apps: f.apps, k: f.main!.apps },
);
const DERBY = Object.entries(DERBY_PAIRS).flatMap(([lg, ps]) =>
  ps.map(([a, b]) => [clubIdOf(lg, a), clubIdOf(lg, b)] as const),
);
row('derby', 'club', 3, 6, (f) => {
  for (const [x, y] of DERBY) {
    const a = f.clubs.find((c) => c.ref.clubId === x),
      b = f.clubs.find((c) => c.ref.clubId === y);
    if (a && b) {
      const [p, q] = f.clubs.indexOf(a) < f.clubs.indexOf(b) ? [a, b] : [b, a];
      return { c1: p.C, a1: p.apps, c2: q.C, a2: q.apps };
    }
  }
  return null;
});
row(
  'yearly',
  'club',
  2,
  14,
  (f) => f.n >= 8 && f.stints.length === f.n && { n: f.n, club: f.last!.C },
);
row('hundredHere', 'fw', 3, 7, (f) => {
  const c = max(f.clubs, (x) => x.goals);
  return (
    f.clubs.length > 1 && !!c && c.goals >= 100 && { club: c.C, g: c.goals, k: f.stints.length - 1 }
  );
});

// ── 출발 ──────────────────────────────────────────────────
row(
  'uni',
  'start',
  3,
  8,
  (f) =>
    f.uni.length >= 2 &&
    !!f.first && { k: f.uni.length, age: f.first.age, club: f.first.C, n: f.n },
);
row(
  'teen',
  'start',
  3,
  5,
  (f) =>
    !!f.first &&
    f.first.age === 19 &&
    f.first.apps >= 38 &&
    f.n >= 8 && { club: f.first.C, a: f.first.apps, apps: f.apps },
);
row('slowStart', 'start', 3, 0.5, (f) => {
  const a = (f.own[0]?.apps ?? 0) + (f.own[1]?.apps ?? 0);
  return f.n >= 8 && a > 0 && a <= 40 && { a, apps: f.apps };
});
row(
  'euroFirst',
  'start',
  2,
  8,
  (f) => !!f.first && f.first.tier >= 4 && { l: f.first.L, club: f.first.C, k: f.euro.length },
);
row('leap', 'start', 2, 8, (f) => {
  const p = pairs(f.own).find(
    ([a, b]) => a.tier <= 1 && b.tier >= 5 && b.year === a.year + 1 && b.apps > 0,
  );
  return !!p && { y: p[0].year, l1: p[0].L, c1: p[0].C, l2: p[1].L, c2: p[1].C };
});
row('steps', 'start', 2, 3.5, (f) => {
  const at = (id: string) => f.own.find((r) => r.lid === id);
  const a = at('k3'),
    b = at('k2'),
    c = at('k1');
  return (
    !!a &&
    !!b &&
    !!c &&
    a.year < b.year &&
    b.year < c.year && { l1: a.L, l2: b.L, l3: c.L, k: c.year - a.year }
  );
});
row('bridge', 'start', 3, 23, (f) => {
  const a = f.euro[0],
    b = f.big[0];
  return a?.tier === 4 && !!b && { l1: a.L, c1: a.C, y: b.year, l2: b.L, c2: b.C };
});
row(
  'lower',
  'start',
  2,
  4.5,
  (f) =>
    f.n >= 8 &&
    f.own.every((r) => r.tier <= 1) && { ls: names(f.own.map((r) => r.L)), n: f.n, apps: f.apps },
);
row('downMore', 'start', 3, 7, (f) => {
  const p = pairs(f.own).find(
    ([a, b]) =>
      b.year === a.year + 1 &&
      b.tier < a.tier &&
      !sameClub(a, b) &&
      a.apps <= 24 &&
      b.apps >= a.apps + 12,
  );
  return !!p && { y: p[0].year, c1: p[0].C, a: p[0].apps, l: p[1].L, c2: p[1].C, b: p[1].apps };
});
row('smallAgain', 'start', 2, 10, (f) => {
  const b = f.big.at(-1),
    z = f.last;
  return !!b && !!z && z.tier <= 1 && { l1: b.L, c1: b.C, l2: z.L, c2: z.C };
});

// ── 세계 ──────────────────────────────────────────────────
row('bigTour', 'world', 2, 11, (f) => {
  const ls = [...new Set(f.big.map((r) => r.L))];
  return ls.length >= 4 && { ls: names(ls), k: ls.length };
});
row(
  'continents',
  'world',
  2,
  4.5,
  (f) => f.regions.length >= 4 && { ls: f.leagues.length, k: f.clubs.length },
);
row('japan', 'world', 2, 6, (f) => {
  const rs = f.own.filter((r) => r.lid === 'j1');
  return rs.length >= 8 && { l: rs[0]!.L, n: rs.length, apps: total(rs, 'apps'), club: mainIn(rs) };
});
const endIn = (f: EndingFacts, lid: string) => {
  if (f.last?.lid !== lid) return null;
  const rs = f.own.filter((r) => r.lid === lid);
  return { l: f.last.L, club: f.last.C, n: rs.length, apps: total(rs, 'apps') };
};
row('mlsEnd', 'world', 2, 5, (f) => endIn(f, 'mls'));
row('saudiEnd', 'world', 2, 3.5, (f) => endIn(f, 'spl'));
row('brazil', 'world', 2, 4.5, (f) => {
  const rs = f.own.filter((r) => r.lid === 'bra');
  if (rs.length < 3) return null;
  const at = { l: rs[0]!.L, n: rs.length, club: mainIn(rs) };
  return f.pos === 'GK' || f.pos === 'DF'
    ? { ...at, cs: total(rs, 'cs') }
    : { ...at, g: total(rs, 'goals'), a: total(rs, 'assists') };
});
row('chinaEnd', 'world', 2, 3, (f) => {
  const z = f.last;
  return z?.lid === 'csl' && z.apps > 0 && { l: z.L, club: z.C, age: z.age, apps: z.apps };
});
row('oneBig', 'world', 2, 2, (f) => {
  const b = f.big[0];
  return f.big.length === 1 && f.n >= 6 && { y: b!.year, l: b!.L, club: b!.C, apps: b!.apps };
});
row('stayMvp', 'award', 2, 8, (f) => {
  const a = f.award(AWARD.mvp)[0];
  return !!a && !f.euro.length && f.n >= 8 && { y: a.year, t: a.T, n: f.n };
});
row(
  'homebody',
  'world',
  2,
  1,
  (f) =>
    f.n >= 8 &&
    f.countries.length === 1 &&
    f.leagues.length >= 2 &&
    f.clubs.length >= 2 && {
      n: f.n,
      ls: names(f.own.map((r) => r.L)),
      k: f.clubs.length,
    },
);
row(
  'oneLeague',
  'world',
  2,
  0.5,
  (f) =>
    f.n >= 8 &&
    f.leagues.length === 1 &&
    f.clubs.length >= 3 && { k: f.clubs.length, l: f.first!.L, apps: f.apps },
);
row('bigEnd', 'world', 3, 12, (f) => {
  const z = f.last;
  return (
    !!z &&
    z.tier >= 5 &&
    z.age >= 35 &&
    z.apps >= 15 && { age: z.age, l: z.L, club: z.C, apps: z.apps }
  );
});

// ── 우승 ──────────────────────────────────────────────────
row('single', 'trophy', 2, 4, (f) => {
  const w = f.wins[0];
  return (
    f.wins.length === 1 &&
    f.ownWins.length === 1 &&
    f.n >= 8 && { y: w!.year, club: w!.C, t: w!.T, n: f.n }
  );
});
row('lastFirst', 'trophy', 1, 1, (f) => {
  const w = f.clubWins[0];
  return (
    !!w &&
    f.n >= 6 &&
    f.clubWins.every((x) => x.year === lastYear(f)) &&
    !f.natWins.length && { n: f.n - 1, t: w.T }
  );
});
row('schoolCup', 'trophy', 2, 2, (f) => {
  const w = f.wins.at(-1);
  return (
    !!w &&
    f.n >= 8 &&
    f.wins.every((x) => x.kind === 'school') && { y: w.year, t: w.T, n: f.n, apps: f.apps }
  );
});
row('natOnly', 'trophy', 2, 3, (f) => {
  const w = f.natWins[0];
  return !!w && f.n >= 8 && !f.clubWins.length && { y: w.year, t: w.T, n: f.n };
});
const sameYear = (f: EndingFacts, ...kinds: ((w: Win) => boolean)[]) => {
  for (const y of [...new Set(f.ownWins.map((w) => w.year))].sort((a, b) => a - b)) {
    const ws = kinds.map((k) => f.ownWins.find((w) => w.year === y && k(w)));
    if (ws.every((w) => w)) return ws as Win[];
  }
  return null;
};
row('treble', 'trophy', 1, 1.5, (f) => {
  const ws = sameYear(
    f,
    (w) => w.kind === 'league',
    (w) => w.kind === 'cup',
    (w) => TOP_CONT_WIN.has(w.t),
  );
  return !!ws && { y: ws[0]!.year, club: ws[0]!.C, k: f.clubWins.length };
});
row('double', 'trophy', 3, 34, (f) => {
  const ws = sameYear(
    f,
    (w) => w.kind === 'league',
    (w) => w.kind === 'cup',
  );
  return !!ws && { y: ws[0]!.year, club: ws[0]!.C, t1: ws[0]!.T, t2: ws[1]!.T };
});
row('threeInRow', 'trophy', 3, 8, (f) => {
  for (const w of f.ownWins.filter((x) => x.kind === 'league')) {
    let y = w.year;
    while (f.leagueWins.some((x) => x.year === y + 1 && x.t === w.t && sameClub(x.ref, w.ref))) y++;
    if (y - w.year >= 2) return { y1: w.year, y2: y, club: w.C, l: tn(w.league!.name) };
  }
  return null;
});
row('manyLands', 'trophy', 2, 14, (f) => {
  const seen = new Map<string, string>();
  for (const w of f.leagueWins) {
    const c = /^k\d$/.test(w.league!.id) ? 'kr' : w.league!.id;
    if (!seen.has(c)) seen.set(c, tn(w.league!.name));
  }
  return seen.size >= 3 && { ls: names([...seen.values()].slice(0, 4)), k: seen.size };
});
row('lowHigh', 'trophy', 2, 9, (f) => {
  const a = f.leagueWins.find((w) => w.league!.tier <= 1);
  const b = a && f.leagueWins.find((w) => w.league!.tier >= 5 && w.year > a.year);
  return !!a && !!b && { y1: a.year, t1: a.T, y2: b.year, t2: b.T };
});
const winOf = (f: EndingFacts, set: ReadonlySet<string>) => f.clubWins.find((w) => set.has(w.t));
row('ucl', 'trophy', 2, 4.5, (f) => {
  const w = winOf(f, UCL_WIN);
  return !!w && { y: w.year, club: w.C, t: w.T, age: f.ageIn(w.year) };
});
row('acle', 'trophy', 2, 6, (f) => {
  const w = winOf(f, ACLE_WIN);
  return (
    !!w &&
    !winOf(f, UCL_WIN) && {
      y: w.year,
      club: w.C,
      t: w.T,
      apps: f.clubs.find((c) => sameClub(c.ref, w.ref))?.apps ?? 0,
    }
  );
});
row('americas', 'trophy', 2, 3, (f) => {
  const w = winOf(f, AMERICAS_WIN);
  return !!w && { y: w.year, club: w.C, t: w.T, age: f.ageIn(w.year) };
});
row('thursday', 'trophy', 3, 8, (f) => {
  const w = winOf(f, SECOND_CONT_WIN);
  return !!w && !winOf(f, UCL_WIN) && { y: w.year, club: w.C, t: w.T };
});
row(
  'cupMan',
  'trophy',
  2,
  3.5,
  (f) =>
    f.n >= 4 && f.cupWins.length >= 2 && !f.leagueWins.length && { k: f.cupWins.length, n: f.n },
);
row('second', 'trophy', 2, 3.5, (f) => {
  const k = f.own.filter((r) => r.rank === 2).length;
  return k >= 2 && !f.own.some((r) => r.rank === 1) && !f.leagueWins.length && { k };
});
row('lateCup', 'trophy', 2, 5, (f) => {
  const w = f.clubWins[0];
  if (!w || f.ageIn(w.year) < 31) return null;
  return {
    age: f.ageIn(w.year),
    club: w.C,
    t: w.T,
    k: f.pros.filter((r) => r.year <= w.year).length,
  };
});
row('oldCup', 'trophy', 3, 8, (f) => {
  const w = f.clubWins.at(-1);
  return !!w && f.ageIn(w.year) >= 38 && { age: f.ageIn(w.year), club: w.C, t: w.T };
});
row('clubWorld', 'trophy', 1, 0.5, (f) => {
  const w = winOf(f, new Set([CWC_WIN]));
  return !!w && { y: w.year, club: w.C, t: w.T };
});
row('winMove', 'trophy', 3, 18, (f) => {
  const ps = pairs(f.own).filter(
    ([a, b]) =>
      b.year === a.year + 1 && !sameClub(a, b) && f.leagueWins.some((w) => w.year === a.year),
  );
  const z = ps.at(-1);
  return ps.length >= 2 && { y: z![1].year, c1: z![0].C, c2: z![1].C, k: ps.length };
});
row('oftenCup', 'trophy', 2, 8, (f) => {
  const k = f.own.filter((r) => f.clubWins.some((w) => w.year === r.year)).length;
  return f.n >= 8 && k / f.n >= 0.6 && { n: f.n, k };
});

// ── 대표팀 ────────────────────────────────────────────────
row('worldCup', 'nation', 1, 1, (f) => {
  const w = f.natWins.find((x) => x.t === WC_WIN);
  return !!w && { y: w.year, t: w.T, caps: f.caps };
});
row(
  'noWorldCup',
  'nation',
  2,
  1.5,
  (f) => f.caps >= 40 && !f.mile(M.wc) && { caps: f.caps, wc: tn(WC) },
);
row('wcGoal', 'nation', 3, 19, (f) => {
  const y = f.mile(M.wcGoal);
  return !!y && { y, wc: tn(WC), caps: f.caps };
});
row('fewCaps', 'nation', 2, 5, (f) => f.caps >= 1 && f.caps <= 7 && { caps: f.caps, apps: f.apps });
row('lateCap', 'nation', 3, 6, (f) => {
  const y = f.mile(M.ntDebut),
    r = y && f.seasonIn(y);
  return !!r && r.age >= 28 && { age: r.age, caps: f.caps, club: r.C };
});
row('teenCap', 'nation', 3, 8, (f) => {
  const y = f.mile(M.ntDebut);
  return !!y && f.ageIn(y) <= 20 && f.caps >= 10 && { age: f.ageIn(y), caps: f.caps };
});
row('captain', 'nation', 3, 32, (f) => {
  const y = f.mile(M.captain),
    r = y && f.seasonIn(y);
  return !!r && { y: r.year, caps: f.caps, club: r.C };
});
row('century', 'nation', 2, 13, (f) => f.caps >= 100 && { caps: f.caps, g: f.natGoals });
row('lowerCap', 'nation', 3, 3.5, (f) => {
  const y = f.mile(M.ntDebut),
    r = y && f.seasonIn(y);
  return !!r && r.lid === 'k2' && { y: r.year, l: r.L, club: r.C, caps: f.caps };
});
row('natCup', 'nation', 3, 19, (f) => {
  const w = f.natWins.find((x) => x.t !== WC_WIN && !isMedal(x));
  return !!w && { y: w.year, t: w.T, age: f.ageIn(w.year) };
});
row('goldFlow', 'nation', 3, 20, (f) => {
  const w = f.natWins.find((x) => x.t === AG_GOLD);
  return (
    !!w &&
    f.n >= 8 &&
    f.ageIn(w.year) <= 27 &&
    !f.serve.length &&
    !f.sangmu.length && { y: w.year, t: w.T, n: f.n }
  );
});
row('olympic', 'nation', 3, 10, (f) => {
  const w = f.natWins.find(isOlympic);
  return !!w && { y: w.year, t: w.T, age: f.ageIn(w.year) };
});
row(
  'natFarewell',
  'nation',
  3,
  60,
  (f) => !!f.mile(M.ntFarewell) && { caps: f.caps, club: tn(f.d.lastClub) },
);
row(
  'natScorer',
  'fw',
  1,
  1,
  (f) => f.natGoals >= 15 && f.natGoals * 2 > f.caps && { g: f.natGoals, caps: f.caps },
);

// ── 골키퍼 ────────────────────────────────────────────────
const isGk = (f: EndingFacts) => f.pos === 'GK';
row('gk40', 'gk', 2, 2, (f) => {
  const r = f.own.filter((x) => x.age >= 40 && x.cs > 0).at(-1);
  return isGk(f) && !!r && { age: r.age, club: r.C, apps: r.apps, cs: r.cs };
});
row('gkWall', 'gk', 3, 0.5, (f) => {
  const r = max(f.own, (x) => x.cs);
  return isGk(f) && !!r && r.cs >= 20 && { y: r.year, club: r.C, apps: r.apps, cs: r.cs };
});
row(
  'gkBallon',
  'gk',
  2,
  2,
  (f) => isGk(f) && !!f.ballon && { y: f.ballon.year, r: f.ballon.rank, cs: f.cs },
);
row('gkAssist', 'gk', 3, 4, (f) => isGk(f) && f.assists >= 3 && { apps: f.apps, a: f.assists });
row(
  'gkNoCap',
  'gk',
  2,
  0.5,
  (f) => isGk(f) && f.caps === 0 && f.cs >= 100 && { cs: f.cs, apps: f.apps },
);
row('gkWait', 'gk', 2, 0.5, (f) => {
  const r = f.own.slice(0, 3).find((x) => x.apps > 0 && x.apps <= 18);
  const k = r ? f.appsAfter(r.year) : 0;
  return isGk(f) && !!r && k >= 100 && { y: r.year, club: r.C, a: r.apps, k };
});
row('gkAward', 'gk', 2, 3.5, (f) => {
  const a = f.award(AWARD.keeper);
  return isGk(f) && a.length >= 3 && { k: a.length, y: a[0]!.year, t: a[0]!.T };
});
row(
  'gkMove',
  'gk',
  2,
  4,
  (f) =>
    isGk(f) &&
    f.clubs.length >= 6 &&
    f.leagues.length >= 3 && { k: f.clubs.length, ls: f.leagues.length, cs: f.cs },
);
row('gkNat', 'gk', 2, 3.5, (f) => isGk(f) && f.caps >= 80 && { caps: f.caps, cs: f.cs });

row('gkYoung', 'gk', 3, 9, (f) => {
  const r = f.own.find((x) => x.age === 20);
  return (
    isGk(f) && !!r && r.apps >= 25 && r.cs > 0 && { age: r.age, club: r.C, a: r.apps, cs: r.cs }
  );
});
row('gkLate', 'gk', 3, 1, (f) => {
  const r = max(f.own, (x) => x.cs);
  return isGk(f) && !!r && r.age >= 35 && r.cs > 0 && { age: r.age, club: r.C, cs: r.cs };
});
row(
  'gkHome',
  'gk',
  2,
  6,
  (f) => isGk(f) && !!f.main && f.main.n >= 7 && { club: f.main.C, n: f.main.n, apps: f.main.apps },
);

// ── 수비수 ────────────────────────────────────────────────
const isDf = (f: EndingFacts) => f.pos === 'DF';
row('dfGoals', 'df', 2, 1.5, (f) => {
  const r = max(f.own, (x) => x.goals);
  return isDf(f) && f.goals >= 35 && { apps: f.apps, g: f.goals, best: r!.goals, y: r!.year };
});
row(
  'dfNoGoal',
  'df',
  2,
  3.5,
  (f) => isDf(f) && f.n >= 8 && f.goals <= 5 && { apps: f.apps, g: f.goals, cs: f.cs },
);
row('dfBallon', 'df', 2, 8, (f) => {
  const r = f.ballon && f.seasonIn(f.ballon.year);
  return isDf(f) && !!r && { y: r.year, r: f.ballon!.rank, club: r.C };
});
row('dfAward', 'df', 3, 10, (f) => {
  const a = f.award(AWARD.defender)[0],
    r = a && f.seasonIn(a.year);
  return isDf(f) && !!r && { y: a.year, t: a.T, club: r.C };
});
row('dfMvp', 'df', 2, 14, (f) => {
  const a = f.award(AWARD.mvp)[0],
    r = a && f.pros.find((x) => x.year === a.year);
  return isDf(f) && !!r && { y: a.year, t: a.T, g: r.goals };
});
row('dfOld', 'df', 3, 5, (f) => {
  const r = f.own.filter((x) => x.age >= 38 && x.apps >= 20).at(-1);
  return isDf(f) && !!r && { age: r.age, club: r.C, apps: r.apps };
});
row('dfWall', 'df', 3, 15, (f) => {
  const r = max(f.own, (x) => x.cs);
  return isDf(f) && !!r && r.cs >= 15 && { y: r.year, club: r.C, cs: r.cs };
});
row('dfNatGoal', 'df', 3, 6, (f) => isDf(f) && f.natGoals >= 3 && { caps: f.caps, g: f.natGoals });

row('dfWing', 'df', 2, 4, (f) => {
  const r = max(f.own, (x) => x.assists);
  return isWing(f) && f.assists >= 40 && { a: f.assists, y: r!.year, best: r!.assists };
});
row('dfYoung', 'df', 3, 20, (f) => {
  const r = f.own.find((x) => x.age === 20);
  return isDf(f) && !!r && r.apps >= 30 && { age: r.age, club: r.C, a: r.apps, apps: f.apps };
});
row('dfFirstGoal', 'df', 3, 1.5, (f) => {
  const r = f.own.find((x) => x.goals > 0);
  const k = r ? f.pros.filter((x) => x.year < r.year) : [];
  return (
    isDf(f) &&
    !!r &&
    k.every((x) => !x.goals) &&
    total(k, 'apps') >= 100 && { y: r.year, k: total(k, 'apps'), club: r.C }
  );
});
row('dfBothWays', 'df', 3, 0.5, (f) => {
  const r = f.own.find((x) => x.goals >= 5 && x.assists >= 5);
  return isDf(f) && !!r && { y: r.year, club: r.C, g: r.goals, a: r.assists };
});

// ── 미드필더 ──────────────────────────────────────────────
const isMf = (f: EndingFacts) => f.pos === 'MF';
row(
  'mfPass',
  'mf',
  2,
  11,
  (f) =>
    isMf(f) &&
    f.assists >= 100 &&
    f.goals > 0 &&
    f.assists > f.goals * 2 && { a: f.assists, g: f.goals },
);
row('mfGoals', 'mf', 2, 5, (f) => {
  const r = max(f.own, (x) => x.goals);
  return isMf(f) && f.goals >= 100 && { g: f.goals, best: r!.goals, y: r!.year };
});
row(
  'mfQuiet',
  'mf',
  2,
  0.5,
  (f) =>
    isMf(f) &&
    f.apps >= 350 &&
    (f.goals + f.assists) * 7 < f.apps && { apps: f.apps, g: f.goals, a: f.assists },
);
row('mfTenTen', 'mf', 3, 13, (f) => {
  const r = f.own.find((x) => x.goals >= 10 && x.assists >= 10);
  return isMf(f) && !!r && { y: r.year, club: r.C, g: r.goals, a: r.assists };
});
row('mfAward', 'mf', 3, 11, (f) => {
  const a = f.award(AWARD.midfielder)[0];
  return isMf(f) && !!a && { y: a.year, t: a.T, k: f.proAwards.length };
});
row(
  'dmGoals',
  'mf',
  2,
  4.5,
  (f) => f.dpos === 'DM' && f.goals >= 40 && { apps: f.apps, g: f.goals },
);
row('mfRating', 'mf', 2, 1.5, (f) => {
  const rs = f.own.filter((x) => x.rating >= 7.5);
  return (
    isMf(f) && rs.length >= 6 && { r: pt(max(rs, (x) => x.rating)!.rating), k: rs.length, n: f.n }
  );
});

row('mfScorer', 'mf', 1, 0.5, (f) => {
  const a = f.award(AWARD.scorer)[0],
    r = a && f.pros.find((x) => x.year === a.year);
  return isMf(f) && !!r && { y: a.year, t: a.T, g: r.goals };
});
row(
  'mfEven',
  'mf',
  2,
  0.5,
  (f) =>
    isMf(f) && f.goals >= 40 && Math.abs(f.goals - f.assists) <= 5 && { g: f.goals, a: f.assists },
);
row('mfTenAssists', 'mf', 2, 7, (f) => {
  const run = streak(f.own, (r) => r.assists >= 10);
  return isMf(f) && run.length >= 5 && { y1: run[0]!.year, y2: run.at(-1)!.year, k: run.length };
});
row(
  'mfNat',
  'mf',
  3,
  3.5,
  (f) => isMf(f) && f.caps >= 80 && !!f.main && { caps: f.caps, club: f.main.C },
);

// ── 공격수 ────────────────────────────────────────────────
const isFw = (f: EndingFacts) => f.pos === 'FW';
row('fwNoTitle', 'fw', 2, 1.5, (f) => {
  const a = f.award(AWARD.scorer)[0],
    r = a && f.pros.find((x) => x.year === a.year);
  return !!r && !f.leagueWins.length && { y: a.year, t: a.T, g: r.goals };
});
row('fwDrought', 'fw', 3, 3, (f) => {
  const p = pairs(f.own).find(
    ([a, b]) => a.apps >= 20 && a.goals <= 3 && b.goals >= 12 && b.year === a.year + 1,
  );
  return isFw(f) && !!p && { y1: p[0].year, g1: p[0].goals, y2: p[1].year, g2: p[1].goals };
});
row('fwLeagues', 'fw', 2, 9, (f) => {
  const k = new Set(f.own.filter((r) => r.goals > 0).map((r) => r.lid)).size;
  return isFw(f) && k >= 6 && { k, g: f.goals };
});
row('fwLateBest', 'fw', 3, 5, (f) => {
  const r = max(f.own, (x) => x.goals);
  return isFw(f) && !!r && r.age >= 33 && r.goals >= 10 && { age: r.age, club: r.C, g: r.goals };
});
row('fwYoung', 'fw', 3, 20, (f) => {
  const r = f.own.find((x) => x.age === 20 && x.goals >= 10);
  return isFw(f) && !!r && f.n >= 5 && { age: r.age, club: r.C, g: r.goals, total: f.goals };
});
row('fwEuro', 'fw', 1, 1, (f) => {
  const a = f.award(AWARD.euroGoals)[0],
    r = a && f.seasonIn(a.year);
  return !!r && { y: a.year, club: r.C, g: r.goals, t: a.T };
});
row('fwTwoBoots', 'fw', 2, 7, (f) => {
  const as = f.award(AWARD.scorer),
    a = as[0],
    b = as.find((x) => x.t !== a!.t);
  return !!a && !!b && { t1: a.T, y1: a.year, t2: b.T, y2: b.year };
});
row('fwOld', 'fw', 3, 4.5, (f) => {
  const r = f.own.filter((x) => x.goals >= 10).at(-1);
  return isFw(f) && !!r && r.age >= 38 && { age: r.age, club: r.C, g: r.goals };
});
row('fwTen', 'fw', 2, 9, (f) => {
  const run = streak(f.own, (r) => r.goals >= 10);
  return isFw(f) && run.length >= 8 && { y1: run[0]!.year, y2: run.at(-1)!.year, k: run.length };
});
row('fwHelper', 'fw', 3, 10, (f) => {
  const r = f.own.find((x) => x.assists >= 8 && x.assists > x.goals);
  return isFw(f) && !!r && { y: r.year, club: r.C, g: r.goals, a: r.assists };
});

// ── 개인상 ────────────────────────────────────────────────
row('ballon', 'award', 1, 0.5, (f) => {
  const a = f.award((t) => t === BALLON)[0],
    r = a && f.pros.find((x) => x.year === a.year);
  return !!r && { y: r.year, club: r.C, age: r.age };
});
row(
  'ballonNear',
  'award',
  1,
  0.5,
  (f) =>
    !!f.ballon &&
    (f.ballon.rank === 2 || f.ballon.rank === 3) && { y: f.ballon.year, r: f.ballon.rank },
);
row(
  'nominee',
  'award',
  3,
  4.5,
  (f) =>
    isFw(f) &&
    !!f.ballon &&
    f.ballon.rank > 3 && { y: f.ballon.year, r: f.ballon.rank, k: f.d.ballon.length },
);
row('bestXi', 'award', 2, 12, (f) => {
  const k = f.award(AWARD.best11).length;
  return k >= 4 && !f.award(AWARD.mvp).length && { k };
});
row('mvpMove', 'award', 3, 13, (f) => {
  for (const a of f.award(AWARD.mvp)) {
    const r = f.seasonIn(a.year),
      z = f.seasonIn(a.year + 1);
    if (r && z && !sameClub(r, z)) return { y: a.year, t: a.T, c1: r.C, c2: z.C };
  }
  return null;
});
row('noAward', 'award', 2, 5, (f) => !f.awards.length && f.n >= 8 && { n: f.n, apps: f.apps });
row('schoolAward', 'award', 2, 6, (f) => {
  const a = f.awards.at(-1);
  return !!a && !f.proAwards.length && f.n >= 8 && { t: a.T, y: a.year, apps: f.apps };
});
row('oldAward', 'award', 3, 25, (f) => {
  const a = f.proAwards.at(-1),
    r = a && f.seasonIn(a.year);
  return !!r && r.age >= 36 && { age: r.age, club: r.C, t: a.T };
});
row('puskas', 'award', 3, 6, (f) => {
  const a = f.award(AWARD.puskas)[0],
    r = a && f.seasonIn(a.year);
  return !!r && { y: a.year, club: r.C, t: a.T };
});
row('twoMvp', 'award', 2, 7, (f) => {
  const as = f.award(AWARD.mvp),
    a = as[0],
    b = as.find((x) => x.t !== a!.t);
  return !!a && !!b && { t1: a.T, y1: a.year, t2: b.T, y2: b.year };
});
row('young', 'award', 3, 50, (f) => {
  const a = f.award(AWARD.young)[0],
    k = a ? f.appsAfter(a.year) : 0;
  return !!a && k >= 100 && { y: a.year, t: a.T, k };
});
row('assistKing', 'award', 3, 15, (f) => {
  const k = f.award(AWARD.assist).length;
  return k >= 3 && { k, a: f.assists };
});

// ── 시간의 모양 ───────────────────────────────────────────
row('early', 'time', 2, 3, (f) => {
  const p = f.peakRow;
  const k = p ? f.own.filter((r) => r.year > p.year).length : 0;
  return !!p && p.age <= 25 && f.top === f.d.peak && k >= 8 && { ovr: f.top, age: p.age, k };
});
row(
  'stopTop',
  'time',
  2,
  13,
  (f) =>
    !!f.last && f.age <= 31 && f.last.ovr === f.d.peak && f.n >= 4 && { ovr: f.d.peak, age: f.age },
);
row(
  'shortCups',
  'time',
  2,
  2.5,
  (f) => f.age <= 30 && f.clubWins.length >= 5 && { age: f.age, n: f.n, k: f.clubWins.length },
);
row('shortNat', 'time', 2, 6, (f) => f.age <= 30 && f.caps >= 40 && { age: f.age, caps: f.caps });
row('flat', 'time', 3, 27, (f) => {
  for (let i = 0; i + 9 < f.own.length; i++) {
    const rs = f.own.slice(i, i + 10),
      o = rs.map((r) => r.ovr),
      lo = Math.min(...o),
      hi = Math.max(...o);
    if (hi - lo <= 2 && hi > lo && rs[9]!.year - rs[0]!.year === 9)
      return { y1: rs[0]!.year, y2: rs[9]!.year, lo, hi };
  }
  return null;
});
row('gapYear', 'time', 3, 5, (f) => {
  const p = pairs(f.own).find(
    ([a, b]) =>
      a.year > f.first!.year && b.year === a.year + 1 && a.apps <= 15 && a.apps > 0 && b.apps >= 25,
  );
  return !!p && { y: p[0].year, a: p[0].apps, b: p[1].apps };
});
row('iron', 'time', 2, 10, (f) => {
  const lo = Math.min(...f.own.map((r) => r.apps));
  return f.n >= 10 && !f.serve.length && lo >= 28 && { n: f.n, lo };
});
row('growth', 'time', 2, 15, (f) => {
  const k = f.d.peak - f.startOvr;
  return f.startOvr > 0 && k >= 26 && { a: f.startOvr, b: f.d.peak, k };
});
row(
  'humble',
  'time',
  2,
  11,
  (f) => f.n >= 10 && f.d.peak <= 71 && { ovr: f.d.peak, n: f.n, apps: f.apps },
);
row('lastBest', 'time', 2, 5, (f) => {
  const z = f.last;
  return (
    !!z &&
    f.n >= 6 &&
    z.apps >= 15 &&
    f.pros.every((r) => r === z || r.year === z.year || r.rating < z.rating) && {
      r: pt(z.rating),
      apps: z.apps,
      club: z.C,
    }
  );
});
row('lastQuiet', 'time', 2, 1.5, (f) => {
  const z = f.last;
  return !!z && f.n >= 8 && z.apps > 0 && z.apps <= 15 && { club: z.C, a: z.apps, apps: f.apps };
});
row('lastFull', 'time', 3, 16, (f) => {
  const z = f.last;
  return !!z && z.age >= 36 && z.apps >= 35 && { age: z.age, club: z.C, a: z.apps };
});
row(
  'oldest',
  'time',
  2,
  9,
  (f) => !!f.last && f.age >= 44 && { age: f.age, y1: f.first!.year, y2: f.last.year },
);
row('secondWind', 'time', 3, 11, (f) => {
  const r = max(f.pros, (x) => (x.apps >= 15 ? x.rating : 0));
  return (
    !!r &&
    f.own.includes(r) &&
    r.age >= 35 &&
    f.n >= 8 && { age: r.age, club: r.C, r: pt(r.rating) }
  );
});

// ── 짧은 커리어 ───────────────────────────────────────────
// 서른까지 은퇴한 기록에는 오래 뛰어야 생기는 일이 거의 없다. 이 묶음이 없으면 스물다섯 은퇴 셋 중 하나가 같은 엔딩이다.
const isYoung = (f: EndingFacts) => f.age <= 30 && f.apps > 0;
row(
  'yOneClub',
  'young',
  2,
  3,
  (f) =>
    isYoung(f) &&
    f.clubs.length === 1 &&
    !f.sangmu.length &&
    f.n < 8 && { club: f.main!.C, n: f.n, age: f.age },
);
row(
  'yHurry',
  'young',
  2,
  5,
  (f) =>
    isYoung(f) &&
    f.clubs.length >= 4 &&
    f.clubs.length >= f.n - 2 && { n: f.n, k: f.clubs.length, club: f.last!.C },
);
row('yBig', 'young', 2, 5, (f) => {
  const b = f.big[0];
  return isYoung(f) && !!b && { y: b.year, l: b.L, club: b.C, age: f.age };
});
row(
  'yCupless',
  'young',
  2,
  5,
  (f) => isYoung(f) && !f.clubWins.length && f.n < 8 && { n: f.n, age: f.age },
);
row('yCup', 'young', 2, 8, (f) => {
  const w = f.ownWins[0];
  return (
    isYoung(f) &&
    !!w &&
    f.ownWins.length <= 4 &&
    f.ownWins.length === f.clubWins.length && {
      y: w.year,
      club: w.C,
      t: w.T,
      age: f.age,
    }
  );
});
row('yClimb', 'young', 2, 8, (f) => {
  const a = f.first,
    z = f.last;
  return (
    isYoung(f) &&
    !!a &&
    !!z &&
    z.tier >= a.tier + 2 &&
    f.own.every((r) => r.tier <= z.tier) && { l1: a.L, l2: z.L, club: z.C, age: f.age }
  );
});
row(
  'ySchool',
  'young',
  2,
  3,
  (f) => isYoung(f) && f.school.length > f.pros.length && { s: f.school.length, n: f.pros.length },
);
row(
  'yLow',
  'young',
  2,
  3,
  (f) =>
    isYoung(f) &&
    f.n < 8 &&
    f.pros.every((r) => r.tier <= 1) && {
      ls: names(f.own.map((r) => r.L)),
      n: f.n,
      apps: f.apps,
    },
);
row(
  'yGrow',
  'young',
  2,
  8,
  (f) =>
    isYoung(f) &&
    f.startOvr > 0 &&
    f.d.peak - f.startOvr >= 15 && { a: f.startOvr, b: f.d.peak, age: f.age },
);
row('yAward', 'young', 2, 8, (f) => {
  const a = f.proAwards.at(-1);
  return (
    isYoung(f) &&
    !!a &&
    f.proAwards.length <= 5 && { y: a.year, t: a.T, k: f.proAwards.length, age: f.age }
  );
});
row(
  'yBusy',
  'young',
  2,
  5,
  (f) =>
    isYoung(f) &&
    f.n >= 3 &&
    f.apps / f.n >= 40 && { n: f.n, apps: f.apps, avg: Math.round(f.apps / f.n) },
);
row('yBench', 'young', 2, 3, (f) => {
  const best = Math.max(...f.own.map((r) => r.apps));
  return isYoung(f) && f.n >= 3 && f.apps / f.n < 26 && { n: f.n, apps: f.apps, best };
});
row('yAbroad', 'young', 2, 8, (f) => {
  const a = f.first,
    b = f.own.find((r) => r.country !== a!.country && r.apps > 0);
  return (
    isYoung(f) &&
    !!a &&
    !!b &&
    a.country !== f.last!.country && { l1: a.L, y: b.year, l2: b.L, club: b.C }
  );
});
row('yReturn', 'young', 2, 3, (f) => {
  const a = f.first,
    z = f.last;
  const k = a ? f.own.filter((r) => r.country !== a.country).length : 0;
  return isYoung(f) && !!z && k > 0 && z.country === a!.country && { l: z.L, club: z.C, k };
});
row('yService', 'young', 2, 5, (f) => {
  const z = [...f.sangmu, ...f.serve].at(-1);
  const k = z ? f.own.filter((r) => r.year > z.year).length : 0;
  return (
    isYoung(f) &&
    !!z &&
    k > 0 &&
    k <= 3 &&
    f.appsAfter(z.year) > 0 && {
      y: z.year,
      k,
      apps: f.appsAfter(z.year),
    }
  );
});
row(
  'yGoals',
  'young',
  2,
  3,
  (f) =>
    isYoung(f) &&
    f.pos === 'FW' &&
    f.goals >= 40 &&
    f.goals / f.apps >= 0.35 && { age: f.age, g: f.goals, apps: f.apps },
);
row(
  'yMakers',
  'young',
  2,
  3,
  (f) =>
    isYoung(f) &&
    f.pos === 'MF' &&
    f.assists >= 25 &&
    f.assists / f.apps >= 0.15 && { age: f.age, a: f.assists, apps: f.apps },
);
row(
  'yLocks',
  'young',
  2,
  1,
  (f) =>
    isYoung(f) &&
    isGk(f) &&
    f.cs >= 30 &&
    f.cs / f.apps >= 0.25 && { age: f.age, cs: f.cs, apps: f.apps },
);
row(
  'yBack',
  'young',
  2,
  3,
  (f) => isYoung(f) && isDf(f) && f.cs >= 40 && { age: f.age, cs: f.cs, club: f.last!.C },
);

// ── 군 복무 ───────────────────────────────────────────────
row('sangmuAward', 'military', 3, 45, (f) => {
  const a = f.proAwards.find((x) => f.sangmu.some((r) => r.year === x.year));
  const k = f.sangmu.length ? f.appsAfter(f.sangmu.at(-1)!.year) : 0;
  return !!a && k > 0 && { y: a.year, t: a.T, k };
});
row('serve', 'military', 2, 11, (f) => {
  const z = f.serve.at(-1),
    apps = z ? f.appsAfter(z.year) : 0;
  return apps > 0 && { y: f.serve[0]!.year, k: f.serve.length, apps };
});
row('sangmuBest', 'military', 3, 31, (f) => {
  const r = max(f.pros, (x) => (x.apps >= 15 ? x.rating : 0));
  return !!r && f.sangmu.includes(r) && f.n >= 6 && { y: r.year, r: pt(r.rating) };
});

// ── 이야기 ────────────────────────────────────────────────
row(
  'rehabShort',
  'story',
  3,
  0.5,
  (f) =>
    !!f.rehab &&
    f.afterRehabApps > 0 &&
    f.afterRehabApps < 30 && { y: f.rehab.year, apps: f.afterRehabApps },
);
row('rivalWin', 'story', 3, 4, (f) => {
  const s = f.story('rival', S.wall);
  return !!s && f.caps >= 10 && { y: s.year, caps: f.caps };
});
row('rivalMate', 'story', 3, 11, (f) => {
  const s = f.story('rival', S.mate),
    k = s ? f.appsAfter(s.year) : 0;
  return !!s && f.caps > 0 && k > 0 && { y: s.year, k };
});
row('letter', 'story', 3, 44, (f) => {
  const s = f.story('fanLetter', S.cheer, S.tip),
    apps = s ? f.appsAfter(s.year) : 0;
  return apps > 0 && { y: s!.year, apps };
});
row('scandalOver', 'story', 3, 10, (f) => {
  const s = f.story('scandal', S.heart, S.skill),
    apps = s ? f.appsAfter(s.year) : 0;
  return apps > 0 && { y: s!.year, apps };
});
row('scandalTag', 'story', 3, 3, (f) => {
  const s = f.story('scandal', S.tag),
    apps = s ? f.appsAfter(s.year) : 0;
  return apps > 0 && { y: s!.year, apps };
});
row('mentorGo', 'story', 3, 4.5, (f) => {
  const s = f.story('mentor', S.go),
    k = s ? f.own.filter((r) => r.year > s.year).length : 0;
  return k > 0 && { y: s!.year, k };
});
row('mentorStay', 'story', 3, 5, (f) => {
  const s = f.story('mentor', S.stay),
    r = s && f.seasonIn(s.year);
  return !!r && { y: r.year, club: r.C, apps: f.clubs.find((c) => sameClub(c.ref, r))!.apps };
});
row('euroSick', 'story', 3, 3, (f) => {
  const s = f.story('europe', S.sick),
    r = s && f.seasonIn(s.year);
  return !!r && f.euro.length >= 2 && { y: r.year, club: r.C, k: f.euro.length };
});
row('euroTalk', 'story', 3, 2.5, (f) => {
  const s = f.story('europe', S.fit),
    r = s && f.seasonIn(s.year);
  return !!r && f.euro.length > 0 && { y: r.year, club: r.C, k: f.euro.length };
});
row(
  'euroNever',
  'story',
  2,
  3,
  (f) => !!f.story('europe', S.dream) && !f.euro.length && !!f.main && { n: f.n, club: f.main.C },
);

// ── 선택과 유산 ───────────────────────────────────────────
row('academy', 'choice', 2, 20, (f) => f.d.legacy?.k === 'academy' && { apps: f.apps });
row('charity', 'choice', 2, 20, (f) => f.d.legacy?.k === 'charity' && { n: f.n });
row(
  'backClub',
  'choice',
  2,
  20,
  (f) => f.d.legacy?.k === 'club' && !!f.first && { club: f.first.C, y: f.first.year },
);
row('collector', 'choice', 3, 30, (f) => {
  const xs = f.d.items ?? [];
  return !!xs.length && { ls: names(xs.map((x) => gAuctionText[x.k])), n: f.n };
});
row(
  'snub',
  'choice',
  2,
  17,
  (f) =>
    (f.style?.snubUp ?? 0) >= 8 &&
    f.n >= 8 && { k: f.style!.snubUp, club: f.main!.C, n: f.main!.n },
);
row('longShot', 'choice', 3, 10, (f) => {
  const p = f.style?.best?.p ?? 1;
  return p <= 0.15 && { p: Math.round(p * 100), k: f.style!.bets };
});
row(
  'pay',
  'choice',
  3,
  1.5,
  (f) => (f.style?.payFirst ?? 0) >= 3 && { k: f.style!.payFirst, m: f.style!.moves },
);

export const ENDINGS: readonly EndingDef[] = rows;
