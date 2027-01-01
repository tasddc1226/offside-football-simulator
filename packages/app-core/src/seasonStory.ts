// T-11-1005 이야기로 보는 시즌 결산 — 서버 결산(SeasonRecap)으로 장 · 공유 카드 · 계측을 만든다. 웹 · 앱이 같이 쓰고 그리기만 다르다.
// 기록이 없는 장은 만들지 않는다. 순위 · 비율은 서버가 준 집계로만 말한다.
import type {
  SeasonRecap,
  SeasonStory,
  StoryKind,
  StoryMetric,
  TeamPlayer,
} from '@offside/contracts';
import { STORY_KIND_MIN, STORY_KINDS, STORY_METRICS, STORY_TOP_LEVELS } from '@offside/contracts';
import { presetLayout } from '@offside/contracts/owner-team';
import { serviceSeason } from '@offside/contracts/service-seasons';
import { loadKey, saveKey } from '@offside/game/storage';
import { playerName } from './format.js';
import type { FunnelEvent } from './funnelEvents.js';
import { seasonStoryText as L } from './i18n/ko/seasonStory.js';
import { teamSeasonLabel } from './seasonName.js';
import type { StoryCardKey, StoryPageKey, StoryReaction } from './storyActions.js';
import { num } from './teamText.js';

export type StoryPos = 'FW' | 'MF' | 'DF' | 'GK';
export const STORY_POS: readonly StoryPos[] = ['FW', 'MF', 'DF', 'GK'];
export type SquadSpot = {
  x: number;
  y: number;
  rating: number;
  name: string;
  slot: string;
  who: 'raised' | 'signed' | 'youth';
  /** 직접 키운 선수만 얼굴을 그린다. */
  face: { careerId: string; look: string | null } | null;
};
export type StoryRow = { label: string; value: string; on?: boolean; sub?: string; share?: number };
type Base = { small: string; title: string; led?: string; body?: string; figures?: TeamPlayer[] };
export type StoryPage = Base & { key: StoryPageKey; card?: StoryCardKey } & {
  quiz?: { options: number[]; right: number };
  /** 열 칸 중 채울 칸. */
  tenths?: number;
  squad?: SquadSpot[];
  legend?: { who: SquadSpot['who']; text: string }[];
  rows?: StoryRow[];
  /** 100명 중 앞에서 몇 명 안인지. */
  seats?: number;
};
/** 공유 카드. 이름이 들어가는 칸은 [이름을 넣을 때, 뺄 때]다. */
export type StoryCard = {
  key: StoryCardKey;
  tab: string;
  small: string;
  title: readonly [named: string, anon: string];
  led: string;
  line: string;
  ask: string;
  tenths?: number;
  seats?: number;
  squad?: SquadSpot[];
  figures: TeamPlayer[];
};

const pct = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);
/** 소수 한 자리까지 올림(적은 비율을 0%로 쓰지 않는다). */
const rare = (n: number, total: number) => num(Math.ceil(pct(n, total) * 10) / 10);

/** 결산을 이야기로 볼 수 있는가(집계가 끝났고 내 선수나 팀 기록이 있다). */
export type StoryRecap = SeasonRecap & { story: SeasonStory };
export const hasStory = (r: SeasonRecap): r is StoryRecap =>
  !!r.story && (r.players > 0 || playedOf(r) > 0);

const playedOf = (r: SeasonRecap) => (r.team ? r.team.wins + r.team.draws + r.team.losses : 0);

/** 90분 × 경기 수. 이틀이 안 되면 시간으로 말한다. */
export function watchTime(apps: number) {
  const hours = apps * 1.5;
  return hours < 48
    ? L.hours({ n: num(Math.max(1, Math.round(hours))) })
    : L.days({ n: num(Math.floor(hours / 24)) });
}

/** 정답과 헷갈릴 보기 둘. 같은 기록이면 늘 같다. 보기를 셋으로 나눌 수 없으면 null. */
export function quizOptions(right: number, total: number): number[] | null {
  if (right < 6 || right >= total) return null;
  const low = Math.round(right * 0.66);
  const high = Math.round(right * 1.33);
  const other = high <= total ? high : Math.round(right * 0.4);
  const options = [...new Set([low, right, other])].sort((a, b) => a - b);
  return options.length === 3 && options[0]! > 0 ? options : null;
}

export type StoryRank = { metric: StoryMetric; value: number; pct: number };
/** 상위 50% 안에 드는 기록, 좋은 것부터. */
export function storyRanks(r: StoryRecap): StoryRank[] {
  const mine: Record<StoryMetric, number> = {
    goals: r.stats?.goals ?? 0,
    apps: r.stats?.apps ?? 0,
    trophies: r.stats?.trophies ?? 0,
    streak: r.team?.bestStreak ?? 0,
  };
  return STORY_METRICS.flatMap((metric) => {
    const i = r.story.totals.cuts[metric].findIndex((cut) => cut !== null && mine[metric] >= cut);
    return i < 0 ? [] : [{ metric, value: mine[metric], pct: STORY_TOP_LEVELS[i]! }];
  }).sort((a, b) => a.pct - b.pct);
}

/** 내가 채운 유형 가운데 가장 드문 것. */
export function storyKind({ totals, mine }: SeasonStory): StoryKind | null {
  return (
    STORY_KINDS.filter((k) => mine.kinds[k] >= STORY_KIND_MIN[k] && totals.kinds[k] > 0).sort(
      (a, b) => totals.kinds[a] - totals.kinds[b],
    )[0] ?? null
  );
}

/**
 * 얼굴 · 숫자 · 이름이 겹치지 않게 자리를 편다. 높이가 비슷한 자리를 한 줄로 묶어 다섯 줄까지 고르게 놓고, 한 줄 안에서는 간격을
 * 벌린다. 경기 자리와 무관한 그림 배치다. y는 16(맨 앞)부터 91(골키퍼)까지다.
 */
function arrange(spots: SquadSpot[]): SquadSpot[] {
  const byY = [...spots].sort((a, b) => a.y - b.y);
  let rows: SquadSpot[][] = [];
  for (let gap = 12; !rows.length || rows.length > 5; gap += 3) {
    rows = [];
    for (const s of byY) {
      const row = rows.at(-1);
      if (row && s.y - row[0]!.y <= gap) row.push(s);
      else rows.push([s]);
    }
  }
  const at = new Map<SquadSpot, { x: number; y: number }>();
  rows.forEach((row, i) => {
    row.sort((a, b) => a.x - b.x);
    const min = Math.min(18, 84 / Math.max(1, row.length - 1));
    // 가운데 줄은 안쪽으로 모아 위아래 줄의 양 끝 선수와 겹치지 않게 한다.
    const inner = i > 0 && i < rows.length - 1 && row.length <= 3 ? 0.65 : 1;
    const xs = row.map((s) => Math.min(92, Math.max(8, 50 + (s.x - 50) * inner)));
    for (let k = 1; k < xs.length; k++) xs[k] = Math.max(xs[k]!, xs[k - 1]! + min);
    xs[xs.length - 1] = Math.min(92, xs.at(-1)!);
    for (let k = xs.length - 2; k >= 0; k--) xs[k] = Math.min(xs[k]!, xs[k + 1]! - min);
    row.forEach((s, k) =>
      at.set(s, { x: xs[k]!, y: 16 + (75 * i) / Math.max(1, rows.length - 1) }),
    );
  });
  return spots.map((s) => ({ ...s, ...at.get(s)! }));
}

/** 선발 자리(공격이 위). 저장된 배치가 없으면 포메이션 기본 배치다. */
export function squadSpots(r: StoryRecap): SquadSpot[] {
  const lineup = r.story.lineup;
  if (!lineup) return [];
  const layout = lineup.layout ?? presetLayout(lineup.formation);
  const raised = new Map(lineup.raised.map((x) => [x.careerId, x]));
  return arrange(
    lineup.slots.map((s, i) => ({
      x: layout[i]!.x,
      y: layout[i]!.y,
      rating: s.rating,
      name: s.careerId ? s.name : L.youthName,
      slot: s.slot,
      who: !s.careerId ? 'youth' : raised.has(s.careerId) ? 'raised' : 'signed',
      face: (s.careerId && raised.get(s.careerId)) || null,
    })),
  );
}

/** 장 목록. 값이 없는 장은 빠진다. */
export function storyPages(r: StoryRecap): StoryPage[] {
  const { stats, team, story } = r;
  const { totals, mine } = story;
  const season = teamSeasonLabel(r.season);
  const squad = (r.squad ?? []).map((m) => m.card);
  const faces = squad.slice(0, 3);
  const face = (id: string) => squad.filter((c) => c.careerId === id).slice(0, 1);
  const out: StoryPage[] = [];

  if (totals.goals > 0)
    out.push({
      key: 'open',
      small: L.openSmall({ season }),
      title: L.openTitle,
      led: L.short({ n: totals.goals, full: num(totals.goals) }),
      body: L.openBody({ n: num(totals.retired), goals: num(totals.goals) }),
      figures: faces,
    });

  const top = stats?.scorer;
  if (r.retired > 0 && stats) {
    const goals = stats.goals > 0;
    out.push({
      key: 'mine',
      small:
        r.retired === 1 && r.best
          ? playerName(r.best.name, r.best.pos, null)
          : L.mineSmall({ n: num(r.retired) }),
      title: r.retired === 1 ? L.mineOne : goals ? L.mineGoals : L.mineApps,
      led: goals ? L.goals({ n: num(stats.goals) }) : L.games({ n: num(stats.apps) }),
      body: L.mineBody({
        apps: num(stats.apps),
        trophies: num(stats.trophies),
        caps: num(stats.caps),
      }),
      figures: faces,
      ...(r.retired === 1 ? { card: 'mine' as const } : {}),
    });
    if (r.retired > 1 && top && top.goals > 0) {
      const options = quizOptions(top.goals, stats.goals);
      if (options)
        out.push({
          key: 'quiz',
          small: L.quizSmall,
          title: L.quizTitle({ goals: num(stats.goals) }),
          quiz: { options, right: top.goals },
          figures: faces,
        });
      out.push({
        key: 'goal',
        small: L.goalSmall,
        title: playerName(top.name, top.pos, null),
        led: L.goals({ n: num(top.goals) }),
        body: L.goalBody({ total: num(stats.goals), pct: Math.round(pct(top.goals, stats.goals)) }),
        tenths: Math.round(pct(top.goals, stats.goals) / 10),
        figures: face(top.careerId),
        card: 'scorer',
      });
    }
    if (stats.apps > 0)
      out.push({
        key: 'fulltime',
        small: r.retired === 1 ? L.timeSmallOne : L.timeSmall,
        title: L.timeTitle,
        led: watchTime(stats.apps),
        body: L.timeBody({ apps: num(stats.apps) }),
        figures: faces,
        card: 'time',
      });
  } else if (r.players > 0)
    out.push({
      key: 'mine',
      small: L.mineActiveSmall({ season }),
      title: L.mineActive,
      led: L.people({ n: num(r.players) }),
    });

  const spots = squadSpots(r);
  if (team && story.lineup) {
    const count = (who: SquadSpot['who']) => spots.filter((s) => s.who === who).length;
    out.push({
      key: 'squad',
      small: L.squadSmall({ season }),
      title: L.squadTitle({ team: team.name }),
      led: L.teamOvr({ n: story.lineup.ovr }),
      squad: spots,
      legend: [
        { who: 'raised', text: L.raised({ n: count('raised') }) },
        { who: 'signed', text: L.signed({ n: count('signed') }) },
        { who: 'youth', text: L.youth({ n: count('youth') }) },
      ],
      card: 'squad',
    });
  }
  const played = playedOf(r);
  if (team && played > 0) {
    const streak = team.bestStreak >= 2;
    out.push({
      key: 'team',
      small: L.teamSmall,
      title: streak ? L.teamStreak({ team: team.name }) : L.teamWins({ team: team.name }),
      led: streak ? L.streak({ n: num(team.bestStreak) }) : L.wins({ n: num(team.wins) }),
      rows: [
        { label: L.won, value: num(team.wins) },
        { label: L.drawn, value: num(team.draws) },
        { label: L.lost, value: num(team.losses) },
        { label: L.winRate, value: `${Math.round(pct(team.wins, played))}%` },
      ],
    });
  }

  if (r.retired > 0 && totals.keepers > 0) {
    const share = (p: StoryPos) => Math.round(pct(totals.positions[p], totals.keepers));
    const first = [...STORY_POS].sort((a, b) => totals.positions[b] - totals.positions[a])[0]!;
    out.push({
      key: 'position',
      small: L.posSmall,
      title: L.posTitle({ n: share(first), pos: first }),
      rows: STORY_POS.map((p) => ({
        label: L.pos({ pos: p }),
        value: L.posShare({ n: share(p) }),
        share: share(p),
        on: mine.positions[p] > 0,
        ...(mine.positions[p] > 0 ? { sub: L.posMine({ n: mine.positions[p] }) } : {}),
      })),
    });
  }

  const ranks = storyRanks(r);
  const lead = ranks[0];
  if (lead)
    out.push({
      key: 'rank',
      small: L.rankSmall({ season }),
      title: L.metricTitle({ metric: lead.metric, n: num(lead.value) }),
      led: L.top({ pct: lead.pct }),
      body: lead.pct === 1 ? L.rankBodyFirst : L.rankBody({ pct: lead.pct }),
      seats: lead.pct,
      rows: ranks.slice(1).map((x) => ({
        label: L.metric({ metric: x.metric }),
        value: L.top({ pct: x.pct }),
        sub: L.metricValue({ metric: x.metric, n: num(x.value) }),
      })),
      card: 'rank',
    });

  const kind = storyKind(story);
  if (kind)
    out.push({
      key: 'kind',
      small: L.kindSmall,
      title: L.kindRule({ kind, n: STORY_KIND_MIN[kind] }),
      led: L.kind({ kind }),
      rows: STORY_KINDS.map((k) => ({
        label: L.kind({ kind: k }),
        sub: L.kindRule({ kind: k, n: STORY_KIND_MIN[k] }),
        value: L.kindShare({ pct: rare(totals.kinds[k], totals.owners) }),
        on: k === kind,
      })),
      card: 'kind',
    });

  const awards = (r.seasonBest ?? []).filter((b) => b.special.kind !== 'best11');
  if (awards.length) {
    const label = { mvp: L.mvp, top_scorer: L.topScorer, top_assist: L.topAssist, best11: '' };
    out.push({
      key: 'champ',
      small: L.champSmall({ season }),
      title: L.champTitle,
      // 한 선수가 상을 여럿 받을 수 있다. 같은 그림을 두 번 세우면 화면의 목록 키가 겹쳐 장이 넘어가지 않는다.
      figures: awards
        .slice(0, 3)
        .map((a) => a.card)
        .filter((c, i, all) => all.findIndex((x) => x.careerId === c.careerId) === i),
      rows: awards.slice(0, 3).map((a) => ({
        label: label[a.special.kind],
        value: playerName(a.card.publicName, a.card.pos, a.card.number),
        on: a.mine,
        ...(a.mine ? { sub: L.champMine } : {}),
      })),
    });
  }

  if (storyCards(r).length) out.push({ key: 'cards', small: L.cardsTitle, title: '' });
  const next = serviceSeason(r.season + 1);
  const nextName = teamSeasonLabel(r.season + 1);
  out.push({
    key: 'next',
    small: L.nextSmall,
    title: L.nextTitle({ season: nextName }),
    ...(next
      ? {
          led: L.age({ n: next.retireAt }),
          body: L.nextBody({ season: nextName, n: next.retireAt }),
        }
      : {}),
  });
  return out;
}

/** 공유 카드 목록. 장과 같은 값을 쓴다. */
export function storyCards(r: StoryRecap): StoryCard[] {
  const { stats, team, story } = r;
  const season = teamSeasonLabel(r.season);
  const squad = (r.squad ?? []).map((m) => m.card);
  const faces = squad.slice(0, 3);
  const out: StoryCard[] = [];
  const same = (s: string) => [s, s] as const;
  const top = stats?.scorer;
  if (r.retired > 1 && stats && top && top.goals > 0)
    out.push({
      key: 'scorer',
      tab: L.cardScorer,
      small: L.goalSmall,
      title: [
        L.scorerTitle({ name: playerName(top.name, top.pos, null) }),
        L.scorerTitleAnon({ pos: top.pos }),
      ],
      led: L.goals({ n: num(top.goals) }),
      line: L.goalBody({ total: num(stats.goals), pct: Math.round(pct(top.goals, stats.goals)) }),
      ask: L.askScorer,
      tenths: Math.round(pct(top.goals, stats.goals) / 10),
      figures: squad.filter((c) => c.careerId === top.careerId).slice(0, 1),
    });
  if (r.retired === 1 && stats && r.best)
    out.push({
      key: 'mine',
      tab: L.cardMine,
      small: season,
      title: [playerName(r.best.name, r.best.pos, null), L.oneTitleAnon({ pos: r.best.pos })],
      led: stats.goals > 0 ? L.goals({ n: num(stats.goals) }) : L.games({ n: num(stats.apps) }),
      line: L.mineBody({
        apps: num(stats.apps),
        trophies: num(stats.trophies),
        caps: num(stats.caps),
      }),
      ask: L.askMine,
      figures: faces.slice(0, 1),
    });
  if (team && story.lineup)
    out.push({
      key: 'squad',
      tab: L.cardSquad,
      small: L.squadSmall({ season }),
      title: [L.squadTitle({ team: team.name }), L.squadTitleAnon],
      led: L.teamOvr({ n: story.lineup.ovr }),
      line: L.record({ w: num(team.wins), d: num(team.draws), l: num(team.losses) }),
      ask: L.askSquad,
      squad: squadSpots(r),
      figures: [],
    });
  if (stats && stats.apps > 0)
    out.push({
      key: 'time',
      tab: watchTime(stats.apps),
      small: r.retired === 1 ? L.timeSmallOne : L.timeSmall,
      title: same(L.timeTitle),
      led: watchTime(stats.apps),
      line: L.timeBody({ apps: num(stats.apps) }),
      ask: L.askTime,
      figures: faces,
    });
  const lead = storyRanks(r)[0];
  if (lead)
    out.push({
      key: 'rank',
      tab: L.top({ pct: lead.pct }),
      small: L.rankSmall({ season }),
      title: same(L.metricTitle({ metric: lead.metric, n: num(lead.value) })),
      led: L.top({ pct: lead.pct }),
      line: lead.pct === 1 ? L.rankBodyFirst : L.rankBody({ pct: lead.pct }),
      ask: L.askRank,
      seats: lead.pct,
      figures: faces.slice(0, 1),
    });
  const kind = storyKind(story);
  if (kind)
    out.push({
      key: 'kind',
      tab: L.cardKind,
      small: L.kindSmall,
      title: same(L.kindRule({ kind, n: STORY_KIND_MIN[kind] })),
      led: L.kind({ kind }),
      line: L.kindBody({ pct: rare(story.totals.kinds[kind], story.totals.owners) }),
      ask: L.askKind,
      figures: faces,
    });
  return out;
}

/** 이름을 넣고 빼면 달라지는 카드인가. */
export const cardHasNames = (c: StoryCard) =>
  !!c.squad?.some((s) => s.who !== 'youth') || c.title[0] !== c.title[1];
export const cardTitle = (c: StoryCard, names: boolean) => c.title[names ? 0 : 1];
export const STORY_SITE = 'offside-lab.com';
export const storyShareText = (c: StoryCard, season: number, names: boolean) =>
  L.shareText({
    season: teamSeasonLabel(season),
    title: cardTitle(c, names),
    led: c.led,
    ask: c.ask,
    url: `https://${STORY_SITE}/`,
  });

// ───────── 계측 ─────────
/** 한 장을 이만큼 봐야 봤다고 센다. */
export const STORY_PAGE_MS = 1000;
/** 이야기를 한 번 여는 동안 같은 행동은 한 번만 보낸다. 퀴즈는 첫 답만 센다. */
export function storyTracker(season: number, send: (e: FunnelEvent) => void) {
  const sent = new Set<string>();
  return (action: string) => {
    const key = action.startsWith('quiz_') ? 'quiz' : action;
    if (sent.has(key)) return;
    sent.add(key);
    send({ kind: 'story', action, season });
  };
}

const reactKey = (season: number) => `ft_story_react_s${season}`;
/** 이 기기에서 이미 고른 답. */
export const storyReaction = (season: number) => loadKey<StoryReaction>(reactKey(season));
export const saveStoryReaction = (season: number, v: StoryReaction) => saveKey(reactKey(season), v);
const MUTE_KEY = 'ft_story_muted';
export const storyMuted = () => loadKey<boolean>(MUTE_KEY) ?? false;
export const saveStoryMuted = (v: boolean) => saveKey(MUTE_KEY, v);
