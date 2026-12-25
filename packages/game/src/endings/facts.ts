// ───────── 선수 엔딩: 은퇴 기록에서 읽은 사실 ─────────
// 은퇴 스냅샷(LegendSnapshot) 하나만 읽는 순수 계산이다. RNG · 게임 상태 · 시각을 쓰지 않으므로 같은 기록이면 언제나 같은
// 값이 나온다. 엔딩 조건(table.ts)은 이 값만 본다 — 스냅샷을 직접 뒤지는 코드를 조건마다 흩어 두지 않는다.
import type { LegendSnapshot } from '@offside/contracts';
import { LEAGUE_BASE, type LeagueBase } from '@offside/contracts/club-names';
import { CONT, CUPS, POTY, TOP_SCORER } from '../comps.js';
import { sameClub } from '../data.js';
import { tn } from '../i18n/names.js';
import { isNationalTeam } from '../nation.js';

type Row = LegendSnapshot['career'][number];
/** 리그가 있는 지역. 대륙을 센다. */
type Region = 'asia' | 'europe' | 'northAmerica' | 'southAmerica';

const LEAGUE = new Map(LEAGUE_BASE.map((l) => [l.name, l]));
const REGION: Record<string, Region> = { mls: 'northAmerica', bra: 'southAmerica' };
/** 같은 나라의 리그는 한 나라로 센다(K리그 세 단계). 나머지는 리그 하나가 나라 하나다. */
const countryOf = (id: string) => (/^k\d$/.test(id) ? 'kr' : id);
const regionOf = (l: LeagueBase): Region => (l.tier >= 4 ? 'europe' : (REGION[l.id] ?? 'asia'));

export interface ProSeason extends Row {
  lid: string;
  tier: number;
  country: string;
  region: Region;
  /** 화면에 쓰는 구단 · 리그 이름(지금 언어). 판정에는 쓰지 않는다. */
  C: string;
  L: string;
}
export interface ClubSpell {
  ref: { club: string; clubId?: string | undefined };
  C: string;
  n: number;
  apps: number;
  goals: number;
  last: number;
}
export type TrophyKind = 'school' | 'nat' | 'league' | 'cup' | 'cont' | 'other';
export interface Win {
  year: number;
  /** 저장값. 판정에만 쓴다. */
  t: string;
  T: string;
  C: string;
  ref: { club: string; clubId?: string | undefined };
  kind: TrophyKind;
  league?: LeagueBase | undefined;
}

const won = (name: string) => `${name} 우승`; // i18n-ignore 저장값(트로피)
const LEAGUE_WIN = new Map(LEAGUE_BASE.map((l) => [won(l.name), l]));
const CUP_WIN = new Set(Object.values(CUPS).flat().map(won));
const contWins = (...keys: string[]) => new Set(keys.map((k) => won(CONT[k]!.name)));
const CONT_WIN = contWins(...Object.keys(CONT));
export const TOP_CONT_WIN = contWins('UCL', 'ACLE', 'CCC', 'LIB');
export const UCL_WIN = contWins('UCL');
export const ACLE_WIN = contWins('ACLE');
export const AMERICAS_WIN = contWins('CCC', 'LIB');
export const SECOND_CONT_WIN = contWins('UEL', 'UECL');
const SCORER = new Set(Object.values(TOP_SCORER));
const MVP = new Set(Object.values(POTY));
const is = (re: RegExp) => (t: string) => re.test(t);
/** 상 이름의 저장값으로 가른다(comps.ts 시상 코드와 같은 문자열). */
export const AWARD = {
  scorer: (t: string) => SCORER.has(t),
  mvp: (t: string) => MVP.has(t),
  assist: is(/ 도움왕$/), // i18n-ignore 저장값(상 이름)
  best11: is(/ (베스트 11|올해의 팀)$/), // i18n-ignore 저장값(상 이름)
  young: is(/영플레이어/), // i18n-ignore 저장값(상 이름)
  keeper: is(/ 올해의 골키퍼$/), // i18n-ignore 저장값(상 이름)
  defender: is(/ 올해의 수비수$/), // i18n-ignore 저장값(상 이름)
  midfielder: is(/ 올해의 미드필더$/), // i18n-ignore 저장값(상 이름)
  puskas: is(/푸스카스상/), // i18n-ignore 저장값(상 이름)
  euroGoals: is(/^(유러피언 골든슈|게르트 뮐러 트로피)$/), // i18n-ignore 저장값(상 이름)
} as const;

const sum = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0);

function spells(own: readonly ProSeason[]): ClubSpell[] {
  const out: ClubSpell[] = [];
  own.forEach((r, i) => {
    const c = out.find((x) => sameClub(x.ref, r));
    if (!c)
      out.push({
        ref: { club: r.club, clubId: r.clubId },
        C: r.C,
        n: 1,
        apps: r.apps,
        goals: r.goals,
        last: i,
      });
    else {
      c.n++;
      c.apps += r.apps;
      c.goals += r.goals;
      c.last = i;
      c.C = r.C;
    }
  });
  return out;
}

export function endingFacts(d: LegendSnapshot) {
  const league = (r: Row) => LEAGUE.get(r.league);
  const view = (r: Row): ProSeason => {
    const l = league(r)!;
    return {
      ...r,
      lid: l.id,
      tier: l.tier,
      country: countryOf(l.id),
      region: regionOf(l),
      C: tn(r.club),
      L: tn(r.league),
    };
  };
  const known = d.career.filter((r) => league(r));
  const school = known.filter((r) => league(r)!.amateur);
  const pros = known.filter((r) => !league(r)!.amateur && !r.mil).map(view);
  // 상무 시즌에는 군 복무 표시(mil)가 없어 구단 id로 거른다. 옛 기록엔 id가 없을 수 있어 이름도 본다.
  const isSangmu = (r: { club: string; clubId?: string | undefined }) =>
    r.clubId === 'sangmu' || /국군체육부대/.test(r.club); // i18n-ignore 저장값(구단)
  /** 내가 고른 프로 구단에서 뛴 시즌(고교 · 대학 · 현역 복무 · 상무 제외). */
  const own = pros.filter((r) => !isSangmu(r));
  const sangmu = pros.filter(isSangmu);
  /** 현역으로 복무한 시즌. */
  const serve = d.career.filter((r) => r.mil && !isSangmu(r));

  const clubs = spells(own);
  const main = [...clubs].sort((a, b) => b.n - a.n || b.apps - a.apps || b.last - a.last)[0];
  /** 이어서 뛴 구단 묶음 [시작 위치, 끝 위치]. 같은 구단을 다시 가면 새 묶음이다. */
  const stints: [number, number][] = [];
  own.forEach((r, i) => {
    const s = stints.at(-1);
    if (s && sameClub(own[s[1]]!, r)) s[1] = i;
    else stints.push([i, i]);
  });

  const schoolYears = new Set(school.map((r) => r.year));
  const wins: Win[] = d.trophies.map((x) => {
    const lg = LEAGUE_WIN.get(x.t);
    const kind: TrophyKind = isNationalTeam(x.club)
      ? 'nat'
      : lg?.amateur || schoolYears.has(x.year)
        ? 'school'
        : lg
          ? 'league'
          : CUP_WIN.has(x.t)
            ? 'cup'
            : CONT_WIN.has(x.t)
              ? 'cont'
              : 'other';
    return { year: x.year, t: x.t, T: tn(x.t), C: tn(x.club), ref: x, kind, league: lg };
  });
  const clubWins = wins.filter((w) => w.kind !== 'nat' && w.kind !== 'school');
  /** 내가 고른 프로 구단에서 한 우승(상무 제외). */
  const ownWins = clubWins.filter((w) => !isSangmu(w.ref));
  const awards = d.awards.map((a) => ({
    year: a.year,
    t: a.t,
    T: tn(a.t),
    school: schoolYears.has(a.year),
  }));
  const proAwards = awards.filter((a) => !a.school);

  const top = Math.max(0, ...d.career.map((r) => r.ovr));
  const peakRow = d.career.find((r) => r.ovr === top);
  const first = d.career[0];
  const story = (key: string, ...endings: string[]) =>
    d.storyLog.filter((s) => s.key === key && endings.includes(s.ending)).at(-1);
  const rehab = story('rehab', '더 강해져서 돌아왔다', '조용한 복귀', '긴 터널을 지나'); // i18n-ignore 저장값
  const afterRehab = rehab ? own.filter((r) => r.year > rehab.year && r.apps > 0) : [];

  return {
    d,
    /** 큰 포지션과 세부 포지션(옛 기록엔 세부가 없다). */
    pos: d.pos,
    dpos: d.dpos,
    age: d.age,
    caps: d.nat.caps,
    natGoals: d.nat.goals ?? 0,
    school,
    uni: school.filter((r) => league(r)!.id === 'uni'),
    pros,
    own,
    sangmu,
    serve,
    n: own.length,
    first: own[0],
    last: own.at(-1),
    clubs,
    main,
    stints,
    leagues: [...new Set(own.map((r) => r.lid))],
    countries: [...new Set(own.map((r) => r.country))],
    regions: [...new Set(own.map((r) => r.region))],
    apps: sum(own, (r) => r.apps),
    goals: sum(own, (r) => r.goals),
    assists: sum(own, (r) => r.assists),
    cs: sum(own, (r) => r.cs),
    /** 유럽 5대 리그 · 유럽 리그에서 실제로 뛴 시즌. */
    big: own.filter((r) => r.tier >= 5 && r.apps > 0),
    euro: own.filter((r) => r.tier >= 4 && r.apps > 0),
    wins,
    clubWins,
    ownWins,
    leagueWins: clubWins.filter((w) => w.kind === 'league'),
    cupWins: clubWins.filter((w) => w.kind === 'cup'),
    natWins: wins.filter((w) => w.kind === 'nat'),
    /** 프로에서 받은 개인상(고교 · 대학 상 제외). */
    awards,
    proAwards,
    award: (f: (t: string) => boolean) => proAwards.filter((a) => f(a.t)),
    /** 발롱도르 후보에 든 해 중 순위가 가장 높은 해. */
    ballon: [...d.ballon].sort((a, b) => a.rank - b.rank || a.year - b.year)[0],
    top,
    peakRow: peakRow && league(peakRow) ? view(peakRow) : undefined,
    startOvr: first?.ovr ?? 0,
    ovrAt: (age: number) => d.career.find((r) => r.age === age)?.ovr,
    /** 그해의 나이. 시즌이 없는 해(은퇴 이듬해)는 첫 시즌에서 센다. */
    ageIn: (year: number) =>
      d.career.find((r) => r.year === year)?.age ?? (first ? first.age + year - first.year : d.age),
    seasonIn: (year: number) => own.find((r) => r.year === year),
    /** 커리어 이정표(저장값)가 이 말로 시작하는 해. */
    mile: (head: string) => d.miles.find((m) => m.t.startsWith(head))?.year,
    story,
    rehab,
    afterRehab,
    afterRehabApps: sum(afterRehab, (r) => r.apps),
    /** 그해 뒤로 프로에서 뛴 경기. */
    appsAfter: (year: number) => sum(own, (r) => (r.year > year ? r.apps : 0)),
    style: d.style,
  };
}
export type EndingFacts = ReturnType<typeof endingFacts>;
