import {
  GuildCodeBodySchema,
  GuildCreateBodySchema,
  GuildIdResponseSchema,
  GuildIdSchema,
  GuildJoinResponseSchema,
  GuildListQuerySchema,
  GuildListResponseSchema,
  GuildMeResponseSchema,
  GuildMemberKeySchema,
  GuildPageResponseSchema,
  GuildPatchBodySchema,
  GuildRankingResponseSchema,
  GuildRoleBodySchema,
  GuildTidyBodySchema,
  GuildTidyResponseSchema,
  type GuildCard,
  type GuildMember,
} from '@offside/contracts';
import {
  GUILD_ACTIVE_MS,
  GUILD_CREATE_MIN_CAREERS,
  GUILD_MAX_APPLICATIONS,
  GUILD_MAX_MEMBERS,
  GUILD_MAX_OFFICERS,
  GUILD_MAX_PENDING,
  GUILD_PAGE,
  GUILD_RENAME_MS,
  GUILD_REPORT_HIDE,
  guildCan,
  guildLevelOf,
  guildMissionOf,
  guildNameKey,
  guildWeekOf,
  guildWeekShift,
  guildXpNext,
  normalizeGuildCode,
  sameGuildEmblem,
} from '@offside/contracts/guild';
import { kstDay } from '@offside/contracts/kst';
import { teamSeasonAt } from '@offside/contracts/service-seasons';
import type { Context, Hono } from 'hono';
import { chatAuthor } from '../chat/rules.js';
import { guildRoom } from '../chat/socket.js';
import { newId } from '../db/ids.js';
import {
  activeBalanceQuery,
  guildLaunchFrom,
  guildLevelFrom,
  guildOpenFrom,
  guildRankFrom,
  guildRewardCapsFrom,
  guildTidyFrom,
} from '../db/repos/balance.js';
import { latestManagersOf, teamIdsOfOwners, teamsOfOwners } from '../db/repos/friends.js';
import {
  activeCounts,
  applyTo,
  banUntil,
  createGuild,
  disbandGuild,
  dropApplication,
  emblemOf,
  guildByCode,
  guildById,
  handoverIfIdle,
  hasOwnerTeam,
  hasRetiredCareers,
  hideIfReported,
  isIdleMember,
  joinGuild,
  kickMember,
  leaveGuild,
  listGuilds,
  membersOf,
  membershipOf,
  myApplications,
  newGuildCode,
  patchGuild,
  pendingOf,
  applicantTeams,
  rankingOf,
  setRole,
  settledRankWeek,
  tidyMembers,
  touchSeen,
  transferLeader,
  weekRankOf,
  type GuildRow,
  type MemberRow,
  type MemberView,
} from '../db/repos/guilds.js';
import { reportName } from '../db/repos/nameReports.js';
import { postGuildSystem } from './guildChat.js';
import { missionView, rewardView } from './guildMission.js';
import { logoOf } from '../db/repos/ownerTeams.js';
import { ownerTiersOf } from '../db/repos/ownerTiers.js';
import { getProfile, hasAccount } from '../db/repos/profiles.js';
import type { Db } from '../db/client.js';
import { edgeCached, purgeEdge, waitUntil } from '../edgeCache.js';
import { EDGE } from '../edgeKeys.js';
import { getDb, getPublicReadDb, type AppEnv } from '../env.js';
import { AppError, parseWithAppError } from '../errors.js';
import { guildText as en } from '../i18n/en/guild.js';
import { guildText as ja } from '../i18n/ja/guild.js';
import { guildText as ko } from '../i18n/ko/guild.js';
import { guildPushKo } from '../i18n/ko/guildPush.js';
import { guildText as zh } from '../i18n/zh/guild.js';
import { reqLang } from '../lang.js';
import { requireOwner } from '../middleware/requireOwner.js';
import { getSessionOrThrow, requireProfile } from '../middleware/requireProfile.js';
import { eventNotificationStatements } from '../push/events.js';
import { NO_STORE, conflictError, notFoundError, nowIso, ok, readBody } from './shared.js';

// T-11-860 길드(구단주 모임). 로그인 구단주만 만들고 든다(한 사람 한 길드, 20명 상한). 목록 첫 쪽과 공개 길드 페이지는 세션 없이
// 엣지 캐시하고(60초), 내 길드 상태(GET /v1/guilds/me)는 사람마다 달라 캐시하지 않는다. 밸런스 guildOpen이 0이면 쓰기는 모두
// 404 GUILD_CLOSED이고 목록 · 내 상태는 open: false로 빈 값을 준다. 기획: docs/tracking/guild-community-plan.md.

const TTL = 60;
const TEXT = { ko, en, ja, zh };
const T = (c: Context<AppEnv>) => TEXT[reqLang(c)];

const closed = (c: Context<AppEnv>) => notFoundError(T(c).closed, 'GUILD_CLOSED');
const forbidden = (c: Context<AppEnv>, reason = 'GUILD_FORBIDDEN', message = T(c).forbidden) =>
  new AppError({ code: 'FORBIDDEN', message, details: { reason } });
const guildNotFound = (c: Context<AppEnv>) => notFoundError(T(c).notFound, 'GUILD_NOT_FOUND');

/**
 * 길드가 열려 있는가와 T-11-927 자리 정리를 받는가, T-11-928 레벨을 싣는가 · 순위를 여는가(밸런스 조회 한 번).
 */
async function openFlags(db: Db) {
  const [row] = await activeBalanceQuery(db);
  return {
    open: guildOpenFrom(row),
    tidy: guildTidyFrom(row),
    level: guildLevelFrom(row),
    rank: guildRankFrom(row),
  };
}
/**
 * 열려 있는지 확인한 뒤 로그인 구단주(아니면 403 GOOGLE_LOGIN_REQUIRED). tidy면 자리 정리(guildTidyOpen)도 열려 있어야 한다 —
 * 같은 밸런스 조회로 본다.
 */
async function openOwner(c: Context<AppEnv>, opts: { tidy?: boolean } = {}) {
  const flags = await openFlags(getDb(c));
  if (!flags.open || (opts.tidy && !flags.tidy)) throw closed(c);
  try {
    return await requireOwner(c);
  } catch (e) {
    if (!(e instanceof AppError) || e.code !== 'FORBIDDEN') throw e;
    throw forbidden(c, 'GOOGLE_LOGIN_REQUIRED', T(c).login);
  }
}

const isUnique = (e: unknown, col: string) =>
  String(e).includes('UNIQUE constraint failed') && String(e).includes(col);

/** level(밸런스 guildLevel)이면 T-11-928 길드 레벨을 싣는다. */
function cardOf(g: GuildRow, active: number, level = false): GuildCard {
  return {
    id: g.id,
    name: g.hidden ? null : g.name,
    emblem: emblemOf(g),
    intro: g.hidden ? '' : g.intro,
    lang: g.lang,
    joinMode: g.join_mode,
    welcomeNew: !!g.welcome_new,
    members: g.member_count,
    max: GUILD_MAX_MEMBERS,
    active,
    ...(level ? { level: guildLevelOf(g.xp ?? 0) } : {}),
  };
}

/** T-11-928 길드 정보의 경험치 · 다음 레벨 · 지난주 순위(밸런스 guildLevel이 1일 때만 싣는다). */
const levelFields = (g: GuildRow, lastRank: Awaited<ReturnType<typeof weekRankOf>>) => ({
  xp: g.xp ?? 0,
  xpNext: guildXpNext(g.xp ?? 0),
  // 정산 전이면 싣지 않는다(undefined).
  ...(lastRank === undefined ? {} : { lastRank }),
});
/** 지난주(마감 · 정산 대상 주) 키. */
const lastWeekOf = (now: string) => guildWeekShift(guildWeekOf(now), -1);
/** 순위 API 엣지 캐시(초). 정산이 끝나면 cron이 지운다. */
const RANK_TTL = 300;
/** 순위 API가 싣는 길드 수. */
const RANK_LIMIT = 50;

const activeOf = (members: readonly MemberRow[], now: string) => {
  const since = new Date(Date.parse(now) - GUILD_ACTIVE_MS).toISOString();
  return members.filter((m) => m.seen_at > since).length;
};

/** 마지막 접속 — 프로필 접속 기록과 길드 화면 기록 중 늦은 쪽을 시 단위로 내린다(공개 페이지라 분까지 내지 않는다). */
const HOUR_MS = 3_600_000;
const seenHour = (m: Pick<MemberView, 'seen_at' | 'last_seen_at'>): string => {
  const at = m.last_seen_at && m.last_seen_at > m.seen_at ? m.last_seen_at : m.seen_at;
  return new Date(Math.floor(Date.parse(at) / HOUR_MS) * HOUR_MS).toISOString();
};

/**
 * 길드원 카드(이번 시즌 팀 · 티어 · 프로필을 여는 팀). 길드원이 20명 남짓이라 쿼리 3~4번. tidy(밸런스 guildTidyOpen)면
 * T-11-927 오래 접속하지 않았는지(idle)를 싣는다(추가 쿼리 없음).
 */
async function memberCards(
  db: Db,
  members: readonly MemberView[],
  now: string,
  tidy = false,
): Promise<GuildMember[]> {
  const ids = members.map((m) => m.profile_id);
  if (ids.length === 0) return [];
  const season = teamSeasonAt(now);
  const [[teams, teamIds], tiers, managers, keys] = await Promise.all([
    db.batch([teamsOfOwners(db, ids, [season ?? 0]), teamIdsOfOwners(db, ids)]),
    ownerTiersOf(db, ids, now),
    latestManagersOf(
      db,
      members.filter((m) => !m.nickname).map((m) => m.profile_id),
    ),
    Promise.all(ids.map(chatAuthor)),
  ]);
  const teamOf = new Map(teams.map((t) => [t.profileId, t]));
  const latest = new Map<string, string>();
  for (const t of teamIds) if (!latest.has(t.profileId)) latest.set(t.profileId, t.id);
  const since = new Date(Date.parse(now) - GUILD_ACTIVE_MS).toISOString();
  return members.map((m, i) => {
    const t = teamOf.get(m.profile_id);
    return {
      key: keys[i]!,
      name: m.nickname ?? managers.get(m.profile_id) ?? null,
      role: m.role,
      joinedAt: m.joined_at,
      active: m.seen_at > since,
      seenAt: seenHour(m),
      ...(tidy ? { idle: isIdleMember(m, now) } : {}),
      tier: tiers.get(m.profile_id)?.tier ?? null,
      team: t ? { id: t.id, name: t.name, logo: logoOf(t), ovr: t.ovr, rating: t.rating } : null,
      profileTeamId: latest.get(m.profile_id) ?? null,
    };
  });
}

/** 키(채팅 작성자 키)로 고른 사람. 후보가 많아야 50명이라 하나씩 해시한다. */
async function byKey<R extends { profile_id: string }>(rows: readonly R[], key: string) {
  const keys = await Promise.all(rows.map((r) => chatAuthor(r.profile_id)));
  const i = keys.indexOf(key);
  return i < 0 ? null : rows[i]!;
}

/** 내가 그 길드의 길드원이면 내 줄(아니면 403). */
async function myRowIn(c: Context<AppEnv>, db: Db, profileId: string, guildId: string) {
  const mine = await membershipOf(db, profileId);
  if (!mine || mine.guild.id !== guildId) throw forbidden(c, 'GUILD_NOT_MEMBER', T(c).notMember);
  return mine;
}

/** 길드가 바뀌면 공개 페이지 캐시를 지운다(목록은 TTL로). */
const purgeGuild = (c: Context<AppEnv>, id: string) => purgeEdge(c, [EDGE.guild(id)]);

/** 들어갈 수 있는지(이미 길드원 · 쿨다운 · 추방). */
async function assertCanJoin(c: Context<AppEnv>, db: Db, profileId: string, guildId: string) {
  const [mine, ban] = await Promise.all([
    membershipOf(db, profileId),
    banUntil(db, profileId, guildId, nowIso()),
  ]);
  if (mine) throw conflictError(T(c).joined, 'GUILD_JOINED');
  if (ban?.guildId === '*') throw conflictError(T(c).cooldown, 'GUILD_COOLDOWN');
  if (ban) throw forbidden(c, 'GUILD_BANNED', T(c).banned);
}

export function registerGuildRoutes(app: Hono<AppEnv>): void {
  // 목록 · 검색. 검색어 없는 첫 쪽만 언어 · 신규 환영별로 엣지 캐시한다(키 10개). 가입 · 탈퇴로 퍼지하지 않는다(빈자리 오차 허용).
  app.get('/v1/guilds', async (c) => {
    const query = parseWithAppError(GuildListQuerySchema, c.req.query());
    const q = query.q ? guildNameKey(query.q) : '';
    const page = query.page ?? 0;
    const load = async () => {
      const db = getPublicReadDb(c);
      const flags = await openFlags(db);
      if (!flags.open) return { open: false, items: [], more: false };
      const now = nowIso();
      const rows = await listGuilds(db, {
        ...(query.lang ? { lang: query.lang } : {}),
        ...(q ? { q } : {}),
        welcome: query.welcome === '1',
        page,
      });
      const shown = rows.slice(0, GUILD_PAGE);
      const active = await activeCounts(
        db,
        shown.map((g) => g.id),
        now,
      );
      return {
        open: true,
        items: shown.map((g) => cardOf(g, active.get(g.id) ?? 0, flags.level)),
        more: rows.length > GUILD_PAGE,
      };
    };
    const data =
      !q && page === 0
        ? await edgeCached(c, EDGE.guildList(query.lang ?? null, query.welcome === '1'), TTL, load)
        : await load();
    return ok(c, GuildListResponseSchema, data, 200, `public, max-age=${TTL}`);
  });

  // 내 길드 상태. 길드원이면 접속 기록(하루 한 번)과 길드장 자동 위임(14일 미접속)을 여기서 한다.
  app.get('/v1/guilds/me', requireProfile, async (c) => {
    const db = getDb(c);
    const { profileId } = getSessionOrThrow(c);
    const now = nowIso();
    const [[balance], profile] = await Promise.all([
      activeBalanceQuery(db),
      getProfile(db, profileId),
    ]);
    const open = guildOpenFrom(balance);
    const level = guildLevelFrom(balance);
    const owner = !!profile && hasAccount(profile) && !profile.deletedAt;
    const empty = {
      open,
      owner,
      guild: null,
      applications: [],
      pending: [],
      cooldownUntil: null,
      createBlock: owner ? null : ('login' as const),
      // T-11-928 순위 탭은 열려 있을 때만 싣는다(꺼져 있으면 응답이 그대로다).
      ...(open && guildRankFrom(balance) ? { rankOpen: true } : {}),
    };
    if (!open || !owner) return ok(c, GuildMeResponseSchema, empty, 200, NO_STORE);
    // T-11-860e 지난주 보상은 지금 길드와 상관없이(옮겼어도) 받는다.
    const [mine, reward] = await Promise.all([
      membershipOf(db, profileId),
      rewardView(db, profileId, now, guildRewardCapsFrom(balance)),
    ]);
    if (!mine) {
      const [apps, ban, team, careers] = await Promise.all([
        myApplications(db, profileId, now),
        banUntil(db, profileId, null, now),
        hasOwnerTeam(db, profileId),
        hasRetiredCareers(db, profileId, GUILD_CREATE_MIN_CAREERS),
      ]);
      return ok(
        c,
        GuildMeResponseSchema,
        {
          ...empty,
          applications: apps.map((a) => ({
            guildId: a.guild_id,
            name: a.hidden ? null : a.name,
            emblem: emblemOf(a),
            at: a.created_at,
          })),
          cooldownUntil: ban?.until ?? null,
          createBlock: ban ? 'cooldown' : !team ? 'team' : !careers ? 'careers' : null,
          mission: null,
          reward,
        },
        200,
        NO_STORE,
      );
    }
    const { guild } = mine;
    let member = mine.member;
    if (await touchSeen(db, member, now)) member = { ...member, seen_at: now };
    let members = await membersOf(db, guild.id);
    const handed = await handoverIfIdle(
      db,
      guild.id,
      members.map((m) => (m.profile_id === profileId ? member : m)),
      now,
    );
    if (handed) {
      members = await membersOf(db, guild.id);
      member = members.find((m) => m.profile_id === profileId) ?? member;
      purgeGuild(c, guild.id);
    }
    const pending = guildCan.review(member.role)
      ? await pendingOf(db, guild.id, now, GUILD_MAX_PENDING)
      : [];
    const [applicants, mission, lastRank, myKey, ...pendingKeys] = await Promise.all([
      applicantTeams(
        db,
        pending.map((p) => p.profile_id),
        teamSeasonAt(now),
      ),
      missionView(
        c,
        { member, guild: { id: guild.id, member_count: members.length } },
        now,
        guildLaunchFrom(balance),
      ),
      level ? weekRankOf(db, guild.id, lastWeekOf(now)) : undefined,
      chatAuthor(profileId),
      ...pending.map((p) => chatAuthor(p.profile_id)),
    ]);
    const renameAt =
      guild.renamed_at && !guild.hidden
        ? new Date(Date.parse(guild.renamed_at) + GUILD_RENAME_MS).toISOString()
        : null;
    return ok(
      c,
      GuildMeResponseSchema,
      {
        ...empty,
        guild: {
          ...cardOf({ ...guild, member_count: members.length }, activeOf(members, now), level),
          role: member.role,
          key: myKey!,
          code: guild.code,
          renameAt: renameAt && renameAt > now ? renameAt : null,
          ...(level ? levelFields(guild, lastRank) : {}),
        },
        pending: pending.map((p, i) => {
          const info = applicants.get(p.profile_id);
          const team = info?.current;
          return {
            key: pendingKeys[i]!,
            name: p.nickname?.trim() || info?.manager || team?.name || info?.latestName || null,
            at: p.created_at,
            // 가입 신청 자체도 활동이다. 프로필 기록이 늦게 갱신되어도 신청 전으로 표시하지 않는다.
            seenAt: seenHour({ seen_at: p.created_at, last_seen_at: p.last_seen_at }),
            team: team ? { name: team.name, ovr: team.ovr, logo: logoOf(team) } : null,
            profileTeamId: info?.id ?? null,
          };
        }),
        createBlock: 'joined',
        mission,
        reward,
      },
      200,
      NO_STORE,
    );
  });

  // 만들기. 구단주 팀이 있고 커리어를 세 번 끝낸 로그인 구단주만, 무료.
  app.post('/v1/guilds', requireProfile, async (c) => {
    const me = await openOwner(c);
    const db = getDb(c);
    const input = readBody(c, GuildCreateBodySchema);
    const now = nowIso();
    const [mine, ban, team, careers] = await Promise.all([
      membershipOf(db, me.id),
      banUntil(db, me.id, null, now),
      hasOwnerTeam(db, me.id),
      hasRetiredCareers(db, me.id, GUILD_CREATE_MIN_CAREERS),
    ]);
    if (mine) throw conflictError(T(c).joined, 'GUILD_JOINED');
    if (ban) throw conflictError(T(c).cooldown, 'GUILD_COOLDOWN');
    if (!team) throw conflictError(T(c).team, 'GUILD_TEAM_REQUIRED');
    if (!careers) throw conflictError(T(c).careers, 'GUILD_CAREERS_REQUIRED');
    const id = newId('gld');
    for (let attempt = 0; ; attempt++) {
      try {
        await createGuild(
          db,
          me.id,
          {
            id,
            name: input.name,
            nameKey: guildNameKey(input.name),
            code: newGuildCode(),
            emblem: input.emblem,
            intro: input.intro,
            lang: input.lang,
            joinMode: input.joinMode,
            welcomeNew: input.welcomeNew,
          },
          now,
        );
        break;
      } catch (e) {
        if (isUnique(e, 'guilds.name_key')) throw conflictError(T(c).nameTaken, 'GUILD_NAME_TAKEN');
        if (isUnique(e, 'guild_members.profile_id'))
          throw conflictError(T(c).joined, 'GUILD_JOINED');
        if (isUnique(e, 'guilds.code') && attempt < 3) continue;
        throw e;
      }
    }
    return ok(c, GuildIdResponseSchema, { id }, 201);
  });

  // 초대 코드로 가입(가입 방식과 상관없이 바로).
  app.post('/v1/guilds/join-by-code', requireProfile, async (c) => {
    const me = await openOwner(c);
    const db = getDb(c);
    const { code: raw } = readBody(c, GuildCodeBodySchema);
    const code = normalizeGuildCode(raw);
    const guild = code ? await guildByCode(db, code) : null;
    if (!guild) throw notFoundError(T(c).codeNotFound, 'GUILD_CODE_NOT_FOUND');
    await assertCanJoin(c, db, me.id, guild.id);
    if (!(await joinGuild(db, me.id, guild.id, nowIso())))
      throw conflictError(T(c).full, 'GUILD_FULL');
    purgeGuild(c, guild.id);
    postGuildSystem(c, guild.id, { kind: 'join', name: me.nickname ?? null });
    return ok(c, GuildJoinResponseSchema, { state: 'joined', id: guild.id });
  });

  // 탈퇴. 길드장은 혼자 남았을 때만 나갈 수 있고 그때는 해산이다. 나오면 24시간 다른 길드에 못 들어간다.
  app.post('/v1/guilds/leave', requireProfile, async (c) => {
    const me = await openOwner(c);
    const db = getDb(c);
    const mine = await membershipOf(db, me.id);
    if (!mine) throw forbidden(c, 'GUILD_NOT_MEMBER', T(c).notMember);
    const now = nowIso();
    if (mine.member.role === 'leader') {
      if (!(await disbandGuild(db, mine.member, now)))
        throw conflictError(T(c).leaderLeave, 'GUILD_LEADER_LEAVE');
      // 해산 — 열린 소켓을 닫는다.
      postGuildSystem(c, mine.guild.id, { kind: 'leave', name: me.nickname ?? null }, me.id);
    } else if (!(await leaveGuild(db, mine.member, now))) {
      throw conflictError(T(c).busy, 'GUILD_BUSY');
    } else {
      postGuildSystem(c, mine.guild.id, { kind: 'leave', name: me.nickname ?? null }, me.id);
    }
    purgeGuild(c, mine.guild.id);
    return c.body(null, 204);
  });

  // 내 신청 취소.
  app.delete('/v1/guilds/applications/:guildId', requireProfile, async (c) => {
    const me = await openOwner(c);
    const guildId = parseWithAppError(GuildIdSchema, c.req.param('guildId'));
    if (!(await dropApplication(getDb(c), guildId, me.id)))
      throw notFoundError(T(c).applicationNotFound, 'GUILD_APPLICATION_NOT_FOUND');
    return c.body(null, 204);
  });

  // T-11-928 지난주 길드 순위(공개). 세션 · 프로필을 읽지 않고 엣지 캐시 5분, 정산이 끝나면 cron이 지운다. /v1/guilds/:id보다
  // 먼저 등록한다(:id가 'ranking'을 받으면 400이 난다).
  app.get('/v1/guilds/ranking', async (c) => {
    const data = await edgeCached(c, EDGE.guildRanking, RANK_TTL, async () => {
      const db = getPublicReadDb(c);
      const flags = await openFlags(db);
      if (!flags.open || !flags.rank) return { open: false, week: null, mission: null, items: [] };
      const now = nowIso();
      const last = lastWeekOf(now);
      // 월요일 마감 · 정산 전이면 그 전 주를 보여 준다.
      const week = await settledRankWeek(db, [last, guildWeekShift(last, -1)]);
      if (!week) return { open: true, week: null, mission: null, items: [] };
      const rows = await rankingOf(db, week, RANK_LIMIT);
      const active = await activeCounts(
        db,
        rows.map((g) => g.id),
        now,
      );
      return {
        open: true,
        week,
        mission: guildMissionOf(week),
        items: rows.map((r) => ({
          rank: Number(r.w_rank),
          score: Number(r.w_score ?? 0),
          stage: Number(r.w_stage),
          active: Number(r.w_active ?? 0),
          guild: cardOf(r, active.get(r.id) ?? 0, true),
        })),
      };
    });
    return ok(c, GuildRankingResponseSchema, data, 200, `public, max-age=${RANK_TTL}`);
  });

  // 공개 길드 페이지(엠블럼 · 길드원 카드). 세션 없이 엣지 캐시 60초, 길드원이 바뀌면 지운다.
  app.get('/v1/guilds/:id', async (c) => {
    const id = parseWithAppError(GuildIdSchema, c.req.param('id'));
    let found = false;
    const data = await edgeCached(
      c,
      EDGE.guild(id),
      TTL,
      async () => {
        const db = getPublicReadDb(c);
        const now = nowIso();
        const [flags, guild] = await Promise.all([openFlags(db), guildById(db, id)]);
        if (!flags.open || !guild) return null;
        found = true;
        const [members, lastRank] = await Promise.all([
          membersOf(db, id),
          flags.level ? weekRankOf(db, id, lastWeekOf(now)) : undefined,
        ]);
        const order = { leader: 0, officer: 1, member: 2 } as const;
        const sorted = [...members].sort(
          (a, b) => order[a.role] - order[b.role] || a.joined_at.localeCompare(b.joined_at),
        );
        return {
          guild: {
            ...cardOf(
              { ...guild, member_count: members.length },
              activeOf(members, now),
              flags.level,
            ),
            createdAt: guild.created_at,
            ...(flags.level ? levelFields(guild, lastRank) : {}),
          },
          members: await memberCards(db, sorted, now, flags.tidy),
        };
      },
      // 없는 길드(404)는 담지 않는다.
      () => found,
    );
    if (!data) throw guildNotFound(c);
    return ok(c, GuildPageResponseSchema, data, 200, `public, max-age=${TTL}`);
  });

  // 가입 — open은 바로, apply는 신청(동시에 세 곳, 7일). invite는 코드로만.
  app.post('/v1/guilds/:id/join', requireProfile, async (c) => {
    const me = await openOwner(c);
    const db = getDb(c);
    const id = parseWithAppError(GuildIdSchema, c.req.param('id'));
    const guild = await guildById(db, id);
    if (!guild) throw guildNotFound(c);
    await assertCanJoin(c, db, me.id, id);
    const now = nowIso();
    if (guild.join_mode === 'invite') throw forbidden(c, 'GUILD_INVITE_ONLY', T(c).inviteOnly);
    if (guild.join_mode === 'apply') {
      const [mineApps, pending] = await Promise.all([
        myApplications(db, me.id, now),
        pendingOf(db, id, now, GUILD_MAX_PENDING),
      ]);
      const already = mineApps.some((a) => a.guild_id === id);
      if (!already && mineApps.length >= GUILD_MAX_APPLICATIONS)
        throw conflictError(T(c).applyLimit, 'GUILD_APPLY_LIMIT');
      if (!already && pending.length >= GUILD_MAX_PENDING)
        throw conflictError(T(c).pendingFull, 'GUILD_PENDING_FULL');
      if (guild.member_count >= GUILD_MAX_MEMBERS) throw conflictError(T(c).full, 'GUILD_FULL');
      await applyTo(db, id, me.id, now);
      return ok(c, GuildJoinResponseSchema, { state: 'applied', id });
    }
    if (!(await joinGuild(db, me.id, id, now))) throw conflictError(T(c).full, 'GUILD_FULL');
    purgeGuild(c, id);
    postGuildSystem(c, id, { kind: 'join', name: me.nickname ?? null });
    return ok(c, GuildJoinResponseSchema, { state: 'joined', id });
  });

  // 신청 처리(길드장 · 부길드장).
  app.post('/v1/guilds/:id/applications/:key/:action{accept|reject}', requireProfile, async (c) => {
    const me = await openOwner(c);
    const db = getDb(c);
    const id = parseWithAppError(GuildIdSchema, c.req.param('id'));
    const key = parseWithAppError(GuildMemberKeySchema, c.req.param('key'));
    const mine = await myRowIn(c, db, me.id, id);
    if (!guildCan.review(mine.member.role)) throw forbidden(c);
    const now = nowIso();
    const app_ = await byKey(await pendingOf(db, id, now, GUILD_MAX_PENDING), key);
    if (!app_) throw notFoundError(T(c).applicationNotFound, 'GUILD_APPLICATION_NOT_FOUND');
    if (c.req.param('action') === 'reject') {
      await dropApplication(db, id, app_.profile_id);
      return c.body(null, 204);
    }
    const [theirs, ban] = await Promise.all([
      membershipOf(db, app_.profile_id),
      banUntil(db, app_.profile_id, id, now),
    ]);
    if (theirs || ban) {
      await dropApplication(db, id, app_.profile_id);
      throw conflictError(T(c).applicationNotFound, 'GUILD_APPLICATION_GONE');
    }
    if (!(await joinGuild(db, app_.profile_id, id, now))) {
      // 그사이 다른 길드에 들어갔으면 신청이 사라진 것이고, 아니면 자리가 없다.
      if (await membershipOf(db, app_.profile_id)) {
        await dropApplication(db, id, app_.profile_id);
        throw conflictError(T(c).applicationNotFound, 'GUILD_APPLICATION_GONE');
      }
      throw conflictError(T(c).full, 'GUILD_FULL');
    }
    purgeGuild(c, id);
    postGuildSystem(c, id, { kind: 'join', name: app_.nickname ?? null });
    return c.body(null, 204);
  });

  // 추방(길드장은 누구든, 부길드장은 길드원만). 같은 길드 7일 재가입 금지, 사유는 남기지 않는다.
  app.post('/v1/guilds/:id/members/:key/kick', requireProfile, async (c) => {
    const me = await openOwner(c);
    const db = getDb(c);
    const id = parseWithAppError(GuildIdSchema, c.req.param('id'));
    const key = parseWithAppError(GuildMemberKeySchema, c.req.param('key'));
    const mine = await myRowIn(c, db, me.id, id);
    const target = await byKey(await membersOf(db, id), key);
    if (!target) throw notFoundError(T(c).memberNotFound, 'GUILD_MEMBER_NOT_FOUND');
    if (target.profile_id === me.id) throw forbidden(c, 'GUILD_SELF', T(c).self);
    if (!guildCan.kick(mine.member.role, target.role)) throw forbidden(c);
    if (!(await kickMember(db, id, target, nowIso()))) throw conflictError(T(c).busy, 'GUILD_BUSY');
    purgeGuild(c, id);
    postGuildSystem(c, id, { kind: 'leave', name: target.nickname ?? null }, target.profile_id);
    return c.body(null, 204);
  });

  // T-11-927 자리 정리 — 오래(14일 넘게) 접속하지 않은 길드원을 한 번에 내보낸다(길드장 · 부길드장, 추방과 같은 권한 표).
  // 추방과 달리 재가입 제한이 없고 채팅 알림 줄도 올리지 않는다. 그사이 접속했거나 지난 두 주에 미션에 기여한 사람은 남는다.
  app.post('/v1/guilds/:id/members/tidy', requireProfile, async (c) => {
    const me = await openOwner(c, { tidy: true });
    const db = getDb(c);
    const id = parseWithAppError(GuildIdSchema, c.req.param('id'));
    const { keys } = readBody(c, GuildTidyBodySchema);
    const mine = await myRowIn(c, db, me.id, id);
    const role = mine.member.role;
    if (role === 'member') throw forbidden(c);
    const now = nowIso();
    const members = await membersOf(db, id);
    const memberKeys = await Promise.all(members.map((m) => chatAuthor(m.profile_id)));
    const want = new Set(keys);
    const picked = members.filter(
      (m, i) =>
        want.has(memberKeys[i]!) &&
        m.profile_id !== me.id &&
        guildCan.kick(role, m.role) &&
        isIdleMember(m, now),
    );
    if (picked.length === 0) return ok(c, GuildTidyResponseSchema, { removed: 0 });
    const removed = await tidyMembers(db, {
      guildId: id,
      me: me.id,
      myRole: role,
      profileIds: picked.map((m) => m.profile_id),
      now,
    });
    if (removed.length > 0) {
      purgeGuild(c, id);
      const ns = c.env.CHAT;
      const d1 = db.$client as D1Database;
      // 앞 문장의 changes()에 기대지 않는다(같은 batch의 앞 사람 알림 결과를 보지 않게).
      const always = { sql: '1' };
      const sourceKey = `guild-tidy:${id}:${kstDay(now)}`;
      waitUntil(
        c,
        Promise.all([
          ns ? guildRoom(ns, id).evictMany(removed) : null,
          d1.batch(
            removed.flatMap((profileId) =>
              eventNotificationStatements(
                d1,
                {
                  profileId,
                  sourceKey,
                  topic: 'friend',
                  now,
                  content: {
                    kind: 'team',
                    title: guildPushKo.tidyTitle,
                    body: guildPushKo.tidyBody,
                    target: { type: 'screen', screen: 'owner' },
                  },
                },
                always,
                { push: false },
              ),
            ),
          ),
        ]).catch(() => undefined),
      );
    }
    return ok(c, GuildTidyResponseSchema, { removed: removed.length });
  });

  // 역할 — officer: 부길드장 임명, member: 해임, leader: 길드장 넘기기(나는 부길드장, 자리가 없으면 길드원).
  app.post('/v1/guilds/:id/members/:key/role', requireProfile, async (c) => {
    const me = await openOwner(c);
    const db = getDb(c);
    const id = parseWithAppError(GuildIdSchema, c.req.param('id'));
    const key = parseWithAppError(GuildMemberKeySchema, c.req.param('key'));
    const { role } = readBody(c, GuildRoleBodySchema);
    const mine = await myRowIn(c, db, me.id, id);
    if (!guildCan.appoint(mine.member.role)) throw forbidden(c);
    const members = await membersOf(db, id);
    const target = await byKey(members, key);
    if (!target) throw notFoundError(T(c).memberNotFound, 'GUILD_MEMBER_NOT_FOUND');
    if (target.profile_id === me.id) throw forbidden(c, 'GUILD_SELF', T(c).self);
    if (target.role === role) return c.body(null, 204);
    let done: boolean;
    if (role === 'leader') {
      const officers = members.filter((m) => m.role === 'officer' && m !== target).length;
      done = await transferLeader(
        db,
        id,
        me.id,
        target.profile_id,
        officers < GUILD_MAX_OFFICERS ? 'officer' : 'member',
      );
    } else {
      if (
        role === 'officer' &&
        members.filter((m) => m.role === 'officer').length >= GUILD_MAX_OFFICERS
      )
        throw conflictError(T(c).officerLimit, 'GUILD_OFFICER_LIMIT');
      done = await setRole(db, id, target.profile_id, target.role, role, GUILD_MAX_OFFICERS);
    }
    if (!done) throw conflictError(T(c).busy, 'GUILD_BUSY');
    purgeGuild(c, id);
    return c.body(null, 204);
  });

  // 이름 · 엠블럼 · 소개 · 언어 · 가입 방식(길드장). 이름 · 엠블럼은 30일에 한 번, 신고로 가려진 이름은 바로 바꿀 수 있다.
  // 화면이 엠블럼을 늘 같이 보내므로 값이 정말 바뀔 때만 변경으로 친다(T-11-972 — 가입 방식만 바꿔도 30일에 묶이던 것).
  app.patch('/v1/guilds/:id', requireProfile, async (c) => {
    const me = await openOwner(c);
    const db = getDb(c);
    const id = parseWithAppError(GuildIdSchema, c.req.param('id'));
    const input = readBody(c, GuildPatchBodySchema);
    const mine = await myRowIn(c, db, me.id, id);
    if (!guildCan.edit(mine.member.role)) throw forbidden(c);
    const now = nowIso();
    const g = mine.guild;
    const nameKey = input.name ? guildNameKey(input.name) : null;
    const emblem =
      input.emblem && !sameGuildEmblem(input.emblem, emblemOf(g)) ? input.emblem : undefined;
    const renaming = (!!input.name && input.name !== g.name) || !!emblem;
    if (
      renaming &&
      !g.hidden &&
      g.renamed_at &&
      Date.parse(g.renamed_at) + GUILD_RENAME_MS > Date.parse(now)
    )
      throw conflictError(T(c).renameWait, 'GUILD_RENAME_WAIT');
    try {
      await patchGuild(
        db,
        id,
        {
          // 가린 길드는 이름(비교 키)이 정말 바뀔 때만 풀린다 — 같은 이름을 다시 보내 가림을 푸는 길은 없다.
          ...(input.name && nameKey && (input.name !== g.name || nameKey !== g.name_key)
            ? { name: { name: input.name, nameKey, unhide: nameKey !== g.name_key } }
            : {}),
          ...(emblem ? { emblem } : {}),
          ...(input.intro !== undefined ? { intro: input.intro } : {}),
          ...(input.lang ? { lang: input.lang } : {}),
          ...(input.joinMode ? { joinMode: input.joinMode } : {}),
          ...(input.welcomeNew !== undefined ? { welcomeNew: input.welcomeNew } : {}),
        },
        now,
      );
    } catch (e) {
      if (isUnique(e, 'guilds.name_key')) throw conflictError(T(c).nameTaken, 'GUILD_NAME_TAKEN');
      throw e;
    }
    purgeGuild(c, id);
    return c.body(null, 204);
  });

  // 길드 이름 · 소개 신고(앱스토어 UGC). 서로 다른 세 명이 신고하면 운영자를 기다리지 않고 가린다.
  // 자동 가림이라 신고는 로그인 구단주만 한다(익명 프로필 셋으로 남의 길드를 가리지 못하게).
  app.post('/v1/guilds/:id/report', requireProfile, async (c) => {
    const { id: profileId } = await openOwner(c);
    const db = getDb(c);
    const id = parseWithAppError(GuildIdSchema, c.req.param('id'));
    const [guild, mine] = await Promise.all([guildById(db, id), membershipOf(db, profileId)]);
    if (!guild) throw guildNotFound(c);
    if (mine?.guild.id === id) throw forbidden(c, 'GUILD_OWN_REPORT', T(c).ownReport);
    const label = guild.intro ? `${guild.name} · ${guild.intro}` : guild.name;
    await reportName(db, { kind: 'guild', targetId: id, profileId, name: label }, nowIso());
    if (await hideIfReported(db, id, GUILD_REPORT_HIDE)) purgeGuild(c, id);
    return c.body(null, 204);
  });
}
