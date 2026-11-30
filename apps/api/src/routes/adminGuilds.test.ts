// T-11-860f 길드 운영 도구: 관리자만, 이름 앞부분 검색 · 열린 신고 수, 해산 · 길드장 교체.
import { AdminGuildDetailSchema, AdminGuildListSchema, successEnvelope } from '@offside/contracts';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { chatReports, guildMembers, guilds, nameReports } from '../db/schema.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { ADMIN_EMAIL, callJson, issueAdminCookie, issueGoogleCookie } from '../test/http.js';

const List = successEnvelope(AdminGuildListSchema);
const Detail = successEnvelope(AdminGuildDetailSchema);
const AT = '2026-11-20T00:00:00.000Z';
const EMBLEM = JSON.stringify({
  shape: 's',
  pattern: 'plain',
  text: 'FC',
  bg: '#1c4a35',
  fg: '#f0b437',
});

describe('T-11-860f 길드 운영 /v1/admin/guilds', () => {
  let ctx: TestD1;
  let env: TestD1['env'];
  beforeEach(async () => {
    ctx = await createTestD1();
    env = { ...ctx.env, ADMIN_EMAILS: ADMIN_EMAIL };
  });
  afterEach(() => ctx.dispose());
  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(env, method, path, opts);

  async function guild(name: string, lastActiveAt: string, people: string[]) {
    const id = `gld_${crypto.randomUUID()}`;
    await ctx.db.insert(guilds).values({
      id,
      name,
      nameKey: name.toLowerCase(),
      code: id.slice(4, 10).toUpperCase(),
      emblemJson: EMBLEM,
      lang: 'ko',
      joinMode: 'open',
      memberCount: people.length,
      createdAt: AT,
      lastActiveAt,
    });
    for (const [i, profileId] of people.entries())
      await ctx.db.insert(guildMembers).values({
        profileId,
        guildId: id,
        role: i === 0 ? 'leader' : 'member',
        joinedAt: AT,
        seenAt: AT,
      });
    return id;
  }

  it('관리자가 아니면 막는다', async () => {
    const who = await issueGoogleCookie(ctx, { nickname: '일반' });
    expect((await call('GET', '/v1/admin/guilds', { cookie: who.cookie })).status).toBe(403);
    expect(
      (await call('POST', '/v1/admin/guilds/gld_x/disband', { cookie: who.cookie })).status,
    ).toBe(403);
  });

  it('최근 활동순 목록 · 이름 앞부분 검색 · 열린 신고 수', async () => {
    const admin = await issueAdminCookie(ctx);
    const a = await issueGoogleCookie(ctx, { nickname: '가' });
    const b = await issueGoogleCookie(ctx, { nickname: '나' });
    const g1 = await guild('Alpha', '2026-11-21T00:00:00.000Z', [a.profileId]);
    const g2 = await guild('Beta', '2026-11-22T00:00:00.000Z', [b.profileId]);
    await ctx.db.insert(chatReports).values([
      {
        messageId: 'm1',
        profileId: b.profileId,
        reason: 'abuse',
        authorProfileId: a.profileId,
        nickname: '가',
        body: 'x',
        createdAt: AT,
        room: 'guild',
        roomRef: g1,
      },
      {
        messageId: 'm2',
        profileId: b.profileId,
        reason: 'abuse',
        authorProfileId: a.profileId,
        nickname: '가',
        body: 'y',
        createdAt: AT,
        room: 'guild',
        roomRef: g1,
        resolvedAt: AT,
      },
    ]);
    await ctx.db.insert(nameReports).values({
      kind: 'guild',
      targetId: g1,
      profileId: b.profileId,
      name: 'Alpha',
      createdAt: AT,
    });

    const res = await call('GET', '/v1/admin/guilds', { cookie: admin.cookie });
    expect(res.status).toBe(200);
    const all = List.parse(await res.json()).data;
    expect(all.items.map((g) => g.id)).toEqual([g2, g1]);
    expect(all.items[1]).toMatchObject({ chatReports: 1, nameReports: 1, members: 1 });
    expect(all.more).toBe(false);

    const found = List.parse(
      await (await call('GET', '/v1/admin/guilds?q=al', { cookie: admin.cookie })).json(),
    ).data;
    expect(found.items.map((g) => g.id)).toEqual([g1]);
  });

  it('상세에서 길드원을 보고 길드장을 바꾼 뒤 해산한다', async () => {
    const admin = await issueAdminCookie(ctx);
    const a = await issueGoogleCookie(ctx, { nickname: '가' });
    const b = await issueGoogleCookie(ctx, { nickname: '나' });
    const id = await guild('Gamma', AT, [a.profileId, b.profileId]);

    const detail = Detail.parse(
      await (await call('GET', `/v1/admin/guilds/${id}`, { cookie: admin.cookie })).json(),
    ).data;
    expect(detail.members.map((m) => [m.nickname, m.role])).toEqual([
      ['가', 'leader'],
      ['나', 'member'],
    ]);

    // 길드원이 아닌 사람 · 지금 길드장은 고를 수 없다.
    const lead = (profileId: string) =>
      call('POST', `/v1/admin/guilds/${id}/leader`, { cookie: admin.cookie, body: { profileId } });
    expect((await lead(admin.profileId)).status).toBe(404);
    expect((await lead(a.profileId)).status).toBe(404);
    expect((await lead(b.profileId)).status).toBe(204);
    const roles = await ctx.db.select().from(guildMembers).where(eq(guildMembers.guildId, id));
    expect(Object.fromEntries(roles.map((r) => [r.profileId, r.role]))).toEqual({
      [a.profileId]: 'member',
      [b.profileId]: 'leader',
    });
    // 새 길드장은 접속 시각이 지금으로 바뀐다(오래 안 온 사람이어도 자동 넘기기가 바로 되돌리지 않게).
    expect(roles.find((r) => r.profileId === b.profileId)?.seenAt).not.toBe(AT);

    expect(
      (await call('POST', `/v1/admin/guilds/${id}/disband`, { cookie: admin.cookie })).status,
    ).toBe(204);
    const [g] = await ctx.db.select().from(guilds).where(eq(guilds.id, id));
    expect(g).toMatchObject({ memberCount: 0 });
    expect(g?.disbandedAt).toBeTruthy();
    expect(await ctx.db.select().from(guildMembers).where(eq(guildMembers.guildId, id))).toEqual(
      [],
    );
    // 해산한 길드는 상세를 열 수 있고(목록에 보이므로) 다시 해산할 수는 없다. 없는 길드는 404.
    const gone = Detail.parse(
      await (await call('GET', `/v1/admin/guilds/${id}`, { cookie: admin.cookie })).json(),
    ).data;
    expect(gone.guild.disbandedAt).toBeTruthy();
    expect(gone.members).toEqual([]);
    expect(
      (await call('POST', `/v1/admin/guilds/${id}/disband`, { cookie: admin.cookie })).status,
    ).toBe(404);
    expect((await call('GET', '/v1/admin/guilds/gld_none', { cookie: admin.cookie })).status).toBe(
      404,
    );
  });
});
