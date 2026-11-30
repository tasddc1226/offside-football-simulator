import {
  AdminChatReportListSchema,
  AdminChatReportResolveSchema,
  CHAT_KEEP_MS,
  CHAT_REPORT_HIDE,
  CHAT_ROOMS,
  ChatBlockListResponseSchema,
  ChatBlockResponseSchema,
  ChatMessageIdSchema,
  ChatMuteInputSchema,
  ChatOwnerResponseSchema,
  ChatShareInputSchema,
  ChatShareResponseSchema,
  ChatTicketResponseSchema,
  CommentReportInputSchema,
} from '@offside/contracts';
import type { Context, Hono } from 'hono';
import { getViewer, requireAdmin } from '../auth/admin.js';
import { chatAuthor } from '../chat/rules.js';
import { buildChatShare } from '../chat/share.js';
import { chatRoom, chatRoomKey, chatRooms, guildRoom } from '../chat/socket.js';
import { membershipOf } from '../db/repos/guilds.js';
import { blockAuthor, listBlocks } from '../db/repos/boards.js';
import {
  blockedProfileIds,
  getMutedUntil,
  listOpenChatReports,
  muteChat,
  reportChat,
  reportedMessageIds,
  resolveChatReports,
} from '../db/repos/chat.js';
import { latestTeamIdOf } from '../db/repos/ownerTeams.js';
import { ownerTierOfProfile } from '../db/repos/ownerTiers.js';
import { getDb, type AppEnv } from '../env.js';
import { AppError, parseWithAppError } from '../errors.js';
import { getSessionOrThrow, requireProfile } from '../middleware/requireProfile.js';
import { DAY_MS } from '../time.js';
import { NO_STORE, notFoundError, nowIso, ok, readBody, sameSecret } from './shared.js';

// T-11-015 실시간 채팅(라운지, T-11-583부터 언어마다 방 하나 — `?room=`, 없으면 한국어 방). 누구나 읽고, 계정 로그인 + 닉네임이 있으면 쓴다. 메시지는 채팅방
// Durable Object(chat/room.ts)에 있고 여기선 입장권 발급과 신고·차단(앱스토어 UGC 정책)·운영자 가리기·정지를 한다.
// 서로 다른 CHAT_REPORT_HIDE명이 신고하면 운영자를 기다리지 않고 가린다.

function chatNs(c: Context<AppEnv>) {
  if (!c.env.CHAT)
    throw new AppError({ code: 'SERVICE_UNAVAILABLE', message: '채팅을 잠시 쓸 수 없어요.' });
  return c.env.CHAT;
}
/** 요청의 언어 방(`?room=`). 메시지 단위 요청은 그 메시지가 있는 방을 함께 보낸다. */
function room(c: Context<AppEnv>, key = chatRoomKey(c.req.query('room'))) {
  return chatRoom(chatNs(c), key);
}

const enc = new TextEncoder();
/** 작성자 가명: 토큰을 섞은 해시 앞 8자. 같은 사람은 같은 가명이지만 프로필 ID로 되돌릴 수 없다. */
async function pseudonym(secret: string, profileId: string) {
  const h = new Uint8Array(
    await crypto.subtle.digest('SHA-256', enc.encode(`${secret}:${profileId}`)),
  );
  return `u${[...h.slice(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** 가려지지 않은 메시지. 없으면 404. */
async function findMessage(c: Context<AppEnv>) {
  const id = parseWithAppError(ChatMessageIdSchema, c.req.param('messageId'));
  const chat = room(c);
  const m = await chat.message(id);
  if (!m) throw notFoundError('메시지를 찾을 수 없어요.', 'CHAT_MESSAGE_NOT_FOUND');
  return { chat, m };
}

/** 작성자를 days일 정지하고 그 메시지를 가린다. 모든 방(T-11-860 그 사람의 길드 방 포함)의 열린 소켓이 바로 읽기 전용이 된다. */
async function muteAuthor(
  c: Context<AppEnv>,
  chat: ReturnType<typeof room> | null,
  input: { profileId: string; messageId: string; days: number },
) {
  const now = Date.now();
  await muteChat(
    getDb(c),
    input.profileId,
    new Date(now + input.days * DAY_MS).toISOString(),
    new Date(now).toISOString(),
  );
  const guild = await membershipOf(getDb(c), input.profileId);
  await Promise.all([
    ...chatRooms(chatNs(c)).map((r) => r.revoke(input.profileId)),
    ...(guild ? [guildRoom(chatNs(c), guild.guild.id).revoke(input.profileId)] : []),
    ...(chat ? [chat.hide(input.messageId)] : []),
  ]);
}

/** 남의 메시지만 신고·차단한다. 운영자 메시지는 신고·차단하지 않는다. */
async function othersMessage(c: Context<AppEnv>) {
  const found = await findMessage(c);
  const { profileId } = getSessionOrThrow(c);
  if (found.m.profileId === profileId)
    throw new AppError({ code: 'FORBIDDEN', message: '내 메시지는 신고하거나 차단할 수 없어요.' });
  if (found.m.admin)
    throw new AppError({
      code: 'FORBIDDEN',
      message: '운영자 메시지는 신고하거나 차단할 수 없어요.',
    });
  return { ...found, profileId, db: getDb(c) };
}

export function registerChatRoutes(app: Hono<AppEnv>) {
  app.post('/v1/chat/ticket', requireProfile, async (c) => {
    const chat = room(c);
    const { profileId } = getSessionOrThrow(c);
    const db = getDb(c);
    const now = Date.now();
    const [viewer, author, blocked, reported, muted] = await Promise.all([
      getViewer(c),
      chatAuthor(profileId),
      blockedProfileIds(db, profileId).then((ids) => Promise.all(ids.map(chatAuthor))),
      reportedMessageIds(db, profileId, new Date(now - CHAT_KEEP_MS).toISOString()),
      getMutedUntil(db, profileId, new Date(now).toISOString()),
    ]);
    const mutedUntil = viewer.admin ? null : muted;
    const reason = !viewer.google
      ? 'login'
      : !viewer.nickname
        ? 'nickname'
        : mutedUntil
          ? 'muted'
          : null;
    const ticket = reason
      ? null
      : await chat.issueTicket({
          profileId,
          author,
          nickname: viewer.nickname!,
          admin: viewer.admin,
          tier:
            (await ownerTierOfProfile(db, profileId, new Date(now).toISOString()))?.tier ?? null,
          title: viewer.title,
          avatarId: viewer.avatarId ?? null,
        });
    return ok(
      c,
      ChatTicketResponseSchema,
      {
        ticket,
        reason,
        author,
        nickname: viewer.nickname,
        admin: viewer.admin,
        mutedUntil,
        blocked,
        reported,
      },
      200,
      NO_STORE,
    );
  });

  // 내 팀 · 선수를 라운지에 올린다. 내용은 서버가 D1에서 만들고, 소켓이 아니라 여기서 쓰기 권한을 다시 본다.
  app.post('/v1/chat/share', requireProfile, async (c) => {
    const input = readBody(c, ChatShareInputSchema);
    const key = chatRoomKey(c.req.query('room'));
    const chat = room(c, key);
    const { profileId } = getSessionOrThrow(c);
    const db = getDb(c);
    const iso = nowIso();
    const [viewer, author, muted] = await Promise.all([
      getViewer(c),
      chatAuthor(profileId),
      getMutedUntil(db, profileId, iso),
    ]);
    const reason = !viewer.google
      ? 'login'
      : !viewer.nickname
        ? 'nickname'
        : muted && !viewer.admin
          ? 'muted'
          : null;
    if (reason) throw new AppError({ code: 'FORBIDDEN', message: reason, details: { reason } });
    const built = await buildChatShare(db, profileId, input, key, iso);
    if (!built) throw notFoundError('share target not found', 'CHAT_SHARE_NOT_FOUND');
    const id = await chat.postShare(
      {
        profileId,
        author,
        nickname: viewer.nickname!,
        admin: viewer.admin,
        tier: (await ownerTierOfProfile(db, profileId, iso))?.tier ?? null,
        title: viewer.title,
        avatarId: viewer.avatarId ?? null,
      },
      built.body,
      built.share,
    );
    if (!id) throw new AppError({ code: 'RATE_LIMITED', message: 'share rate' });
    return ok(c, ChatShareResponseSchema, { id }, 201);
  });

  // T-11-167 차단 목록은 사람마다 달라 엣지 캐시하지 않는다. 화면에서 목록을 열 때만 부른다.
  app.get('/v1/chat/blocks', requireProfile, async (c) => {
    const { profileId } = getSessionOrThrow(c);
    const rows = await listBlocks(getDb(c), profileId).limit(200);
    const blocks = await Promise.all(
      rows.map(async ({ blockedProfileId, ...b }) => ({
        ...b,
        author: await chatAuthor(blockedProfileId),
      })),
    );
    return ok(c, ChatBlockListResponseSchema, { blocks }, 200, NO_STORE);
  });

  // T-11-344 사용자 창의 '프로필 보기'를 누를 때만 부른다. 구단주 프로필은 공개라 로그인 없이 열고, 세션은 보지 않는다.
  app.get('/v1/chat/messages/:messageId/owner', async (c) => {
    const { m } = await findMessage(c);
    const teamId = await latestTeamIdOf(getDb(c), m.profileId);
    return ok(c, ChatOwnerResponseSchema, { teamId });
  });

  app.post('/v1/chat/messages/:messageId/report', requireProfile, async (c) => {
    const { reason } = readBody(c, CommentReportInputSchema);
    const { chat, m, profileId, db } = await othersMessage(c);
    const reports = await reportChat(
      db,
      {
        messageId: m.id,
        profileId,
        reason,
        authorProfileId: m.profileId,
        nickname: m.nickname,
        body: m.body,
        room: chatRoomKey(c.req.query('room')),
      },
      nowIso(),
    );
    if (reports >= CHAT_REPORT_HIDE) await chat.hide(m.id);
    return c.body(null, 204);
  });

  app.post('/v1/chat/messages/:messageId/block', requireProfile, async (c) => {
    const { m, profileId, db } = await othersMessage(c);
    const block = await blockAuthor(
      db,
      { profileId, blockedProfileId: m.profileId, nickname: m.nickname },
      nowIso(),
    );
    return ok(c, ChatBlockResponseSchema, { ...block, author: m.author }, 201);
  });

  // T-11-277 슬랙 에이전트(apps/agents)가 라운지 반응을 읽는 내부 주소. 세션 · D1을 건드리지 않고 비밀 토큰만 본다.
  // 토큰이 없거나 틀리면 주소가 없는 것처럼 404를 준다. 닉네임 · 프로필 ID는 넘기지 않는다.
  app.get('/v1/internal/agents/chat', async (c) => {
    const secret = c.env.AGENTS_READ_TOKEN;
    if (!secret || !sameSecret(c.req.header('authorization') ?? '', `Bearer ${secret}`))
      return c.body(null, 404);
    const now = Date.now();
    const since = Math.max(Number(c.req.query('since')) || now - 3600_000, now - CHAT_KEEP_MS);
    const limit = Math.min(200, Math.max(1, Number(c.req.query('limit')) || 100));
    // T-11-583 언어 방을 모두 읽어 시각 순으로 합친다(방마다 limit줄씩 받아 합친 뒤 최근 limit줄).
    const keys = CHAT_ROOMS;
    const perRoom = await Promise.all(keys.map((k) => room(c, k).recent(since, limit)));
    const rows = perRoom
      .flatMap((rs, i) => rs.map((r) => ({ ...r, room: keys[i]! })))
      .sort((a, b) => a.at - b.at)
      .slice(-limit);
    const items = await Promise.all(
      rows.map(async (r) => ({
        id: r.id,
        at: r.at,
        author: await pseudonym(secret, r.profileId),
        body: r.body,
        room: r.room,
      })),
    );
    return c.json({ items }, 200, { 'Cache-Control': NO_STORE });
  });

  app.post('/v1/admin/chat/messages/:messageId/hide', async (c) => {
    await requireAdmin(c);
    const { chat, m } = await findMessage(c);
    await chat.hide(m.id);
    return c.body(null, 204);
  });

  app.post('/v1/admin/chat/messages/:messageId/mute', async (c) => {
    await requireAdmin(c);
    const { days } = readBody(c, ChatMuteInputSchema);
    const { chat, m } = await findMessage(c);
    if (m.admin) throw new AppError({ code: 'FORBIDDEN', message: '운영자는 정지할 수 없어요.' });
    await muteAuthor(c, chat, { profileId: m.profileId, messageId: m.id, days });
    return c.body(null, 204);
  });

  app.get('/v1/admin/chat/reports', async (c) => {
    await requireAdmin(c);
    const items = await listOpenChatReports(getDb(c));
    return ok(c, AdminChatReportListSchema, { items }, 200, NO_STORE);
  });

  /** 신고를 닫는다. 메시지가 이미 방에서 지워졌어도(7일) 사본의 작성자로 정지할 수 있다. */
  app.post('/v1/admin/chat/reports/resolve', async (c) => {
    await requireAdmin(c);
    const input = readBody(c, AdminChatReportResolveSchema);
    chatNs(c);
    const found = await resolveChatReports(getDb(c), input.messageId, nowIso());
    if (!found) throw notFoundError('열린 신고가 없어요.', 'CHAT_REPORT_NOT_FOUND');
    // T-11-860 길드 방 신고는 room_ref(길드 id)의 방에서 가린다. 방을 모르면 가리기는 못 해도 정지는 그대로 한다.
    const chat =
      found.room === 'guild'
        ? found.roomRef
          ? guildRoom(chatNs(c), found.roomRef)
          : null
        : room(c, found.room);
    if (input.action === 'hide' && chat) await chat.hide(input.messageId);
    if (input.action === 'mute')
      await muteAuthor(c, chat, {
        profileId: found.author,
        messageId: input.messageId,
        days: input.days,
      });
    return c.body(null, 204);
  });
}
