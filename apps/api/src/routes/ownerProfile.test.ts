import {
  ErrorEnvelopeSchema,
  OwnerProfileResponseSchema,
  OwnerArchiveResponseSchema,
  OwnerHallVisitResponseSchema,
  OwnerTitlesResponseSchema,
  PutOwnerTeamResponseSchema,
  PutOwnerTitleResponseSchema,
  TeamProfileResponseSchema,
  TeamRankResponseSchema,
  successEnvelope,
} from '@offside/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  careers,
  cupEntries,
  cups,
  ownerSeasonRecords,
  ownerHonors,
  ownerTitleAwards,
  ownerTitleProgress,
  appMeta,
  balanceVersions,
  guildMembers,
  guilds,
} from '../db/schema.js';
import { createTestD1, spyDb, syncCards, type TestD1 } from '../test/d1.js';
import { installFakeEdgeCache } from '../test/edgeCache.js';
import { callJson, issueGoogleCookie } from '../test/http.js';

const PutTeam = successEnvelope(PutOwnerTeamResponseSchema);
const OwnerRes = successEnvelope(OwnerProfileResponseSchema);
const HallRes = successEnvelope(OwnerHallVisitResponseSchema);
const MyRes = successEnvelope(OwnerTitlesResponseSchema);
const TitleRes = successEnvelope(PutOwnerTitleResponseSchema);
const TeamRes = successEnvelope(TeamProfileResponseSchema);
const RankRes = successEnvelope(TeamRankResponseSchema);
const AT = '2026-09-28T00:00:00.000Z';

describe('/v1/owners · /v1/owner/title (T-11-150 구단주 프로필 · 대표 칭호)', () => {
  let ctx: TestD1;
  beforeEach(async () => {
    ctx = await createTestD1();
    installFakeEdgeCache();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-30T00:00:00.000Z')); // 프리시즌(팀 시즌 0)
  });
  afterEach(async () => {
    vi.useRealTimers();
    await ctx.dispose();
  });

  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(ctx.env, method, path, opts);

  /** 은퇴 선수 한 명으로 프리시즌 팀을 만든 구단주. */
  async function owner(nickname: string) {
    const who = await issueGoogleCookie(ctx, { nickname });
    const id = crypto.randomUUID();
    await ctx.db.insert(careers).values({
      id,
      profileId: who.profileId,
      pos: 'FW',
      foot: '오른발',
      type: 'poacher',
      trait: 'late',
      startYear: 2026,
      status: 'retired',
      appVersion: '1.0.0',
      createdAt: AT,
      updatedAt: AT,
      retiredAt: AT,
      retireAge: 34,
      peak: 80,
      legendScore: 300,
      shirtNumber: 9,
      serviceSeason: 0,
    });
    await syncCards(ctx);
    const slots: (string | null)[] = Array(11).fill(null);
    slots[9] = id;
    const res = await call('PUT', '/v1/owner-team', {
      cookie: who.cookie,
      body: { name: `${nickname}FC`, manager: `${nickname}감독`, formation: '4-3-3', slots },
    });
    expect(res.status).toBe(200);
    return { ...who, team: PutTeam.parse(await res.json()).data.team };
  }

  /** 끝난 대회 성적(보상까지 끝난 것). */
  async function honor(
    who: { profileId: string; team: { id: string; name: string } },
    edition: number,
    stage: 'champion' | 'runnerup' | 'sf' | 'qf',
  ) {
    const id = `s1-${edition}`;
    if (edition > 1)
      await ctx.db.insert(cups).values({
        id,
        season: 1,
        edition,
        opensAt: `2026-1${edition}-01T00:00:00.000Z`,
        closesAt: `2026-1${edition}-02T00:00:00.000Z`,
        drawAt: `2026-1${edition}-03T00:00:00.000Z`,
        roundsJson: '[]',
        capacity: 64,
        minFilled: 8,
        createdAt: AT,
      });
    await ctx.db.insert(cupEntries).values({
      cupId: id,
      teamId: who.team.id,
      profileId: who.profileId,
      name: who.team.name,
      manager: '감독',
      ovr: 60,
      status: stage === 'champion' ? 'champion' : 'out',
      stage,
      rewardedAt: AT,
      createdAt: AT,
      updatedAt: AT,
    });
  }

  const putTitle = (cookie: string, title: string | null) =>
    call('PUT', '/v1/owner/title', { cookie, body: { title } });

  it('T-11-619 마감이 끝난 시즌의 순위 배지 · 최초 기록만 대표 칭호로 달 수 있다', async () => {
    const a = await owner('알파');
    vi.setSystemTime(new Date('2026-12-30T00:00:00.000Z')); // 프리시즌이 끝난 뒤
    const insert = (kind: 'achievements' | 'first' | 'wall-of-honor', band: number | null) =>
      ctx.db.insert(ownerHonors).values({
        profileId: a.profileId,
        season: 0,
        kind,
        band,
        rank: band,
        value: band === null ? 1 : null,
        grantedAt: AT,
      });
    await insert('achievements', 100);
    await insert('first', null);
    await insert('wall-of-honor', null);
    const put = (t: string) => putTitle(a.cookie, t);
    // 프리시즌 마감 집계가 끝나기 전에는 목록에 없고 달 수도 없다.
    expect((await put('honor-0-achievements-100')).status).toBe(409);
    await ctx.db
      .insert(appMeta)
      .values({ key: 'season-close:0', value: JSON.stringify({ step: 'done' }) });
    const my = MyRes.parse(
      await (await call('GET', '/v1/owner/title', { cookie: a.cookie })).json(),
    ).data;
    expect(my.titles).toEqual(
      expect.arrayContaining(['honor-0-achievements-100', 'honor-0-first']),
    );
    expect(my.titles.some((t) => t.includes('wall-of-honor'))).toBe(false);
    // 받지 않은 단계 · 달 수 없는 종류는 거절한다.
    expect((await put('honor-0-achievements-1')).status).toBe(409);
    expect((await put('honor-0-wall-of-honor')).status).toBe(400);
    expect((await put('honor-0-achievements-100')).status).toBe(200);
    const pub = OwnerRes.parse(
      await (await call('GET', `/v1/owners/by-team/${a.team.id}`)).json(),
    ).data;
    expect(pub.owner.title).toBe('honor-0-achievements-100');
  });

  it('팀 id로 남의 구단주 프로필을 보고, 받은 칭호 가운데서만 대표 칭호를 고른다', async () => {
    const a = await owner('알파');
    await honor(a, 1, 'champion');
    await honor(a, 2, 'sf');
    await honor(a, 3, 'qf');

    const pub = OwnerRes.parse(
      await (await call('GET', `/v1/owners/by-team/${a.team.id}`)).json(),
    ).data;
    expect(pub.mine).toBe(false);
    expect(pub.owner).toMatchObject({
      nickname: '알파',
      title: null,
      team: { id: a.team.id, name: '알파FC', manager: '알파감독', season: 0 },
      stats: { retired: 1, retiredNumbers: 0 },
    });
    expect(pub.owner.cupHonors.map((h) => h.stage)).toEqual(['qf', 'sf', 'champion']);

    const my = MyRes.parse(
      await (await call('GET', '/v1/owner/title', { cookie: a.cookie })).json(),
    ).data;
    expect(my).toMatchObject({
      title: null,
      // T-11-556 컵 3개 대회 최종 성적 → 컵 단골.
      titles: ['cup-1-champion', 'cup-2-sf', 'owner-founder', 'owner-cup-regular'],
      pinned: false,
      teamId: a.team.id,
    });

    // 받은 적 없는 칭호는 거절한다.
    const bad = await putTitle(a.cookie, 'cup-3-sf');
    expect(bad.status).toBe(409);
    expect(ErrorEnvelopeSchema.parse(await bad.json()).error.details).toMatchObject({
      reason: 'TITLE_NOT_OWNED',
    });

    const pick = await putTitle(a.cookie, 'cup-2-sf');
    expect(TitleRes.parse(await pick.json()).data).toEqual({ title: 'cup-2-sf', pinned: true });
    // 팀 프로필 · 랭킹에 붙는다.
    const team = TeamRes.parse(await (await call('GET', `/v1/teams/${a.team.id}`)).json()).data;
    expect(team.team.ownerTitle).toBe('cup-2-sf');
    const rank = RankRes.parse(await (await call('GET', '/v1/teams')).json()).data;
    expect(rank.items.find((t) => t.teamId === a.team.id)?.title).toBe('cup-2-sf');

    // 달지 않기 → 다시 자동(가장 좋은 칭호).
    expect(TitleRes.parse(await (await putTitle(a.cookie, 'none')).json()).data).toEqual({
      title: null,
      pinned: true,
    });
    expect(TitleRes.parse(await (await putTitle(a.cookie, null)).json()).data).toEqual({
      title: 'cup-1-champion',
      pinned: false,
    });
    const mine = OwnerRes.parse(
      await (await call('GET', `/v1/owners/by-team/${a.team.id}`, { cookie: a.cookie })).json(),
    ).data;
    expect(mine).toMatchObject({ mine: true, owner: { title: 'cup-1-champion' } });
  });

  describe('남의 명예관 (T-11-618)', () => {
    const honorRow = (profileId: string, season: number) => ({
      profileId,
      season,
      kind: 'achievements',
      band: 100,
      rank: 100,
      value: null,
      grantedAt: AT,
    });

    it('집계가 끝난 시즌의 배지와 받은 칭호만 주고, 진행도를 다시 세지 않는다', async () => {
      const a = await owner('알파');
      await honor(a, 1, 'champion');
      await honor(a, 3, 'qf');
      await ctx.db.insert(ownerHonors).values(honorRow(a.profileId, 0));
      await ctx.db.insert(ownerTitleAwards).values({
        profileId: a.profileId,
        titleId: 'owner-developer',
        criteriaVersion: 4,
        evidence: 10,
        earnedAt: AT,
      });
      const hall = async () =>
        HallRes.parse(await (await call('GET', `/v1/owners/by-team/${a.team.id}/hall`)).json())
          .data;

      // 시즌 0이 아직 마감 집계 전이라 배지는 없다. 8강은 칭호가 아니다.
      expect(await hall()).toEqual({
        honors: [],
        titles: ['cup-1-champion', 'owner-developer'],
      });
      expect(await ctx.db.select().from(ownerTitleProgress)).toEqual([]);

      await ctx.db.insert(appMeta).values({
        key: 'season-close:0',
        value: JSON.stringify({ step: 'done' }),
      });
      vi.setSystemTime(new Date('2026-12-30T00:00:00.000Z')); // 프리시즌이 끝난 뒤
      installFakeEdgeCache(); // 앞선 응답을 비운다
      expect((await hall()).honors).toMatchObject([{ kind: 'achievements', band: 100, rank: 100 }]);
      expect(await ctx.db.select().from(ownerTitleProgress)).toEqual([]);
    });

    it('받은 게 없어도 빈 목록으로 답하고, 없는 팀은 404', async () => {
      const a = await owner('베타');
      const res = await call('GET', `/v1/owners/by-team/${a.team.id}/hall`);
      expect(HallRes.parse(await res.json()).data).toEqual({ honors: [], titles: [] });
      const missing = await call('GET', `/v1/owners/by-team/tem_${crypto.randomUUID()}/hall`);
      expect(missing.status).toBe(404);
    });

    it('쿠키가 있어도 세션을 보지 않고, 같은 팀을 또 열면 DB를 부르지 않는다', async () => {
      const a = await owner('감마');
      const { DB, seen } = spyDb(ctx.env.DB);
      const env = { ...ctx.env, DB };
      const path = `/v1/owners/by-team/${a.team.id}/hall`;
      expect((await callJson(env, 'GET', path, { cookie: a.cookie })).status).toBe(200);
      expect(seen.filter((q) => /"sessions"/.test(q))).toEqual([]);
      expect(seen.length).toBeGreaterThan(0);
      const first = seen.length;
      expect((await callJson(env, 'GET', path, { cookie: a.cookie })).status).toBe(200);
      expect(seen.length).toBe(first);
    });
  });

  it('T-11-944 소속 길드를 싣고, 가려진 길드 · 길드가 꺼졌으면 싣지 않는다', async () => {
    const a = await owner('길드원');
    const guildOf = async () =>
      OwnerRes.parse(await (await call('GET', `/v1/owners/by-team/${a.team.id}`)).json()).data
        .guild;
    const gid = `gld_${crypto.randomUUID()}`;
    const emblem = { shape: 's', pattern: 'plain', text: 'FC', bg: '#1c4a35', fg: '#f0b437' };
    await ctx.db.insert(guilds).values({
      id: gid,
      name: '새벽축구회',
      nameKey: '새벽축구회',
      code: 'ABC123',
      emblemJson: JSON.stringify(emblem),
      lang: 'ko',
      joinMode: 'open',
      createdAt: AT,
      lastActiveAt: AT,
    });
    await ctx.db
      .insert(guildMembers)
      .values({ profileId: a.profileId, guildId: gid, role: 'member', joinedAt: AT, seenAt: AT });
    // 길드가 꺼져 있으면(활성 밸런스 없음) 싣지 않는다.
    expect(await guildOf()).toBeUndefined();
    await ctx.db.insert(balanceVersions).values({
      version: 1,
      status: 'active',
      note: '',
      valuesJson: JSON.stringify({ guildOpen: 1 }),
      createdBy: 'test',
      createdAt: AT,
      updatedAt: AT,
      activatedAt: AT,
    });
    expect(await guildOf()).toEqual({ id: gid, name: '새벽축구회', emblem });
    await ctx.db.update(guilds).set({ hidden: true });
    expect(await guildOf()).toBeUndefined();
  });

  it('없는 팀이면 404, 로그인 안 했으면 명예관을 못 연다', async () => {
    const res = await call('GET', `/v1/owners/by-team/tem_${crypto.randomUUID()}`);
    expect(res.status).toBe(404);
    expect((await call('GET', '/v1/owner/title')).status).toBe(401);
  });
});

describe('private owner archive', () => {
  it('works without a team, requires login, isolates owners and hides unfinished final scores', async () => {
    const ctx = await createTestD1();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-10T00:00:00.000Z'));
    try {
      const who = await issueGoogleCookie(ctx, { nickname: 'archive-owner' });
      const other = await issueGoogleCookie(ctx, { nickname: 'other-owner' });
      const record = {
        season: 0,
        players: 3,
        retired: 2,
        retiredNumbers: 0,
        wallOfHonor: 0,
        firsts: 0,
        achScore: 1500,
        createdAt: AT,
      };
      await ctx.db.insert(ownerSeasonRecords).values([
        { ...record, profileId: who.profileId },
        { ...record, profileId: other.profileId, achScore: 9999 },
      ]);
      await ctx.db
        .insert(ownerHonors)
        .values({ profileId: who.profileId, season: 0, kind: 'pioneer', value: 2, grantedAt: AT });
      const read = async () => {
        const r = await callJson(ctx.env, 'GET', '/v1/owner/archive', { cookie: who.cookie });
        expect(r.status).toBe(200);
        expect(r.headers.get('cache-control')).toContain('no-store');
        return successEnvelope(OwnerArchiveResponseSchema).parse(await r.json()).data;
      };
      const pending = await read();
      expect(pending.owner.team).toBeNull();
      expect(pending.owner.seasons.find((s) => s.season === 0)?.achScore).toBeNull();
      expect(pending.pendingSeasons).toContain(0);
      expect(pending.honors).toEqual([]);
      expect(pending.owner.seasons.some((s) => s.season === 1 && !s.closed)).toBe(true);
      await ctx.db.insert(appMeta).values({
        key: 'season-close:0',
        value: JSON.stringify({ step: 'done', cutoff: '2026-10-05T15:00:00.000Z' }),
      });
      const ready = await read();
      expect(ready.owner.seasons.find((s) => s.season === 0)?.achScore).toBe(1500);
      expect(ready.honors).toHaveLength(1);
      expect(ready.pendingSeasons).toEqual([]);
      const guest = await callJson(ctx.env, 'GET', '/v1/owner/archive');
      expect(guest.status).not.toBe(200);
    } finally {
      vi.useRealTimers();
      await ctx.dispose();
    }
  });
});
