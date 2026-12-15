// T-11-418 오프사이드 리그 화면 규칙(웹 · 앱 공통): 단계 이름, 배너 한 줄, 일정 줄, 신청 불가 이유. 날짜는 한국 시간이다.
import { KST_MS } from '@offside/contracts/kst';
import {
  leagueTeamSeason,
  LEAGUE_FORFEIT_GOALS,
  LEAGUE_FORFEIT_LIMIT,
  LEAGUE_SIZE,
} from '@offside/contracts/league';
import type {
  LeagueMatch,
  LeagueMeResponse,
  LeagueResponse,
  LeagueStanding,
  LeagueTableResponse,
} from './api/league.js';
import { cupText as C } from './i18n/ko/cup';
import { leagueText as L } from './i18n/ko/league';

type Phase = LeagueResponse['phase'];

/** T-11-640 순위표에서 팀 프로필로 나갈 때의 리그 · 라운드. 뒤로 돌아온 한 번만 읽는다(세이브에 넣지 않는다). */
export interface LeagueReturn {
  season: number;
  pick: { tier: number; league: number };
  round: number;
}
let leagueReturn: LeagueReturn | null = null;
export function rememberLeagueReturn(view: LeagueReturn) {
  leagueReturn = view;
}
export function takeLeagueReturn(): LeagueReturn | null {
  const view = leagueReturn;
  leagueReturn = null;
  return view;
}

const kst = (iso: string) => {
  const d = new Date(Date.parse(iso) + KST_MS);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return { month: d.getUTCMonth() + 1, day: d.getUTCDate(), time: `${hh}:${mm}` };
};

/** "11월 5일 13:00"(한국 시간). */
export const leagueWhen = (iso: string) => C.dayTime(kst(iso));
/** T-11-640 리그 이름("동백 리그"). 이름표보다 리그가 많아지면 번호로 부른다. */
export function leagueTitle(p: { tier: number; league: number }): string {
  const at = 2 ** (p.tier - 1) - 1 + p.league - 1;
  return L.leagueTitleAt({ at }) || L.leagueName(p);
}
/** "3부 천둥 리그". */
export const leagueFullName = (p: { tier: number; league: number }) =>
  L.tierTitle({ tier: p.tier, title: leagueTitle(p) });

/** T-11-640 부마다 묶은 리그 이름표(리그 고르기 시트). 앞뒤로 넘기는 순서도 이 순서다. */
export function leagueTierGroups(tiers: readonly { tier: number; leagues: number }[]) {
  return tiers.map((t) => ({
    tier: t.tier,
    label: L.tierGroup({ tier: t.tier, n: t.leagues }),
    leagues: Array.from({ length: t.leagues }, (_, i) => {
      const pick = { tier: t.tier, league: i + 1 };
      return { ...pick, title: leagueTitle(pick) };
    }),
  }));
}

/** T-11-640 고를 수 있는 리그에서 앞뒤로 한 칸. 끝이면 null. */
export function leagueStep(
  choices: readonly { tier: number; league: number }[],
  pick: { tier: number; league: number },
  by: -1 | 1,
) {
  const at = choices.findIndex((c) => c.tier === pick.tier && c.league === pick.league);
  return at < 0 ? null : (choices[at + by] ?? null);
}

/** "11월 5일"(한국 시간). */
const leagueDate = (iso: string) => L.date(kst(iso));
/** 접수 마감 표시: closesAt은 마감 다음날 0시라 1분 앞당겨 "23:59"로 보인다. */
export const leagueUntil = (closesAt: string) =>
  leagueWhen(new Date(Date.parse(closesAt) - 60_000).toISOString());

export const leaguePhaseLabel = (phase: Phase) =>
  ({
    soon: L.phaseSoon,
    open: L.phaseOpen,
    closed: L.phaseClosed,
    running: L.phaseRunning,
    done: L.phaseDone,
  })[phase];

/** 배너 · 화면 머리의 한 줄. */
export function leagueLine(data: LeagueResponse): string {
  const l = data.league;
  switch (data.phase) {
    case 'soon':
      return L.soonLine({ at: leagueWhen(l.opensAt) });
    case 'open':
      return L.openLine({ entries: data.entries, until: leagueUntil(l.closesAt) });
    case 'closed':
      return L.closedLine({ at: leagueWhen(l.drawAt) });
    case 'running':
      return data.playedRounds
        ? L.runningRounds({ n: data.playedRounds, total: l.rounds.length })
        : L.runningLine;
    case 'done':
      return L.doneLine;
  }
}

/** 일정 세 줄(신청 · 배치 · 라운드). */
export function leagueSchedule(l: LeagueResponse['league']) {
  const first = l.rounds[0];
  const last = l.rounds.at(-1);
  return [
    {
      label: L.scheduleEntry,
      text: L.range({ from: leagueWhen(l.opensAt), to: leagueUntil(l.closesAt) }),
    },
    { label: L.scheduleSeason({ season: l.season }), text: leagueWhen(l.startsAt) },
    { label: L.scheduleDraw, text: leagueWhen(l.drawAt) },
    ...(first && last
      ? [
          {
            label: L.scheduleRounds({ n: l.rounds.length }),
            text: L.daily({ from: leagueDate(first), to: leagueDate(last), time: kst(first).time }),
          },
        ]
      : []),
  ];
}

/** 규칙 목록(화면 순서). T-11-444 맨 앞에 부 · 리그 용어 두 줄. */
export const leagueRules = (league?: LeagueResponse['league']) => [
  L.termTier,
  L.termLeague,
  league?.teamSeason === undefined ? L.ruleEntry : L.cycleEntry,
  league?.teamSeason === undefined ? L.ruleLate : L.cycleLate,
  L.ruleTiers,
  L.rulePoints,
  league?.teamSeason === undefined ? L.ruleMove : L.cycleMove,
  L.ruleKickoff,
  L.ruleLock,
  league?.teamSeason === undefined ? L.ruleForfeit : L.cycleForfeit,
  league?.teamSeason === undefined ? L.ruleReward : L.cycleReward,
];

/** 홈 배너를 보일지: 리그가 끝나면 숨긴다. */
export const leagueOnHome = (data: Pick<LeagueResponse, 'phase'>) => data.phase !== 'done';

/**
 * T-11-564 리그가 시작한 뒤 늦은 참가 쪽 상태: 신청할 수 있음(enter) · 신청해 두고 다음 늦은 배치를 기다림(waiting). 늦은 참가를
 * 받지 않거나 해당 없으면 null.
 */
export function leagueLate(
  data: Pick<LeagueResponse, 'phase'>,
  me: LeagueMeResponse | null,
): 'enter' | 'waiting' | null {
  if (data.phase !== 'running' || !me?.lateDrawAt) return null;
  if (me.canEnter) return 'enter';
  return me.entry && !me.placement ? 'waiting' : null;
}

/** 개막 전 사전 신청 기간인가. */
export const leaguePresign = (data: LeagueResponse, now = Date.now()) =>
  data.phase === 'open' && now < Date.parse(data.league.startsAt);

/**
 * 배치 준비 상태 한 줄(배치 때 그 시즌 팀 선발 실카드 수로 자격을 본다). 접수 중이면 누구에게나, 접수 마감 뒤 배치 전(closed)에는
 * 신청한 구단주에게 보인다. T-11-430 개막 전 사전 신청 기간에는 그 시즌 팀을 아직 만들 수 없어 지금 시즌 팀 선발 수(lastTeam)를
 * 참고로 보인다(없으면 null). 배치 뒤 · 접수 전은 null.
 */
export function leagueReadiness(
  data: LeagueResponse,
  me: LeagueMeResponse | null,
  now = Date.now(),
): { ok: boolean; text: string } | null {
  if (!me) return null;
  if (data.phase !== 'open' && !(data.phase === 'closed' && me.entry) && !leagueLate(data, me))
    return null;
  const min = data.league.minFilled;
  const season = leagueTeamSeason(data.league);
  if (leaguePresign(data, now)) {
    const last = me.lastTeam;
    return last
      ? {
          ok: last.filled >= min,
          text: L.readyPresign({ season: last.season, next: season, filled: last.filled, min }),
        }
      : null;
  }
  if (!me.team) return { ok: false, text: L.readyNoTeam({ season, min }) };
  return me.team.filled >= min
    ? { ok: true, text: L.readyOk({ filled: me.team.filled, min }) }
    : { ok: false, text: L.readyShort({ filled: me.team.filled, min }) };
}

/**
 * T-11-430 신청 카드의 참가 자격 · 기권 규칙 두 줄. 배치 전(접수 예정 · 접수 중 · 배치 대기)에만. T-11-564 리그가 시작한 뒤에는
 * 늦은 참가를 받는 동안.
 */
export function leagueEntryRules(
  data: LeagueResponse,
  me: LeagueMeResponse | null = null,
): string[] {
  if (
    data.phase !== 'soon' &&
    data.phase !== 'open' &&
    data.phase !== 'closed' &&
    !leagueLate(data, me)
  )
    return [];
  const min = data.league.minFilled;
  return [
    L.entryRuleEligible({ season: leagueTeamSeason(data.league), min }),
    L.entryRuleForfeit({ min, limit: LEAGUE_FORFEIT_LIMIT }),
  ];
}

/**
 * T-11-430 신청 카드의 팀 화면 버튼: 신청했고 배치 전(사전 신청 기간 빼고 접수 중 · 배치 대기)이면 보인다. 그 시즌 팀이 있으면
 * '팀 선발 고치기', 없으면 '팀 만들기'. 아니면 null.
 */
export function leagueTeamAction(
  data: LeagueResponse,
  me: LeagueMeResponse | null,
  now = Date.now(),
): string | null {
  if (!me?.entry) return null;
  if (
    data.league.teamSeason !== undefined &&
    me.placement?.status === 'placed' &&
    !me.placement.final
  )
    return L.fixLineup;
  const waiting = leagueLate(data, me) === 'waiting';
  if (!waiting && (data.phase === 'open' ? leaguePresign(data, now) : data.phase !== 'closed'))
    return null;
  return me.team ? L.fixLineup : L.makeTeam;
}

/** T-11-430 기권 수 표시 "기권 n/3". */
export const leagueForfeitsTag = (n: number) => L.forfeitsTag({ n, limit: LEAGUE_FORFEIT_LIMIT });

// ───────── T-11-418b 배치 뒤 ─────────

/**
 * 내 배치 한 줄(배치 전 · 신청 없음은 null). T-11-430 빠진 이유를 자격 부족 · 팀 수 조정(리그가 아예 열리지 않음 포함)으로
 * 나누고, 리그에 든 팀은 기권이 쌓였으면 "기권 n/3"을 붙인다. cancelled는 리그가 열리지 않은 시즌(배치 뒤 부가 하나도 없다).
 */
export function leaguePlacementLine(
  me: LeagueMeResponse | null,
  cancelled = false,
): { ok: boolean; text: string } | null {
  const p = me?.placement;
  if (!p) return null;
  if (p.status === 'dropped') {
    const text =
      p.reason === 'short'
        ? L.droppedShortLine
        : p.reason === 'capacity'
          ? cancelled
            ? L.droppedCancelledLine
            : L.droppedCapacityLine
          : L.droppedLine;
    return { ok: false, text };
  }
  if (p.status === 'forfeited') return { ok: false, text: L.forfeitedLine };
  const at = { tier: p.tier ?? 1, league: p.league ?? 1 };
  const base = p.rank
    ? L.placedLine({ tier: at.tier, title: leagueTitle(at), rank: p.rank })
    : leagueFullName(at);
  return { ok: true, text: p.forfeits ? `${base} · ${leagueForfeitsTag(p.forfeits)}` : base };
}

/** 리그가 열리지 않은 시즌인가(배치했는데 부가 하나도 없다). */
export const leagueCancelled = (data: Pick<LeagueResponse, 'tiers'>) =>
  !!data.tiers && data.tiers.length === 0;

type Outcome4 = NonNullable<NonNullable<LeagueMeResponse['placement']>['final']>['outcome'];
const outcomeLabel = (o: Outcome4) =>
  ({
    champion: L.outcomeChampion,
    promoted: L.outcomePromoted,
    stayed: L.outcomeStayed,
    relegated: L.outcomeRelegated,
    forfeited: L.outcomeForfeited,
  })[o];

/** T-11-444 결산 결과 알약 색(웹 · 앱 공통): 우승 · 승격은 good, 강등 · 기권 퇴출은 warn, 잔류는 기본. */
export const leagueOutcomeTone = (o: Outcome4): 'good' | 'warn' | null =>
  o === 'champion' || o === 'promoted' ? 'good' : o === 'stayed' ? null : 'warn';

/** T-11-418e 내 결산(14라운드 뒤). 결과 알약 · 최종 순위 · 받은 보상 · 다음 시즌 부 · 1부 우승 칭호 줄. 결산 전은 null. */
export function leagueFinalView(me: LeagueMeResponse | null, season: number) {
  const p = me?.placement;
  const f = p?.final;
  if (!p || !f) return null;
  const outcome = outcomeLabel(f.outcome);
  const reward = [
    ...(f.rerolls ? [L.rewardReroll({ n: f.rerolls })] : []),
    ...(f.scouts ? [L.rewardScout({ n: f.scouts })] : []),
    ...(f.boosts ? [L.rewardBoost({ n: f.boosts })] : []),
  ];
  return {
    outcome: f.outcome,
    label: outcome,
    line: L.finalLine({
      tier: p.tier ?? 1,
      title: leagueTitle({ tier: p.tier ?? 1, league: p.league ?? 1 }),
      rank: f.rank,
    }),
    reward: reward.length ? reward.join(' · ') : L.rewardNone,
    next: f.nextTier === null ? L.finalNextBottom : L.finalNext({ tier: f.nextTier }),
    title: f.outcome === 'champion' ? L.finalChampionTitle({ season }) : null,
  };
}
export type LeagueFinalView = NonNullable<ReturnType<typeof leagueFinalView>>;

export type LeaguePick = { tier: number; league: number };

/** 고를 수 있는 리그(1부 1리그부터). */
export const leagueChoices = (data: Pick<LeagueResponse, 'tiers'>): LeaguePick[] =>
  (data.tiers ?? []).flatMap((t) =>
    Array.from({ length: t.leagues }, (_, i) => ({ tier: t.tier, league: i + 1 })),
  );

/** 처음 보여 줄 리그: 내 리그, 없으면 1부 1리그. 배치 전이면 null. */
export function leagueDefaultPick(
  data: Pick<LeagueResponse, 'tiers'>,
  me: LeagueMeResponse | null,
): LeaguePick | null {
  const p = me?.placement;
  if (p && p.status !== 'dropped' && p.tier && p.league) return { tier: p.tier, league: p.league };
  return leagueChoices(data)[0] ?? null;
}

/**
 * 순위 칸의 표시: 1위는 승격권(1부는 우승), 7 · 8위는 강등권(맨 아래 부는 내려갈 곳이 없다). 7팀 리그는 7위만 강등권.
 * 승강 확정 규칙은 시즌 결산(4차)에서 정한다 — 여기선 지금 순위로 칠만 한다.
 */
export function leagueZone(
  rank: number,
  size: number,
  tier: number,
  bottomTier: number,
): 'up' | 'down' | null {
  if (rank === 1 && tier > 1) return 'up';
  if (tier < bottomTier && rank >= LEAGUE_SIZE - 1 && rank <= size) return 'down';
  return null;
}

/** 처음 보여 줄 라운드: 다음에 치를 라운드(다 끝났으면 마지막). */
export const leagueDefaultRound = (data: Pick<LeagueResponse, 'playedRounds' | 'league'>) =>
  Math.min(data.league.rounds.length, (data.playedRounds ?? 0) + 1);

/** T-11-540 순위표 일정의 마지막 라운드(시즌 길이에 따라 다르다). 경기가 없으면 0. */
export const leagueLastRound = (table: Pick<LeagueTableResponse, 'matches'>) =>
  table.matches.reduce((n, m) => Math.max(n, m.round), 0);

/** 한 라운드의 경기와 쉬는 팀(7팀 리그). */
export function leagueRound(table: LeagueTableResponse, round: number) {
  const matches = table.matches.filter((m) => m.round === round);
  const playing = new Set(matches.flatMap((m) => [m.homeTeamId, m.awayTeamId]));
  return { matches, resting: table.teams.filter((t) => !playing.has(t.teamId)) };
}

/** 경기 줄의 가운데: 끝났으면 스코어, 아니면 시각(KST HH:MM). */
export const leagueMatchMid = (m: LeagueMatch) =>
  m.played ? `${m.homeGoals ?? 0} : ${m.awayGoals ?? 0}` : kst(m.at).time;

// ───────── T-11-418d 확정 배지 · 리그 기록 · 마지막 라운드 동시 중계 ─────────

export type LeagueClinch = 'champion' | 'up' | 'safe' | 'down';

/** 강등권이 시작하는 순위(7위). 7팀 리그도 7위 한 팀만 강등권이다. */
const DOWN_FROM = LEAGUE_SIZE - 1;

/**
 * 남은 경기로 바뀔 수 없는 자리(우승 · 승격 · 잔류 · 강등 확정). 동률은 가르는 규칙(득실 · 다득점 …)을 미리 알 수 없어 따라잡힐
 * 수 있는 것으로 친다 — 그래서 확정이 실제보다 늦게 붙을 수는 있어도 틀리게 붙지는 않는다. 남은 경기에서 서로 맞붙는 두 팀이
 * 둘 다 이기는 경우도 셈에 넣으니 마찬가지로 보수적이다. 기권이 쌓여 남은 경기가 모두 기권패인 팀은 더 오르지 않는다.
 * 모든 경기가 끝나면 최종 순위대로 붙는다. 잔류는 강등이 있는 부(맨 아래 부가 아닌 곳)에만, 승격은 1부가 아닌 곳에만 붙는다.
 */
export function leagueClinches(
  table: Pick<LeagueTableResponse, 'standings' | 'matches'>,
  tier: number,
  bottomTier: number,
): Map<string, LeagueClinch> {
  const left = new Map<string, number>();
  for (const m of table.matches)
    if (!m.played)
      for (const id of [m.homeTeamId, m.awayTeamId]) left.set(id, (left.get(id) ?? 0) + 1);
  const done = left.size === 0;
  const max = (s: LeagueStanding) =>
    s.forfeits >= LEAGUE_FORFEIT_LIMIT ? s.pts : s.pts + 3 * (left.get(s.teamId) ?? 0);
  const relegation = tier < bottomTier;
  const out = new Map<string, LeagueClinch>();
  for (const s of table.standings) {
    const others = table.standings.filter((o) => o.teamId !== s.teamId);
    // 나보다 위로 끝날 수 있는 팀 수 · 반드시 위로 끝나는 팀 수.
    const best = done ? s.rank - 1 : others.filter((o) => max(o) >= s.pts).length;
    const worst = done ? s.rank - 1 : others.filter((o) => o.pts > max(s)).length;
    if (best === 0) out.set(s.teamId, tier === 1 ? 'champion' : 'up');
    else if (relegation && worst >= DOWN_FROM - 1) out.set(s.teamId, 'down');
    else if (relegation && best <= DOWN_FROM - 2) out.set(s.teamId, 'safe');
  }
  return out;
}

type Outcome = 'w' | 'd' | 'l';

/** 한 팀 쪽에서 본 끝난 경기 결과. 둘 다 기권한 경기(0:0으로 남는다)는 둘 다 패다. */
function outcomeOf(m: LeagueMatch, teamId: string): Outcome {
  const home = m.homeTeamId === teamId;
  const mine = (home ? m.homeGoals : m.awayGoals) ?? 0;
  const theirs = (home ? m.awayGoals : m.homeGoals) ?? 0;
  if (m.forfeit && mine === theirs) return 'l';
  return mine > theirs ? 'w' : mine < theirs ? 'l' : 'd';
}

export type LeagueRun = { teamId: string; n: number };

/**
 * 리그 기록: 가장 긴 연승 · 가장 긴 무패(라운드 순, 쉬는 라운드는 끊지 않는다). 두 경기 이상일 때만 싣고, 같으면 지금 순위가
 * 높은 팀.
 */
export function leagueRecords(table: Pick<LeagueTableResponse, 'standings' | 'matches'>): {
  winStreak: LeagueRun | null;
  unbeaten: LeagueRun | null;
} {
  const played = table.matches.filter((m) => m.played).sort((a, b) => a.round - b.round);
  const byRank = [...table.standings].sort((a, b) => a.rank - b.rank);
  let winStreak: LeagueRun | null = null;
  let unbeaten: LeagueRun | null = null;
  for (const s of byRank) {
    let w = 0;
    let u = 0;
    let bestW = 0;
    let bestU = 0;
    for (const m of played) {
      if (m.homeTeamId !== s.teamId && m.awayTeamId !== s.teamId) continue;
      const o = outcomeOf(m, s.teamId);
      w = o === 'w' ? w + 1 : 0;
      u = o === 'l' ? 0 : u + 1;
      bestW = Math.max(bestW, w);
      bestU = Math.max(bestU, u);
    }
    if (bestW >= 2 && bestW > (winStreak?.n ?? 0)) winStreak = { teamId: s.teamId, n: bestW };
    if (bestU >= 2 && bestU > (unbeaten?.n ?? 0)) unbeaten = { teamId: s.teamId, n: bestU };
  }
  return { winStreak, unbeaten };
}

/** 마지막 라운드 동시 중계를 열 수 있는가: 그 라운드를 다 치렀고 골 시각이 실려 있다. */
export function leagueFinalReady(table: Pick<LeagueTableResponse, 'matches'>) {
  const final = leagueLastRound(table);
  const last = table.matches.filter((m) => m.round === final);
  return last.length > 0 && last.every((m) => m.played && (m.forfeit || m.goals));
}

/** 동시 중계 시계의 끝(분). */
export const LEAGUE_LIVE_END = 90;

export type LeagueLiveRow = LeagueStanding & { move: number };

/**
 * 동시 중계의 minute분 상황: 마지막 라운드 경기마다 그때까지의 스코어와, 그 스코어로 다시 센 순위표. 마지막 라운드 전 순위에서
 * 몇 칸 움직였는지(move, 위로 +)도 붙인다. 기권 경기는 처음부터 결과대로다. 같은 승점은 득실 · 다득점, 그다음은 최종 순위로
 * 가른다(승자승 · 추첨은 화면에서 다시 세지 않는다).
 */
export function leagueLive(
  table: Pick<LeagueTableResponse, 'standings' | 'matches'>,
  minute: number,
) {
  const final = leagueLastRound(table);
  const last = table.matches.filter((m) => m.round === final);
  const scores = new Map(
    last.map((m) => {
      if (m.forfeit || !m.goals) return [m.id, { home: m.homeGoals ?? 0, away: m.awayGoals ?? 0 }];
      const upTo = m.goals.filter((g) => g.minute <= minute);
      return [
        m.id,
        {
          home: upTo.filter((g) => g.side === 'home').length,
          away: upTo.filter((g) => g.side === 'away').length,
        },
      ];
    }),
  );
  const finalRank = new Map(table.standings.map((s) => [s.teamId, s.rank]));
  const count = (withLast: boolean) => {
    const rows = new Map(
      table.standings.map((s) => [
        s.teamId,
        { ...s, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, rank: 0 },
      ]),
    );
    for (const m of table.matches) {
      if (!m.played) continue;
      const live = m.round === final;
      if (live && !withLast) continue;
      const sc = live ? scores.get(m.id)! : { home: m.homeGoals ?? 0, away: m.awayGoals ?? 0 };
      const view = { ...m, homeGoals: sc.home, awayGoals: sc.away };
      for (const [id, gf, ga] of [
        [m.homeTeamId, sc.home, sc.away],
        [m.awayTeamId, sc.away, sc.home],
      ] as const) {
        const r = rows.get(id);
        if (!r) continue;
        // 둘 다 기권하면 서로 0:3으로 진 것으로 센다(서버 순위표와 같다).
        const bothOut = m.forfeit && sc.home === sc.away;
        const o = outcomeOf(view, id);
        r.p++;
        r.gf += bothOut ? 0 : gf;
        r.ga += bothOut ? LEAGUE_FORFEIT_GOALS : ga;
        if (o === 'w') r.w++;
        else if (o === 'd') r.d++;
        else r.l++;
        r.pts += o === 'w' ? 3 : o === 'd' ? 1 : 0;
      }
    }
    const sorted = [...rows.values()].sort(
      (a, b) =>
        b.pts - a.pts ||
        b.gf - b.ga - (a.gf - a.ga) ||
        b.gf - a.gf ||
        finalRank.get(a.teamId)! - finalRank.get(b.teamId)!,
    );
    sorted.forEach((r, i) => (r.rank = i + 1));
    return sorted;
  };
  const before = new Map(count(false).map((r) => [r.teamId, r.rank]));
  const rows: LeagueLiveRow[] = count(true).map((r) => ({
    ...r,
    move: before.get(r.teamId)! - r.rank,
  }));
  return { scores, rows };
}

// ───────── T-11-444 신청 카드 단계별 노출 · 신청 확인 · 한국 시간 · 지난 시즌 결산 · 부별 승강 범례 ─────────

/** 단계 알약을 강조할지(접수 중 · 진행 중). 웹 · 앱의 홈 배너와 리그 화면 머리가 같이 쓴다. */
export const leaguePhaseActive = (phase: Phase) => phase === 'open' || phase === 'running';

/** 계정 상태: 아직 모름(불러오는 중 · 오류) · 로그인하지 않음 · 로그인한 구단주. */
export type LeagueAccount = 'unknown' | 'guest' | 'member';

export type LeagueEntryCard =
  | { kind: 'hidden' }
  | { kind: 'login'; text: string }
  | { kind: 'error'; text: string }
  | {
      kind: 'mine';
      /** 신청했는가(신청 완료 알약). */
      entered: boolean;
      /** 버튼: 신청(확인을 거친다) · 신청 취소(접수 중에만) · 없음. */
      action: 'enter' | 'withdraw' | null;
      /** 상태 아래 한 줄(배치 발표 · 마감 뒤 취소 불가 · 배치 대기 · 신청 안 함). */
      note: string | null;
      /** 접수 중 지금 내 팀 OVR. */
      ovr: string | null;
    };

/**
 * 신청 카드의 단계별 노출(웹 · 앱 공통). 로그인 안내는 접수 예정 · 접수 중에만, 계정 상태를 모르면 아무것도 그리지 않는다.
 * 내 신청을 불러오지 못하면 오류(다시 시도)로 막다른 길을 막는다. 신청한 뒤 접수가 끝나면(배치 대기) 취소할 수 없다고 적는다.
 */
export function leagueEntryCard(
  data: LeagueResponse,
  account: LeagueAccount,
  me: LeagueMeResponse | null,
  meFailed = false,
  now = Date.now(),
): LeagueEntryCard {
  const { phase, league } = data;
  if (account === 'unknown') return { kind: 'hidden' };
  if (account === 'guest')
    return phase === 'soon' || phase === 'open'
      ? { kind: 'login', text: L.loginToEnter }
      : { kind: 'hidden' };
  if (!me) return meFailed ? { kind: 'error', text: L.meFail } : { kind: 'hidden' };
  const at = leagueWhen(league.drawAt);
  const late = leagueLate(data, me);
  const ovr = me.team && (phase === 'open' || late) ? L.myOvr({ ovr: me.team.ovr }) : null;
  // T-11-564 늦은 참가: 다음 늦은 배치 전까지는 취소할 수 있다.
  if (late && me.lateDrawAt) {
    const lateAt = leagueWhen(me.lateDrawAt);
    return late === 'enter'
      ? {
          kind: 'mine',
          entered: false,
          action: 'enter',
          note: L.lateEnterNote({ at: lateAt }),
          ovr,
        }
      : {
          kind: 'mine',
          entered: true,
          action: now < Date.parse(me.lateDrawAt) ? 'withdraw' : null,
          note: L.lateWaiting({ at: lateAt }),
          ovr,
        };
  }
  if (me.entry) {
    const note =
      phase === 'open'
        ? L.enteredNote({ at })
        : phase === 'closed'
          ? L.entryLocked({ at })
          : me.placement
            ? null
            : L.drawPending;
    return { kind: 'mine', entered: true, action: phase === 'open' ? 'withdraw' : null, note, ovr };
  }
  if (me.canEnter)
    return { kind: 'mine', entered: false, action: 'enter', note: L.enteredNote({ at }), ovr };
  return {
    kind: 'mine',
    entered: false,
    action: null,
    note: phase === 'soon' ? null : L.notEntered,
    ovr,
  };
}

/** 신청 확인 창: 참가 자격 · 기권 규칙 · 취소 마감(T-11-564 늦은 참가는 다음 늦은 배치 전까지). */
export const leagueEnterAsk = (data: LeagueResponse, me: LeagueMeResponse | null = null) => ({
  title: L.enterAskTitle,
  lines: [
    ...leagueEntryRules(data, me),
    leagueLate(data, me) && me?.lateDrawAt
      ? L.lateAskDeadline({ at: leagueWhen(me.lateDrawAt) })
      : L.enterAskDeadline({ until: leagueUntil(data.league.closesAt) }),
  ],
});

/** 라운드 경기 시각 "11월 7일 13:00 한국 시간"(경기가 없으면 null). */
export const leagueRoundAt = (matches: readonly Pick<LeagueMatch, 'at'>[]) => {
  const times = [...new Set(matches.map((m) => m.at))].sort();
  const at = times[0];
  if (!at) return null;
  if (times.length < 2) return L.roundAt({ when: leagueWhen(at) });
  return L.roundRange({ date: leagueDate(at), from: kst(at).time, to: kst(times.at(-1)!).time });
};

/** T-11-640 한 라운드의 경기를 시각별로 묶는다(이른 시각부터). */
export function leagueRoundSlots<M extends Pick<LeagueMatch, 'at'>>(matches: readonly M[]) {
  const slots = new Map<string, M[]>();
  for (const m of [...matches].sort((a, b) => a.at.localeCompare(b.at)))
    slots.set(m.at, [...(slots.get(m.at) ?? []), m]);
  return [...slots].map(([at, list]) => ({ at, time: kst(at).time, matches: list }));
}

/** 시각별로 묶은 줄의 가운데: 끝난 경기는 스코어, 아니면 vs. */
export const leagueSlotMid = (m: LeagueMatch) =>
  m.played ? `${m.homeGoals ?? 0} : ${m.awayGoals ?? 0}` : 'vs';

/** T-11-640 순위표 위 '내 경기': 내가 뛴 가장 최근 경기와 다음 경기. 내 리그가 아니면 null. */
/** T-11-965 경기 전 예상을 내 팀 기준 승 · 무 · 패로(서버는 홈 기준). 예상이 없으면 null. */
export function leagueMyOdds(m: Pick<LeagueMatch, 'odds'>, home: boolean) {
  const o = m.odds;
  if (!o) return null;
  return { win: home ? o.home : o.away, draw: o.draw, loss: home ? o.away : o.home };
}

export function leagueMyMatches(
  table: Pick<LeagueTableResponse, 'matches' | 'teams'>,
  mineId: string | null,
) {
  if (!mineId || !table.teams.some((t) => t.teamId === mineId)) return null;
  const mine = table.matches
    .filter((m) => m.homeTeamId === mineId || m.awayTeamId === mineId)
    .sort((a, b) => a.round - b.round);
  const name = (id: string) => table.teams.find((t) => t.teamId === id)?.name ?? C.tbd;
  const side = (m: LeagueMatch) => {
    const home = m.homeTeamId === mineId;
    const us = (home ? m.homeGoals : m.awayGoals) ?? 0;
    const them = (home ? m.awayGoals : m.homeGoals) ?? 0;
    return {
      match: m,
      opponent: name(home ? m.awayTeamId : m.homeTeamId),
      side: home ? L.fixtureHome : L.fixtureAway,
      score: `${us} : ${them}`,
      result: us > them ? ('w' as const) : us < them ? ('l' as const) : ('d' as const),
      when: leagueWhen(m.at),
      watch: m.played && !m.forfeit,
      /** T-11-965 경기 전 예상(내 팀 기준). 명단이 잠기기 전 · 기권 경기는 null. */
      odds: leagueMyOdds(m, home),
    };
  };
  const last = mine.filter((m) => m.played).at(-1);
  const next = mine.find((m) => !m.played);
  if (!last && !next) return null;
  return { last: last ? side(last) : null, next: next ? side(next) : null };
}

export interface LeagueFixtureRow {
  round: number;
  day: string;
  state: 'done' | 'now' | 'later';
  /** 내 경기(내 리그를 볼 때). 쉬는 라운드면 rest. */
  mine:
    | null
    | { rest: true }
    | {
        rest: false;
        opponent: string;
        side: string;
        /** 끝났으면 스코어(내 쪽 먼저), 아니면 경기 시각. */
        mid: string;
        /** 눌러서 바로 볼 수 있는 경기(끝났고 기권이 아닌 경기). */
        watch: LeagueMatch | null;
        result: 'w' | 'd' | 'l' | null;
      };
}

/** T-11-640 시즌 일정 시트의 줄. 순위표 응답에 전 라운드가 있어 더 부르지 않는다. */
export function leagueFixtureRows(
  table: Pick<LeagueTableResponse, 'matches' | 'teams'>,
  mineId: string | null,
  thisRound: number,
): LeagueFixtureRow[] {
  const isMine = !!mineId && table.teams.some((t) => t.teamId === mineId);
  const name = (id: string) => table.teams.find((t) => t.teamId === id)?.name ?? C.tbd;
  const byRound = new Map<number, LeagueMatch[]>();
  for (const m of table.matches) byRound.set(m.round, [...(byRound.get(m.round) ?? []), m]);
  return [...byRound.keys()]
    .sort((a, b) => a - b)
    .map((round) => {
      const list = byRound.get(round)!;
      const first = [...list].sort((a, b) => a.at.localeCompare(b.at))[0]!;
      const wd = L.weekday({ d: new Date(Date.parse(first.at) + KST_MS).getUTCDay() });
      const day = L.fixtureDay({ date: leagueDate(first.at), wd });
      const state: LeagueFixtureRow['state'] =
        round === thisRound ? 'now' : list.every((m) => m.played) ? 'done' : 'later';
      if (!isMine) return { round, day, state, mine: null };
      const m = list.find((x) => x.homeTeamId === mineId || x.awayTeamId === mineId);
      if (!m) return { round, day, state, mine: { rest: true as const } };
      const home = m.homeTeamId === mineId;
      const us = (home ? m.homeGoals : m.awayGoals) ?? 0;
      const them = (home ? m.awayGoals : m.homeGoals) ?? 0;
      return {
        round,
        day,
        state,
        mine: {
          rest: false as const,
          opponent: name(home ? m.awayTeamId : m.homeTeamId),
          side: home ? L.fixtureHome : L.fixtureAway,
          mid: m.played ? `${us} : ${them}` : kst(m.at).time,
          watch: m.played && !m.forfeit ? m : null,
          result: !m.played
            ? null
            : us > them
              ? ('w' as const)
              : us < them
                ? ('l' as const)
                : ('d' as const),
        },
      };
    });
}

/** 지난 시즌 내 결산(다음 시즌 배치 전, 서버가 lastFinal을 실을 때만). */
export function leagueLastFinalView(me: LeagueMeResponse | null) {
  const f = me?.lastFinal;
  if (!f) return null;
  return {
    outcome: f.outcome,
    title: L.lastFinalTitle({ season: f.season }),
    label: outcomeLabel(f.outcome),
    line: L.finalLine({ tier: f.tier, title: leagueTitle(f), rank: f.rank }),
    next: f.nextTier === null ? L.lastFinalNextBottom : L.lastFinalNext({ tier: f.nextTier }),
  };
}

/** 순위표 범례: 이 부에 승격권 · 강등권이 있는지와 이 부에 맞는 승강 한 줄. */
export function leagueLegend(tier: number, bottomTier: number) {
  const move =
    bottomTier <= 1
      ? L.moveSolo
      : tier === 1
        ? L.moveTop({ down: 2 })
        : tier >= bottomTier
          ? L.moveBottom({ up: tier - 1 })
          : L.moveMid({ up: tier - 1, down: tier + 1 });
  return { up: tier > 1, down: tier < bottomTier, move };
}

/** 내 줄에 붙이는 자리 이름(승격권 · 강등권). 확정 배지가 있으면 그쪽이 먼저라 null. */
export const leagueZoneLabel = (zone: 'up' | 'down' | null, clinched: boolean) =>
  clinched || !zone ? null : zone === 'up' ? L.zoneUp : L.zoneDown;

/** T-11-640 리그 우승 트로피 받침대 글자: 구단주 닉네임, 없으면 시즌('S1'). */
export const leagueHonorPlate = (h: { owner: string | null; season: number }) =>
  h.owner?.trim() || `S${h.season}`;
