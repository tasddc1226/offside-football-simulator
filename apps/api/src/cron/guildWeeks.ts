// T-11-860e 길드 주간 미션 마감 · 결과 알림(5분 cron). 월요일 04:00 KST가 지나면 지난주를 길드마다 한 번 굳히고(길드 방 DO의
// 집계 → guild_weeks · guild_week_members), 12:00 KST가 지나면 받을 보상이 있는 길드원에게 알림을 한 번 남긴다(주제 reward).
// 한 번에 GUILD_CLOSE_BATCH 길드씩 나눠 쓰고, 다 끝나면 app_meta에 표시해 다음 cron부터는 아무것도 읽지 않는다.
// T-11-928 마감과 알림 사이에 정산(길드 경험치 · 주간 점수 · 순위)을 한다. 밸런스 guildLevel이 0이면 아이솔레이트 기억만 채우고
// 넘어간다(D1을 더 읽지 않는다). 1이면 밀린 주를 오래된 주부터 한 주 · GUILD_SETTLE_BATCH 길드씩 굳힌다.
import {
  guildBaseMembers,
  guildMissionOf,
  guildMissionTargets,
  guildRankOrder,
  guildWeekOf,
  guildWeekScore,
  guildWeekShift,
  guildWeekStart,
  guildWeekEnd,
  guildWeekXp,
  guildStageReward,
  type GuildMission,
} from '@offside/contracts/guild';
import type { GuildWeekClose } from '../chat/guildMission.js';
import { guildRoom } from '../chat/socket.js';
import type { Bindings } from '../env.js';
import {
  activeBalanceQuery,
  guildLevelFrom,
  guildOpenFrom,
  guildRewardCapsFrom,
} from '../db/repos/balance.js';
import { guildRankKey } from '../db/repos/guilds.js';
import { createDb } from '../db/client.js';
import { retryTransientWrite } from '../db/retry.js';
import { purgeEdgeOrigin } from '../edgeCache.js';
import { EDGE } from '../edgeKeys.js';
import { eventNotificationStatements } from '../push/events.js';
import { guildPushKo } from '../i18n/ko/guildPush.js';

/** 한 cron에 굳히는 길드 수(길드마다 DO 호출 1 + D1 쓰기 1 batch, DO는 CLOSE_PARALLEL개씩 나란히). */
export const GUILD_CLOSE_BATCH = 40;
const CLOSE_PARALLEL = 8;
/** 이 시각(주 끝 + 6시간 = 월 10:00 KST)까지 굳히지 못한 길드는 건너뛰고 마감을 끝낸다(한 길드 오류가 알림 전체를 막지 않게). */
const CLOSE_GIVE_UP_MS = 6 * 60 * 60 * 1000;
/** T-11-928 한 cron에 정산하는 길드 수(길드마다 문장 2개를 한 batch로). */
export const GUILD_SETTLE_BATCH = 50;
/**
 * 정산이 이 시각(주 끝 + 12시간 = 월 16:00 KST)이 지나서도 실패하면 이 아이솔레이트는 그 주를 정산한 것으로 기억하고 더 시도하지
 * 않는다(실패가 반복될 때 5분마다 조회 · 오류 로그가 한 주 내내 이어지지 않게). 정산 키는 남기지 않으므로 다음 주 정산이 밀린
 * 주(rank IS NULL)로 다시 집어 든다.
 */
const SETTLE_GIVE_UP_MS = 12 * 60 * 60 * 1000;
/** 한 cron에 남기는 알림 수. */
const PUSH_BATCH = 200;
/** 결과 알림 시각: 주 시작(월 04:00 KST) + 8시간 = 월 12:00 KST. */
const PUSH_AFTER_MS = 8 * 60 * 60 * 1000;

const closeKey = (week: string) => `guild-week:${week}`;
const pushKey = (week: string) => `guild-week-push:${week}`;

/** 이 아이솔레이트가 끝냈다고 확인한 주(app_meta를 5분마다 다시 읽지 않는다). */
let closedWeek: string | null = null;
let pushedWeek: string | null = null;
/** T-11-928 정산을 끝냈거나(guildLevel 1) 꺼져 있어 건너뛴(guildLevel 0) 주. */
let settledWeek: string | null = null;

export async function runGuildWeeks(env: Bindings, at: number) {
  const now = new Date(at).toISOString();
  const week = guildWeekShift(guildWeekOf(now), -1);
  const pushDue = at >= Date.parse(guildWeekEnd(week)) + PUSH_AFTER_MS;
  if (closedWeek === week && settledWeek === week && (!pushDue || pushedWeek === week)) return null;
  const d1 = env.DB;
  const [balance] = await activeBalanceQuery(createDb(d1));
  if (!guildOpenFrom(balance)) return null;
  // T-11-928 정산이 꺼져 있으면 기억만 채운다 — 마감 · 알림이 끝난 뒤의 cron이 지금처럼 아무것도 읽지 않게. 켜는 것은 월요일
  // 04:00 KST 전에(이 아이솔레이트는 다음 주까지 다시 보지 않는다).
  const level = guildLevelFrom(balance);
  if (!level) settledWeek = week;
  const done = await d1
    .prepare('SELECT key FROM app_meta WHERE key IN (?, ?, ?)')
    .bind(closeKey(week), pushKey(week), guildRankKey(week))
    .all<{ key: string }>();
  const has = new Set(done.results.map((r) => r.key));
  if (has.has(closeKey(week))) closedWeek = week;
  if (has.has(pushKey(week))) pushedWeek = week;
  if (has.has(guildRankKey(week))) settledWeek = week;
  if (closedWeek !== week) return { week, closed: await closeSome(env, week, now) };
  if (level && settledWeek !== week) {
    try {
      return { week, settled: await settleSome(env, week, now) };
    } catch (e) {
      // 정산이 실패해도 결과 알림은 막지 않는다(포기 시각 전에는 다음 cron이 다시 정산한다).
      const giveUp = at >= Date.parse(guildWeekEnd(week)) + SETTLE_GIVE_UP_MS;
      if (giveUp) settledWeek = week;
      console.error(
        JSON.stringify({
          level: 'error',
          job: 'guild-weeks-settle',
          week,
          giveUp,
          error: String(e),
        }),
      );
    }
  }
  if (pushDue && pushedWeek !== week)
    return { week, pushed: await pushSome(d1, week, now, guildRewardCapsFrom(balance)) };
  return null;
}

/** 아직 굳히지 않은 길드를 GUILD_CLOSE_BATCH개 굳힌다. 남은 게 없으면 표시를 남긴다. */
async function closeSome(env: Bindings, week: string, now: string): Promise<number> {
  const d1 = env.DB;
  // 그 주 끝 전에 생겼고, 그 주가 시작된 뒤에 해산했거나 아직 있는 길드.
  const { results } = await d1
    .prepare(
      `SELECT g.id, g.member_count FROM guilds g
       LEFT JOIN guild_weeks w ON w.guild_id = g.id AND w.week = ?1
       WHERE w.guild_id IS NULL AND g.created_at < ?2 AND (g.disbanded_at IS NULL OR g.disbanded_at >= ?3)
       LIMIT ?4`,
    )
    .bind(week, guildWeekEnd(week), guildWeekStart(week), GUILD_CLOSE_BATCH)
    .all<{ id: string; member_count: number }>();
  const ns = env.CHAT;
  const closeOne = async (g: { id: string; member_count: number }) => {
    const res: GuildWeekClose = ns
      ? await guildRoom(ns, g.id).missionClose(week, g.member_count)
      : {
          mission: 'seasons',
          progress: 0,
          stage: 0,
          people: [],
          targets: guildMissionTargets('seasons', g.member_count),
          baseMembers: g.member_count,
          active: 0,
        };
    // T-11-928 정산 재료. 이 칸이 생기기 전에 만든 주(DO members NULL)는 역산 · 미션 기여자 수로 대신한다.
    const target = res.targets[2] ?? guildMissionTargets(res.mission, g.member_count)[2];
    const base = res.baseMembers ?? guildBaseMembers(res.mission, target, g.member_count);
    const active = res.active ?? res.people.length;
    await retryTransientWrite(() =>
      d1.batch([
        d1
          .prepare(
            `INSERT OR IGNORE INTO guild_weeks (guild_id, week, mission, progress, stage, members, closed_at,
               target, base_members, active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            g.id,
            week,
            res.mission,
            res.progress,
            res.stage,
            g.member_count,
            now,
            target,
            base,
            active,
          ),
        ...res.people.map((p) =>
          d1
            .prepare(
              `INSERT OR IGNORE INTO guild_week_members (week, profile_id, guild_id, contribution)
               SELECT ?, id, ?, ? FROM profiles WHERE id = ? AND deleted_at IS NULL`,
            )
            .bind(week, g.id, p.n, p.profileId),
        ),
      ]),
    );
  };
  // 한 길드가 실패해도 나머지는 굳힌다. 실패한 길드는 다음 cron에 다시 한다.
  let failed = 0;
  for (let i = 0; i < results.length; i += CLOSE_PARALLEL) {
    const settled = await Promise.allSettled(results.slice(i, i + CLOSE_PARALLEL).map(closeOne));
    for (const r of settled)
      if (r.status === 'rejected') {
        failed++;
        console.error(
          JSON.stringify({ level: 'error', job: 'guild-weeks', week, error: String(r.reason) }),
        );
      }
  }
  const giveUp = Date.parse(now) >= Date.parse(guildWeekEnd(week)) + CLOSE_GIVE_UP_MS;
  if (failed && !giveUp) return results.length - failed;
  // 다 굳혔거나, 포기 시각이 지나 실패한 길드를 건너뛸 때 마감을 끝낸다.
  if (results.length < GUILD_CLOSE_BATCH || failed) {
    await d1
      .prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)')
      .bind(closeKey(week), now)
      .run();
    closedWeek = week;
  }
  return results.length;
}

type SettleRow = {
  guild_id: string;
  mission: string;
  progress: number;
  stage: number;
  members: number;
  target: number | null;
  base_members: number | null;
  active: number | null;
  rank: number | null;
  hidden: number | null;
  disbanded_at: string | null;
  /** target이 NULL인 옛 줄만: D1에 남은 그 주 기여자 수(길드 방 집계가 이미 지워졌을 때 참여 인원으로 쓴다). */
  contributors: number | null;
};
type SettleInput = { target: number; base: number; active: number };

const isMission = (m: string): m is GuildMission =>
  m === 'seasons' || m === 'retire' || m === 'legend' || m === 'positions';

/**
 * T-11-928 정산 재료가 비어 있는(T-11-928 전에 마감한) 줄을 길드 방에서 다시 받는다. 방에 그 주가 이미 지워졌으면 마감 인원으로
 * 목표를 근사하고 참여는 D1의 기여자 수로 대신한다.
 */
async function inputOf(env: Bindings, week: string, r: SettleRow): Promise<SettleInput> {
  if (r.target !== null)
    return {
      target: r.target,
      base: r.base_members ?? r.members,
      active: r.active ?? Number(r.contributors ?? 0),
    };
  const mission = isMission(r.mission) ? r.mission : guildMissionOf(week);
  let res: GuildWeekClose | null = null;
  if (env.CHAT) {
    try {
      res = await guildRoom(env.CHAT, r.guild_id).missionPeek(week);
    } catch (e) {
      console.error(
        JSON.stringify({
          level: 'error',
          job: 'guild-weeks-settle',
          week,
          guild: r.guild_id,
          error: String(e),
        }),
      );
    }
  }
  const target = res?.targets[2] ?? guildMissionTargets(mission, r.members)[2];
  return {
    target,
    base: res?.baseMembers ?? guildBaseMembers(mission, target, r.members),
    active: res ? (res.active ?? res.people.length) : Number(r.contributors ?? 0),
  };
}

/**
 * T-11-928 밀린 주를 오래된 주부터 정산한다(한 cron에 한 주 · GUILD_SETTLE_BATCH 길드). 순위는 그 주 전체로 매기고, 아직 정산하지
 * 않은 줄(rank IS NULL)만 쓴다. 길드 경험치를 먼저 더하고(그 줄이 아직 미정산일 때만) 같은 batch에서 순위를 적어, 다시 돌려도
 * 경험치가 두 번 오르지 않는다. 밀린 주가 없으면 정산 키를 남기고 순위 캐시를 지운다.
 */
async function settleSome(env: Bindings, week: string, now: string): Promise<number> {
  const d1 = env.DB;
  const next = await d1
    .prepare('SELECT week FROM guild_weeks WHERE rank IS NULL AND week <= ? ORDER BY week LIMIT 1')
    .bind(week)
    .first<{ week: string }>();
  if (!next) {
    await d1
      .prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)')
      .bind(guildRankKey(week), now)
      .run();
    settledWeek = week;
    if (env.PUBLIC_API_ORIGIN)
      await purgeEdgeOrigin(env.PUBLIC_API_ORIGIN, [EDGE.guildRanking]).catch(() => {});
    return 0;
  }
  const w = next.week;
  const { results } = await d1
    .prepare(
      `SELECT w.guild_id, w.mission, w.progress, w.stage, w.members, w.target, w.base_members, w.active, w.rank,
         g.hidden, g.disbanded_at,
         CASE WHEN w.target IS NULL THEN
           (SELECT count(*) FROM guild_week_members m WHERE m.week = w.week AND m.guild_id = w.guild_id)
         END AS contributors
       FROM guild_weeks w LEFT JOIN guilds g ON g.id = w.guild_id
       WHERE w.week = ? ORDER BY w.guild_id LIMIT 5000`,
    )
    .bind(w)
    .all<SettleRow>();
  const inputs: SettleInput[] = [];
  for (let i = 0; i < results.length; i += CLOSE_PARALLEL)
    inputs.push(
      ...(await Promise.all(results.slice(i, i + CLOSE_PARALLEL).map((r) => inputOf(env, w, r)))),
    );
  const scored = results.map((r, i) => {
    const x = inputs[i]!;
    return {
      row: r,
      input: x,
      score: guildWeekScore({
        progress: r.progress,
        target: x.target,
        active: x.active,
        baseMembers: x.base,
      }),
      // 해산 · 숨김(길드 줄이 없는 것 포함)은 순위 없음.
      ranked: r.hidden === 0 && r.disbanded_at === null,
      xp: guildWeekXp(r.stage, x.active),
    };
  });
  const ranks = guildRankOrder(scored);
  const todo = scored
    .map((s, i) => ({ ...s, rank: ranks[i]! }))
    .filter((s) => s.row.rank === null)
    .slice(0, GUILD_SETTLE_BATCH);
  if (todo.length === 0) return 0;
  await retryTransientWrite(() =>
    d1.batch(
      todo.flatMap((s) => [
        d1
          .prepare(
            `UPDATE guilds SET xp = xp + ?1 WHERE id = ?2
             AND EXISTS (SELECT 1 FROM guild_weeks WHERE guild_id = ?2 AND week = ?3 AND rank IS NULL)`,
          )
          .bind(s.xp, s.row.guild_id, w),
        d1
          .prepare(
            `UPDATE guild_weeks SET target = ?, base_members = ?, active = ?, score = ?, rank = ?, xp = ?
             WHERE guild_id = ? AND week = ? AND rank IS NULL`,
          )
          .bind(
            s.input.target,
            s.input.base,
            s.input.active,
            s.score,
            s.rank,
            s.xp,
            s.row.guild_id,
            w,
          ),
      ]),
    ),
  );
  if (env.PUBLIC_API_ORIGIN)
    await purgeEdgeOrigin(
      env.PUBLIC_API_ORIGIN,
      todo.map((s) => EDGE.guild(s.row.guild_id)),
    ).catch(() => {});
  return todo.length;
}

/** 받을 보상이 있는 길드원에게 알림을 PUSH_BATCH개씩 남긴다(같은 주 · 같은 사람은 source_key로 한 번). */
async function pushSome(
  d1: D1Database,
  week: string,
  now: string,
  caps: { scout: number; reroll: number },
): Promise<number> {
  const cursorKey = `${pushKey(week)}:cursor`;
  const cursor =
    (
      await d1
        .prepare('SELECT value FROM app_meta WHERE key = ?')
        .bind(cursorKey)
        .first<{ value: string }>()
    )?.value ?? '';
  const { results } = await d1
    .prepare(
      `SELECT m.profile_id, w.stage FROM guild_week_members m
       JOIN guild_weeks w ON w.guild_id = m.guild_id AND w.week = m.week
       WHERE m.week = ?1 AND m.profile_id > ?2 AND m.claimed_at IS NULL AND w.stage >= 1
       ORDER BY m.profile_id LIMIT ?3`,
    )
    .bind(week, cursor, PUSH_BATCH)
    .all<{ profile_id: string; stage: number }>();
  // 앞 문장의 changes()에 기대지 않는다(기본 guard는 같은 batch의 앞 사람 알림 결과를 본다).
  const always = { sql: '1' };
  // 상한을 0으로 내려 받을 것이 없는 단계는 알리지 않는다(커서는 그대로 넘긴다).
  const due = results.filter((r) => {
    const g = guildStageReward(r.stage, caps);
    return g.scout + g.reroll > 0;
  });
  const stmts = due.flatMap((r) =>
    eventNotificationStatements(
      d1,
      {
        profileId: r.profile_id,
        sourceKey: `guild-week:${week}`,
        topic: 'reward',
        now,
        content: {
          kind: 'team',
          title: guildPushKo.weekTitle,
          body: guildPushKo.weekBody[Math.max(1, Math.min(3, r.stage)) - 1]!,
          target: { type: 'screen', screen: 'owner' },
        },
      },
      always,
    ),
  );
  const last = results.at(-1)?.profile_id;
  const finished = results.length < PUSH_BATCH;
  stmts.push(
    finished
      ? d1
          .prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)')
          .bind(pushKey(week), now)
      : d1
          .prepare(
            'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
          )
          .bind(cursorKey, last ?? cursor),
  );
  await retryTransientWrite(() => d1.batch(stmts));
  if (finished) pushedWeek = week;
  return due.length;
}

/** 테스트에서 아이솔레이트 기억을 지운다. */
export const resetGuildWeeksMemo = () => {
  closedWeek = null;
  pushedWeek = null;
  settledWeek = null;
};
