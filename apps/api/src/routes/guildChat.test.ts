import {
  GuildChatTicketResponseSchema,
  GuildIdResponseSchema,
  successEnvelope,
  type AdminChatReport,
} from '@offside/contracts';
import { CHAT_KEEP_MS, guildRoomName, type ChatServerEvent } from '@offside/contracts/chat';
import { teamSeasonAt } from '@offside/contracts/service-seasons';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { balanceVersions, careers, ownerTeams } from '../db/schema.js';
import { fakeRoom, type FakeSocket } from '../test/chatRoom.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import {
  ADMIN_EMAIL,
  callJson,
  deleteProfile,
  issueAdminCookie,
  issueGoogleCookie,
} from '../test/http.js';
import { chatMutes } from '../db/schema.js';

const Ticket = successEnvelope(GuildChatTicketResponseSchema);
const Created = successEnvelope(GuildIdResponseSchema);
const EMBLEM = { shape: 's', pattern: 'plain', text: 'FC', bg: '#1c4a35', fg: '#f0b437' };
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('길드 채팅 (T-11-860b)', () => {
  let ctx: TestD1;
  let chat: ReturnType<typeof fakeRoom>;
  let env: TestD1['env'];
  beforeEach(async () => {
    ctx = await createTestD1();
    chat = fakeRoom();
    env = { ...ctx.env, CHAT: chat.ns, ADMIN_EMAILS: ADMIN_EMAIL };
    await ctx.db.insert(balanceVersions).values({
      version: 1,
      status: 'active',
      note: '',
      valuesJson: JSON.stringify({ guildOpen: 1 }),
      createdBy: 'test',
      createdAt: '2026-09-29T00:00:00.000Z',
      updatedAt: '2026-09-29T00:00:00.000Z',
      activatedAt: '2026-09-29T00:00:00.000Z',
    });
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await ctx.dispose();
  });

  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(env, method, path, opts);
  const reason = async (res: Response) =>
    ((await res.json()) as { error: { details?: { reason?: string } } }).error.details?.reason;

  let seq = 0;
  async function leader(nickname: string) {
    const who = await issueGoogleCookie(ctx, { nickname });
    const at = '2026-10-10T00:00:00.000Z';
    await ctx.db.insert(ownerTeams).values({
      id: `tm_${++seq}`,
      profileId: who.profileId,
      season: teamSeasonAt(new Date().toISOString()) ?? 0,
      name: `${nickname} FC`,
      manager: '감독',
      formation: '4-3-3',
      slotsJson: '[]',
      filled: 0,
      ovr: 70,
      createdAt: at,
      updatedAt: at,
    });
    for (let i = 0; i < 3; i++)
      await ctx.db.insert(careers).values({
        id: crypto.randomUUID(),
        profileId: who.profileId,
        pos: 'FW',
        dpos: 'ST',
        foot: '오른발',
        type: 'maker' as never,
        trait: 'late',
        startYear: 2026,
        status: 'retired',
        appVersion: '1.0.0',
        createdAt: at,
        updatedAt: at,
        retiredAt: at,
        retireAge: 34,
        peak: 80,
        legendScore: 100,
        apps: 100,
        nation: 'KR',
        mainLeague: null,
        serviceSeason: 1,
        value: 1_000_000,
      });
    const res = await call('POST', '/v1/guilds', {
      cookie: who.cookie,
      body: { name: '새벽축구회', emblem: EMBLEM, lang: 'ko' },
    });
    expect(res.status).toBe(201);
    return { ...who, guildId: Created.parse(await res.json()).data.id };
  }
  async function member(guildId: string, nickname: string) {
    const who = await issueGoogleCookie(ctx, { nickname });
    expect((await call('POST', `/v1/guilds/${guildId}/join`, { cookie: who.cookie })).status).toBe(
      200,
    );
    return who;
  }
  const ticketOf = async (cookie: string) => {
    const res = await call('POST', '/v1/guilds/chat/ticket', { cookie });
    expect(res.status).toBe(200);
    return Ticket.parse(await res.json()).data;
  };
  /** 길드 방에 입장권으로 붙는다(socket 경로처럼 ?guild=를 붙인다). */
  async function join(guildId: string, ticket?: string) {
    const r = chat.named(guildRoomName(guildId));
    const before = r.sockets.length;
    const res = await r.room.fetch(
      new Request(`http://api.test/v1/chat/ws?guild=${guildId}${ticket ? `&t=${ticket}` : ''}`),
    );
    return { res, ws: r.sockets.length > before ? r.sockets.at(-1)! : null, room: r.room };
  }
  const say = (
    ws: FakeSocket,
    room: { webSocketMessage: (...a: never[]) => unknown },
    body: string,
  ) =>
    (room.webSocketMessage as (ws: WebSocket, m: string) => void)(
      ws as unknown as WebSocket,
      JSON.stringify({ t: 'send', body }),
    );
  const last = (ws: FakeSocket) => ws.sent.at(-1) as ChatServerEvent;

  it('길드원만 입장권을 받고, 입장권 없이는 읽기도 막는다', async () => {
    const a = await leader('가');
    const outsider = await issueGoogleCookie(ctx, { nickname: '남' });
    const denied = await call('POST', '/v1/guilds/chat/ticket', { cookie: outsider.cookie });
    expect(denied.status).toBe(403);
    expect(await reason(denied)).toBe('GUILD_NOT_MEMBER');

    expect((await join(a.guildId)).res.status).toBe(403);
    const t = await ticketOf(a.cookie);
    expect(t).toMatchObject({ guildId: a.guildId, reason: null, nickname: '가' });
    const { ws } = await join(a.guildId, t.ticket);
    expect(ws!.sent[0]).toMatchObject({ t: 'hello', write: true });
  });

  it('가입 · 추방은 알림 줄로 남고, 추방된 사람의 소켓은 닫힌다', async () => {
    const a = await leader('가');
    const { ws: leaderWs } = await join(a.guildId, (await ticketOf(a.cookie)).ticket);
    const b = await member(a.guildId, '나');
    await tick();
    expect(last(leaderWs!)).toMatchObject({
      t: 'msg',
      m: { system: { kind: 'join', name: '나' }, body: '' },
    });

    const { ws: bWs } = await join(a.guildId, (await ticketOf(b.cookie)).ticket);
    const key = (
      (await (await call('GET', `/v1/guilds/${a.guildId}`)).json()) as {
        data: { members: { key: string; name: string }[] };
      }
    ).data.members.find((m) => m.name === '나')!.key;
    const kicked = await call('POST', `/v1/guilds/${a.guildId}/members/${key}/kick`, {
      cookie: a.cookie,
    });
    expect(kicked.status).toBe(204);
    await tick();
    expect(bWs!.close).toHaveBeenCalledWith(4003, 'left');
    expect(last(leaderWs!)).toMatchObject({
      t: 'msg',
      m: { system: { kind: 'leave', name: '나' } },
    });
    expect((await call('POST', '/v1/guilds/chat/ticket', { cookie: b.cookie })).status).toBe(403);
  });

  it('신고 세 건이면 가리고, 운영 신고 목록에 room guild로 올라가 그 방에서 처리한다', async () => {
    const a = await leader('가');
    const b = await member(a.guildId, '나');
    const { ws, room } = await join(a.guildId, (await ticketOf(b.cookie)).ticket);
    say(ws!, room, '안녕하세요');
    const id = (last(ws!) as { m: { id: string } }).m.id;

    expect(
      (
        await call('POST', `/v1/guilds/chat/messages/${id}/report`, {
          cookie: b.cookie,
          body: { reason: 'spam' },
        })
      ).status,
    ).toBe(403);
    const r = await call('POST', `/v1/guilds/chat/messages/${id}/report`, {
      cookie: a.cookie,
      body: { reason: 'spam' },
    });
    expect(r.status).toBe(204);

    const admin = await issueAdminCookie(ctx);
    const list = await call('GET', '/v1/admin/chat/reports', { cookie: admin.cookie });
    const { items } = ((await list.json()) as { data: { items: AdminChatReport[] } }).data;
    expect(items).toEqual([
      expect.objectContaining({ messageId: id, room: 'guild', roomRef: a.guildId }),
    ]);
    const resolved = await call('POST', '/v1/admin/chat/reports/resolve', {
      cookie: admin.cookie,
      body: { messageId: id, action: 'mute', days: 7 },
    });
    expect(resolved.status).toBe(204);
    expect(room.message(id)).toBeNull();
    expect(ws!.sent).toContainEqual({ t: 'err', code: 'muted' });
    expect((await ticketOf(b.cookie)).reason).toBe('muted');
  });

  it('공지 고정 · 줄 가리기는 길드장 · 부길드장만, 공지는 새로 들어온 사람의 hello에 실린다', async () => {
    const a = await leader('가');
    const b = await member(a.guildId, '나');
    const { ws, room } = await join(a.guildId, (await ticketOf(b.cookie)).ticket);
    say(ws!, room, '첫 줄');
    const id = (last(ws!) as { m: { id: string } }).m.id;

    const notice = (cookie: string, body: string) =>
      call('POST', '/v1/guilds/chat/notice', { cookie, body: { body } });
    expect(await reason(await notice(b.cookie, '공지'))).toBe('GUILD_FORBIDDEN');
    expect(await reason(await notice(a.cookie, 'https://spam.example'))).toBe(
      'GUILD_NOTICE_FILTER',
    );
    expect((await notice(a.cookie, '토요일 저녁 9시 모여요')).status).toBe(204);
    expect(last(ws!)).toMatchObject({ t: 'notice', notice: { body: '토요일 저녁 9시 모여요' } });
    const fresh = await join(a.guildId, (await ticketOf(a.cookie)).ticket);
    expect(fresh.ws!.sent[0]).toMatchObject({
      t: 'hello',
      notice: { body: '토요일 저녁 9시 모여요', nickname: '가' },
    });

    expect(
      (await call('POST', `/v1/guilds/chat/messages/${id}/hide`, { cookie: b.cookie })).status,
    ).toBe(403);
    expect(
      (await call('POST', `/v1/guilds/chat/messages/${id}/hide`, { cookie: a.cookie })).status,
    ).toBe(204);
    expect(room.message(id)).toBeNull();
  });

  it('부길드장은 길드장 줄을 가리지 못하고, 정지돼도 공지는 내릴 수 있다', async () => {
    const a = await leader('가');
    const b = await member(a.guildId, '나');
    const key = (
      (await (await call('GET', `/v1/guilds/${a.guildId}`)).json()) as {
        data: { members: { key: string; name: string }[] };
      }
    ).data.members.find((m) => m.name === '나')!.key;
    await call('POST', `/v1/guilds/${a.guildId}/members/${key}/role`, {
      cookie: a.cookie,
      body: { role: 'officer' },
    });
    const { ws, room } = await join(a.guildId, (await ticketOf(a.cookie)).ticket);
    say(ws!, room, '길드장 줄');
    const id = (last(ws!) as { m: { id: string } }).m.id;
    expect(
      await reason(await call('POST', `/v1/guilds/chat/messages/${id}/hide`, { cookie: b.cookie })),
    ).toBe('GUILD_FORBIDDEN');
    expect(room.message(id)).not.toBeNull();

    expect(
      (await call('POST', '/v1/guilds/chat/notice', { cookie: b.cookie, body: { body: '공지' } }))
        .status,
    ).toBe(204);
    await ctx.db.insert(chatMutes).values({
      profileId: b.profileId,
      until: '2099-01-01T00:00:00.000Z',
      createdAt: '2026-09-29T00:00:00.000Z',
    });
    const muted = await call('POST', '/v1/guilds/chat/notice', {
      cookie: b.cookie,
      body: { body: '또 공지' },
    });
    expect(await reason(muted)).toBe('muted');
    expect(
      (await call('POST', '/v1/guilds/chat/notice', { cookie: b.cookie, body: { body: '' } }))
        .status,
    ).toBe(204);
    expect(last(ws!)).toMatchObject({ t: 'notice', notice: null });
  });

  it('알림 줄에는 답장이 붙지 않고, 계정을 지우면 그 사람 소켓이 닫힌다', async () => {
    const a = await leader('가');
    const { ws: leaderWs, room } = await join(a.guildId, (await ticketOf(a.cookie)).ticket);
    const b = await member(a.guildId, '나');
    await tick();
    const sysId = (last(leaderWs!) as { m: { id: string } }).m.id;
    (room.webSocketMessage as (ws: WebSocket, m: string) => void)(
      leaderWs as unknown as WebSocket,
      JSON.stringify({ t: 'send', body: '환영해요', replyTo: sysId }),
    );
    const reply = last(leaderWs!) as { m: { body: string; replyTo?: string } };
    expect(reply.m.body).toBe('환영해요');
    expect(reply.m.replyTo).toBeUndefined();

    const { ws: bWs } = await join(a.guildId, (await ticketOf(b.cookie)).ticket);
    expect((await deleteProfile(env, b.cookie, 'idem-guild-chat-del')).status).toBe(204);
    await tick();
    expect(bWs!.close).toHaveBeenCalledWith(4003, 'left');
  });

  it('길드 방은 라운지보다 길게(14일) 들고 있다', async () => {
    const a = await leader('가');
    const { ws, room } = await join(a.guildId, (await ticketOf(a.cookie)).ticket);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      say(ws!, room, '옛 줄');
      const id = (last(ws!) as { m: { id: string } }).m.id;
      vi.setSystemTime(Date.now() + CHAT_KEEP_MS + 60_000);
      say(ws!, room, '새 줄');
      expect(room.message(id)).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('T-11-944 안 읽음 수: 받은 신청 수 조회에 얹고, 소켓을 열면 0 · 닫은 뒤 온 남의 줄만 센다', async () => {
    const a = await leader('가');
    const b = await member(a.guildId, '나');
    const outsider = await issueGoogleCookie(ctx, { nickname: '남' });
    const pending = async (cookie: string) =>
      (
        (await (await call('GET', '/v1/friends/pending', { cookie })).json()) as {
          data: { received: number; guildChat?: number };
        }
      ).data;
    // 길드원이 아니면 싣지 않는다(방도 깨우지 않는다).
    expect(await pending(outsider.cookie)).toEqual({ received: 0 });
    const { ws: aWs, room } = await join(a.guildId, (await ticketOf(a.cookie)).ticket);
    const sockets = chat.named(guildRoomName(a.guildId)).sockets;
    vi.useFakeTimers({ toFake: ['Date'] });
    // 도배 방지 간격을 넘겨 한 줄씩 쓴다.
    const later = (body: string) => {
      vi.setSystemTime(Date.now() + 10_000);
      say(aWs!, room, body);
    };
    try {
      later('첫 줄');
      later('둘째 줄');
      // 가입 알림 줄은 세지 않고, 한 번도 열지 않은 길드원은 들고 있는 줄을 모두 센다.
      expect(await pending(b.cookie)).toEqual({ received: 0, guildChat: 2 });
      // 내가 쓴 줄은 세지 않는다(소켓을 연 동안은 0).
      expect((await pending(a.cookie)).guildChat).toBe(0);
      const { ws: bWs } = await join(a.guildId, (await ticketOf(b.cookie)).ticket);
      later('보는 중');
      expect((await pending(b.cookie)).guildChat).toBe(0);
      vi.setSystemTime(Date.now() + 1_000);
      room.webSocketClose(bWs as unknown as WebSocket, 1000);
      sockets.splice(sockets.indexOf(bWs!), 1);
      expect((await pending(b.cookie)).guildChat).toBe(0);
      later('나간 뒤');
      expect((await pending(b.cookie)).guildChat).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('T-11-950 ?welcome=1이면 길드원이 아닌 구단주에게만 첫 구단주 팀 시각을 싣는다(팀 없으면 null)', async () => {
    const a = await leader('가');
    const loner = await issueGoogleCookie(ctx, { nickname: '혼자' });
    const noTeam = await issueGoogleCookie(ctx, { nickname: '팀없음' });
    const first = '2026-12-10T03:00:00.000Z';
    for (const [season, at] of [
      [1, '2026-12-12T00:00:00.000Z'],
      [0, first],
    ] as const)
      await ctx.db.insert(ownerTeams).values({
        id: `tm_w${season}`,
        profileId: loner.profileId,
        season,
        name: '혼자 FC',
        manager: '감독',
        formation: '4-3-3',
        slotsJson: '[]',
        filled: 0,
        ovr: 70,
        createdAt: at,
        updatedAt: at,
      });
    const pending = async (cookie: string, q = '?welcome=1') =>
      (
        (await (await call('GET', `/v1/friends/pending${q}`, { cookie })).json()) as {
          data: Record<string, unknown>;
        }
      ).data;
    expect(await pending(loner.cookie)).toEqual({ received: 0, firstTeamAt: first });
    expect(await pending(noTeam.cookie)).toEqual({ received: 0, firstTeamAt: null });
    // 길드원이거나 묻지 않으면 싣지 않는다(옛 응답 그대로).
    expect(await pending(a.cookie)).not.toHaveProperty('firstTeamAt');
    expect(await pending(loner.cookie, '')).toEqual({ received: 0 });
  });
});
