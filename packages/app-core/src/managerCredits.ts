// T-11-971 감독 커리어 엔딩 크레딧(웹 ManagerCredits.svelte · 앱 screens/owner/ManagerCredits.tsx 공용 계산). 선수 크레딧처럼
// 이미 끝난 커리어의 결과(ManagerResult)만 읽는다. 시즌별 팀 최다 득점과 나이는 서버 결과에 없어 확정할 때 기기에 남겨 두고,
// 없으면(다른 기기 · 이 기능 전에 끝낸 카드) 그 장면만 뺀다.
import type { ManagerCareer, ManagerResult } from '@offside/contracts';
import { leagueName } from '@offside/game/manager';
import { bestSeasonOf } from '@offside/game/managerLog';
import { loadKey, saveKey } from '@offside/game/storage';
import { managerCreditsText as C } from './i18n/ko/managerCredits.js';
import { managerText as M } from './i18n/ko/manager.js';

/** 시즌 팀 최다 득점을 한 선수: 이름(저장값) · 그 시즌들의 골 합 · 횟수. */
export interface CreditStar {
  name: string;
  goals: number;
  seasons: number;
}
interface CreditExtra {
  age: number;
  stars: CreditStar[];
}
export interface ManagerCredits {
  id: string;
  careerId: string;
  name: string;
  nation: string | null;
  look: string | null;
  /** 감독 모습에 쓰는 나이(감독 카드와 같은 값). */
  faceAge: number;
  /** 커리어를 끝낸 나이. 기기에 남은 값이 없으면 null. */
  age: number | null;
  result: ManagerResult;
  stars: CreditStar[];
  /** 아직 감독 카드로 확정하지 않았다(커리어가 막 끝났거나, 확정 전에 다시 본다). */
  pending: boolean;
  /** 커리어가 끝난 바로 그 순간(등급 공개 연출 · 종료 휘슬). */
  fresh: boolean;
}

// ───────── 기기에 남기는 값 ─────────

export const MANAGER_CREDITS_KEY = 'ft_mgr_credits';
const KEEP = 20;
const STARS = 5;

interface EndedState {
  id: string;
  age: number;
  history: readonly { n: number; topScorer?: { name: string; goals: number } | null }[];
}

/** 끝난 커리어의 기기 상태에서 크레딧에만 쓰는 값. 감독 커리어 2에는 득점 기록이 없어 stars가 빈다. */
function extraOf(s: EndedState): CreditExtra {
  const by = new Map<string, CreditStar>();
  for (const { topScorer: t } of s.history) {
    if (!t) continue;
    const x = by.get(t.name) ?? { name: t.name, goals: 0, seasons: 0 };
    by.set(t.name, { ...x, goals: x.goals + t.goals, seasons: x.seasons + 1 });
  }
  return {
    age: s.age,
    stars: [...by.values()]
      .sort((a, b) => b.seasons - a.seasons || b.goals - a.goals)
      .slice(0, STARS),
  };
}

const loadExtras = () => loadKey<Record<string, CreditExtra>>(MANAGER_CREDITS_KEY) ?? {};

/** 확정해 세이브를 지우기 전에 부른다. 최근 20명만 남긴다. */
export function keepManagerCredits(s: EndedState): void {
  const rest = Object.entries(loadExtras()).filter(([id]) => id !== s.id);
  saveKey(
    MANAGER_CREDITS_KEY,
    Object.fromEntries([...rest, [s.id, extraOf(s)] as const].slice(-KEEP)),
  );
}

/** 크레딧 화면에 넘길 값. state가 있으면 확정 전, 없으면 감독 카드에서 다시 보기. */
export function managerCredits(
  career: ManagerCareer,
  result: ManagerResult,
  name: string,
  state?: EndedState,
  fresh = false,
): ManagerCredits {
  const extra = state ? extraOf(state) : loadExtras()[career.id];
  return {
    id: career.id,
    careerId: career.careerId,
    name,
    nation: career.origin.nation,
    look: career.look ?? null,
    faceAge: (career.origin.retireAge ?? 35) + result.seasons,
    age: extra?.age ?? null,
    result,
    stars: extra?.stars ?? [],
    pending: !!state,
    fresh,
  };
}

// ───────── 장면 ─────────

export interface CreditEvent {
  kind: 'trophy' | 'mile' | 'story';
  text: string;
  /** 일어난 시즌 번호들. */
  seasons: number[];
}
/** 한 구단을 연달아 맡은 시즌 묶음. 쉬거나 다른 구단을 맡았다 돌아오면 새 장이다. */
export interface ManagerChapter {
  club: string;
  leagues: string[];
  from: number;
  to: number;
  seasons: number;
  w: number;
  d: number;
  l: number;
  events: CreditEvent[];
}

const EVENTS = [
  ['title', 'trophy', () => M.badgeTitle],
  ['cup', 'trophy', () => M.badgeCup],
  ['promoted', 'mile', () => M.badgePromoted],
  ['relegated', 'story', () => M.badgeRelegated],
  ['sacked', 'story', () => M.badgeSacked],
] as const;

export function managerChapters(history: ManagerResult['history']): ManagerChapter[] {
  const out: ManagerChapter[] = [];
  let cur = null as ManagerChapter | null;
  for (const h of history ?? []) {
    if (!h.club) {
      cur = null;
      continue;
    }
    if (cur?.club !== h.club) {
      cur = {
        club: h.club,
        leagues: [],
        from: h.n,
        to: h.n,
        seasons: 0,
        w: 0,
        d: 0,
        l: 0,
        events: [],
      };
      out.push(cur);
    }
    cur.to = h.n;
    cur.seasons++;
    cur.w += h.w;
    cur.d += h.d;
    cur.l += h.l;
    if (h.league && !cur.leagues.includes(h.league)) cur.leagues.push(h.league);
    for (const [key, kind, text] of EVENTS) {
      if (!h[key]) continue;
      const same = cur.events.find((e) => e.text === text());
      if (same) same.seasons.push(h.n);
      else cur.events.push({ kind, text: text(), seasons: [h.n] });
    }
    // 경질되면 같은 구단이 다시 불러도 새 장으로 본다.
    if (h.sacked) cur = null;
  }
  return out;
}

/** 3 · 5시즌 */
export const seasonsText = (ns: readonly number[]) =>
  C.seasons({ list: ns.join(' · '), n: ns.length });
/** 1 — 4시즌 */
export const spanText = (c: Pick<ManagerChapter, 'from' | 'to'>) =>
  c.to === c.from ? seasonsText([c.from]) : C.seasons({ list: `${c.from} — ${c.to}`, n: 2 });

/**
 * 우승 · 승격 · 감독상 목록. when은 시즌 번호(기록이 없으면 횟수). 횟수는 한 줄에 한 번만 보인다: when이 시즌 번호일 때만
 * name에 ×n을 붙인다. 화면은 두 값을 그대로 그린다.
 */
export function managerHonours(r: ManagerResult): { name: string; when: string }[] {
  const out: { name: string; when: string }[] = [];
  const times = (name: string, n: number) => {
    if (n > 0) out.push({ name, when: C.times({ n }) });
  };
  if (r.history?.length) {
    const by = new Map<string, number[]>();
    const add = (name: string, n: number) => by.set(name, [...(by.get(name) ?? []), n]);
    for (const h of r.history)
      if (h.title)
        add(h.league ? C.leagueTitle({ league: leagueName(h.league) }) : M.badgeTitle, h.n);
    for (const h of r.history) if (h.cup) add(M.badgeCup, h.n);
    for (const h of r.history) if (h.promoted) add(M.badgePromoted, h.n);
    for (const [name, ns] of by)
      out.push({ name: ns.length > 1 ? `${name} ×${ns.length}` : name, when: seasonsText(ns) });
  } else {
    times(M.badgeTitle, r.titles);
    times(M.badgeCup, r.cups);
    times(M.badgePromoted, r.promotions);
  }
  times(C.award, r.v3?.awards ?? 0);
  return out;
}

/** 최고 시즌과 그 시즌에 이룬 것. */
export function managerBestSeason(r: ManagerResult) {
  const h = bestSeasonOf(r.history ?? []);
  if (!h?.club) return null;
  return {
    ...h,
    club: h.club,
    badges: EVENTS.filter(([k, kind]) => kind !== 'story' && h[k]).map(([, , text]) => text()),
  };
}

/** 크레딧 한 편에 쓰는 값 전부. */
export function managerCreditScenes(c: ManagerCredits) {
  const r = c.result;
  const games = r.wins + r.draws + r.losses;
  const chapters = managerChapters(r.history);
  return {
    chapters,
    /** 거쳐 간 구단(처음 맡은 순서, 한 번씩). */
    clubs: [...new Set(chapters.map((x) => x.club))],
    lastClub: chapters.at(-1)?.club ?? null,
    best: managerBestSeason(r),
    honours: managerHonours(r),
    winRate: games ? Math.round((r.wins / games) * 100) : null,
    stats: [
      [C.statSeasons, r.seasons],
      [C.statGames, games],
      [C.statWins, r.wins],
      [M.badgeTitle, r.titles],
      [M.badgeCup, r.cups],
      [M.badgePromoted, r.promotions],
    ] as const,
  };
}
