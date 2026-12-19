import {
  GuildIdResponseSchema,
  GuildJoinResponseSchema,
  GuildListResponseSchema,
  GuildMeResponseSchema,
  GuildPageResponseSchema,
  GuildRankingResponseSchema,
  successEnvelope,
} from '@offside/contracts';
import { GUILD_MAX_MEMBERS } from '@offside/contracts/guild';
import { teamSeasonAt } from '@offside/contracts/service-seasons';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import {
  balanceVersions,
  careers,
  guildMembers,
  guilds,
  ownerTeams,
  profiles,
} from '../db/schema.js';
import { createTestD1, spyDb, type TestD1 } from '../test/d1.js';
import { callJson, deleteProfile, issueCookie, issueGoogleCookie } from '../test/http.js';

const Me = successEnvelope(GuildMeResponseSchema);
const List = successEnvelope(GuildListResponseSchema);
const Page = successEnvelope(GuildPageResponseSchema);
const Created = successEnvelope(GuildIdResponseSchema);
const Joined = successEnvelope(GuildJoinResponseSchema);
const Ranking = successEnvelope(GuildRankingResponseSchema);
const NOW = '2026-12-07T03:00:00.000Z';
const EMBLEM = { shape: 's', pattern: 'plain', text: 'FC', bg: '#1c4a35', fg: '#f0b437' };
const DAY = 86_400_000;

describe('길드 (T-11-860)', () => {
  let ctx: TestD1;
  beforeEach(async () => {
    ctx = await createTestD1();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
  });
  afterEach(async () => {
    vi.useRealTimers();
    await ctx.dispose();
  });

  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(ctx.env, method, path, opts);
  const open = (on = 1) =>
    ctx.db.insert(balanceVersions).values({
      version: 1,
      status: 'active',
      note: '',
      valuesJson: JSON.stringify({ guildOpen: on }),
      createdBy: 'test',
      createdAt: '2026-09-29T00:00:00.000Z',
      updatedAt: '2026-09-29T00:00:00.000Z',
      activatedAt: '2026-09-29T00:00:00.000Z',
    });
  let seq = 0;
  /** 로그인 구단주. creator면 구단주 팀과 끝낸 커리어 세 개를 준다. */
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
  const create = (cookie: string, body: Record<string, unknown> = {}) =>
    call('POST', '/v1/guilds', {
      cookie,
      body: { name: '새벽축구회', emblem: EMBLEM, lang: 'ko', ...body },
    });
  async function createOk(cookie: string, body: Record<string, unknown> = {}) {
    const res = await create(cookie, body);
    expect(res.status).toBe(201);
    return Created.parse(await res.json()).data.id;
  }
  const me = async (cookie: string) =>
    Me.parse(await (await call('GET', '/v1/guilds/me', { cookie })).json()).data;
  const page = async (id: string) =>
    Page.parse(await (await call('GET', `/v1/guilds/${id}`)).json()).data;
  const reason = async (res: Response) =>
    ((await res.json()) as { error: { details?: { reason?: string } } }).error.details?.reason;

  it('닫혀 있으면 쓰기는 404 GUILD_CLOSED, 목록 · 내 상태는 open: false', async () => {
    const a = await owner('가', true);
    const res = await create(a.cookie);
    expect(res.status).toBe(404);
    expect(await reason(res)).toBe('GUILD_CLOSED');
    expect(List.parse(await (await call('GET', '/v1/guilds')).json()).data).toEqual({
      open: false,
      items: [],
      more: false,
    });
    expect((await me(a.cookie)).open).toBe(false);
  });

  it('만들기 자격: 익명은 로그인, 팀 · 커리어가 없으면 막는다', async () => {
    await open();
    const anon = await issueCookie(ctx);
    const res = await create(anon.cookie);
    expect(res.status).toBe(403);
    expect(await reason(res)).toBe('GOOGLE_LOGIN_REQUIRED');
    expect((await me(anon.cookie)).createBlock).toBe('login');
    const b = await owner('나');
    expect((await me(b.cookie)).createBlock).toBe('team');
    expect(await reason(await create(b.cookie))).toBe('GUILD_TEAM_REQUIRED');
  });

  it('만들고 바로 가입 · 목록 · 공개 페이지 · 이름 중복', async () => {
    await open();
    const a = await owner('가', true);
    const id = await createOk(a.cookie, { intro: '매일 저녁 한 판', welcomeNew: true });
    const mine = await me(a.cookie);
    expect(mine.guild).toMatchObject({ id, role: 'leader', name: '새벽축구회', members: 1 });
    expect(mine.guild?.code).toMatch(/^[2-9A-Z]{6}$/);
    expect(mine.createBlock).toBe('joined');

    const b = await owner('나', true);
    expect(await reason(await create(b.cookie, { name: ' 새벽 축구회 ' }))).toBe(
      'GUILD_NAME_TAKEN',
    );
    const joined = await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie });
    expect(Joined.parse(await joined.json()).data).toEqual({ state: 'joined', id });
    expect(await reason(await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie }))).toBe(
      'GUILD_JOINED',
    );

    const list = List.parse(await (await call('GET', '/v1/guilds?lang=ko')).json()).data;
    expect(list.items.map((g) => [g.id, g.members, g.welcomeNew])).toEqual([[id, 2, true]]);
    const searched = List.parse(await (await call('GET', '/v1/guilds?q=새벽')).json()).data;
    expect(searched.items).toHaveLength(1);
    expect(
      List.parse(await (await call('GET', '/v1/guilds?q=저녁')).json()).data.items,
    ).toHaveLength(0);

    const p = await page(id);
    expect(p.members.map((m) => [m.name, m.role, m.team?.ovr])).toEqual([
      ['가', 'leader', 70],
      ['나', 'member', 70],
    ]);
    expect(JSON.stringify(p)).not.toContain(a.profileId);
  });

  it('인원 상한을 넘겨 들어가지 못한다', async () => {
    await open();
    const a = await owner('장', true);
    const id = await createOk(a.cookie);
    for (let i = 1; i < GUILD_MAX_MEMBERS; i++) {
      const m = await owner(`원${i}`);
      expect((await call('POST', `/v1/guilds/${id}/join`, { cookie: m.cookie })).status).toBe(200);
    }
    const late = await owner('늦음');
    expect(await reason(await call('POST', `/v1/guilds/${id}/join`, { cookie: late.cookie }))).toBe(
      'GUILD_FULL',
    );
    const [g] = await ctx.db.select().from(guilds).where(eq(guilds.id, id));
    expect(g?.memberCount).toBe(GUILD_MAX_MEMBERS);
  }, 60_000);

  it('신청제: 신청 → 길드장 승인, 동시 신청은 세 곳까지', async () => {
    await open();
    const ids: string[] = [];
    for (const n of ['일', '이', '삼', '사']) {
      const lead = await owner(`장${n}`, true);
      ids.push(await createOk(lead.cookie, { name: `길드${n}`, joinMode: 'apply' }));
      if (n === '일') (globalThis as { lead?: string }).lead = lead.cookie;
    }
    const leadCookie = (globalThis as { lead?: string }).lead!;
    const b = await owner('신청자');
    for (const id of ids.slice(0, 3))
      expect(
        Joined.parse(
          await (await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie })).json(),
        ).data.state,
      ).toBe('applied');
    expect(
      await reason(await call('POST', `/v1/guilds/${ids[3]}/join`, { cookie: b.cookie })),
    ).toBe('GUILD_APPLY_LIMIT');
    expect((await me(b.cookie)).applications).toHaveLength(3);

    const pending = (await me(leadCookie)).pending;
    expect(pending.map((p) => p.name)).toEqual(['신청자']);
    const ok = await call('POST', `/v1/guilds/${ids[0]}/applications/${pending[0]!.key}/accept`, {
      cookie: leadCookie,
    });
    expect(ok.status).toBe(204);
    const after = await me(b.cookie);
    expect(after.guild?.id).toBe(ids[0]);
    // 들어가면 다른 신청은 사라진다.
    expect(after.applications).toEqual([]);
  });

  it('가입 심사 정보는 길드장과 부길드장만 본다. 지난 시즌 팀은 프로필만 연결한다', async () => {
    await open();
    const lead = await owner('장', true);
    const id = await createOk(lead.cookie, { joinMode: 'apply' });
    const officer = await owner('부');
    const join = (cookie: string) => call('POST', `/v1/guilds/${id}/join`, { cookie });
    await join(officer.cookie);
    const key = (await me(lead.cookie)).pending[0]!.key;
    expect(
      (await call('POST', `/v1/guilds/${id}/applications/${key}/accept`, { cookie: lead.cookie }))
        .status,
    ).toBe(204);
    const b = await owner('신청인', true);
    await join(b.cookie);
    await ctx.db
      .update(profiles)
      .set({ nickname: null, lastSeenAt: '2026-12-07T04:41:09.000Z' })
      .where(eq(profiles.id, b.profileId));
    vi.setSystemTime(new Date('2026-12-07T05:00:00.000Z'));
    const first = (await me(lead.cookie)).pending[0]!;
    expect(first).toMatchObject({
      name: '감독',
      team: { name: '신청인 FC', ovr: 70 },
      seenAt: '2026-12-07T04:00:00.000Z',
      profileTeamId: expect.stringMatching(/^tm_/),
    });
    expect((await me(officer.cookie)).pending).toEqual([]);
    expect(await page(id)).not.toHaveProperty('pending');
    expect(
      (
        await call('POST', `/v1/guilds/${id}/members/${key}/role`, {
          cookie: lead.cookie,
          body: { role: 'officer' },
        })
      ).status,
    ).toBe(204);
    expect((await me(officer.cookie)).pending).toEqual([first]);
    await ctx.db
      .update(ownerTeams)
      .set({ manager: '' })
      .where(eq(ownerTeams.profileId, b.profileId));
    expect((await me(lead.cookie)).pending[0]?.name).toBe('신청인 FC');
    await ctx.db
      .update(ownerTeams)
      .set({ season: (teamSeasonAt(NOW) ?? 1) - 1 })
      .where(eq(ownerTeams.profileId, b.profileId));
    expect((await me(lead.cookie)).pending[0]).toMatchObject({
      name: '신청인 FC',
      team: null,
      profileTeamId: first.profileTeamId,
    });
  });

  it('초대 코드: 초대 전용 길드는 코드로만 들어간다', async () => {
    await open();
    const a = await owner('가', true);
    const id = await createOk(a.cookie, { joinMode: 'invite' });
    const code = (await me(a.cookie)).guild!.code;
    const b = await owner('나');
    expect(await reason(await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie }))).toBe(
      'GUILD_INVITE_ONLY',
    );
    expect(
      await reason(
        await call('POST', '/v1/guilds/join-by-code', {
          cookie: b.cookie,
          body: { code: 'ZZZZZZ' },
        }),
      ),
    ).toBe('GUILD_CODE_NOT_FOUND');
    const res = await call('POST', '/v1/guilds/join-by-code', {
      cookie: b.cookie,
      body: { code: code.toLowerCase() },
    });
    expect(Joined.parse(await res.json()).data).toEqual({ state: 'joined', id });
  });

  it('탈퇴는 24시간 쿨다운, 길드장은 넘긴 뒤에만 나가고 혼자면 해산', async () => {
    await open();
    const a = await owner('가', true);
    const id = await createOk(a.cookie);
    const b = await owner('나');
    await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie });
    expect(await reason(await call('POST', '/v1/guilds/leave', { cookie: a.cookie }))).toBe(
      'GUILD_LEADER_LEAVE',
    );
    expect((await call('POST', '/v1/guilds/leave', { cookie: b.cookie })).status).toBe(204);
    expect(await reason(await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie }))).toBe(
      'GUILD_COOLDOWN',
    );
    vi.setSystemTime(new Date(Date.parse(NOW) + DAY + 1000));
    expect((await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie })).status).toBe(200);
    await call('POST', '/v1/guilds/leave', { cookie: b.cookie });
    // 혼자 남은 길드장이 나가면 해산 — 이름은 묶인다.
    expect((await call('POST', '/v1/guilds/leave', { cookie: a.cookie })).status).toBe(204);
    expect((await call('GET', `/v1/guilds/${id}`)).status).toBe(404);
    const c = await owner('다', true);
    expect(await reason(await create(c.cookie))).toBe('GUILD_NAME_TAKEN');
    vi.setSystemTime(new Date(Date.parse(NOW) + 32 * DAY));
    expect((await create(c.cookie)).status).toBe(201);
  });

  it('추방 · 부길드장 임명(두 명까지) · 길드장 넘기기', async () => {
    await open();
    const a = await owner('장', true);
    const id = await createOk(a.cookie);
    const mem = [];
    for (const n of ['일', '이', '삼']) {
      const m = await owner(n);
      await call('POST', `/v1/guilds/${id}/join`, { cookie: m.cookie });
      mem.push(m);
    }
    const keyOf = async (name: string) =>
      (await page(id)).members.find((m) => m.name === name)!.key;
    const role = (cookie: string, key: string, r: string) =>
      call('POST', `/v1/guilds/${id}/members/${key}/role`, { cookie, body: { role: r } });
    // 길드원은 추방 못 한다.
    expect(
      (
        await call('POST', `/v1/guilds/${id}/members/${await keyOf('이')}/kick`, {
          cookie: mem[0]!.cookie,
        })
      ).status,
    ).toBe(403);
    expect((await role(a.cookie, await keyOf('일'), 'officer')).status).toBe(204);
    expect((await role(a.cookie, await keyOf('이'), 'officer')).status).toBe(204);
    expect(await reason(await role(a.cookie, await keyOf('삼'), 'officer'))).toBe(
      'GUILD_OFFICER_LIMIT',
    );
    // 부길드장은 길드원만 추방한다.
    expect(
      (
        await call('POST', `/v1/guilds/${id}/members/${await keyOf('이')}/kick`, {
          cookie: mem[0]!.cookie,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call('POST', `/v1/guilds/${id}/members/${await keyOf('삼')}/kick`, {
          cookie: mem[0]!.cookie,
        })
      ).status,
    ).toBe(204);
    expect(
      await reason(await call('POST', `/v1/guilds/${id}/join`, { cookie: mem[2]!.cookie })),
    ).toBe('GUILD_BANNED');
    // 길드장을 부길드장 '일'에게 넘기면 나는 부길드장(자리 2개 중 '이'와 나).
    expect((await role(a.cookie, await keyOf('일'), 'leader')).status).toBe(204);
    const roles = Object.fromEntries((await page(id)).members.map((m) => [m.name, m.role]));
    expect(roles).toEqual({ 일: 'leader', 장: 'officer', 이: 'officer' });
  });

  it('길드장이 14일 넘게 안 오면 길드원이 화면을 열 때 부길드장에게 넘어간다', async () => {
    await open();
    const a = await owner('장', true);
    const id = await createOk(a.cookie);
    const b = await owner('부');
    const c = await owner('원');
    await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie });
    await call('POST', `/v1/guilds/${id}/join`, { cookie: c.cookie });
    const bKey = (await page(id)).members.find((m) => m.name === '부')!.key;
    await call('POST', `/v1/guilds/${id}/members/${bKey}/role`, {
      cookie: a.cookie,
      body: { role: 'officer' },
    });
    // 부길드장은 어제 다녀갔다.
    vi.setSystemTime(new Date(Date.parse(NOW) + 14 * DAY));
    await me(b.cookie);
    vi.setSystemTime(new Date(Date.parse(NOW) + 15 * DAY));
    expect((await me(c.cookie)).guild?.role).toBe('member');
    expect((await me(b.cookie)).guild?.role).toBe('leader');
    const rows = await ctx.db.select().from(guildMembers).where(eq(guildMembers.guildId, id));
    expect(rows.filter((r) => r.role === 'leader')).toHaveLength(1);
  });

  it('이름은 30일에 한 번, 신고 3건이면 가려지고 이름을 바꾸면 풀린다', async () => {
    await open();
    const a = await owner('장', true);
    const id = await createOk(a.cookie);
    expect(
      (await call('PATCH', `/v1/guilds/${id}`, { cookie: a.cookie, body: { name: '바꾼이름' } }))
        .status,
    ).toBe(204);
    expect(
      await reason(
        await call('PATCH', `/v1/guilds/${id}`, { cookie: a.cookie, body: { name: '또바꿈' } }),
      ),
    ).toBe('GUILD_RENAME_WAIT');
    // 소개 · 가입 방식은 언제든.
    expect(
      (
        await call('PATCH', `/v1/guilds/${id}`, {
          cookie: a.cookie,
          body: { intro: '반가워요', joinMode: 'apply' },
        })
      ).status,
    ).toBe(204);
    expect(await reason(await call('POST', `/v1/guilds/${id}/report`, { cookie: a.cookie }))).toBe(
      'GUILD_OWN_REPORT',
    );
    // 익명 프로필은 신고하지 못한다(버린 프로필 셋으로 가리기 방지).
    const anon = await issueCookie(ctx);
    expect(
      await reason(await call('POST', `/v1/guilds/${id}/report`, { cookie: anon.cookie })),
    ).toBe('GOOGLE_LOGIN_REQUIRED');
    const reportAll = async (names: string[]) => {
      for (const n of names) {
        const r = await owner(n);
        expect((await call('POST', `/v1/guilds/${id}/report`, { cookie: r.cookie })).status).toBe(
          204,
        );
      }
    };
    await reportAll(['일', '이', '삼']);
    expect((await page(id)).guild.name).toBeNull();
    expect(List.parse(await (await call('GET', '/v1/guilds')).json()).data.items).toEqual([]);
    // 같은 이름을 다시 보내도 풀리지 않는다.
    await call('PATCH', `/v1/guilds/${id}`, { cookie: a.cookie, body: { name: '바꾼이름' } });
    expect((await page(id)).guild.name).toBeNull();
    // 가려지면 30일을 기다리지 않고 바로 바꿀 수 있다.
    expect(
      (await call('PATCH', `/v1/guilds/${id}`, { cookie: a.cookie, body: { name: '착한이름' } }))
        .status,
    ).toBe(204);
    expect((await page(id)).guild.name).toBe('착한이름');
    // 옛 이름에 쌓인 신고는 닫혀서, 새 이름에 한 건만 더 와도 다시 가려지지 않는다.
    await reportAll(['사']);
    expect((await page(id)).guild.name).toBe('착한이름');
  });

  it('가입 방식은 엠블럼이 같이 와도 대기 없이 바뀌고, 이름 변경 기회를 쓰지 않는다(T-11-972)', async () => {
    await open();
    const a = await owner('장', true);
    const id = await createOk(a.cookie);
    const patch = (body: Record<string, unknown>) =>
      call('PATCH', `/v1/guilds/${id}`, { cookie: a.cookie, body });
    // 옛 화면은 엠블럼을 늘 같이 보낸다.
    for (const joinMode of ['apply', 'invite', 'open', 'apply']) {
      expect((await patch({ joinMode, emblem: EMBLEM })).status).toBe(204);
      expect((await page(id)).guild.joinMode).toBe(joinMode);
    }
    expect((await me(a.cookie)).guild?.renameAt).toBeNull();
    // 엠블럼이 정말 바뀌면 30일에 한 번. 묶여 있어도 가입 방식은 바뀐다.
    const next = { ...EMBLEM, text: 'GG' };
    expect((await patch({ emblem: next })).status).toBe(204);
    expect((await me(a.cookie)).guild?.renameAt).not.toBeNull();
    expect(await reason(await patch({ emblem: EMBLEM }))).toBe('GUILD_RENAME_WAIT');
    expect((await patch({ joinMode: 'open', emblem: next })).status).toBe(204);
    expect((await page(id)).guild.joinMode).toBe('open');
  });

  it('신청제 → 바로 가입: 기다리던 신청은 남고, 신청자는 바로 들어가거나 길드장이 승인한다(T-11-972)', async () => {
    await open();
    const a = await owner('장', true);
    const id = await createOk(a.cookie, { joinMode: 'apply' });
    const b = await owner('일');
    const d = await owner('이');
    for (const m of [b, d]) await call('POST', `/v1/guilds/${id}/join`, { cookie: m.cookie });
    await call('PATCH', `/v1/guilds/${id}`, { cookie: a.cookie, body: { joinMode: 'open' } });
    expect((await me(a.cookie)).pending.map((p) => p.name).sort()).toEqual(['이', '일']);
    const joined = await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie });
    expect(Joined.parse(await joined.json()).data.state).toBe('joined');
    const left = (await me(a.cookie)).pending;
    expect(left.map((p) => p.name)).toEqual(['이']);
    expect(
      (
        await call('POST', `/v1/guilds/${id}/applications/${left[0]!.key}/accept`, {
          cookie: a.cookie,
        })
      ).status,
    ).toBe(204);
    expect((await me(d.cookie)).guild?.id).toBe(id);
  });

  it('길드장이 나가지 못하면 쿨다운도 남지 않는다', async () => {
    await open();
    const a = await owner('가', true);
    const id = await createOk(a.cookie);
    const b = await owner('나');
    await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie });
    expect(await reason(await call('POST', '/v1/guilds/leave', { cookie: a.cookie }))).toBe(
      'GUILD_LEADER_LEAVE',
    );
    const bans = await ctx.env.DB.prepare('SELECT count(*) AS n FROM guild_bans').first<{
      n: number;
    }>();
    expect(bans?.n).toBe(0);
  });

  it('넘겨받을 부길드장도 안 오면 최근에 온 길드원에게 넘어간다', async () => {
    await open();
    const a = await owner('장', true);
    const id = await createOk(a.cookie);
    const b = await owner('부');
    const c = await owner('원');
    await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie });
    await call('POST', `/v1/guilds/${id}/join`, { cookie: c.cookie });
    const bKey = (await page(id)).members.find((m) => m.name === '부')!.key;
    await call('POST', `/v1/guilds/${id}/members/${bKey}/role`, {
      cookie: a.cookie,
      body: { role: 'officer' },
    });
    vi.setSystemTime(new Date(Date.parse(NOW) + 15 * DAY));
    // 길드원 '원'만 돌아와 화면을 연다. 부길드장 '부'도 14일 넘게 안 왔다.
    expect((await me(c.cookie)).guild?.role).toBe('leader');
    const roles = Object.fromEntries((await page(id)).members.map((m) => [m.name, m.role]));
    expect(roles['원']).toBe('leader');
    expect(Object.values(roles).filter((r) => r === 'leader')).toHaveLength(1);
  });

  it('계정을 지우면 길드에서 빠지고 길드장 자리는 부길드장에게, 혼자면 해산', async () => {
    await open();
    const a = await owner('장', true);
    const id = await createOk(a.cookie);
    const b = await owner('부');
    const c = await owner('원');
    await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie });
    await call('POST', `/v1/guilds/${id}/join`, { cookie: c.cookie });
    const bKey = (await page(id)).members.find((m) => m.name === '부')!.key;
    await call('POST', `/v1/guilds/${id}/members/${bKey}/role`, {
      cookie: a.cookie,
      body: { role: 'officer' },
    });
    expect((await deleteProfile(ctx.env, a.cookie, 'idem-guild-del-a')).status).toBe(204);
    const after = await page(id);
    expect(Object.fromEntries(after.members.map((m) => [m.name, m.role]))).toEqual({
      부: 'leader',
      원: 'member',
    });
    expect(after.guild.members).toBe(2);
    // 혼자 남은 길드장이 지우면 해산.
    const d = await owner('혼', true);
    const solo = await createOk(d.cookie, { name: '혼자길드' });
    expect((await deleteProfile(ctx.env, d.cookie, 'idem-guild-del-d')).status).toBe(204);
    expect((await call('GET', `/v1/guilds/${solo}`)).status).toBe(404);
  });

  it('T-11-926 길드원 마지막 접속은 프로필 · 길드 화면 기록 중 늦은 쪽을 시 단위로 내린다', async () => {
    await open();
    const a = await owner('가', true);
    const id = await createOk(a.cookie);
    const b = await owner('나', true);
    await call('POST', `/v1/guilds/${id}/join`, { cookie: b.cookie });
    // 가: 앱은 최근에 열었지만 길드 화면은 오래전 → 프로필 기록. 나: 프로필 기록이 더 오래됨 → 길드 화면 기록.
    await ctx.db
      .update(profiles)
      .set({ lastSeenAt: '2026-12-07T02:41:09.000Z' })
      .where(eq(profiles.id, a.profileId));
    await ctx.db
      .update(guildMembers)
      .set({ seenAt: '2026-11-20T00:00:00.000Z' })
      .where(eq(guildMembers.profileId, a.profileId));
    await ctx.db
      .update(profiles)
      .set({ lastSeenAt: '2026-12-01T00:00:00.000Z' })
      .where(eq(profiles.id, b.profileId));
    await ctx.db
      .update(guildMembers)
      .set({ seenAt: '2026-12-05T13:59:59.000Z' })
      .where(eq(guildMembers.profileId, b.profileId));
    const p = await page(id);
    expect(p.members.map((m) => [m.name, m.seenAt, m.active])).toEqual([
      ['가', '2026-12-07T02:00:00.000Z', false],
      ['나', '2026-12-05T13:00:00.000Z', true],
    ]);
  });

  it('공개 목록 · 길드 페이지는 쿠키가 있어도 세션을 읽지 않는다', async () => {
    await open();
    const a = await owner('가', true);
    const id = await createOk(a.cookie);
    const { DB, seen } = spyDb(ctx.env.DB);
    for (const path of ['/v1/guilds', `/v1/guilds/${id}`]) {
      const res = await createApp().request(
        path,
        { headers: { Cookie: a.cookie } },
        { ...ctx.env, DB },
      );
      expect(res.status).toBe(200);
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((q) => /sessions/i.test(q))).toEqual([]);
  });

  describe('길드 레벨 · 주간 순위 (T-11-928)', () => {
    const setBalance = (values: Record<string, number>) =>
      ctx.db.insert(balanceVersions).values({
        version: 1,
        status: 'active',
        note: '',
        valuesJson: JSON.stringify({ guildOpen: 1, ...values }),
        createdBy: 'test',
        createdAt: '2026-09-29T00:00:00.000Z',
        updatedAt: '2026-09-29T00:00:00.000Z',
        activatedAt: '2026-09-29T00:00:00.000Z',
      });
    /** NOW(2026-12-07 월 12:00 KST)의 지난주. */
    const LAST = '2026-11-30';
    /** 지난주 정산 결과를 바로 넣는다(마감 cron이 쓰는 값). */
    async function settled(id: string, rank: number, score: number, xp: number) {
      await ctx.env.DB.prepare(
        `INSERT INTO guild_weeks (guild_id, week, mission, progress, stage, members, closed_at, target, base_members,
           active, score, rank, xp) VALUES (?, ?, 'seasons', 300, 3, 5, ?, 300, 5, 5, ?, ?, 35)`,
      )
        .bind(id, LAST, NOW, score, rank)
        .run();
      await ctx.env.DB.prepare('UPDATE guilds SET xp = ? WHERE id = ?').bind(xp, id).run();
    }
    const markSettled = (week = LAST) =>
      ctx.env.DB.prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)')
        .bind(`guild-week-rank:${week}`, NOW)
        .run();
    const ranking = async () =>
      Ranking.parse(await (await call('GET', '/v1/guilds/ranking')).json()).data;

    it('키가 0이면 순위 API는 닫혀 있고 레벨 · 경험치 · 순위 탭이 응답에 없다', async () => {
      await setBalance({ guildRank: 1 });
      const a = await owner('가', true);
      const id = await createOk(a.cookie);
      await settled(id, 1, 1000, 80);
      await markSettled();
      // guildRank만 켜도 guildLevel이 0이면 닫힌다(/v1/guilds/:id에 잡혀 400이 나지 않는다).
      const res = await call('GET', '/v1/guilds/ranking');
      expect(res.status).toBe(200);
      expect(Ranking.parse(await res.json()).data).toEqual({
        open: false,
        week: null,
        mission: null,
        items: [],
      });
      const m = await me(a.cookie);
      expect(m.rankOpen).toBeUndefined();
      expect(m.guild).not.toHaveProperty('level');
      expect(m.guild).not.toHaveProperty('xp');
      expect(m.guild).not.toHaveProperty('lastRank');
      const p = await page(id);
      expect(p.guild).not.toHaveProperty('level');
      expect(p.guild).not.toHaveProperty('xp');
      const list = List.parse(await (await call('GET', '/v1/guilds')).json()).data;
      expect(list.items[0]).not.toHaveProperty('level');
    });

    it('guildLevel이면 카드 · 길드 정보 · 내 길드에 레벨 · 경험치 · 지난주 순위를 싣는다', async () => {
      await setBalance({ guildLevel: 1 });
      const a = await owner('가', true);
      const id = await createOk(a.cookie);
      await settled(id, 2, 870, 80);
      const p = await page(id);
      expect(p.guild).toMatchObject({
        level: 3,
        xp: 80,
        xpNext: 150,
        lastRank: { week: LAST, rank: 2, score: 870 },
      });
      const m = await me(a.cookie);
      expect(m.guild).toMatchObject({ level: 3, xp: 80, lastRank: { rank: 2 } });
      // 순위 탭은 guildRank까지 켜야 열린다.
      expect(m.rankOpen).toBeUndefined();
      const list = List.parse(await (await call('GET', '/v1/guilds')).json()).data;
      expect(list.items[0]?.level).toBe(3);
    });

    it('정산 전이면 지난주 순위를 싣지 않고, 정산했는데 순위 없음(0)이면 null이다', async () => {
      await setBalance({ guildLevel: 1 });
      const a = await owner('가', true);
      const id = await createOk(a.cookie);
      expect((await page(id)).guild).not.toHaveProperty('lastRank');
      expect((await me(a.cookie)).guild).not.toHaveProperty('lastRank');
      await settled(id, 0, 0, 0);
      expect((await me(a.cookie)).guild?.lastRank).toBeNull();
    });

    it('순위 API는 정산한 가장 최근 주의 순위를 주고 숨김 · 해산 · 순위 없음 길드는 뺀다', async () => {
      await setBalance({ guildLevel: 1, guildRank: 1 });
      const a = await owner('가', true);
      const b = await owner('나', true);
      const c = await owner('다', true);
      const ida = await createOk(a.cookie, { name: '가축구회' });
      const idb = await createOk(b.cookie, { name: '나축구회' });
      const idc = await createOk(c.cookie, { name: '다축구회' });
      // 아직 정산 표시가 없으면 빈 목록.
      expect(await ranking()).toEqual({ open: true, week: null, mission: null, items: [] });
      await settled(ida, 2, 600, 30);
      await settled(idb, 1, 1000, 350);
      await settled(idc, 3, 200, 10);
      await ctx.db.update(guilds).set({ hidden: true }).where(eq(guilds.id, idc));
      await markSettled();
      expect((await me(a.cookie)).rankOpen).toBe(true);
      const r = await ranking();
      expect(r).toMatchObject({ open: true, week: LAST, mission: 'seasons' });
      expect(r.items.map((i) => [i.rank, i.score, i.guild.id, i.guild.level])).toEqual([
        [1, 1000, idb, 6],
        [2, 600, ida, 2],
      ]);
      expect(r.items[0]).toMatchObject({ stage: 3, active: 5 });
    });

    it('순위 API는 쿠키가 있어도 세션 · 프로필을 읽지 않는다', async () => {
      await setBalance({ guildLevel: 1, guildRank: 1 });
      const a = await owner('가', true);
      const id = await createOk(a.cookie);
      await settled(id, 1, 1000, 30);
      await markSettled();
      const { DB, seen } = spyDb(ctx.env.DB);
      const res = await createApp().request(
        '/v1/guilds/ranking',
        { headers: { Cookie: a.cookie } },
        { ...ctx.env, DB },
      );
      expect(res.status).toBe(200);
      expect(Ranking.parse(await res.json()).data.items).toHaveLength(1);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.filter((q) => /sessions|profiles/i.test(q))).toEqual([]);
    });
  });
});
