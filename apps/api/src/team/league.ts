import { leagueKo } from './leagueCopy.js';
import { planLeagueNotifications } from './leagueNotifications.js';
import { kstHm } from '../time.js';
export * from './leagueRead.js';
import {
  MATCH_COLS,
  leagueStateOf,
  leagueEntriesOf,
  tiersOf,
  inLeague,
  leagueProgress,
  leagueTable,
  type LeagueEntryRow,
  type LeagueMatchRow,
  type LeagueStateRow,
} from './leagueRead.js';
import { CUP_LOCK_MIN } from '@offside/contracts/cup';
import {
  LEAGUE_FILL_PROMOTE_SCOUTS,
  LEAGUE_FORFEIT_GOALS,
  LEAGUE_FORFEIT_LIMIT,
  LEAGUE_LATE_MAX_LEAGUES,
  LEAGUE_MIN_SIZE,
  LEAGUE_SIZE,
  leagueFixtures,
  leagueLateSlotAt,
  leagueOutcome,
  leaguePyramid,
  leagueReward,
  leagueRoundPairs,
  leagueSeedOrder,
  type LeagueDef,
  type LeagueOutcome,
  leagueKickoffAt,
  leagueTeamSeason,
} from '@offside/contracts/league';

import { leagueTitleIdOf, TITLE_STAGES } from '@offside/contracts/owner-title';
import { and, asc, eq, gt, inArray, isNull, lte, sql } from 'drizzle-orm';
import { cupKo } from '../cupText.js';
import type { Db } from '../db/client.js';
import { newId } from '../db/ids.js';
import { leagueEntries, leagueMatches, leagueState, ownerTeams, profiles } from '../db/schema.js';

import { leagueMatchBalanceOf } from '../db/repos/balance.js';
import { grantItemStatement } from '../db/repos/itemShop.js';
import { eventNotificationStatements } from '../push/events.js';
import { drawGroups, rngFrom } from './cupRules.js';
import { currentLeague, saveLeagueCycle } from './leagueSchedule.js';
import { buildLeagueNews } from './leagueNews.js';
import {
  playableCardsSql,
  playableCount,
  type OwnerTeamRow,
  type PlayableCard,
} from '../db/repos/ownerTeams.js';
import { FATIGUE_LOOKBACK, startStreaks, withFatigue, type PlayedLeagueMatch } from './fatigue.js';
import { lineupsOf, matchDetailOf } from './match.js';
import { filledCount, matchOdds, oddsPercent, SIM, simulateMatch } from './sim.js';

// T-11-418b 오프사이드 리그 진행(5분 cron). 컵(team/cup.ts)처럼 한 번에 한 단계만 하고 끝낸다 — 실패하면 다음 cron이
// 같은 단계를 다시 한다. 배치: league_state 기본키가 두 번 배치하지 않게 막는다. 경기: played_at IS NULL. 알림:
// league_entries.notified_round(-2 배치 안내 보냄 · -1 배치 결과 보낼 차례 · 0 보냄 · n n라운드 결과 보냄)와 source_key.

/** 배치 안내(자격이 모자란 신청에 한 번)는 배치 하루 전부터. */
export const LEAGUE_REMIND_MS = 24 * 3600_000;
/**
 * cron 한 번에 치르는 리그 경기 수. 경기마다 명단 쿼리 2번이라 컵 예산(32경기)과 합쳐도 D1 호출당 쿼리 상한(1000) 안에
 * 든다. 300팀(150경기) 라운드는 cron 4번(20분)에 나눠 치른다. 팀을 한 번에 읽으므로 바인드 변수 상한(100)도 넘지 않는다.
 */
export const LEAGUE_MATCHES_PER_TICK = 40;
/** T-11-644 명단 잠금 안내는 잠금 1시간 전부터(경기 2시간 전). */
export const LEAGUE_LINEUP_REMIND_MS = 60 * 60_000;
/** 선발 자리 수. 빈 자리는 유스 선수가 뛴다. */
const TEAM_SLOTS = 11;
/** cron 한 번에 보내는 알림 수(알림 하나에 문장 2~3개). */
export const LEAGUE_NOTICES_PER_TICK = 100;
/** json_each 한 문장에 넣는 행 수(바인드 값 하나의 크기를 작게). */
const JSON_CHUNK = 300;

const notify = (
  d1: D1Database,
  profileId: string,
  sourceKey: string,
  title: string,
  body: string,
  now: string,
  push = true,
) =>
  eventNotificationStatements(
    d1,
    {
      profileId,
      sourceKey,
      topic: 'league',
      now,
      content: { kind: 'team', title, body, target: { type: 'screen', screen: 'home' } },
    },
    // 원본 중복은 source_key가 막는다.
    { sql: '1' },
    { push },
  );

/** KST 'HH:MM'. */

function chunks<T>(xs: readonly T[], n = JSON_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

// ───────── 단계별 쓰기 ─────────

/**
 * 배치 하루 전: 아직 그 시즌 팀 선발이 자격 수에 못 미치는 신청에 한 번 알린다(notified_round 0 → -2). 한 cron에
 * LEAGUE_NOTICES_PER_TICK명씩.
 */
export async function remindLeague(db: Db, league: LeagueDef, now: string) {
  const d1 = db.$client;
  const { results } = await d1
    .prepare(
      `SELECT e.profile_id AS profileId, COALESCE(t.filled, 0) AS filled
       FROM league_entries e LEFT JOIN owner_teams t ON t.profile_id = e.profile_id AND t.season = ?
       WHERE e.season = ? AND e.status = 'active' AND e.notified_round = 0 AND COALESCE(t.filled, 0) < ?
       LIMIT ?`,
    )
    .bind(leagueTeamSeason(league), league.season, league.minFilled, LEAGUE_NOTICES_PER_TICK)
    .all<{ profileId: string; filled: number }>();
  if (!results.length) return 0;
  const stmts: D1PreparedStatement[] = [];
  for (const r of results)
    stmts.push(
      d1
        .prepare(
          `UPDATE league_entries SET notified_round = -2, updated_at = ? WHERE season = ? AND profile_id = ? AND notified_round = 0`,
        )
        .bind(now, league.season, r.profileId),
      ...notify(
        d1,
        r.profileId,
        `league:${league.season}:remind`,
        cupKo('leagueRemindTitle'),
        cupKo('leagueRemindBody', {
          season: leagueTeamSeason(league),
          n: league.minFilled,
          filled: r.filled,
        }),
        now,
      ),
    );
  await d1.batch(stmts);
  return results.length;
}

/**
 * 경기에 나설 수 있는 팀(경기 처리와 1시간 전 알림이 같이 쓴다): 신청이 살아 있고 기권이 한도 밑이며, 그 리그 시즌의 같은
 * 구단주 팀이어야 한다. 아니면 그 쪽은 0:3 기권패다. forfeits는 이번 cron에서 늘어난 기권까지 센 수(따라잡기)다.
 */
function fieldedTeam<T extends Pick<OwnerTeamRow, 'season' | 'profileId'>>(
  league: LeagueDef,
  e: LeagueEntryRow | undefined,
  t: T | undefined,
  forfeits = e?.forfeits ?? 0,
): T | undefined {
  const fine =
    e?.status === 'active' &&
    forfeits < LEAGUE_FORFEIT_LIMIT &&
    t &&
    t.season === leagueTeamSeason(league) &&
    t.profileId === e.profileId;
  return fine ? t : undefined;
}

/** T-11-801 1시간 전 알림 본문. filled는 경기 때처럼 센 실제 선발 수, forfeits는 지금까지 쌓인 기권 수. */
function lineupBody(
  league: LeagueDef,
  round: number,
  at: string,
  filled: number,
  forfeits: number,
) {
  const time = kstHm(at);
  const lock = kstHm(new Date(Date.parse(at) - CUP_LOCK_MIN * 60_000).toISOString());
  if (filled >= TEAM_SLOTS) return cupKo('leagueLineupBody', { round, time, lock });
  if (filled >= league.minFilled)
    return cupKo('leagueLineupShortBody', { round, time, lock, filled });
  // 자격 수보다 적으면 이 경기는 0:3 기권패다. 이번 기권이 한도에 닿으면 남은 경기도 모두 기권패(퇴출)다.
  const vars = { round, time, lock, filled, min: league.minFilled, limit: LEAGUE_FORFEIT_LIMIT };
  const n = forfeits + 1;
  return n < LEAGUE_FORFEIT_LIMIT
    ? cupKo('leagueLineupForfeitBody', { ...vars, n, left: LEAGUE_FORFEIT_LIMIT - n })
    : cupKo('leagueLineupLastBody', vars);
}

/**
 * T-11-644 명단 잠금 안내: 잠금(경기 CUP_LOCK_MIN분 전) LEAGUE_LINEUP_REMIND_MS 전부터 잠금 전까지, 그 시각 경기에 나가는 리그
 * 팀에 한 번 알린다(쉬는 팀은 경기가 없어 잠기지 않는다). 경기 시각마다 app_meta에 보낸 표시를 남겨 다음 cron이 다시 보내지 않는다.
 * T-11-801 선발은 저장된 filled(카드가 팔려도 줄지 않는다)가 아니라 경기 때처럼(fieldedTeam · playableCount) 실제로 서는 선수로
 * 센다. 그 시각 두 팀 행과 선발 카드는 팀 수와 상관없이 쿼리 하나로 읽는다(경기 시각 인덱스 · 팀 · 카드 기본키).
 */
export async function remindLineups(
  db: Db,
  league: LeagueDef,
  entries: readonly LeagueEntryRow[],
  now: string,
) {
  const d1 = db.$client;
  const lockAt = Date.parse(now) + CUP_LOCK_MIN * 60_000;
  const { results: slots } = await d1
    .prepare(
      `SELECT DISTINCT at FROM league_matches
       WHERE season = ? AND at > ? AND at <= ? AND played_at IS NULL`,
    )
    .bind(
      league.season,
      new Date(lockAt).toISOString(),
      new Date(lockAt + LEAGUE_LINEUP_REMIND_MS).toISOString(),
    )
    .all<{ at: string }>();
  if (!slots.length) return 0;
  const markOf = (at: string) => `league_lineup:${league.season}:${at}`;
  const { results: done } = await d1
    .prepare(`SELECT key FROM app_meta WHERE key IN (${slots.map(() => '?').join(', ')})`)
    .bind(...slots.map((s) => markOf(s.at)))
    .all<{ key: string }>();
  const sent = new Set(done.map((r) => r.key));
  const todo = slots.find((s) => !sent.has(markOf(s.at)));
  if (!todo) return 0;
  // 한 시각에 나가는 팀은 전체 리그 팀을 경기 시각 수로 나눈 만큼(마지막 라운드는 모두)이라 한 번에 보낸다. 팀이 지워졌으면
  // 팀 칸이 비어 기권패로 센다.
  const { results } = await d1
    .prepare(
      `WITH sides AS (
         SELECT round, home_team_id AS team_id FROM league_matches
         WHERE season = ?1 AND at = ?2 AND played_at IS NULL
         UNION ALL
         SELECT round, away_team_id FROM league_matches
         WHERE season = ?1 AND at = ?2 AND played_at IS NULL
       )
       SELECT s.round AS round, s.team_id AS teamId, t.profile_id AS profileId, t.season AS season,
         t.slots_json AS slotsJson, ${playableCardsSql('t.slots_json')} AS cardsJson
       FROM sides s LEFT JOIN owner_teams t ON t.id = s.team_id`,
    )
    .bind(league.season, todo.at)
    .all<{
      round: number;
      teamId: string;
      profileId: string | null;
      season: number | null;
      slotsJson: string | null;
      cardsJson: string | null;
    }>();
  const byTeam = new Map(entries.filter(inLeague).map((e) => [e.teamId!, e]));
  const stmts: D1PreparedStatement[] = [];
  let told = 0;
  for (const r of results) {
    const e = byTeam.get(r.teamId);
    // 기권 처리된 팀은 남은 경기가 모두 기권패라 알리지 않는다.
    if (e?.status !== 'active') continue;
    const row =
      r.profileId !== null && r.season !== null && r.slotsJson !== null
        ? { profileId: r.profileId, season: r.season, slotsJson: r.slotsJson }
        : undefined;
    const team = fieldedTeam(league, e, row);
    const cards = new Map(
      (JSON.parse(r.cardsJson ?? '[]') as (PlayableCard & { id: string })[]).map((c) => [c.id, c]),
    );
    const filled = team ? playableCount(team, cards, leagueTeamSeason(league)) : 0;
    stmts.push(
      ...notify(
        d1,
        e.profileId,
        `league:${league.season}:lineup:r${r.round}`,
        cupKo('leagueLineupTitle'),
        lineupBody(league, r.round, todo.at, filled, e.forfeits),
        now,
      ),
    );
    told++;
  }
  stmts.push(
    d1
      .prepare('INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING')
      .bind(markOf(todo.at), now),
  );
  await d1.batch(stmts);
  return told || 1;
}

/** T-11-418e 같은 구단주의 지난 시즌 리그 결산(결과가 있는 것만). */
async function previousResults(db: Db, season: number) {
  const rows = await db
    .select({
      profileId: leagueEntries.profileId,
      tier: leagueEntries.tier,
      rank: leagueEntries.finalRank,
      outcome: leagueEntries.outcome,
    })
    .from(leagueEntries)
    .where(eq(leagueEntries.season, season - 1));
  return new Map(
    rows.flatMap((r) =>
      r.tier !== null && r.rank !== null && r.outcome
        ? [
            [
              r.profileId,
              { tier: r.tier, rank: r.rank, outcome: r.outcome as LeagueOutcome },
            ] as const,
          ]
        : [],
    ),
  );
}

/**
 * 배치: 그 시즌 팀 선발이 자격 수 이상인 신청을 부에 나누고(1부 1리그 · 2부 2리그 …), 부 안에서는 컵 조 추첨처럼 OVR
 * 포트로 리그를 고른다. 리그마다 14라운드 경기를 한 번에 만든다. 지난 시즌 결산이 있으면(T-11-418e) 승격 · 잔류 · 강등대로,
 * 새 팀은 OVR로 3부까지(leagueSeedOrder), 없으면(첫 시즌) OVR 순으로 나눈다. 빈자리를 채우며 위 부로 올라간 팀은 프리미엄
 * 스카우트권을 받는다. 자격이 모자라거나 리그를 꾸리고 남은 신청은 dropped. 알림은 다음 cron들이 나눠 보낸다.
 */
export async function drawLeague(db: Db, league: LeagueDef, now: string) {
  const d1 = db.$client;
  const rows = await db
    .select({ entry: leagueEntries, team: ownerTeams })
    .from(leagueEntries)
    .innerJoin(profiles, eq(profiles.id, leagueEntries.profileId))
    .leftJoin(
      ownerTeams,
      and(
        eq(ownerTeams.profileId, leagueEntries.profileId),
        eq(ownerTeams.season, leagueTeamSeason(league)),
      ),
    )
    .where(and(eq(leagueEntries.season, league.season), eq(leagueEntries.status, 'active')));
  const seed = crypto.randomUUID();
  const { atkK } = await leagueMatchBalanceOf(db);
  const lot = rngFrom(`${seed}:order`);
  const prev = await previousResults(db, league.season);
  const byOvr = rows
    .filter((r) => r.team && r.team.filled >= league.minFilled)
    .map((r) => ({
      ...r,
      team: r.team!,
      lot: lot(),
      id: r.team!.id,
      ovr: r.team!.ovr,
      prev: prev.get(r.entry.profileId) ?? null,
    }))
    .sort((a, b) => b.team.ovr - a.team.ovr || a.lot - b.lot);
  const ok = byOvr.some((r) => r.prev) ? leagueSeedOrder(byOvr) : byOvr;
  const pyramid = leaguePyramid(ok.length);
  const used = ok.length - pyramid.dropped;
  const place = new Map<string, { tier: number; leagueNo: number }>();
  let at = 0;
  for (const t of pyramid.tiers) {
    const slice = ok.slice(at, at + t.teams);
    at += t.teams;
    const grp = drawGroups(
      slice.map((r) => ({ teamId: r.team.id, ovr: r.team.ovr })),
      t.leagues,
      `${seed}:${t.tier}`,
    );
    for (const r of slice) place.set(r.team.id, { tier: t.tier, leagueNo: grp.get(r.team.id)! });
  }
  // 배치 안 된 신청: 자격이 모자람(팀 기록 없음) · 리그를 꾸리고 남음(팀 기록 있음).
  const left = new Set(ok.slice(used).map((r) => r.entry.profileId));
  const updates = rows.map((r) => {
    const p = r.team ? place.get(r.team.id) : undefined;
    const keep = p || left.has(r.entry.profileId);
    return {
      p: r.entry.profileId,
      s: p ? 'active' : 'dropped',
      t: keep ? r.team!.id : null,
      n: keep ? r.team!.name : null,
      m: keep ? r.team!.manager : null,
      o: keep ? r.team!.ovr : null,
      tier: p?.tier ?? null,
      no: p?.leagueNo ?? null,
    };
  });
  const matches: unknown[][] = [];
  for (const t of pyramid.tiers)
    for (let no = 1; no <= t.leagues; no++) {
      // 리그 안 순서는 OVR 높은 순(같으면 팀 id) — 일정이 입력 순서에 기대지 않게.
      const members = ok
        .filter(
          (r) => place.get(r.team.id)?.tier === t.tier && place.get(r.team.id)?.leagueNo === no,
        )
        .sort((a, b) => b.team.ovr - a.team.ovr || a.team.id.localeCompare(b.team.id))
        .map((r) => r.team.id);
      // T-11-540 시즌 마감 전날까지 한 바퀴(14라운드) 일정을 되풀이한다.
      const cycle = leagueFixtures(members);
      league.rounds.forEach((at, r) => {
        const pairs = leagueRoundPairs(cycle, r);
        const last = r === league.rounds.length - 1;
        pairs.forEach(([home, away], slot) =>
          matches.push([
            newId('lgm'),
            t.tier,
            no,
            r + 1,
            slot,
            home,
            away,
            leagueKickoffAt(at, r + 1, slot, pairs.length, last),
          ]),
        );
      });
    }
  const stmts: D1PreparedStatement[] = [
    d1
      .prepare(
        `INSERT INTO league_state (season, seed, tiers_json, drawn_at, done_at, atk_k) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      // T-11-965 이 시즌 경기의 공격 계수를 지금 밸런스로 고정한다(바꾼 값은 다음 리그 시즌부터).
      .bind(league.season, seed, JSON.stringify(pyramid.tiers), now, null, atkK),
  ];
  for (const part of chunks(updates))
    stmts.push(
      d1
        .prepare(
          `UPDATE league_entries SET status = j.s, team_id = j.t, name = j.n, manager = j.m, ovr = j.o, tier = j.tier,
             league_no = j.no, notified_round = -1, updated_at = ?
           FROM (SELECT value ->> 'p' AS p, value ->> 's' AS s, value ->> 't' AS t, value ->> 'n' AS n,
                   value ->> 'm' AS m, value ->> 'o' AS o, value ->> 'tier' AS tier, value ->> 'no' AS no
                 FROM json_each(?)) AS j
           WHERE league_entries.season = ? AND league_entries.profile_id = j.p AND league_entries.status = 'active'`,
        )
        .bind(now, JSON.stringify(part), league.season),
    );
  // 빈자리 승격: 지난 결과로 갈 부(1위는 한 부 위, 나머지는 그 부)보다 위에 배치됐다. 배치 묶음이 한 번만 커밋되므로(league_state
  // 기본 키) 따로 막을 줄이 필요 없다.
  for (const r of ok) {
    const p = place.get(r.team.id);
    const target = r.prev && (r.prev.outcome === 'promoted' ? r.prev.tier - 1 : r.prev.tier);
    if (!p || !target || r.prev!.outcome === 'forfeited' || p.tier >= target) continue;
    stmts.push(
      grantItemStatement(d1, r.entry.profileId, 'scout', LEAGUE_FILL_PROMOTE_SCOUTS, now, {
        sql: '1',
      }),
      ...notify(
        d1,
        r.entry.profileId,
        `league:${league.season}:fill`,
        cupKo('leagueFillTitle'),
        leagueKo(league, 'leagueFillBody', {
          season: league.season,
          tier: p.tier,
          s: LEAGUE_FILL_PROMOTE_SCOUTS,
        }),
        now,
        false,
      ),
    );
  }
  for (const part of chunks(matches))
    stmts.push(
      d1
        .prepare(
          `INSERT OR IGNORE INTO league_matches (id, season, tier, league_no, round, slot, home_team_id, away_team_id, at)
           SELECT value ->> 0, ?, value ->> 1, value ->> 2, value ->> 3, value ->> 4, value ->> 5, value ->> 6, value ->> 7
           FROM json_each(?)`,
        )
        .bind(league.season, JSON.stringify(part)),
    );
  await d1.batch(stmts);
  return { placed: used, dropped: rows.length - used, leagues: pyramid.tiers.length };
}

/**
 * T-11-564 늦은 참가 배치(leagueLateSlots: 첫 배치 뒤 매주 같은 시각부터 그날 첫 라운드 전까지). 아직 리그에 들지 않은 신청
 * 중 그 시즌 팀 선발이 자격 수 이상인 팀을 신청 순으로 7~8팀 리그로 묶어 맨 아래 부에 더한다(맨 아래 부가 1부면 2부를 연다).
 * 새 리그는 그날 첫 라운드부터 시즌 끝까지 한 바퀴 일정을 처음부터 되풀이하고, 돌고 있는 리그 · 순위는 건드리지 않는다.
 * 리그를 꾸리지 못한 팀은 다음 배치를 기다리고, 마지막 배치였으면 빠진다(dropped). 겹친 cron은 tiers_json을 먼저 바꾼 쪽만
 * 쓴다: 모든 쓰기가 새 tiers_json이 저장됐는지 확인한다. 쓴 신청 수를 돌려준다.
 */
export async function lateDrawLeague(
  db: Db,
  league: LeagueDef,
  state: LeagueStateRow,
  now: string,
) {
  const slot = leagueLateSlotAt(league, now);
  const tiers = tiersOf(state);
  const bottom = tiers.at(-1);
  if (!slot || !bottom) return 0;
  const rows = await db
    .select({ entry: leagueEntries, team: ownerTeams })
    .from(leagueEntries)
    .innerJoin(profiles, eq(profiles.id, leagueEntries.profileId))
    .leftJoin(
      ownerTeams,
      and(
        eq(ownerTeams.profileId, leagueEntries.profileId),
        eq(ownerTeams.season, leagueTeamSeason(league)),
      ),
    )
    .where(
      and(
        eq(leagueEntries.season, league.season),
        eq(leagueEntries.status, 'active'),
        isNull(leagueEntries.tier),
      ),
    );
  if (!rows.length) return 0;
  const tier = Math.max(2, bottom.tier);
  const had = tiers.find((t) => t.tier === tier);
  const ready = rows
    .filter((r) => r.team && r.team.filled >= league.minFilled)
    .sort(
      (a, b) =>
        a.entry.createdAt.localeCompare(b.entry.createdAt) ||
        a.entry.profileId.localeCompare(b.entry.profileId),
    );
  // leaguePyramid와 같은 나눔(7~8팀 리그), 한 부의 리그 수 상한 안에서.
  let k = Math.ceil(ready.length / LEAGUE_SIZE);
  if (k * LEAGUE_MIN_SIZE > ready.length) k = Math.floor(ready.length / LEAGUE_SIZE);
  k = Math.max(0, Math.min(k, 2 ** (tier - 1) + LEAGUE_LATE_MAX_LEAGUES - (had?.leagues ?? 0)));
  const used = ready.slice(0, Math.min(ready.length, k * LEAGUE_SIZE));
  if (!used.length && !slot.last) return 0;
  const base = had?.leagues ?? 0;
  const grp = used.length
    ? drawGroups(
        used.map((r) => ({ teamId: r.team!.id, ovr: r.team!.ovr })),
        k,
        `${state.seed}:late:${slot.at}`,
      )
    : new Map<string, number>();
  const placed = new Map(used.map((r) => [r.team!.id, base + grp.get(r.team!.id)!]));
  const next = !used.length
    ? tiers
    : had
      ? tiers.map((t) =>
          t.tier === tier ? { ...t, leagues: t.leagues + k, teams: t.teams + used.length } : t,
        )
      : [...tiers, { tier, leagues: k, teams: used.length }];
  const nextJson = JSON.stringify(next);
  const usedIds = new Set(used.map((r) => r.entry.profileId));
  const updates = rows.flatMap((r) => {
    const no = r.team ? placed.get(r.team.id) : undefined;
    // 마지막 배치가 아니면 리그에 못 든 신청은 그대로 다음 배치를 기다린다.
    if (!no && !slot.last) return [];
    // 자격은 갖췄는데 리그를 꾸리지 못하고 빠지면 팀 기록을 남긴다(빠진 이유: 팀 수).
    const keep = !!no || (!usedIds.has(r.entry.profileId) && ready.includes(r));
    return [
      {
        p: r.entry.profileId,
        s: no ? 'active' : 'dropped',
        t: keep ? r.team!.id : null,
        n: keep ? r.team!.name : null,
        m: keep ? r.team!.manager : null,
        o: keep ? r.team!.ovr : null,
        tier: no ? tier : null,
        no: no ?? null,
      },
    ];
  });
  const matches: unknown[][] = [];
  for (let i = 1; i <= k; i++) {
    const members = used
      .filter((r) => placed.get(r.team!.id) === base + i)
      .sort((a, b) => b.team!.ovr - a.team!.ovr || a.team!.id.localeCompare(b.team!.id))
      .map((r) => r.team!.id);
    const cycle = leagueFixtures(members);
    // T-11-640 기존 리그와 같은 경기 시각 분산(라운드마다 돌림 · 마지막 라운드는 모두 맨 끝 시각).
    for (let r = slot.firstRound - 1; r < league.rounds.length; r++) {
      const pairs = leagueRoundPairs(cycle, r - (slot.firstRound - 1));
      const last = r === league.rounds.length - 1;
      pairs.forEach(([home, away], s) =>
        matches.push([
          newId('lgm'),
          tier,
          base + i,
          r + 1,
          s,
          home,
          away,
          leagueKickoffAt(league.rounds[r]!, r + 1, s, pairs.length, last),
        ]),
      );
    }
  }
  const d1 = db.$client;
  const guard = 'EXISTS (SELECT 1 FROM league_state WHERE season = ? AND tiers_json = ?)';
  const stmts: D1PreparedStatement[] = [
    d1
      .prepare('UPDATE league_state SET tiers_json = ? WHERE season = ? AND tiers_json = ?')
      .bind(nextJson, league.season, state.tiersJson),
  ];
  for (const part of chunks(updates))
    stmts.push(
      d1
        .prepare(
          `UPDATE league_entries SET status = j.s, team_id = j.t, name = j.n, manager = j.m, ovr = j.o, tier = j.tier,
             league_no = j.no, notified_round = -1, updated_at = ?
           FROM (SELECT value ->> 'p' AS p, value ->> 's' AS s, value ->> 't' AS t, value ->> 'n' AS n,
                   value ->> 'm' AS m, value ->> 'o' AS o, value ->> 'tier' AS tier, value ->> 'no' AS no
                 FROM json_each(?)) AS j
           WHERE league_entries.season = ? AND league_entries.profile_id = j.p AND league_entries.status = 'active'
             AND league_entries.tier IS NULL AND ${guard}`,
        )
        .bind(now, JSON.stringify(part), league.season, league.season, nextJson),
    );
  for (const part of chunks(matches))
    stmts.push(
      d1
        .prepare(
          `INSERT OR IGNORE INTO league_matches (id, season, tier, league_no, round, slot, home_team_id, away_team_id, at)
           SELECT value ->> 0, ?, value ->> 1, value ->> 2, value ->> 3, value ->> 4, value ->> 5, value ->> 6, value ->> 7
           FROM json_each(?) WHERE ${guard}`,
        )
        .bind(league.season, JSON.stringify(part), league.season, nextJson),
    );
  await d1.batch(stmts);
  return updates.length;
}

/**
 * 시각이 된 경기를 치른다(라운드 · 부 · 리그 순). 홈 이점이 있다(중립 경기 아님). 팀이 없거나(지워짐 · 다른 시즌) 선발이
 * 비었거나 기권 처리된 쪽은 0:3 기권패이고, 기권이 LEAGUE_FORFEIT_LIMIT번 쌓이면 남은 경기는 모두 기권패로 친다.
 */
/** T-11-965 그 리그 시즌의 공격 계수 — 배치 때 고정한 값(이 열 전에 배치한 시즌은 0.3). */
export const leagueAtkOf = (state: Pick<LeagueStateRow, 'atkK'> | undefined) =>
  state?.atkK ?? SIM.atkK;

/** T-11-965 경기 전 예상을 채울 경기 수(cron 한 번). 경기마다 명단 쿼리 2번이라 경기 예산(40)보다 작게 둔다. */
export const LEAGUE_ODDS_PER_TICK = 32;
/** 예상을 낼 수 없는 경기(한 팀이 나오지 못함)에 적어 두는 값 — 같은 경기를 다시 고르지 않게. 화면에는 예상이 없다. */
const NO_ODDS = '{}';

type DueLeagueMatch = Pick<LeagueMatchRow, 'id' | 'round' | 'homeTeamId' | 'awayTeamId'>;

/**
 * T-11-965 리그 경기 몇 판의 공통 준비: 두 팀 · 신청 · 홈 이점 · 체력과 체력을 셀 앞 라운드 기록. 경기(playLeagueMatches)와
 * 경기 전 예상(fillLeagueOdds)이 같이 써서 예상과 결과가 같은 명단 · 같은 기대 득점에서 나온다.
 */
async function leagueMatchContext(
  db: Db,
  league: LeagueDef,
  entries: readonly LeagueEntryRow[],
  due: readonly DueLeagueMatch[],
  atkK: number,
) {
  const ids = [...new Set(due.flatMap((m) => [m.homeTeamId, m.awayTeamId]))];
  const teams = new Map(
    (
      await db
        .select({ team: ownerTeams })
        .from(ownerTeams)
        .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
        .where(inArray(ownerTeams.id, ids))
    ).map((r) => [r.team.id, r.team]),
  );
  const byTeam = new Map(entries.filter(inLeague).map((e) => [e.teamId!, e]));
  const { homeAdv, fatigue, gapK } = await leagueMatchBalanceOf(db);
  // T-11-571 리그 체력: 켜져 있으면 이번에 치를 라운드 앞 몇 라운드의 경기 기록을 한 번에 읽는다(팀 id 목록 없이 —
  // 바인딩 한도). 이번 cron에서 치른 경기도 뒤에 더해 따라잡기 때 이어서 센다.
  const played: PlayedLeagueMatch[] = [];
  if (fatigue > 0 && due.length) {
    const first = Math.min(...due.map((m) => m.round));
    const last = Math.max(...due.map((m) => m.round));
    played.push(
      ...(await db
        .select({
          round: leagueMatches.round,
          homeTeamId: leagueMatches.homeTeamId,
          awayTeamId: leagueMatches.awayTeamId,
          detailJson: leagueMatches.detailJson,
        })
        .from(leagueMatches)
        .where(
          and(
            eq(leagueMatches.season, league.season),
            sql`${leagueMatches.playedAt} IS NOT NULL`,
            sql`${leagueMatches.round} >= ${first - FATIGUE_LOOKBACK}`,
            sql`${leagueMatches.round} < ${last}`,
          ),
        )),
    );
  }
  return { teams, byTeam, homeAdv, fatigue, played, atkK, gapK };
}
type LeagueMatchContext = Awaited<ReturnType<typeof leagueMatchContext>>;

/**
 * T-11-965 경기 한 판의 두 팀 선발(체력 반영)과 경기 설정. 한 팀이라도 나오지 못하면 setup이 null이다(기권). forfeits는 이번
 * cron에서 늘어난 기권 수(따라잡기 때 같은 팀이 여러 경기를 치른다).
 */
async function leagueMatchSides(
  db: Db,
  league: LeagueDef,
  ctx: LeagueMatchContext,
  m: DueLeagueMatch,
  forfeits?: ReadonlyMap<string, number>,
) {
  const side = (id: string) => {
    const e = ctx.byTeam.get(id);
    return fieldedTeam(league, e, ctx.teams.get(id), forfeits?.get(id) ?? e?.forfeits);
  };
  const homeTeam = side(m.homeTeamId);
  const awayTeam = side(m.awayTeamId);
  // 자격은 경기 때 실제 선발로 다시 본다(저장해 둔 filled는 카드가 팔려도 바로 줄지 않는다). 팔린 자리는 유스가 채운다.
  const both =
    homeTeam && awayTeam ? await lineupsOf(db, leagueTeamSeason(league), homeTeam, awayTeam) : null;
  const alone = async (t: OwnerTeamRow | undefined) =>
    t && !both ? (await lineupsOf(db, leagueTeamSeason(league), t, t)).home : null;
  const homeLineup = both?.home ?? (await alone(homeTeam));
  const awayLineup = both?.away ?? (await alone(awayTeam));
  const ready = (l: typeof homeLineup) => !!l && filledCount(l) >= league.minFilled;
  const home = ready(homeLineup) ? homeTeam : undefined;
  const away = ready(awayLineup) ? awayTeam : undefined;
  if (!home || !away || !both) return { home, away, setup: null };
  const tired = {
    ...both,
    home: withFatigue(both.home, startStreaks(ctx.played, home.id, m.round), ctx.fatigue),
    away: withFatigue(both.away, startStreaks(ctx.played, away.id, m.round), ctx.fatigue),
  };
  const opts = {
    neutral: false,
    coaches: tired.coaches,
    homeAdv: ctx.homeAdv,
    atkK: ctx.atkK,
    gapK: ctx.gapK,
  };
  return { home, away, setup: { tired, opts } };
}

/** T-11-965 경기 전 예상 저장값(컵과 같은 모양) — 경기 한 판과 같은 선발 · 설정으로 계산한다. */
function leagueOddsJson(
  league: LeagueDef,
  setup: NonNullable<Awaited<ReturnType<typeof leagueMatchSides>>['setup']>,
) {
  const o = matchOdds(setup.tired.home, setup.tired.away, leagueTeamSeason(league), setup.opts);
  const { win: h, draw: d, loss: a } = oddsPercent(o);
  const round1 = (x: number) => Math.round(x * 10) / 10;
  return JSON.stringify({ h, d, a, xh: round1(o.homeXg), xa: round1(o.awayXg) });
}

export async function playLeagueMatches(
  db: Db,
  league: LeagueDef,
  entries: readonly LeagueEntryRow[],
  now: string,
  budget = LEAGUE_MATCHES_PER_TICK,
  /** T-11-965 그 리그 시즌의 공격 계수(leagueAtkOf). */
  atkK: number = SIM.atkK,
) {
  const d1 = db.$client;
  const due = await db
    .select(MATCH_COLS)
    .from(leagueMatches)
    .where(
      and(
        eq(leagueMatches.season, league.season),
        isNull(leagueMatches.playedAt),
        lte(leagueMatches.at, now),
      ),
    )
    .orderBy(
      asc(leagueMatches.round),
      asc(leagueMatches.tier),
      asc(leagueMatches.leagueNo),
      asc(leagueMatches.slot),
    )
    .limit(budget);
  if (!due.length) return 0;
  const ctx = await leagueMatchContext(db, league, entries, due, atkK);
  const byTeam = ctx.byTeam;
  // 이번 cron에서 늘어난 기권(같은 팀이 한 번에 여러 경기를 치르는 따라잡기 때).
  const forfeits = new Map<string, number>();
  const stmts: D1PreparedStatement[] = [];
  for (const m of due) {
    const { home, away, setup } = await leagueMatchSides(db, league, ctx, m, forfeits);
    let hg = 0;
    let ag = 0;
    let forfeit = 0;
    let detail: string | null = null;
    let odds: string | null = null;
    if (home && away && setup) {
      const result = simulateMatch(
        m.id,
        setup.tired.home,
        setup.tired.away,
        leagueTeamSeason(league),
        setup.opts,
      );
      hg = result.homeGoals;
      ag = result.awayGoals;
      // T-11-571 선발을 남겨 다음 라운드 체력을 센다.
      detail = JSON.stringify(
        matchDetailOf(home, away, setup.tired, result, undefined, { xi: true }),
      );
      // T-11-965 잠금 뒤 예상을 못 채운 경기는 지금 같은 설정으로 채운다(이미 있으면 그대로 둔다).
      if (!m.oddsJson || m.oddsJson === NO_ODDS) odds = leagueOddsJson(league, setup);
    } else {
      forfeit = (home ? 0 : 1) | (away ? 0 : 2);
      if (forfeit === 1) ag = LEAGUE_FORFEIT_GOALS;
      if (forfeit === 2) hg = LEAGUE_FORFEIT_GOALS;
    }
    stmts.push(
      d1
        .prepare(
          `UPDATE league_matches SET played_at = ?, home_goals = ?, away_goals = ?, forfeit = ?, detail_json = ?,
             odds_json = COALESCE(?, odds_json)
           WHERE id = ? AND played_at IS NULL`,
        )
        .bind(now, hg, ag, forfeit, detail, odds, m.id),
    );
    if (ctx.fatigue > 0)
      ctx.played.push({
        round: m.round,
        homeTeamId: m.homeTeamId,
        awayTeamId: m.awayTeamId,
        detailJson: detail,
      });
    for (const [bit, id] of [
      [1, m.homeTeamId],
      [2, m.awayTeamId],
    ] as const) {
      const e = byTeam.get(id);
      if (!(forfeit & bit) || e?.status !== 'active') continue;
      const n = (forfeits.get(id) ?? e.forfeits) + 1;
      forfeits.set(id, n);
      stmts.push(
        d1
          .prepare(
            `UPDATE league_entries SET forfeits = ?,
               status = CASE WHEN ? >= ? THEN 'forfeited' ELSE status END, updated_at = ?
             WHERE season = ? AND profile_id = ? AND status = 'active'`,
          )
          .bind(n, n, LEAGUE_FORFEIT_LIMIT, now, league.season, e.profileId),
      );
      if (n === LEAGUE_FORFEIT_LIMIT)
        stmts.push(
          ...notify(
            d1,
            e.profileId,
            `league:${league.season}:forfeited`,
            cupKo('leagueForfeitedTitle'),
            cupKo('leagueForfeitedBody', { n }),
            now,
          ),
        );
    }
  }
  await d1.batch(stmts);
  return due.length;
}

/**
 * T-11-965 경기 전 예상: 명단이 잠긴(경기 1시간 전부터) 안 치른 경기의 승 · 무 · 패를 경기 한 판과 같은 준비(leagueMatchSides)로
 * 계산해 odds_json에 한 번 적는다. 잠긴 뒤에는 두 팀 명단 · 감독이 바뀌지 않으므로(competitionLineup.ts) 모두에게 같은 값을
 * 보이고, 결과도 같은 기대 득점에서 나온다. 한 팀이 나오지 못하는 경기는 NO_ODDS를 적어 다시 고르지 않는다. 경기 시각이 된
 * 경기는 playLeagueMatches가 같이 채운다. 쓴 경기 수를 돌려준다.
 */
export async function fillLeagueOdds(
  db: Db,
  league: LeagueDef,
  entries: readonly LeagueEntryRow[],
  now: string,
  atkK: number = SIM.atkK,
  budget = LEAGUE_ODDS_PER_TICK,
) {
  const lockedBy = new Date(Date.parse(now) + CUP_LOCK_MIN * 60_000).toISOString();
  const due = await db
    .select({
      id: leagueMatches.id,
      round: leagueMatches.round,
      homeTeamId: leagueMatches.homeTeamId,
      awayTeamId: leagueMatches.awayTeamId,
    })
    .from(leagueMatches)
    .where(
      and(
        eq(leagueMatches.season, league.season),
        gt(leagueMatches.at, now),
        lte(leagueMatches.at, lockedBy),
        isNull(leagueMatches.playedAt),
        isNull(leagueMatches.oddsJson),
      ),
    )
    .orderBy(asc(leagueMatches.at), asc(leagueMatches.id))
    .limit(budget);
  if (!due.length) return 0;
  const ctx = await leagueMatchContext(db, league, entries, due, atkK);
  const d1 = db.$client;
  const stmts: D1PreparedStatement[] = [];
  for (const m of due) {
    const { setup } = await leagueMatchSides(db, league, ctx, m);
    stmts.push(
      d1
        .prepare(
          'UPDATE league_matches SET odds_json = ? WHERE id = ? AND played_at IS NULL AND odds_json IS NULL',
        )
        .bind(setup ? leagueOddsJson(league, setup) : NO_ODDS, m.id),
    );
  }
  await d1.batch(stmts);
  return stmts.length;
}

/**
 * T-11-418e 결산: 14라운드를 다 치르면 리그마다 최종 순위 · 결과(우승 · 승격 · 잔류 · 강등 · 기권 퇴출)를 저장하고 보상
 * (leagueReward)을 준다. rewarded_at이 비어 있는 줄만 바꾸고 아이템은 그 줄이 바뀌었을 때만 더한다(cron이 겹쳐도 한 번).
 * 1부 우승은 리그 챔피언 칭호를 얻고, 구단주가 칭호를 직접 고르지 않았으면 대표 칭호가 된다. 알림은 다음 단계(notifyLeague
 * 마지막 라운드)가 보상을 담아 보낸다. cron 한 번에 LEAGUE_NOTICES_PER_TICK명씩.
 */
export async function settleLeague(
  db: Db,
  league: LeagueDef,
  state: LeagueStateRow,
  entries: readonly LeagueEntryRow[],
  now: string,
) {
  const pending = entries
    .filter((e) => inLeague(e) && !e.rewardedAt)
    .slice(0, LEAGUE_NOTICES_PER_TICK);
  if (!pending.length) return 0;
  const d1 = db.$client;
  const bottomTier = tiersOf(state).at(-1)?.tier ?? 1;
  const all = await db
    .select(MATCH_COLS)
    .from(leagueMatches)
    .where(eq(leagueMatches.season, league.season));
  const tables = new Map<string, ReturnType<typeof leagueTable>>();
  const stmts: D1PreparedStatement[] = [];
  for (const e of pending) {
    const k = `${e.tier}:${e.leagueNo}`;
    let table = tables.get(k);
    if (!table)
      tables.set(
        k,
        (table = leagueTable(
          entries,
          all.filter((m) => m.tier === e.tier && m.leagueNo === e.leagueNo),
          state.seed,
          e.tier!,
          e.leagueNo!,
        )),
      );
    const rank = table.find((x) => x.teamId === e.teamId)?.rank ?? table.length;
    const outcome = leagueOutcome(e.tier!, rank, bottomTier, e.status === 'forfeited');
    const { rerolls, scouts, boosts } = leagueReward(e.tier!, rank, e.forfeits, outcome);
    const granted = {
      sql: 'EXISTS (SELECT 1 FROM league_entries WHERE season = ? AND profile_id = ? AND rewarded_at = ?)',
      params: [league.season, e.profileId, now],
    };
    stmts.push(
      d1
        .prepare(
          `UPDATE league_entries SET final_rank = ?, outcome = ?, rewarded_at = ?, updated_at = ?
           WHERE season = ? AND profile_id = ? AND rewarded_at IS NULL`,
        )
        .bind(rank, outcome, now, now, league.season, e.profileId),
      ...(rerolls > 0
        ? [grantItemStatement(d1, e.profileId, 'reroll', rerolls, now, granted)]
        : []),
      ...(scouts > 0 ? [grantItemStatement(d1, e.profileId, 'scout', scouts, now, granted)] : []),
      ...(boosts > 0 ? [grantItemStatement(d1, e.profileId, 'boost', boosts, now, granted)] : []),
      // 컵 우승 칭호(autoTitle)와 같은 규칙: 직접 고르지 않았고 지금 칭호가 없거나 컵 성적 칭호면 바꾼다.
      ...(outcome === 'champion'
        ? [
            d1
              .prepare(
                `UPDATE profiles SET title = ? WHERE id = ? AND title_pinned = 0
                 AND (title IS NULL OR ${TITLE_STAGES.map(() => 'title LIKE ?').join(' OR ')})`,
              )
              .bind(
                leagueTitleIdOf(league.season),
                e.profileId,
                ...TITLE_STAGES.map((t) => `%-${t}`),
              ),
          ]
        : []),
    );
  }
  await d1.batch(stmts);
  return pending.length;
}

/**
 * 알림 차례인 신청에 알린다: 배치 결과(-1 → 0), 끝난 라운드 결과(→ 그 라운드). 늦었으면 가장 최근 라운드만 알린다.
 * 마지막 라운드는 최종 순위 알림. 기권 처리된 팀은 알림함에만 남긴다.
 */
export async function notifyLeague(
  db: Db,
  league: LeagueDef,
  state: LeagueStateRow,
  entries: readonly LeagueEntryRow[],
  played: number,
  now: string,
  last = league.rounds.length,
) {
  const d1 = db.$client;
  const pending = entries
    .filter(
      (e) =>
        (e.status === 'dropped' && e.notifiedRound < 0) ||
        (inLeague(e) && e.notifiedRound < played),
    )
    .slice(0, LEAGUE_NOTICES_PER_TICK);
  if (!pending.length) return 0;
  const needRounds = played > 0 && pending.some((e) => inLeague(e) && e.notifiedRound >= 0);
  const all = needRounds
    ? await db.select(MATCH_COLS).from(leagueMatches).where(eq(leagueMatches.season, league.season))
    : [];
  // T-11-652 라운드 결과 알림에 그날 신문 1면을 붙인다(따로 푸시를 늘리지 않는다). 신문을 못 만들면 붙이지 않는다.
  const news =
    played > 0 && played < last && pending.some((e) => inLeague(e) && e.notifiedRound >= 0)
      ? await buildLeagueNews(db, league.season, played).catch(() => null)
      : null;
  const stmts: D1PreparedStatement[] = [];
  const season = league.season;
  const plans = planLeagueNotifications({
    league,
    state,
    entries,
    pending,
    all,
    news,
    played,
    last,
  });
  for (const { entry: e, target, key, title, body } of plans) {
    stmts.push(
      d1
        .prepare(
          `UPDATE league_entries SET notified_round = ?, updated_at = ? WHERE season = ? AND profile_id = ? AND notified_round < ?`,
        )
        .bind(target, now, season, e.profileId, target),
      ...notify(d1, e.profileId, key, title, body, now, e.status !== 'forfeited'),
    );
  }
  await d1.batch(stmts);
  return pending.length;
}

/** cron 한 번: 배치 안내 → 배치 → 시각이 된 경기 → 결산(마지막 라운드 뒤) → 알림 → 끝. 한 단계만 하고 끝낸다. */
export async function runLeague(db: Db, now: string, given?: LeagueDef) {
  const league = given ?? (await currentLeague(db, now));
  if (!league) return null;
  if (now < league.drawAt) {
    if (Date.parse(now) < Date.parse(league.drawAt) - LEAGUE_REMIND_MS) return null;
    const n = await remindLeague(db, league, now);
    return n ? { season: league.season, step: 'remind', n } : null;
  }
  const [state] = await leagueStateOf(db, league.season);
  if (!state) {
    await saveLeagueCycle(db, league, now);
    return { season: league.season, step: 'draw', ...(await drawLeague(db, league, now)) };
  }
  if (state.doneAt) return null;
  // T-11-564 늦은 배치 시간이면 늦은 참가부터 묶는다(시간 밖이면 DB를 읽지 않는다).
  if (leagueLateSlotAt(league, now)) {
    const n = await lateDrawLeague(db, league, state, now);
    if (n) return { season: league.season, step: 'late', n };
  }
  const entries = await leagueEntriesOf(db, league.season);
  const atkK = leagueAtkOf(state);
  const n = await playLeagueMatches(db, league, entries, now, LEAGUE_MATCHES_PER_TICK, atkK);
  if (n) return { season: league.season, step: 'play', n };
  const reminded = await remindLineups(db, league, entries, now);
  if (reminded) return { season: league.season, step: 'lineup', n: reminded };
  const { played, last } = await leagueProgress(db, league.season);
  // T-11-540 게이지가 시즌 마감을 당기면 마감 뒤로 잡힌 라운드(아직 안 치른 경기)를 지운다. 마감은 48시간 넘게 남기고
  // 확정되므로 그 라운드는 아직 치르지 않았다.
  if (last > league.rounds.length) {
    await db.$client
      .prepare('DELETE FROM league_matches WHERE season = ? AND round > ? AND played_at IS NULL')
      .bind(league.season, league.rounds.length)
      .run();
    // T-11-640 앞당겨진 마지막 라운드도 모두 같은 시각에 연다.
    await db.$client
      .prepare(
        'UPDATE league_matches SET at = ? WHERE season = ? AND round = ? AND played_at IS NULL',
      )
      .bind(
        leagueKickoffAt(league.rounds.at(-1)!, league.rounds.length, 0, 1, true),
        league.season,
        league.rounds.length,
      )
      .run();
    return { season: league.season, step: 'trim', rounds: league.rounds.length };
  }
  if (last > 0 && played === last) {
    const settled = await settleLeague(db, league, state, entries, now);
    if (settled) return { season: league.season, step: 'settle', n: settled };
  }
  const sent = await notifyLeague(db, league, state, entries, played, now, last);
  if (sent) return { season: league.season, step: 'notify', n: sent, played };
  // T-11-965 잠긴 경기의 경기 전 예상(결과 알림 뒤 — 못 채운 경기는 경기 때 같이 채운다).
  const odds = await fillLeagueOdds(db, league, entries, now, atkK);
  if (odds) return { season: league.season, step: 'odds', n: odds };
  if ((last > 0 && played === last) || !tiersOf(state).length) {
    await markDone(db, league.season, now);
    return { season: league.season, step: 'done' };
  }
  return null;
}

const markDone = (db: Db, season: number, now: string) =>
  db
    .update(leagueState)
    .set({ doneAt: now })
    .where(and(eq(leagueState.season, season), isNull(leagueState.doneAt)))
    .run();

/** T-11-640 리그 우승(리그 1위, 기권 퇴출 제외) 최근 시즌부터. league_entries_profile_idx로 그 구단주 줄만 읽는다. */
export async function leagueHonorsOf(db: Db, profileId: string) {
  const rows = await db
    .select({
      season: leagueEntries.season,
      tier: leagueEntries.tier,
      league: leagueEntries.leagueNo,
      teamName: leagueEntries.name,
      outcome: leagueEntries.outcome,
      owner: profiles.nickname,
    })
    .from(leagueEntries)
    .innerJoin(profiles, eq(profiles.id, leagueEntries.profileId))
    .where(and(eq(leagueEntries.profileId, profileId), eq(leagueEntries.finalRank, 1)));
  return rows
    .filter((r) => r.outcome !== 'forfeited' && r.tier !== null && r.league !== null)
    .sort((a, b) => b.season - a.season)
    .map((r) => ({
      season: r.season,
      tier: r.tier!,
      league: r.league!,
      teamName: r.teamName ?? '',
      owner: r.owner ?? null,
    }));
}

/** T-11-418e 리그 1부 우승 시즌(칭호). league_entries_profile_idx로 그 구단주 줄만 읽는다. */
export async function leagueChampionSeasons(db: Db, profileId: string) {
  const rows = await db
    .select({ season: leagueEntries.season })
    .from(leagueEntries)
    .where(and(eq(leagueEntries.profileId, profileId), eq(leagueEntries.outcome, 'champion')));
  return rows.map((r) => r.season);
}
