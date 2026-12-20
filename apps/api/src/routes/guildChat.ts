import {
  CHAT_REPORT_HIDE,
  ChatBlockResponseSchema,
  ChatMessageIdSchema,
  ChatShareInputSchema,
  ChatShareResponseSchema,
  CommentReportInputSchema,
  GuildChatTicketResponseSchema,
  GuildNoticeInputSchema,
  type ChatSystem,
} from '@offside/contracts';
import { GUILD_CHAT_KEEP_MS } from '@offside/contracts/chat';
import { hasLink, hasProfanity } from '@offside/contracts/content-filter';
import { guildCan } from '@offside/contracts/guild';
import type { Context, Hono } from 'hono';
import { getViewer } from '../auth/admin.js';
import type { ChatWriter } from '../chat/room.js';
import { chatAuthor } from '../chat/rules.js';
import { buildChatShare } from '../chat/share.js';
import { guildRoom } from '../chat/socket.js';
import { activeBalanceQuery, guildOpenFrom } from '../db/repos/balance.js';
import { blockAuthor } from '../db/repos/boards.js';
import {
  blockedProfileIds,
  getMutedUntil,
  reportChat,
  reportedMessageIds,
} from '../db/repos/chat.js';
import { membershipOf } from '../db/repos/guilds.js';
import { ownerTierOfProfile } from '../db/repos/ownerTiers.js';
import type { Db } from '../db/client.js';
import { waitUntil } from '../edgeCache.js';
import { getDb, type AppEnv } from '../env.js';
import { AppError, parseWithAppError } from '../errors.js';
import { guildText as en } from '../i18n/en/guild.js';
import { guildText as ja } from '../i18n/ja/guild.js';
import { guildText as ko } from '../i18n/ko/guild.js';
import { guildText as zh } from '../i18n/zh/guild.js';
import { reqLang } from '../lang.js';
import { getSessionOrThrow, requireProfile } from '../middleware/requireProfile.js';
import { NO_STORE, notFoundError, nowIso, ok, readBody } from './shared.js';

// T-11-860 길드 채팅. 라운지와 같은 채팅방 Durable Object를 길드마다 하나(guild:<id>) 쓰고, 도배 · 필터 · 신고 · 차단 · 정지
// 규칙도 같다. 다른 점: 읽기도 길드원만(입장권 없이는 소켓을 받지 않는다), 14일 보관, 길드장 · 부길드장의 줄 가리기(길드 안에서만,
// 운영 신고 목록엔 안 올라간다) · 공지 고정. 신고는 chat_reports에 room 'guild' · room_ref 길드 id로 남아 운영 도구에 함께 뜬다.

const TEXT = { ko, en, ja, zh };
const T = (c: Context<AppEnv>) => TEXT[reqLang(c)];

function chatNs(c: Context<AppEnv>) {
  if (!c.env.CHAT) throw new AppError({ code: 'SERVICE_UNAVAILABLE', message: T(c).chatOff });
  return c.env.CHAT;
}

/** 열려 있고 내가 길드원이면 내 길드 · 역할(아니면 404 · 403). */
async function myGuild(c: Context<AppEnv>, db: Db, profileId: string) {
  const [[balance], mine] = await Promise.all([
    activeBalanceQuery(db),
    membershipOf(db, profileId),
  ]);
  if (!guildOpenFrom(balance)) throw notFoundError(T(c).closed, 'GUILD_CLOSED');
  if (!mine)
    throw new AppError({
      code: 'FORBIDDEN',
      message: T(c).notMember,
      details: { reason: 'GUILD_NOT_MEMBER' },
    });
  return mine;
}

/** 쓰기 자격(라운지와 같은 기준): 계정 로그인 · 닉네임 · 정지 아님. */
async function writerOf(c: Context<AppEnv>, db: Db, profileId: string) {
  const iso = nowIso();
  const [viewer, author, muted] = await Promise.all([
    getViewer(c),
    chatAuthor(profileId),
    getMutedUntil(db, profileId, iso),
  ]);
  const mutedUntil = viewer.admin ? null : muted;
  const reason = !viewer.google
    ? ('login' as const)
    : !viewer.nickname
      ? ('nickname' as const)
      : mutedUntil
        ? ('muted' as const)
        : null;
  const writer: ChatWriter | null = reason
    ? null
    : {
        profileId,
        author,
        nickname: viewer.nickname!,
        admin: viewer.admin,
        tier: (await ownerTierOfProfile(db, profileId, iso))?.tier ?? null,
        title: viewer.title,
        avatarId: viewer.avatarId ?? null,
      };
  return { viewer, author, mutedUntil, reason, writer };
}

/** 쓰지 못하는 이유를 그 언어 문장으로. */
function cannotWrite(c: Context<AppEnv>, reason: 'login' | 'nickname' | 'muted' | null) {
  const t = T(c);
  return new AppError({
    code: 'FORBIDDEN',
    message:
      reason === 'nickname' ? t.writeNickname : reason === 'muted' ? t.writeMuted : t.writeLogin,
    details: { reason },
  });
}

/** 내 길드 방의 가려지지 않은 사람 메시지(알림 줄은 신고 · 차단 · 가리기 대상이 아니다). */
async function findGuildMessage(c: Context<AppEnv>, guildId: string) {
  const id = parseWithAppError(ChatMessageIdSchema, c.req.param('messageId'));
  const chat = guildRoom(chatNs(c), guildId);
  const m = await chat.message(id);
  if (!m || m.system) throw notFoundError(T(c).messageNotFound, 'CHAT_MESSAGE_NOT_FOUND');
  return { chat, m };
}

/**
 * 길드 방 알림 줄을 응답 뒤에 올린다(가입 · 탈퇴 · 레전드 은퇴 · 미션 단계). 채팅방이 없거나 실패해도 요청은 막지 않는다 —
 * 대화거리일 뿐 기록이 아니다(D1에 남기지 않는다).
 */
export function postGuildSystem(
  c: Context<AppEnv>,
  guildId: string,
  system: ChatSystem,
  evict?: string,
): void {
  const ns = c.env.CHAT;
  if (!ns) return;
  const room = guildRoom(ns, guildId);
  waitUntil(
    c,
    (async () => {
      if (evict) await room.evict(evict);
      await room.postSystem(system);
    })().catch(() => undefined),
  );
}

export async function sharePractice(c: Context<AppEnv>, db: Db, profileId: string, score: string) {
  const w = await writerOf(c, db, profileId);
  if (!w.writer) throw cannotWrite(c, w.reason);
  const built = await buildChatShare(db, profileId, { kind: 'team' }, reqLang(c), nowIso());
  if (!built) throw notFoundError('share target not found', 'CHAT_SHARE_NOT_FOUND');
  return async (guildId: string) =>
    guildRoom(chatNs(c), guildId).postShare(
      w.writer!,
      '⚽ ' + T(c).practice + ' · ' + score,
      built.share,
    );
}

export function registerGuildChatRoutes(app: Hono<AppEnv>): void {
  // 입장권. 길드원이면 늘 받는다 — 쓰지 못하면(로그인 · 닉네임 · 정지) 읽기 전용 입장권과 reason.
  app.post('/v1/guilds/chat/ticket', requireProfile, async (c) => {
    const db = getDb(c);
    const { profileId } = getSessionOrThrow(c);
    const mine = await myGuild(c, db, profileId);
    const now = Date.now();
    const [w, blocked, reported] = await Promise.all([
      writerOf(c, db, profileId),
      blockedProfileIds(db, profileId).then((ids) => Promise.all(ids.map(chatAuthor))),
      reportedMessageIds(db, profileId, new Date(now - GUILD_CHAT_KEEP_MS).toISOString()),
    ]);
    const chat = guildRoom(chatNs(c), mine.guild.id);
    const ticket = await chat.issueGuildTicket(w.writer, profileId);
    // 입장권을 만드는 사이 추방 · 탈퇴됐으면(evict가 먼저 돌았으면) 방금 만든 입장권도 지운다.
    const still = await membershipOf(db, profileId);
    if (still?.guild.id !== mine.guild.id) {
      await chat.evict(profileId);
      throw new AppError({
        code: 'FORBIDDEN',
        message: T(c).notMember,
        details: { reason: 'GUILD_NOT_MEMBER' },
      });
    }
    return ok(
      c,
      GuildChatTicketResponseSchema,
      {
        ticket,
        guildId: mine.guild.id,
        reason: w.reason,
        author: w.author,
        nickname: w.viewer.nickname,
        admin: w.viewer.admin,
        mutedUntil: w.mutedUntil,
        blocked,
        reported,
      },
      200,
      NO_STORE,
    );
  });

  // 내 팀 · 선수 · 리그 기사를 길드 방에 올린다(라운지 공유와 같은 내용, 1분에 한 번).
  app.post('/v1/guilds/chat/share', requireProfile, async (c) => {
    const input = readBody(c, ChatShareInputSchema);
    const db = getDb(c);
    const { profileId } = getSessionOrThrow(c);
    const mine = await myGuild(c, db, profileId);
    const w = await writerOf(c, db, profileId);
    if (!w.writer) throw cannotWrite(c, w.reason);
    const built = await buildChatShare(db, profileId, input, reqLang(c), nowIso());
    if (!built) throw notFoundError('share target not found', 'CHAT_SHARE_NOT_FOUND');
    const id = await guildRoom(chatNs(c), mine.guild.id).postShare(
      w.writer,
      built.body,
      built.share,
    );
    if (!id) throw new AppError({ code: 'RATE_LIMITED', message: 'share rate' });
    return ok(c, ChatShareResponseSchema, { id }, 201);
  });

  // 공지 고정(길드장 · 부길드장). 빈 문자열이면 내린다.
  app.post('/v1/guilds/chat/notice', requireProfile, async (c) => {
    const { body } = readBody(c, GuildNoticeInputSchema);
    const db = getDb(c);
    const { profileId } = getSessionOrThrow(c);
    const mine = await myGuild(c, db, profileId);
    if (!guildCan.moderate(mine.member.role))
      throw new AppError({
        code: 'FORBIDDEN',
        message: T(c).forbidden,
        details: { reason: 'GUILD_FORBIDDEN' },
      });
    if (body && (hasLink(body) || hasProfanity(body)))
      throw new AppError({
        code: 'VALIDATION_FAILED',
        message: T(c).noticeFilter,
        details: { reason: 'GUILD_NOTICE_FILTER' },
      });
    // 내리기는 정지 · 닉네임과 상관없이 할 수 있다(나쁜 공지를 못 내리는 일이 없게).
    if (!body) {
      await guildRoom(chatNs(c), mine.guild.id).setNotice(null);
      return c.body(null, 204);
    }
    const w = await writerOf(c, db, profileId);
    if (!w.writer) throw cannotWrite(c, w.reason);
    await guildRoom(chatNs(c), mine.guild.id).setNotice({
      body,
      nickname: w.writer.nickname,
      at: Date.now(),
    });
    return c.body(null, 204);
  });

  // 신고(라운지와 같음: 서로 다른 세 명이면 가림). 운영 신고 목록에 room 'guild'로 들어간다.
  app.post('/v1/guilds/chat/messages/:messageId/report', requireProfile, async (c) => {
    const { reason } = readBody(c, CommentReportInputSchema);
    const db = getDb(c);
    const { profileId } = getSessionOrThrow(c);
    const mine = await myGuild(c, db, profileId);
    const { chat, m } = await findGuildMessage(c, mine.guild.id);
    if (m.profileId === profileId || m.admin)
      throw new AppError({ code: 'FORBIDDEN', message: T(c).ownMessage });
    const reports = await reportChat(
      db,
      {
        messageId: m.id,
        profileId,
        reason,
        authorProfileId: m.profileId,
        nickname: m.nickname,
        body: m.body,
        room: 'guild',
        roomRef: mine.guild.id,
      },
      nowIso(),
    );
    if (reports >= CHAT_REPORT_HIDE) await chat.hide(m.id);
    return c.body(null, 204);
  });

  // 차단(댓글 · 라운지 · 길드 채팅 공용 board_blocks).
  app.post('/v1/guilds/chat/messages/:messageId/block', requireProfile, async (c) => {
    const db = getDb(c);
    const { profileId } = getSessionOrThrow(c);
    const mine = await myGuild(c, db, profileId);
    const { m } = await findGuildMessage(c, mine.guild.id);
    if (m.profileId === profileId || m.admin)
      throw new AppError({ code: 'FORBIDDEN', message: T(c).ownMessage });
    const block = await blockAuthor(
      db,
      { profileId, blockedProfileId: m.profileId, nickname: m.nickname },
      nowIso(),
    );
    return ok(c, ChatBlockResponseSchema, { ...block, author: m.author }, 201);
  });

  // 길드장 · 부길드장의 줄 가리기(길드 안에서만, 운영 목록엔 안 올라간다). 남용은 길드원이 신고로 올린다.
  app.post('/v1/guilds/chat/messages/:messageId/hide', requireProfile, async (c) => {
    const db = getDb(c);
    const { profileId } = getSessionOrThrow(c);
    const mine = await myGuild(c, db, profileId);
    if (!guildCan.moderate(mine.member.role))
      throw new AppError({
        code: 'FORBIDDEN',
        message: T(c).forbidden,
        details: { reason: 'GUILD_FORBIDDEN' },
      });
    const { chat, m } = await findGuildMessage(c, mine.guild.id);
    // 나보다 높거나 같은 역할의 줄은 가리지 못한다(추방과 같은 기준). 이미 나간 사람 줄은 가린다.
    const author = m.profileId === profileId ? null : await membershipOf(db, m.profileId);
    const outranked =
      author?.guild.id === mine.guild.id && !guildCan.kick(mine.member.role, author.member.role);
    if (m.admin || outranked)
      throw new AppError({
        code: 'FORBIDDEN',
        message: T(c).forbidden,
        details: { reason: 'GUILD_FORBIDDEN' },
      });
    await chat.hide(m.id);
    return c.body(null, 204);
  });
}
