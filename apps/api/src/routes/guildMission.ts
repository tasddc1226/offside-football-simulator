// T-11-860e 길드 주간 공동 미션: 활동 세기(시즌 업로드 · 첫 은퇴 응답 뒤) · 내 진행 · 지난주 보상 받기.
// 세기는 응답 뒤(waitUntil)에 길드원인지 기본 키로 한 번 읽고, 길드원이면 길드 방 DO에만 쓴다(D1 쓰기 0). 기여는 그 주 시작
// 전부터 길드원이고 가입한 지 3일 넘은 사람만 인정한다(주 중간 합류자는 다음 주부터). 보상은 로그인 구단주만 받는다.
// T-11-860i 오픈 첫 주(밸런스 guildLaunchWeek · guildLaunchJoinBy)만 마감 전에 가입한 길드원을 이 규칙 없이 인정한다. 그 주에 다른
// 길드에서 나왔거나 내보내진 사람은 예외에서 뺀다(옮겨 다니며 여러 길드를 채우지 못하게, 원래 규칙의 뜻 유지).
import {
  GuildClaimResponseSchema,
  type GuildMissionView,
  type GuildRewardView,
} from '@offside/contracts';
import {
  GUILD_MISSION_MIN_TENURE_MS,
  GUILD_REWARD_CLAIM_MS,
  guildLaunchExempt,
  guildStageReward,
  guildWeekEnd,
  guildWeekOf,
  guildWeekShift,
  guildWeekStart,
  type GuildLaunchRule,
  type GuildMission,
} from '@offside/contracts/guild';
import type { Context, Hono } from 'hono';
import type { GuildActivity } from '../chat/guildMission.js';
import { guildRoom } from '../chat/socket.js';
import type { Db } from '../db/client.js';
import {
  activeBalanceQuery,
  guildLaunchFrom,
  guildOpenFrom,
  guildRewardCapsFrom,
} from '../db/repos/balance.js';
import { leftGuildSince, type GuildMemberBrief, type MemberRow } from '../db/repos/guilds.js';
import { grantItemStatement } from '../db/repos/itemShop.js';
import { lastSeenStale, touchLastSeen } from '../db/repos/profiles.js';
import { waitUntil } from '../edgeCache.js';
import { getDb, type AppEnv } from '../env.js';
import { AppError } from '../errors.js';
import { guildText as en } from '../i18n/en/guild.js';
import { guildText as ja } from '../i18n/ja/guild.js';
import { guildText as ko } from '../i18n/ko/guild.js';
import { guildText as zh } from '../i18n/zh/guild.js';
import { reqLang } from '../lang.js';
import { requireOwner } from '../middleware/requireOwner.js';
import { requireProfile } from '../middleware/requireProfile.js';
import { conflictError, notFoundError, nowIso, ok } from './shared.js';

const TEXT = { ko, en, ja, zh };
const T = (c: Context<AppEnv>) => TEXT[reqLang(c)];

/** 이 길드원의 기여가 이번 주에 기본 규칙(그 주 시작 전 가입 · 3일)으로 인정되는가. */
export function missionCounts(member: Pick<MemberRow, 'joined_at'>, now: string): boolean {
  const joined = Date.parse(member.joined_at);
  return (
    joined < Date.parse(guildWeekStart(guildWeekOf(now))) &&
    Date.parse(now) - joined >= GUILD_MISSION_MIN_TENURE_MS
  );
}

/**
 * 기본 규칙 또는 오픈 첫 주 예외로 인정되는가. 예외에 걸릴 때만 그 주에 다른 길드에서 빠진 적이 있는지 D1을 한 번 읽는다
 * (기본 규칙으로 인정되거나 예외 주가 아니면 읽지 않는다).
 */
export async function missionCountsNow(
  db: Db,
  profileId: string,
  joinedAt: string,
  now: string,
  launch: GuildLaunchRule | null,
): Promise<boolean> {
  if (missionCounts({ joined_at: joinedAt }, now)) return true;
  if (!guildLaunchExempt(launch, joinedAt, now)) return false;
  return !(await leftGuildSince(db, profileId, guildWeekStart(launch!.week)));
}

/**
 * 시즌 업로드 · 첫 은퇴 뒤 부른다(응답을 기다리지 않는다). `member`는 업로드 읽기 batch에서 받은 내 길드(guildMemberQuery)라
 * 길드원이 아니면 D1을 더 읽지 않는다. 길드원일 때만 밸런스를 읽고(`guildOpen`을 모르면) 길드 방 DO에 쓴다.
 * T-11-995 길드원이 시즌을 올리면 앱을 쓰는 중이라 프로필 접속 기록도 남긴다(한 시간에 한 번). 앱을 오래 켜 둔 채 업로드만 하던
 * 길드원이 '14일 넘게 접속 안 함'으로 보여 이번 주 미션에 기여하고도 자리 정리로 내보내지던 빈틈을 막는다.
 */
export function noteGuildActivity(
  c: Context<AppEnv>,
  profileId: string,
  activity: GuildActivity,
  member: GuildMemberBrief | undefined,
  guildOpen?: boolean,
  launch?: GuildLaunchRule | null,
): void {
  const ns = c.env.CHAT;
  if (!ns || !member || guildOpen === false) return;
  const now = nowIso();
  const touch = member.lastSeenAt !== undefined && lastSeenStale(member.lastSeenAt, now);
  const counts = missionCounts({ joined_at: member.joinedAt }, now);
  // 기본 규칙으로 안 되고 예외 주도 아님을 이미 알면 미션은 세지 않는다(접속 기록도 쓸 일이 없으면 아무것도 읽지 않는다).
  const skip = !counts && launch !== undefined && !guildLaunchExempt(launch, member.joinedAt, now);
  if (skip && !touch) return;
  const db = getDb(c);
  waitUntil(
    c,
    (async () => {
      let rule = launch;
      if (guildOpen === undefined || (!counts && rule === undefined)) {
        const [balance] = await activeBalanceQuery(db);
        if (!guildOpenFrom(balance)) return;
        rule = guildLaunchFrom(balance);
      }
      // 미션 집계와 나란히 쓴다(D1 쓰기가 밀려도 집계가 늦어지지 않게).
      if (touch)
        waitUntil(
          c,
          touchLastSeen(db, profileId, now).catch(() => undefined),
        );
      if (skip) return;
      if (!counts && !(await missionCountsNow(db, profileId, member.joinedAt, now, rule ?? null)))
        return;
      await guildRoom(ns, member.guildId).missionAdd({
        week: guildWeekOf(now),
        profileId,
        members: member.memberCount,
        activity,
      });
    })().catch(() => undefined),
  );
}

/** 내 길드의 이번 주 미션(채팅방이 없으면 null). */
export async function missionView(
  c: Context<AppEnv>,
  mine: { member: MemberRow; guild: { id: string; member_count: number } },
  now: string,
  launch: GuildLaunchRule | null = null,
): Promise<GuildMissionView | null> {
  const ns = c.env.CHAT;
  if (!ns) return null;
  const week = guildWeekOf(now);
  try {
    const [s, counts] = await Promise.all([
      guildRoom(ns, mine.guild.id).missionState(
        week,
        mine.guild.member_count,
        mine.member.profile_id,
      ),
      missionCountsNow(getDb(c), mine.member.profile_id, mine.member.joined_at, now, launch),
    ]);
    return {
      week: s.week,
      mission: s.mission,
      progress: s.progress,
      targets: [s.targets[0] ?? 0, s.targets[1] ?? 0, s.targets[2] ?? 0],
      stage: s.stage,
      mine: s.mine,
      cap: s.cap,
      counts,
      endsAt: guildWeekEnd(week),
    };
  } catch {
    return null;
  }
}

type RewardRow = {
  week: string;
  contribution: number;
  claimed_at: string | null;
  stage: number;
  mission: string;
};

const rewardRow = (db: Db, week: string, profileId: string) =>
  db.$client
    .prepare(
      `SELECT m.week, m.contribution, m.claimed_at, w.stage, w.mission
       FROM guild_week_members m JOIN guild_weeks w ON w.guild_id = m.guild_id AND w.week = m.week
       WHERE m.week = ? AND m.profile_id = ?`,
    )
    .bind(week, profileId)
    .first<RewardRow>();

/** 보상을 받을 수 있는 끝 시각(다음 주 끝). */
const claimUntil = (week: string) =>
  new Date(Date.parse(guildWeekEnd(week)) + GUILD_REWARD_CLAIM_MS).toISOString();

/** 받을 수 있는 지난주 보상(없거나 받았거나 지났으면 null). 기본 키 읽기 한 번. */
export async function rewardView(
  db: Db,
  profileId: string,
  now: string,
  caps: { scout: number; reroll: number },
): Promise<GuildRewardView | null> {
  const week = guildWeekShift(guildWeekOf(now), -1);
  const row = await rewardRow(db, week, profileId);
  if (!row || row.claimed_at || row.stage < 1 || row.contribution < 1) return null;
  const until = claimUntil(week);
  if (now >= until) return null;
  const r = guildStageReward(row.stage, caps);
  if (!(r.scout + r.reroll)) return null;
  return {
    week,
    mission: row.mission as GuildMission,
    stage: row.stage,
    contribution: row.contribution,
    ...r,
    until,
  };
}

export function registerGuildMissionRoutes(app: Hono<AppEnv>): void {
  // 지난주 보상 받기. 같은 주 · 같은 사람은 한 번(claimed_at을 처음 적은 요청만 아이템이 들어간다).
  app.post('/v1/guilds/missions/:week/claim', requireProfile, async (c) => {
    const db = getDb(c);
    const [balance] = await activeBalanceQuery(db);
    if (!guildOpenFrom(balance)) throw notFoundError(T(c).closed, 'GUILD_CLOSED');
    let me;
    try {
      me = await requireOwner(c);
    } catch (e) {
      // 로그인 전만 안내로 바꾸고, D1 오류 같은 건 그대로 올린다(재시도할 수 있는 5xx).
      if (!(e instanceof AppError) || e.code !== 'FORBIDDEN') throw e;
      throw new AppError({
        code: 'FORBIDDEN',
        message: T(c).login,
        details: { reason: 'GOOGLE_LOGIN_REQUIRED' },
      });
    }
    const week = c.req.param('week');
    const now = nowIso();
    const row = /^\d{4}-\d{2}-\d{2}$/.test(week) ? await rewardRow(db, week, me.id) : null;
    const reward = row && guildStageReward(row.stage, guildRewardCapsFrom(balance));
    // 상한을 0으로 내려 보상을 멈췄으면 받을 것이 없다.
    if (
      !row ||
      !reward ||
      row.contribution < 1 ||
      !(reward.scout + reward.reroll) ||
      now >= claimUntil(week)
    )
      throw notFoundError(T(c).rewardGone, 'GUILD_REWARD_NOT_FOUND');
    if (row.claimed_at) throw conflictError(T(c).rewardClaimed, 'GUILD_REWARD_CLAIMED');
    const d1 = db.$client;
    // 아이템은 바로 앞 문장이 한 줄을 바꿨을 때만 넣는다(UPDATE가 claimed_at을 처음 적었을 때). 같은 밀리초에 두 요청이
    // 와도 뒤 요청의 UPDATE는 0줄이라 아이템이 들어가지 않는다(시각 비교로 막으면 같은 시각에 뚫린다).
    const claimed = { sql: 'changes() > 0' };
    const [update] = await d1.batch([
      d1
        .prepare(
          'UPDATE guild_week_members SET claimed_at = ? WHERE week = ? AND profile_id = ? AND claimed_at IS NULL',
        )
        .bind(now, week, me.id),
      ...(reward.scout ? [grantItemStatement(d1, me.id, 'scout', reward.scout, now, claimed)] : []),
      ...(reward.reroll
        ? [grantItemStatement(d1, me.id, 'reroll', reward.reroll, now, claimed)]
        : []),
    ]);
    if (!update?.meta.changes) throw conflictError(T(c).rewardClaimed, 'GUILD_REWARD_CLAIMED');
    return ok(c, GuildClaimResponseSchema, reward, 200);
  });
}
