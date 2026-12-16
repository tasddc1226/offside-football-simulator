import {
  GuildIdResponseSchema,
  GuildPageResponseSchema,
  GuildTidyResponseSchema,
  successEnvelope,
} from '@offside/contracts';
import { GUILD_MAX_MEMBERS, guildWeekOf, guildWeekShift } from '@offside/contracts/guild';
import { teamSeasonAt } from '@offside/contracts/service-seasons';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  balanceVersions,
  careers,
  guildBans,
  guildMembers,
  guildTidied,
  guildWeekMembers,
  guilds,
  notifications,
  ownerTeams,
  profiles,
  pushDeliveries,
} from '../db/schema.js';
import { tidyMembers } from '../db/repos/guilds.js';
import { flushEdge, installFakeEdgeCache } from '../test/edgeCache.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { callJson, issueGoogleCookie } from '../test/http.js';

const Page = successEnvelope(GuildPageResponseSchema);
const Created = successEnvelope(GuildIdResponseSchema);
const Tidy = successEnvelope(GuildTidyResponseSchema);
const NOW = '2026-12-28T03:00:00.000Z';
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.parse(NOW) - days * DAY).toISOString();
const EMBLEM = { shape: 's', pattern: 'plain', text: 'FC', bg: '#1c4a35', fg: '#f0b437' };

// T-11-927 오래 접속하지 않은 길드원 자리 정리.
describe('길드 자리 정리 (T-11-927)', () => {
  let ctx: TestD1;
  let evicted: string[][];
  let env: TestD1['env'];
  beforeEach(async () => {
    ctx = await createTestD1();
    evicted = [];
    const chat = {
      idFromName: (n: string) => n,
      get: () => ({
        evictMany: async (ids: string[]) => {
          evicted.push(ids);
          return ids.length;
        },
      }),
    };
    env = { ...ctx.env, CHAT: chat as never };
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
  });
  afterEach(async () => {
    vi.useRealTimers();
    await ctx.dispose();
  });

  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(env, method, path, opts);
  const open = (tidy: number) =>
    ctx.db.insert(balanceVersions).values({
      version: 1,
      status: 'active',
      note: '',
      valuesJson: JSON.stringify({ guildOpen: 1, guildTidyOpen: tidy }),
      createdBy: 'test',
      createdAt: '2026-09-29T00:00:00.000Z',
      updatedAt: '2026-09-29T00:00:00.000Z',
      activatedAt: '2026-09-29T00:00:00.000Z',
    });
  let seq = 0;
  async function owner(nickname: string, creator = false) {
    const who = await issueGoogleCookie(ctx, { nickname });
    if (creator) {
      const at = '2026-10-10T00:00:00.000Z';
      await ctx.db.insert(ownerTeams).values({
        id: `tm_${++seq}`,
        profileId: who.profileId,
        season: teamSeasonAt(NOW) ?? 0,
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
    }
    return who;
  }
  async function createOk(cookie: string, body: Record<string, unknown> = {}) {
    const res = await call('POST', '/v1/guilds', {
      cookie,
      body: { name: '새벽축구회', emblem: EMBLEM, lang: 'ko', ...body },
    });
    expect(res.status).toBe(201);
    return Created.parse(await res.json()).data.id;
  }
  const page = async (id: string) =>
    Page.parse(await (await call('GET', `/v1/guilds/${id}`)).json()).data;
  const keyOf = async (id: string, name: string) =>
    (await page(id)).members.find((m) => m.name === name)!.key;
  const reason = async (res: Response) =>
    ((await res.json()) as { error: { details?: { reason?: string } } }).error.details?.reason;
  const tidy = (cookie: string, id: string, keys: string[]) =>
    call('POST', `/v1/guilds/${id}/members/tidy`, { cookie, body: { keys } });
  const tidyOk = async (cookie: string, id: string, keys: string[]) => {
    const res = await tidy(cookie, id, keys);
    expect(res.status).toBe(200);
    return Tidy.parse(await res.json()).data.removed;
  };
  /** 길드 화면 기록 · 프로필 접속 기록을 정한다(며칠 전). */
  async function seen(profileId: string, guildDays: number, profileDays: number) {
    await ctx.db
      .update(guildMembers)
      .set({ seenAt: ago(guildDays) })
      .where(eq(guildMembers.profileId, profileId));
    await ctx.db
      .update(profiles)
      .set({ lastSeenAt: ago(profileDays) })
      .where(eq(profiles.id, profileId));
  }
  const setRole = async (profileId: string, role: 'officer' | 'member') =>
    ctx.db.update(guildMembers).set({ role }).where(eq(guildMembers.profileId, profileId));
  async function guildWith(names: string[], body: Record<string, unknown> = {}) {
    const leader = await owner('장', true);
    const id = await createOk(leader.cookie, body);
    const out: Record<string, Awaited<ReturnType<typeof owner>>> = {};
    for (const n of names) {
      const m = await owner(n);
      expect((await call('POST', `/v1/guilds/${id}/join`, { cookie: m.cookie })).status).toBe(200);
      out[n] = m;
    }
    return { id, leader, m: out };
  }
  const memberIds = async (id: string) =>
    (await ctx.db.select().from(guildMembers).where(eq(guildMembers.guildId, id)))
      .map((r) => r.profileId)
      .sort();

  it('꺼져 있으면 404 GUILD_CLOSED이고 idle을 싣지 않는다, 켜면 미접속자에게만 idle', async () => {
    await open(0);
    const { id, leader, m } = await guildWith(['갑', '을']);
    await seen(m['갑']!.profileId, 15, 15);
    const res = await tidy(leader.cookie, id, [await keyOf(id, '갑')]);
    expect(res.status).toBe(404);
    expect(await reason(res)).toBe('GUILD_CLOSED');
    expect((await page(id)).members.every((x) => !('idle' in x))).toBe(true);
    await ctx.db
      .update(balanceVersions)
      .set({ valuesJson: JSON.stringify({ guildOpen: 1, guildTidyOpen: 1 }) });
    const flags = Object.fromEntries((await page(id)).members.map((x) => [x.name, x.idle]));
    expect(flags).toEqual({ 장: false, 갑: true, 을: false });
  });

  it('길드장: 미접속 부길드장 · 길드원만 나가고 재가입 제한은 없다, 알림함 1건 · 푸시 없음', async () => {
    await open(1);
    const { id, leader, m } = await guildWith(['부', '원', '활', '기']);
    await setRole(m['부']!.profileId, 'officer');
    await seen(m['부']!.profileId, 20, 20);
    await seen(m['원']!.profileId, 15, 16);
    await seen(m['기']!.profileId, 20, 20);
    // 기: 지난주 미션에 기여했다.
    await ctx.db.insert(guildWeekMembers).values({
      week: guildWeekShift(guildWeekOf(NOW), -1),
      profileId: m['기']!.profileId,
      guildId: id,
      contribution: 3,
    });
    // 길드장 자신 · 활동 중인 길드원 · 기여자를 섞어 보내도 미접속자만 나간다.
    await seen(leader.profileId, 30, 30);
    const keys = await Promise.all(['장', '부', '원', '활', '기'].map((n) => keyOf(id, n)));
    expect(await tidyOk(leader.cookie, id, keys)).toBe(2);
    expect(await memberIds(id)).toEqual(
      [leader.profileId, m['활']!.profileId, m['기']!.profileId].sort(),
    );
    const [g] = await ctx.db.select().from(guilds).where(eq(guilds.id, id));
    expect(g!.memberCount).toBe(3);
    expect(await ctx.db.select().from(guildBans)).toEqual([]);
    expect((await ctx.db.select().from(guildTidied)).map((r) => r.profileId).sort()).toEqual(
      [m['부']!.profileId, m['원']!.profileId].sort(),
    );
    // 응답 뒤 작업(소켓 닫기 · 알림함)은 기다려서 본다.
    await vi.waitFor(async () => {
      expect(await ctx.db.select().from(notifications)).toHaveLength(2);
    });
    expect(evicted).toEqual([expect.arrayContaining([m['부']!.profileId, m['원']!.profileId])]);
    expect(evicted[0]).toHaveLength(2);
    const notes = await ctx.db.select().from(notifications);
    expect(notes.map((n) => [n.kind, n.topic, n.sourceKey])).toEqual([
      ['team', 'friend', `guild-tidy:${id}:2026-12-28`],
      ['team', 'friend', `guild-tidy:${id}:2026-12-28`],
    ]);
    expect(await ctx.db.select().from(pushDeliveries)).toEqual([]);
    // 바로 다시 들어오면 가입일이 그대로다(정리 기록은 지워진다).
    vi.setSystemTime(new Date(Date.parse(NOW) + 3_600_000));
    const before = '2026-12-28T03:00:00.000Z';
    expect((await call('POST', `/v1/guilds/${id}/join`, { cookie: m['원']!.cookie })).status).toBe(
      200,
    );
    const [back] = await ctx.db
      .select()
      .from(guildMembers)
      .where(eq(guildMembers.profileId, m['원']!.profileId));
    expect(back!.joinedAt).toBe(before);
    expect(back!.seenAt).toBe('2026-12-28T04:00:00.000Z');
    expect(
      await ctx.db.select().from(guildTidied).where(eq(guildTidied.profileId, m['원']!.profileId)),
    ).toEqual([]);
    // 같은 날 다시 정리돼도 알림은 한 건이다.
    await seen(m['원']!.profileId, 15, 15);
    expect(await tidyOk(leader.cookie, id, [await keyOf(id, '원')])).toBe(1);
    await vi.waitFor(() => expect(evicted).toHaveLength(2));
    await vi.waitFor(async () => {
      const rows = await ctx.db
        .select()
        .from(notifications)
        .where(eq(notifications.profileId, m['원']!.profileId));
      expect(rows).toHaveLength(1);
    });
  });

  it('부길드장: 길드원만 내보내고 미접속 부길드장은 남는다, 길드원 역할은 403', async () => {
    await open(1);
    const { id, m } = await guildWith(['부', '부2', '원', '보']);
    await setRole(m['부']!.profileId, 'officer');
    await setRole(m['부2']!.profileId, 'officer');
    await seen(m['부2']!.profileId, 20, 20);
    await seen(m['원']!.profileId, 20, 20);
    const keys = [await keyOf(id, '부2'), await keyOf(id, '원')];
    const res = await tidy(m['보']!.cookie, id, keys);
    expect(res.status).toBe(403);
    expect(await reason(res)).toBe('GUILD_FORBIDDEN');
    expect(await tidyOk(m['부']!.cookie, id, keys)).toBe(1);
    const left = await memberIds(id);
    expect(left).toContain(m['부2']!.profileId);
    expect(left).not.toContain(m['원']!.profileId);
  });

  it('길드 화면이나 앱 둘 중 하나라도 최근에 열었으면 남는다, 모두 빠지면 removed 0', async () => {
    await open(1);
    const { id, leader, m } = await guildWith(['앱', '화']);
    await seen(m['앱']!.profileId, 15, 1);
    await seen(m['화']!.profileId, 1, 15);
    const flags = Object.fromEntries((await page(id)).members.map((x) => [x.name, x.idle]));
    expect(flags).toEqual({ 장: false, 앱: false, 화: false });
    expect(await tidyOk(leader.cookie, id, [await keyOf(id, '앱'), await keyOf(id, '화')])).toBe(0);
    expect(await memberIds(id)).toHaveLength(3);
    // 지지난주 기여자도 남는다(앱 판정을 통과해도 SQL 가드가 막는다).
    await seen(m['앱']!.profileId, 15, 15);
    await ctx.db.insert(guildWeekMembers).values({
      week: guildWeekShift(guildWeekOf(NOW), -2),
      profileId: m['앱']!.profileId,
      guildId: id,
      contribution: 1,
    });
    expect(await tidyOk(leader.cookie, id, [await keyOf(id, '앱')])).toBe(0);
    expect(await memberIds(id)).toHaveLength(3);
  });

  it('31일 뒤 · 다른 길드 · 길드 만들기는 새 가입일이고, 자리가 없어 못 들어가면 기록이 남는다', async () => {
    await open(1);
    const { id, leader, m } = await guildWith(['늦', '옮', '찬', '만']);
    for (const n of ['늦', '옮', '찬', '만']) await seen(m[n]!.profileId, 20, 20);
    const keys = await Promise.all(['늦', '옮', '찬', '만'].map((n) => keyOf(id, n)));
    expect(await tidyOk(leader.cookie, id, keys)).toBe(4);
    const tidied = async (pid: string) =>
      ctx.db.select().from(guildTidied).where(eq(guildTidied.profileId, pid));
    const joinedAt = async (pid: string) =>
      (await ctx.db.select().from(guildMembers).where(eq(guildMembers.profileId, pid)))[0]
        ?.joinedAt;
    // 다른 길드에 가입하면 새 가입일, 정리 기록은 지운다.
    const other = await owner('남', true);
    const otherId = await createOk(other.cookie, { name: '다른길드' });
    vi.setSystemTime(new Date(Date.parse(NOW) + DAY));
    await call('POST', `/v1/guilds/${otherId}/join`, { cookie: m['옮']!.cookie });
    expect(await joinedAt(m['옮']!.profileId)).toBe(new Date(Date.parse(NOW) + DAY).toISOString());
    expect(await tidied(m['옮']!.profileId)).toEqual([]);
    // 길드를 새로 만들어도 기록을 지운다.
    await ctx.db.insert(ownerTeams).values({
      id: 'tm_make',
      profileId: m['만']!.profileId,
      season: teamSeasonAt(NOW) ?? 0,
      name: '만 FC',
      manager: '감독',
      formation: '4-3-3',
      slotsJson: '[]',
      filled: 0,
      ovr: 70,
      createdAt: NOW,
      updatedAt: NOW,
    });
    for (let i = 0; i < 3; i++)
      await ctx.db.insert(careers).values({
        id: crypto.randomUUID(),
        profileId: m['만']!.profileId,
        pos: 'FW',
        dpos: 'ST',
        foot: '오른발',
        type: 'maker' as never,
        trait: 'late',
        startYear: 2026,
        status: 'retired',
        appVersion: '1.0.0',
        createdAt: NOW,
        updatedAt: NOW,
        retiredAt: NOW,
        retireAge: 34,
        peak: 80,
        legendScore: 100,
        apps: 100,
        nation: 'KR',
        mainLeague: null,
        serviceSeason: 1,
        value: 1_000_000,
      });
    await createOk(m['만']!.cookie, { name: '만든길드' });
    expect(await tidied(m['만']!.profileId)).toEqual([]);
    // 자리가 찼으면 못 들어가고 기록은 남는다.
    await ctx.db.update(guilds).set({ memberCount: GUILD_MAX_MEMBERS }).where(eq(guilds.id, id));
    const fill = Array.from({ length: GUILD_MAX_MEMBERS - 1 }, (_, i) => `p_fill_${i}`);
    for (const pid of fill) {
      await ctx.db
        .insert(profiles)
        .values({ id: pid, settingsJson: '{}', createdAt: NOW, lastSeenAt: NOW });
      await ctx.db
        .insert(guildMembers)
        .values({ profileId: pid, guildId: id, role: 'member', joinedAt: NOW, seenAt: NOW });
    }
    const full = await call('POST', `/v1/guilds/${id}/join`, { cookie: m['찬']!.cookie });
    expect(await reason(full)).toBe('GUILD_FULL');
    expect(await tidied(m['찬']!.profileId)).toHaveLength(1);
    for (const pid of fill)
      await ctx.db.delete(guildMembers).where(eq(guildMembers.profileId, pid));
    // 31일 뒤 같은 길드로 돌아오면 새 가입일.
    const late = new Date(Date.parse(NOW) + 31 * DAY).toISOString();
    vi.setSystemTime(new Date(late));
    await call('POST', `/v1/guilds/${id}/join`, { cookie: m['늦']!.cookie });
    expect(await joinedAt(m['늦']!.profileId)).toBe(late);
  });

  it('저장소 가드: 그사이 접속 · 부길드장 · 본인은 SQL만으로도 남는다', async () => {
    await open(1);
    const { id, leader, m } = await guildWith(['접', '부', '원']);
    // 접: 길드 화면은 20일 전이지만 앱은 하루 전에 열었다(라우트 거르기 없이 SQL 가드만 본다).
    await seen(m['접']!.profileId, 20, 1);
    await seen(m['부']!.profileId, 20, 20);
    await setRole(m['부']!.profileId, 'officer');
    await seen(m['원']!.profileId, 20, 20);
    await seen(leader.profileId, 20, 20);
    const run = (me: string, myRole: 'leader' | 'officer', profileIds: string[]) =>
      tidyMembers(ctx.db, { guildId: id, me, myRole, profileIds, now: NOW });
    expect(await run(leader.profileId, 'leader', [m['접']!.profileId])).toEqual([]);
    expect(await run(m['원']!.profileId, 'officer', [m['부']!.profileId])).toEqual([]);
    expect(await run(leader.profileId, 'leader', [leader.profileId])).toEqual([]);
    // 역할 조건이 통과시키는 자리(길드원 본인을 길드장 권한으로)에서도 본인 제외가 막는다.
    expect(await run(m['원']!.profileId, 'leader', [m['원']!.profileId])).toEqual([]);
    // 부길드장이 길드장을 넘겨도 남는다.
    expect(await run(m['부']!.profileId, 'officer', [leader.profileId])).toEqual([]);
    expect(await memberIds(id)).toHaveLength(4);
    expect(await ctx.db.select().from(guildTidied)).toEqual([]);
    // 같은 조건에서 길드장은 미접속 부길드장을 내보낼 수 있다(가드가 모두 막는 게 아님을 확인).
    expect(await run(leader.profileId, 'leader', [m['부']!.profileId])).toEqual([
      m['부']!.profileId,
    ]);
  });

  it('다른 길드 id면 403 GUILD_NOT_MEMBER, 정리하면 공개 길드 페이지 엣지 캐시를 지운다', async () => {
    await open(1);
    const edge = installFakeEdgeCache();
    try {
      const { id, leader, m } = await guildWith(['원']);
      const other = await owner('남', true);
      const otherId = await createOk(other.cookie, { name: '다른길드' });
      await seen(m['원']!.profileId, 20, 20);
      const key = await keyOf(id, '원');
      const res = await tidy(leader.cookie, otherId, [key]);
      expect(res.status).toBe(403);
      expect(await reason(res)).toBe('GUILD_NOT_MEMBER');
      // 캐시에 담긴 길드 페이지가 정리 뒤 새 목록으로 바뀐다.
      expect((await page(id)).members).toHaveLength(2);
      await flushEdge();
      edge.purged.length = 0;
      expect(await tidyOk(leader.cookie, id, [key])).toBe(1);
      await flushEdge();
      expect(edge.purged.some((k) => k.endsWith(`/v1/guilds/${id}`))).toBe(true);
      expect((await page(id)).members.map((x) => x.name)).toEqual(['장']);
    } finally {
      edge.uninstall();
    }
  });

  it('신청제 길드 승인으로 돌아와도 가입일을 되살린다', async () => {
    await open(1);
    const { id, leader, m } = await guildWith(['신']);
    await seen(m['신']!.profileId, 20, 20);
    expect(await tidyOk(leader.cookie, id, [await keyOf(id, '신')])).toBe(1);
    await ctx.db.update(guilds).set({ joinMode: 'apply' }).where(eq(guilds.id, id));
    vi.setSystemTime(new Date(Date.parse(NOW) + 2 * DAY));
    const applied = await call('POST', `/v1/guilds/${id}/join`, { cookie: m['신']!.cookie });
    expect(((await applied.json()) as { data: { state: string } }).data.state).toBe('applied');
    const res = await call('GET', '/v1/guilds/me', { cookie: leader.cookie });
    const key = ((await res.json()) as { data: { pending: { key: string }[] } }).data.pending[0]!
      .key;
    expect(
      (await call('POST', `/v1/guilds/${id}/applications/${key}/accept`, { cookie: leader.cookie }))
        .status,
    ).toBe(204);
    const [row] = await ctx.db
      .select()
      .from(guildMembers)
      .where(eq(guildMembers.profileId, m['신']!.profileId));
    expect(row!.joinedAt).toBe(NOW);
    expect(await ctx.db.select().from(guildTidied)).toEqual([]);
  });
});
