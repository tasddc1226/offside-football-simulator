// T-11-860e 길드 주간 미션 마감 · 결과 알림(5분 cron). 월요일 04:00 KST가 지나면 지난주를 길드마다 한 번 굳히고(길드 방 DO의
// 집계 → guild_weeks · guild_week_members), 12:00 KST가 지나면 받을 보상이 있는 길드원에게 알림을 한 번 남긴다(주제 reward).
// 한 번에 GUILD_CLOSE_BATCH 길드씩 나눠 쓰고, 다 끝나면 app_meta에 표시해 다음 cron부터는 아무것도 읽지 않는다.
import {
  guildWeekOf,
  guildWeekShift,
  guildWeekStart,
  guildWeekEnd,
  guildStageReward,
} from '@offside/contracts/guild';
import { guildRoom } from '../chat/socket.js';
import type { Bindings } from '../env.js';
import { activeBalanceQuery, guildOpenFrom, guildRewardCapsFrom } from '../db/repos/balance.js';
import { createDb } from '../db/client.js';
import { retryTransientWrite } from '../db/retry.js';
import { eventNotificationStatements } from '../push/events.js';
import { guildPushKo } from '../i18n/ko/guildPush.js';

/** 한 cron에 굳히는 길드 수(길드마다 DO 호출 1 + D1 쓰기 1 batch, DO는 CLOSE_PARALLEL개씩 나란히). */
export const GUILD_CLOSE_BATCH = 40;
const CLOSE_PARALLEL = 8;
/** 이 시각(주 끝 + 6시간 = 월 10:00 KST)까지 굳히지 못한 길드는 건너뛰고 마감을 끝낸다(한 길드 오류가 알림 전체를 막지 않게). */
const CLOSE_GIVE_UP_MS = 6 * 60 * 60 * 1000;
/** 한 cron에 남기는 알림 수. */
const PUSH_BATCH = 200;
/** 결과 알림 시각: 주 시작(월 04:00 KST) + 8시간 = 월 12:00 KST. */
const PUSH_AFTER_MS = 8 * 60 * 60 * 1000;

const closeKey = (week: string) => `guild-week:${week}`;
const pushKey = (week: string) => `guild-week-push:${week}`;

/** 이 아이솔레이트가 끝냈다고 확인한 주(app_meta를 5분마다 다시 읽지 않는다). */
let closedWeek: string | null = null;
let pushedWeek: string | null = null;

export async function runGuildWeeks(env: Bindings, at: number) {
  const now = new Date(at).toISOString();
  const week = guildWeekShift(guildWeekOf(now), -1);
  const pushDue = at >= Date.parse(guildWeekEnd(week)) + PUSH_AFTER_MS;
  if (closedWeek === week && (!pushDue || pushedWeek === week)) return null;
  const d1 = env.DB;
  const [balance] = await activeBalanceQuery(createDb(d1));
  if (!guildOpenFrom(balance)) return null;
  const done = await d1
    .prepare('SELECT key FROM app_meta WHERE key IN (?, ?)')
    .bind(closeKey(week), pushKey(week))
    .all<{ key: string }>();
  const has = new Set(done.results.map((r) => r.key));
  if (has.has(closeKey(week))) closedWeek = week;
  if (has.has(pushKey(week))) pushedWeek = week;
  if (closedWeek !== week) return { week, closed: await closeSome(env, week, now) };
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
    const res = ns
      ? await guildRoom(ns, g.id).missionClose(week, g.member_count)
      : { mission: 'seasons', progress: 0, stage: 0, people: [] };
    await retryTransientWrite(() =>
      d1.batch([
        d1
          .prepare(
            `INSERT OR IGNORE INTO guild_weeks (guild_id, week, mission, progress, stage, members, closed_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(g.id, week, res.mission, res.progress, res.stage, g.member_count, now),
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
};
