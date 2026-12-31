import type { Context, Hono } from 'hono';
import { sha256Hex } from '../db/hash.js';
import {
  IDEMPOTENCY_KEY_HEADER,
  PracticeAction,
  type PracticeInfo,
  type PracticeResult,
} from '@offside/contracts';
import { FRIENDLY_MATCHES_PER_DAY as limit } from '@offside/contracts/owner-team';
import { teamSeasonAt } from '@offside/contracts/service-seasons';
import { resolveBalance } from '@offside/contracts/balance';
import { requireAdmin } from '../auth/admin.js';
import { chatAuthor } from '../chat/rules.js';
import { activeBalanceQuery, balanceVersionOf, guildOpenFrom } from '../db/repos/balance.js';
import { blockBetween, countFriendliesSince } from '../db/repos/friends.js';
import { membershipOf } from '../db/repos/guilds.js';
import { myTeamIn } from '../db/repos/ownerTeams.js';
import { getDb, type AppEnv } from '../env.js';
import { guildText as ko } from '../i18n/ko/guild.js';
import { guildText as en } from '../i18n/en/guild.js';
import { guildText as ja } from '../i18n/ja/guild.js';
import { guildText as zh } from '../i18n/zh/guild.js';
import { reqLang } from '../lang.js';
import { idempotency } from '../middleware/idempotency.js';
import { requireOwner } from '../middleware/requireOwner.js';
import { requireProfile } from '../middleware/requireProfile.js';
import { lineupsOf } from '../team/match.js';
import { loanFill, rookieLoansOf } from '../team/rookieLoan.js';
import { filledCount, simulateMatch } from '../team/sim.js';
import { kstTodayStart } from '../time.js';
import { sharePractice } from './guildChat.js';
import { NO_STORE, conflictError, nowIso, readBody } from './shared.js';

const day = 86400000;
const before = (now: string, days: number) => new Date(Date.parse(now) - days * day).toISOString();
const fail = (c: Context<AppEnv>) =>
  conflictError({ ko, en, ja, zh }[reqLang(c)].practiceError, 'GUILD_PRACTICE');
const roster = `SELECT m.profile_id pid,m.guild_id gid,m.practice_off off,m.joined_at joined,m.seen_at seen,coalesce(t.filled,0) filled
 FROM guild_members m JOIN profiles p ON p.id=m.profile_id
 LEFT JOIN owner_teams t ON t.profile_id=m.profile_id AND t.season=?1
 WHERE p.deleted_at IS NULL AND (p.google_sub IS NOT NULL OR p.apple_sub IS NOT NULL)`;
type Player = { pid: string; off: number; joined: string; seen: string; filled: number };
async function context(c: Context<AppEnv>) {
  c.header('Cache-Control', NO_STORE);
  const { id } = await requireOwner(c);
  const db = getDb(c),
    sql = c.env.DB,
    now = nowIso(),
    season = teamSeasonAt(now);
  const [[balance], membership] = await Promise.all([activeBalanceQuery(db), membershipOf(db, id)]);
  if (!membership || !guildOpenFrom(balance)) throw fail(c);
  const guild = membership.guild;
  return { id, db, sql, now, season, guild, balance };
}
export function registerPractice(app: Hono<AppEnv>) {
  const path = '/v1/guild-practice';
  app.get(path, requireProfile, async (c) => {
    const { id, db, sql, now, season, guild } = await context(c);
    const [{ results: rows }, [used]] = await Promise.all([
      sql
        .prepare(roster + ' AND m.guild_id=?2')
        .bind(season, guild.id)
        .all<Player>(),
      countFriendliesSince(db, id, kstTodayStart(now)),
    ]);
    const me = rows.find((r) => r.pid === id);
    if (!me) throw fail(c);
    const ready = rows.filter((r) => r.filled >= 8 && r.joined <= before(now, 14)).length;
    const active = rows.filter((r) => r.seen > before(now, 7)).length;
    const age = guild.created_at <= before(now, 14);
    const players = await Promise.all(
      rows.filter((r) => r.pid !== id && !r.off && r.filled > 0).map((r) => chatAuthor(r.pid)),
    );
    return c.json({
      data: {
        left: Math.max(0, limit - Number(used?.n ?? 0)),
        allow: !me.off,
        ready,
        active,
        age,
        mine: me.filled > 0,
        eligible: age && ready >= 5 && active >= 5,
        players,
      } satisfies PracticeInfo,
    });
  });
  app.post(path, requireProfile, idempotency, async (c) => {
    const input = readBody(c, PracticeAction);
    const { id, db, sql, now, season, guild, balance } = await context(c);
    const today = kstTodayStart(now);
    if (input.action === 'allow') {
      await sql
        .prepare('UPDATE guild_members SET practice_off=? WHERE profile_id=? AND guild_id=?')
        .bind(input.value ? 0 : 1, id, guild.id)
        .run();
      return c.json({ data: true });
    }
    if (input.action === 'share') {
      const row = await sql
        .prepare(
          `SELECT p.score,p.opponent FROM guild_practice p JOIN guild_members m ON m.profile_id=p.opponent
      WHERE p.id=? AND p.profile_id=? AND p.guild_id=? AND m.guild_id=p.guild_id AND m.practice_off=0 AND p.created>=? AND p.shared IS NULL`,
        )
        .bind(input.id, id, guild.id, today)
        .first<{ score: string; opponent: string }>();
      if (!row || (await blockBetween(db, id, row.opponent)).length) throw fail(c);
      const post = await sharePractice(c, db, id, row.score);
      const lock = await sql
        .prepare(
          `UPDATE guild_practice SET shared=? WHERE id=? AND shared IS NULL AND
     (SELECT count(*) FROM guild_practice WHERE profile_id=? AND shared>=?)<3`,
        )
        .bind(now, input.id, id, today)
        .run();
      if (!lock.meta.changes) throw fail(c);
      if (!(await post(guild.id))) {
        await sql
          .prepare('UPDATE guild_practice SET shared=NULL WHERE id=? AND shared=?')
          .bind(input.id, now)
          .run();
        throw fail(c);
      }
      return c.json({ data: true });
    }
    if (season === null) throw fail(c);
    const { results } = await sql
      .prepare(roster + ' AND m.guild_id=?2 AND m.profile_id<>?3 AND m.practice_off=0')
      .bind(season, guild.id, id)
      .all<Player>();
    const opponent = (
      await Promise.all(results.map(async (r) => ({ key: await chatAuthor(r.pid), id: r.pid })))
    ).find((r) => r.key === input.key)?.id;
    if (!opponent) throw fail(c);
    const [[home], [away], [blocked], [used]] = await db.batch([
      myTeamIn(db, id, season),
      myTeamIn(db, opponent, season),
      blockBetween(db, id, opponent),
      countFriendliesSince(db, id, today),
    ]);
    const left = limit - Number(used?.n ?? 0);
    if (!home || !away || blocked || left <= 0 || !home.filled || !away.filled) throw fail(c);
    const bal = resolveBalance(balance ? balanceVersionOf(balance).values : undefined);
    const loans = await rookieLoansOf(db, [id, opponent], bal, now);
    const teams = await lineupsOf(db, season, home, away, { loan: loanFill(loans, home, away) });
    if (!filledCount(teams.home) || !filledCount(teams.away)) throw fail(c);
    // Concurrent retries can reach this point before the middleware stores the reply.
    const mid = await sha256Hex(id + '|' + c.req.header(IDEMPOTENCY_KEY_HEADER));
    const result = simulateMatch(mid, teams.home, teams.away, season, {
      coaches: teams.coaches,
      gapK: bal.matchGapK,
    });
    const score = home.name + ' ' + result.homeGoals + ' : ' + result.awayGoals + ' ' + away.name;
    const insert = await sql
      .prepare(
        `INSERT OR IGNORE INTO guild_practice(id,guild_id,profile_id,opponent,created,score)
   SELECT ?1,?2,?3,?4,?5,?6 WHERE EXISTS(SELECT 1 FROM guild_members WHERE guild_id=?2 AND profile_id=?3)
   AND EXISTS(SELECT 1 FROM guild_members WHERE guild_id=?2 AND profile_id=?4 AND practice_off=0)
   AND (SELECT count(*) FROM guild_practice WHERE profile_id=?3 AND created>=?7)
    +(SELECT count(*) FROM friend_matches WHERE profile_id=?3 AND created_at>=?7)<?8`,
      )
      .bind(mid, guild.id, id, opponent, now, score, today, limit)
      .run();
    if (!insert.meta.changes) throw fail(c);
    return c.json({ data: { id: mid, score, left: left - 1 } satisfies PracticeResult }, 201);
  });
  app.get('/v1/admin/guild-practice', async (c) => {
    await requireAdmin(c);
    c.header('Cache-Control', NO_STORE);
    const now = nowIso(),
      days = Number(c.req.query('days')),
      since = before(now, [7, 30, 90].includes(days) ? days : 7);
    const [games, groups, events] = await c.env.DB.batch<Record<string, number | string>>([
      c.env.DB.prepare(
        `SELECT count(*) games,count(distinct profile_id) people,count(distinct guild_id) guilds,count(shared) shares FROM guild_practice WHERE created>=?`,
      ).bind(since),
      c.env.DB.prepare(
        `WITH roster AS (${roster}), stats AS (SELECT gid,count(*) n,sum(filled>=8 AND joined<=?2) ready,sum(seen>?3) active FROM roster GROUP BY gid)
    SELECT count(*) candidates,coalesce(sum(ready>=5 AND active>=5 AND created_at<=?2),0) eligible FROM stats JOIN guilds ON guilds.id=gid WHERE n>=5 AND disbanded_at IS NULL`,
      ).bind(teamSeasonAt(now), before(now, 14), before(now, 7)),
      c.env.DB.prepare(
        `SELECT step,count(distinct profile_id) n FROM feature_milestones WHERE step LIKE 'guild_%' AND created>=? GROUP BY step`,
      ).bind(since),
    ]);
    return c.json({
      data: {
        ...games!.results[0],
        ...groups!.results[0],
        ...Object.fromEntries(events!.results.map((r) => [String(r.step), r.n])),
      },
    });
  });
}
