import { GuildIdResponseSchema, GuildMeResponseSchema, successEnvelope } from '@offside/contracts';
import { guildRoomName, type ChatServerEvent } from '@offside/contracts/chat';
import {
  guildMissionCap,
  guildMissionOf,
  guildMissionTargets,
  guildStageReward,
  guildWeekEnd,
  guildWeekOf,
  guildWeekStart,
} from '@offside/contracts/guild';
import { teamSeasonAt } from '@offside/contracts/service-seasons';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runGuildWeeks, resetGuildWeeksMemo } from '../cron/guildWeeks.js';
import {
  balanceVersions,
  careers,
  guildWeekMembers,
  guildWeeks,
  notifications,
  ownerItems,
  ownerTeams,
  profiles,
} from '../db/schema.js';
import { touchLastSeen } from '../db/repos/profiles.js';
import { fakeRoom } from '../test/chatRoom.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import {
  callJson,
  issueCookie,
  issueGoogleCookie,
  putSeasonsFor,
  RETIREMENT,
  seasonBody,
} from '../test/http.js';
import { missionCounts } from './guildMission.js';

const Created = successEnvelope(GuildIdResponseSchema);
const Me = successEnvelope(GuildMeResponseSchema);
const EMBLEM = { shape: 's', pattern: 'plain', text: 'FC', bg: '#1c4a35', fg: '#f0b437' };
const DAY = 86_400_000;
/** 지난주(월 2026-11-30 04:00 KST 시작)와 결과 알림 시각(월 2026-12-07 12:00 KST). */
const WEEK = '2026-11-30';
const RESULT_AT = '2026-12-07T03:00:00.000Z';

describe('길드 주간 미션 계산 (T-11-860e)', () => {
  it('주는 월요일 04:00 KST(일요일 19:00 UTC)에 바뀐다', () => {
    expect(guildWeekOf('2026-11-29T18:59:59.000Z')).toBe('2026-11-23');
    expect(guildWeekOf('2026-11-29T19:00:00.000Z')).toBe(WEEK);
    expect(guildWeekOf('2026-12-06T18:59:59.000Z')).toBe(WEEK);
    expect(guildWeekStart(WEEK)).toBe('2026-11-29T19:00:00.000Z');
    expect(guildWeekEnd(WEEK)).toBe('2026-12-06T19:00:00.000Z');
  });

  it('미션은 주마다 돌고, 목표는 인원(5~20명)에 맞춰 줄며 한 사람 몫은 3단계의 20%다', () => {
    expect(guildMissionOf(WEEK)).toBe('seasons');
    expect(guildMissionOf('2026-12-07')).toBe('retire');
    expect(guildMissionOf('2026-11-23')).toBe('positions');
    expect(guildMissionTargets('seasons', 20)).toEqual([300, 700, 1200]);
    expect(guildMissionTargets('seasons', 1)).toEqual(guildMissionTargets('seasons', 5));
    expect(guildMissionTargets('legend', 5)).toEqual([1, 2, 4]);
    expect(guildMissionCap([300, 700, 1200])).toBe(240);
  });

  it('보상은 단계만큼 쌓이고 밸런스 상한을 넘지 않는다', () => {
    const caps = { scout: 1, reroll: 2 };
    expect(guildStageReward(0, caps)).toEqual({ scout: 0, reroll: 0 });
    expect(guildStageReward(1, caps)).toEqual({ scout: 1, reroll: 0 });
    expect(guildStageReward(3, caps)).toEqual({ scout: 1, reroll: 2 });
    expect(guildStageReward(3, { scout: 0, reroll: 1 })).toEqual({ scout: 0, reroll: 1 });
  });

  it('그 주 시작 전부터 길드원이고 가입 3일이 지나야 기여가 인정된다', () => {
    const now = '2026-12-03T03:00:00.000Z';
    expect(missionCounts({ joined_at: '2026-11-20T00:00:00.000Z' }, now)).toBe(true);
    // 주 중간 합류는 다음 주부터.
    expect(missionCounts({ joined_at: '2026-12-01T00:00:00.000Z' }, now)).toBe(false);
    // 주 시작 직전 합류는 3일이 지나야.
    const joined = '2026-11-29T18:00:00.000Z';
    expect(missionCounts({ joined_at: joined }, '2026-11-30T00:00:00.000Z')).toBe(false);
    expect(
      missionCounts({ joined_at: joined }, new Date(Date.parse(joined) + 3 * DAY).toISOString()),
    ).toBe(true);
  });
});

describe('길드 방 미션 집계 (T-11-860e)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const room = () => fakeRoom().named(guildRoomName('g1'));

  it('같은 키는 한 번만, 한 사람 몫은 상한까지만 센다', () => {
    const { room: r } = room();
    const add = (profileId: string, key: string) =>
      r.missionAdd({ week: WEEK, profileId, members: 5, activity: { kind: 'season', key } });
    add('a', 's:1:2026');
    add('a', 's:1:2026');
    expect(r.missionState(WEEK, 5, 'a')).toMatchObject({ progress: 1, mine: 1 });
    const cap = r.missionState(WEEK, 5, 'a').cap;
    for (let i = 0; i < cap + 5; i++) add('a', `s:2:${i}`);
    expect(r.missionState(WEEK, 5, 'a').mine).toBe(cap);
    // 은퇴는 시즌 미션에 세지 않는다.
    r.missionAdd({
      week: WEEK,
      profileId: 'b',
      members: 5,
      activity: { kind: 'retire', key: 'r:1', legend: true, pos: 'ST' },
    });
    expect(r.missionState(WEEK, 5, 'b').mine).toBe(0);
  });

  it('목표는 그 주 처음 정한 인원으로 굳고, 단계가 오르면 방에 알림 줄을 한 번 올린다', async () => {
    const { room: r, sockets } = room();
    // 5명 기준 1단계 목표 75.
    const [first] = guildMissionTargets('seasons', 5);
    const people = Math.ceil(first / guildMissionCap(guildMissionTargets('seasons', 5)));
    let stageUps = 0;
    for (let p = 0; p < people; p++)
      for (let i = 0; i < guildMissionCap(guildMissionTargets('seasons', 5)); i++)
        if (
          r.missionAdd({
            week: WEEK,
            profileId: `p${p}`,
            members: p === 0 ? 5 : 20,
            activity: { kind: 'season', key: `s:${p}:${i}` },
          })
        )
          stageUps++;
    expect(sockets).toEqual([]);
    const s = r.missionState(WEEK, 20, 'p0');
    expect(s.targets).toEqual(guildMissionTargets('seasons', 5));
    expect(s.stage).toBeGreaterThanOrEqual(1);
    expect(stageUps).toBe(s.stage);
    const closed = r.missionClose(WEEK, 20);
    expect(closed).toMatchObject({ mission: 'seasons', stage: s.stage, progress: s.progress });
    expect(closed.people).toHaveLength(people);
    // 다시 불러도 같은 값.
    expect(r.missionClose(WEEK, 20)).toEqual(closed);
  });

  it('포지션 미션은 길드 전체에서 포지션마다 한 번 센다', () => {
    const { room: r } = room();
    const week = '2026-11-23';
    const retire = (profileId: string, key: string, pos: string) =>
      r.missionAdd({
        week,
        profileId,
        members: 20,
        activity: { kind: 'retire', key, legend: false, pos },
      });
    retire('a', 'r:1', 'ST');
    retire('b', 'r:2', 'ST');
    retire('b', 'r:3', 'GK');
    expect(r.missionState(week, 20, 'a')).toMatchObject({
      mission: 'positions',
      progress: 2,
      mine: 1,
    });
    expect(r.missionState(week, 20, 'b').mine).toBe(1);
  });
});

describe('길드 주간 마감 · 보상 받기 (T-11-860e)', () => {
  let ctx: TestD1;
  let chat: ReturnType<typeof fakeRoom>;
  let env: TestD1['env'];
  const balance = (values: Record<string, number>) =>
    ctx.db.insert(balanceVersions).values({
      version: 1,
      status: 'active',
      note: '',
      valuesJson: JSON.stringify(values),
      createdBy: 'test',
      createdAt: '2026-09-29T00:00:00.000Z',
      updatedAt: '2026-09-29T00:00:00.000Z',
      activatedAt: '2026-09-29T00:00:00.000Z',
    });
  beforeEach(async () => {
    ctx = await createTestD1();
    chat = fakeRoom();
    env = { ...ctx.env, CHAT: chat.ns };
    resetGuildWeeksMemo();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T00:00:00.000Z'));
  });
  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    await ctx.dispose();
  });
  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(env, method, path, opts);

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
      body: { name: `${nickname}축구회`, emblem: EMBLEM, lang: 'ko' },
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
  /** 길드 방에 지난주 시즌 기여를 n만큼 넣는다. */
  const contribute = (guildId: string, profileId: string, n: number) => {
    const r = chat.named(guildRoomName(guildId)).room;
    for (let i = 0; i < n; i++)
      r.missionAdd({
        week: WEEK,
        profileId,
        members: 2,
        activity: { kind: 'season', key: `s:${profileId}:${i}` },
      });
  };
  const targets = guildMissionTargets('seasons', 2);
  const stage1 = targets[0];
  /** 상한 때문에 혼자는 못 채운다 — 프로필 없는 길드원 몫으로 total까지 채운다(마감 때 D1에는 남지 않는다). */
  const fill = (guildId: string, total: number) => {
    const cap = guildMissionCap(targets);
    for (let k = 0; total > 0; k++) {
      contribute(guildId, `ghost${k}`, Math.min(cap, total));
      total -= cap;
    }
  };

  it('마감은 길드마다 한 번 굳히고, 정오 뒤 알림은 한 번만 남기며 다시 돌려도 쓰지 않는다', async () => {
    await balance({ guildOpen: 1 });
    const a = await leader('가');
    const b = await member(a.guildId, '나');
    contribute(a.guildId, a.profileId, 3);
    contribute(a.guildId, b.profileId, 1);
    fill(a.guildId, stage1 - 4);

    // 월 04:00 KST 전에는 이번 주가 끝나지 않았다(그 전 주 2026-11-23은 길드가 있었지만 활동이 없다).
    vi.setSystemTime(new Date('2026-12-06T20:00:00.000Z'));
    const closed = await runGuildWeeks(env, Date.now());
    expect(closed).toEqual({ week: WEEK, closed: 1 });
    const rows = await ctx.db.select().from(guildWeeks);
    expect(rows).toEqual([
      expect.objectContaining({ guildId: a.guildId, week: WEEK, stage: 1, progress: stage1 }),
    ]);
    const people = await ctx.db.select().from(guildWeekMembers);
    expect(people.map((p) => [p.profileId, p.contribution]).sort()).toEqual(
      [
        [a.profileId, 3],
        [b.profileId, 1],
      ].sort(),
    );
    // 정오 전에는 알림이 없다.
    expect(await runGuildWeeks(env, Date.now())).toBeNull();
    expect(await ctx.db.select().from(notifications)).toEqual([]);

    vi.setSystemTime(new Date(RESULT_AT));
    expect(await runGuildWeeks(env, Date.now())).toEqual({ week: WEEK, pushed: 2 });
    const sent = await ctx.db.select().from(notifications);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ sourceKey: `guild-week:${WEEK}`, topic: 'reward' });
    // 다른 아이솔레이트가 다시 돌려도 쓰지 않는다.
    resetGuildWeeksMemo();
    expect(await runGuildWeeks(env, Date.now())).toBeNull();
    expect(await ctx.db.select().from(notifications)).toHaveLength(2);
    expect(await ctx.db.select().from(guildWeeks)).toHaveLength(1);
  });

  it('길드가 꺼져 있으면 마감도 하지 않는다', async () => {
    await balance({ guildOpen: 0 });
    vi.setSystemTime(new Date(RESULT_AT));
    expect(await runGuildWeeks(env, Date.now())).toBeNull();
  });

  it('보상은 로그인 구단주가 한 번만 받고, 상한 밸런스를 따른다', async () => {
    await balance({ guildOpen: 1, guildRewardReroll: 1 });
    const a = await leader('가');
    contribute(a.guildId, a.profileId, 1);
    fill(a.guildId, targets[2] - 1);
    vi.setSystemTime(new Date(RESULT_AT));
    await runGuildWeeks(env, Date.now());
    expect((await ctx.db.select().from(guildWeeks))[0]?.stage).toBe(3);

    const me = Me.parse(await (await call('GET', '/v1/guilds/me', { cookie: a.cookie })).json());
    expect(me.data.reward).toMatchObject({ week: WEEK, stage: 3, scout: 1, reroll: 1 });
    expect(me.data.mission).toMatchObject({ week: '2026-12-07', mission: 'retire' });

    const anon = await issueCookie(ctx);
    const denied = await call('POST', `/v1/guilds/missions/${WEEK}/claim`, { cookie: anon.cookie });
    expect(denied.status).toBe(403);

    const res = await call('POST', `/v1/guilds/missions/${WEEK}/claim`, { cookie: a.cookie });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: unknown }).data).toEqual({ scout: 1, reroll: 1 });
    const again = await call('POST', `/v1/guilds/missions/${WEEK}/claim`, { cookie: a.cookie });
    expect(again.status).toBe(409);
    const items = await ctx.db
      .select()
      .from(ownerItems)
      .where(eq(ownerItems.profileId, a.profileId));
    expect(Object.fromEntries(items.map((i) => [i.item, i.qty]))).toEqual({ scout: 1, reroll: 1 });
    const row = await ctx.db
      .select()
      .from(guildWeekMembers)
      .where(and(eq(guildWeekMembers.week, WEEK), eq(guildWeekMembers.profileId, a.profileId)));
    expect(row[0]?.claimedAt).toBe(RESULT_AT);
    const after = Me.parse(await (await call('GET', '/v1/guilds/me', { cookie: a.cookie })).json());
    expect(after.data.reward).toBeNull();
  });

  it('기여가 없거나 받을 기간이 지난 보상은 없다', async () => {
    await balance({ guildOpen: 1 });
    const a = await leader('가');
    vi.setSystemTime(new Date(RESULT_AT));
    await runGuildWeeks(env, Date.now());
    expect(
      (await call('POST', `/v1/guilds/missions/${WEEK}/claim`, { cookie: a.cookie })).status,
    ).toBe(404);
    expect((await call('POST', '/v1/guilds/missions/bad/claim', { cookie: a.cookie })).status).toBe(
      404,
    );

    await ctx.db.insert(guildWeeks).values({
      guildId: a.guildId,
      week: '2026-11-16',
      mission: 'retire',
      progress: 99,
      stage: 3,
      members: 1,
      closedAt: RESULT_AT,
    });
    await ctx.db.insert(guildWeekMembers).values({
      week: '2026-11-16',
      profileId: a.profileId,
      guildId: a.guildId,
      contribution: 5,
    });
    expect(
      (await call('POST', '/v1/guilds/missions/2026-11-16/claim', { cookie: a.cookie })).status,
    ).toBe(404);
  });

  it('단계가 오르면 길드 채팅에 미션 알림 줄이 남는다', async () => {
    await balance({ guildOpen: 1 });
    const a = await leader('가');
    const t = await call('POST', '/v1/guilds/chat/ticket', { cookie: a.cookie });
    const { ticket } = ((await t.json()) as { data: { ticket: string } }).data;
    const named = chat.named(guildRoomName(a.guildId));
    await named.room.fetch(
      new Request(`http://api.test/v1/chat/ws?guild=${a.guildId}&t=${ticket}`),
    );
    const ws = named.sockets.at(-1)!;
    fill(a.guildId, stage1);
    const lines = ws.sent.filter((e) => (e as { t: string }).t === 'msg') as Extract<
      ChatServerEvent,
      { t: 'msg' }
    >[];
    expect(lines.map((l) => l.m.system)).toEqual([{ kind: 'mission', stage: 1 }]);
  });

  it('시즌 업로드는 응답 뒤 길드 방에 세고, 주 중간 합류자 · 꺼진 길드는 세지 않는다', async () => {
    await balance({ guildOpen: 1 });
    const a = await leader('가');
    vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'));
    const b = await member(a.guildId, '나');
    const put = (cookie: string, id: string) =>
      call('PUT', `/v1/careers/${id}/seasons/2026`, { cookie, body: seasonBody() });
    const id = crypto.randomUUID();
    expect((await put(a.cookie, id)).status).toBe(200);
    expect((await put(a.cookie, id)).status).toBe(200);
    expect((await put(b.cookie, crypto.randomUUID())).status).toBe(200);
    await new Promise((r) => setTimeout(r, 20));
    const r = chat.named(guildRoomName(a.guildId)).room;
    expect(r.missionState(WEEK, 2, a.profileId)).toMatchObject({ progress: 1, mine: 1 });
    expect(r.missionState(WEEK, 2, b.profileId).mine).toBe(0);
  });

  // T-11-995 업로드만 하던 길드원이 '14일 넘게 접속 안 함'으로 보여 이번 주 기여에도 자리 정리로 내보내지던 빈틈.
  it('길드원이 시즌을 올리면 프로필 접속 기록을 한 시간에 한 번 남기고, 길드원이 아니면 쓰지 않는다', async () => {
    await balance({ guildOpen: 1 });
    const a = await leader('가');
    const loner = await issueGoogleCookie(ctx, { nickname: '홀로' });
    const old = '2026-11-01T00:00:00.000Z';
    await ctx.db.update(profiles).set({ lastSeenAt: old });
    const seenOf = async (id: string) =>
      (await ctx.db.select().from(profiles).where(eq(profiles.id, id)))[0]?.lastSeenAt;
    const put = (cookie: string) =>
      call('PUT', `/v1/careers/${crypto.randomUUID()}/seasons/2026`, {
        cookie,
        body: seasonBody(),
      });

    vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'));
    expect((await put(a.cookie)).status).toBe(200);
    expect((await put(loner.cookie)).status).toBe(200);
    await vi.waitFor(async () =>
      expect(await seenOf(a.profileId)).toBe('2026-12-02T00:00:00.000Z'),
    );
    expect(await seenOf(loner.profileId)).toBe(old);

    // 한 시간 안의 다음 업로드는 다시 쓰지 않고, 한 시간이 지나면 다시 쓴다.
    vi.setSystemTime(new Date('2026-12-02T00:30:00.000Z'));
    expect((await put(a.cookie)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 20));
    expect(await seenOf(a.profileId)).toBe('2026-12-02T00:00:00.000Z');
    vi.setSystemTime(new Date('2026-12-02T01:00:00.000Z'));
    expect((await put(a.cookie)).status).toBe(200);
    await vi.waitFor(async () =>
      expect(await seenOf(a.profileId)).toBe('2026-12-02T01:00:00.000Z'),
    );
    // 밀린 업로드가 옛 기록을 읽고 늦게 와도 더 새로운 기록을 덮지 않는다.
    await touchLastSeen(ctx.db, a.profileId, '2026-12-02T00:59:00.000Z');
    expect(await seenOf(a.profileId)).toBe('2026-12-02T01:00:00.000Z');
  });

  it('첫 은퇴도 접속 기록을 남긴다. 이번 주에 가입해 미션에 세지 않는 길드원도 기록만 남는다', async () => {
    await balance({ guildOpen: 1 });
    const a = await leader('가');
    // 2026-11-23 주(포지션 미션) 한가운데에 가입한 길드원.
    const at = '2026-11-24T00:00:00.000Z';
    vi.setSystemTime(new Date(at));
    const b = await member(a.guildId, '나');
    const r = chat.named(guildRoomName(a.guildId)).room;
    const retire = async (who: { cookie: string; profileId: string }) => {
      const id = crypto.randomUUID();
      await putSeasonsFor(env, who.cookie, id);
      await new Promise((done) => setTimeout(done, 20));
      await ctx.db
        .update(profiles)
        .set({ lastSeenAt: '2026-11-01T00:00:00.000Z' })
        .where(eq(profiles.id, who.profileId));
      vi.setSystemTime(new Date(at));
      const res = await call('PUT', `/v1/careers/${id}/retirement`, {
        cookie: who.cookie,
        body: RETIREMENT,
      });
      expect(res.status).toBe(200);
      await vi.waitFor(async () => {
        const [row] = await ctx.db.select().from(profiles).where(eq(profiles.id, who.profileId));
        expect(row?.lastSeenAt).toBe(at);
      });
    };
    await retire(a);
    await vi.waitFor(() => expect(r.missionState('2026-11-23', 2, a.profileId).mine).toBe(1));
    await retire(b);
    await new Promise((done) => setTimeout(done, 20));
    expect(r.missionState('2026-11-23', 2, b.profileId).mine).toBe(0);
  });

  it('길드가 꺼져 있으면 업로드해도 프로필 접속 기록을 쓰지 않는다', async () => {
    await balance({ guildOpen: 1 });
    const a = await leader('가');
    await ctx.db.update(balanceVersions).set({ valuesJson: JSON.stringify({ guildOpen: 0 }) });
    const old = '2026-11-01T00:00:00.000Z';
    await ctx.db.update(profiles).set({ lastSeenAt: old });
    vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'));
    const res = await call('PUT', `/v1/careers/${crypto.randomUUID()}/seasons/2026`, {
      cookie: a.cookie,
      body: seasonBody(),
    });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 20));
    const [row] = await ctx.db.select().from(profiles).where(eq(profiles.id, a.profileId));
    expect(row?.lastSeenAt).toBe(old);
  });

  // T-11-860i 오픈 첫 주 예외: 첫 주(월 2026-12-07 04:00 KST 시작) 12-10 04:00 KST 전에 가입한 길드원은 바로 인정한다.
  describe('오픈 첫 주 예외 (T-11-860i)', () => {
    const launchOn = { guildOpen: 1, guildLaunchWeek: 20261207, guildLaunchJoinBy: 2026121004 };
    const put = (cookie: string) =>
      call('PUT', `/v1/careers/${crypto.randomUUID()}/seasons/2026`, {
        cookie,
        body: seasonBody(),
      });
    const settle = () => new Promise((r) => setTimeout(r, 20));
    /** 길드 방에 들어간 기여 수(미션 종류와 상관없이 세기 호출만 본다). */
    const watch = (guildId: string) => {
      const spy = vi.spyOn(chat.named(guildRoomName(guildId)).room, 'missionAdd');
      return (profileId: string) =>
        spy.mock.calls.filter(([a]) => a.profileId === profileId).length;
    };
    const meCounts = async (cookie: string) =>
      Me.parse(await (await call('GET', '/v1/guilds/me', { cookie })).json()).data.mission?.counts;

    it('12-10 04:00 KST 직전 가입은 첫 주 기여가 인정되고, 직후 가입은 아니다', async () => {
      await balance(launchOn);
      vi.setSystemTime(new Date('2026-12-08T03:00:00.000Z')); // 12-08(화) 12:00 KST 오픈
      const a = await leader('가');
      const added = watch(a.guildId);
      vi.setSystemTime(new Date('2026-12-09T18:59:59.000Z'));
      const b = await member(a.guildId, '나');
      vi.setSystemTime(new Date('2026-12-09T19:00:00.000Z'));
      const c = await member(a.guildId, '다');
      vi.setSystemTime(new Date('2026-12-10T03:00:00.000Z'));
      for (const who of [a, b, c]) expect((await put(who.cookie)).status).toBe(200);
      await settle();
      expect([added(a.profileId), added(b.profileId), added(c.profileId)]).toEqual([1, 1, 0]);
      expect(await meCounts(b.cookie)).toBe(true);
      expect(await meCounts(c.cookie)).toBe(false);
    });

    it('첫 주에 다른 길드에서 나와 옮겨 온 길드원은 예외로 인정하지 않는다', async () => {
      await balance(launchOn);
      vi.setSystemTime(new Date('2026-12-08T03:00:00.000Z'));
      const a = await leader('가');
      const z = await leader('하');
      const added = watch(z.guildId);
      const d = await member(a.guildId, '라');
      expect((await call('POST', '/v1/guilds/leave', { cookie: d.cookie })).status).toBe(204);
      vi.setSystemTime(new Date('2026-12-09T04:00:00.000Z')); // 쿨다운 24시간 뒤, 마감 전
      expect(
        (await call('POST', `/v1/guilds/${z.guildId}/join`, { cookie: d.cookie })).status,
      ).toBe(200);
      expect((await put(d.cookie)).status).toBe(200);
      await settle();
      expect(added(d.profileId)).toBe(0);
      expect(await meCounts(d.cookie)).toBe(false);
    });

    it('첫 주가 지나면 기본 규칙으로 돌아간다', async () => {
      await balance(launchOn);
      vi.setSystemTime(new Date('2026-12-08T03:00:00.000Z'));
      const a = await leader('가');
      const added = watch(a.guildId);
      vi.setSystemTime(new Date('2026-12-09T19:00:00.000Z'));
      const c = await member(a.guildId, '다'); // 마감 직후 가입: 첫 주는 빠지고 다음 주부터
      vi.setSystemTime(new Date('2026-12-15T03:00:00.000Z')); // 둘째 주(12-14 시작)
      const e = await member(a.guildId, '마'); // 둘째 주 중간 합류
      for (const who of [a, c, e]) expect((await put(who.cookie)).status).toBe(200);
      await settle();
      expect([added(a.profileId), added(c.profileId), added(e.profileId)]).toEqual([1, 1, 0]);
    });

    it('키가 비어 있으면 첫 주에도 기본 규칙 그대로다', async () => {
      await balance({ guildOpen: 1 });
      vi.setSystemTime(new Date('2026-12-08T03:00:00.000Z'));
      const a = await leader('가');
      const added = watch(a.guildId);
      const b = await member(a.guildId, '나');
      vi.setSystemTime(new Date('2026-12-10T03:00:00.000Z'));
      for (const who of [a, b]) expect((await put(who.cookie)).status).toBe(200);
      await settle();
      expect([added(a.profileId), added(b.profileId)]).toEqual([0, 0]);
      expect(await meCounts(b.cookie)).toBe(false);
    });
  });

  it('같은 순간에 두 번 받아도 아이템은 한 번만 들어간다', async () => {
    await balance({ guildOpen: 1 });
    const a = await leader('가');
    contribute(a.guildId, a.profileId, 1);
    fill(a.guildId, targets[2] - 1);
    vi.setSystemTime(new Date(RESULT_AT));
    await runGuildWeeks(env, Date.now());
    const [x, y] = await Promise.all([
      call('POST', `/v1/guilds/missions/${WEEK}/claim`, { cookie: a.cookie }),
      call('POST', `/v1/guilds/missions/${WEEK}/claim`, { cookie: a.cookie }),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const items = await ctx.db
      .select()
      .from(ownerItems)
      .where(eq(ownerItems.profileId, a.profileId));
    expect(Object.fromEntries(items.map((i) => [i.item, i.qty]))).toEqual({ scout: 1, reroll: 2 });
  });

  it('상한을 0으로 내리면 보상 카드 · 알림 · 받기가 모두 없다', async () => {
    await balance({ guildOpen: 1, guildRewardScout: 0, guildRewardReroll: 0 });
    const a = await leader('가');
    contribute(a.guildId, a.profileId, 1);
    fill(a.guildId, targets[2] - 1);
    vi.setSystemTime(new Date(RESULT_AT));
    await runGuildWeeks(env, Date.now());
    expect(await runGuildWeeks(env, Date.now())).toEqual({ week: WEEK, pushed: 0 });
    expect(await ctx.db.select().from(notifications)).toEqual([]);
    const me = Me.parse(await (await call('GET', '/v1/guilds/me', { cookie: a.cookie })).json());
    expect(me.data.reward).toBeNull();
    expect(
      (await call('POST', `/v1/guilds/missions/${WEEK}/claim`, { cookie: a.cookie })).status,
    ).toBe(404);
  });

  it('길드를 떠나도 지난주 보상은 받을 수 있다', async () => {
    await balance({ guildOpen: 1 });
    const a = await leader('가');
    const b = await member(a.guildId, '나');
    contribute(a.guildId, b.profileId, 1);
    fill(a.guildId, stage1 - 1);
    vi.setSystemTime(new Date(RESULT_AT));
    await runGuildWeeks(env, Date.now());
    expect((await call('POST', '/v1/guilds/leave', { cookie: b.cookie })).status).toBe(204);
    const me = Me.parse(await (await call('GET', '/v1/guilds/me', { cookie: b.cookie })).json());
    expect(me.data.guild).toBeNull();
    expect(me.data.reward).toMatchObject({ week: WEEK, stage: 1, scout: 1, reroll: 0 });
    expect(
      (await call('POST', `/v1/guilds/missions/${WEEK}/claim`, { cookie: b.cookie })).status,
    ).toBe(200);
  });

  it('한 길드 방이 실패해도 다른 길드는 굳히고, 포기 시각 뒤에는 마감을 끝낸다', async () => {
    await balance({ guildOpen: 1 });
    const a = await leader('가');
    const c2 = await leader('다');
    const bad = chat.named(guildRoomName(a.guildId)).room;
    vi.spyOn(bad, 'missionClose').mockImplementation(() => {
      throw new Error('boom');
    });
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.setSystemTime(new Date('2026-12-06T20:00:00.000Z'));
    expect(await runGuildWeeks(env, Date.now())).toEqual({ week: WEEK, closed: 1 });
    expect((await ctx.db.select().from(guildWeeks)).map((r) => r.guildId)).toEqual([c2.guildId]);
    // 아직 마감이 끝나지 않아 다음 cron이 다시 한다.
    expect(await runGuildWeeks(env, Date.now())).toEqual({ week: WEEK, closed: 0 });
    vi.setSystemTime(new Date('2026-12-07T01:00:00.000Z'));
    expect(await runGuildWeeks(env, Date.now())).toEqual({ week: WEEK, closed: 1 });
    expect(await runGuildWeeks(env, Date.now())).toBeNull();
    err.mockRestore();
  });

  it('이미 있던 시즌을 다시 올리면 세지 않는다', async () => {
    await balance({ guildOpen: 1 });
    const a = await leader('가');
    const id = crypto.randomUUID();
    vi.setSystemTime(new Date('2026-11-25T00:00:00.000Z'));
    expect(
      (
        await call('PUT', `/v1/careers/${id}/seasons/2026`, {
          cookie: a.cookie,
          body: seasonBody(),
        })
      ).status,
    ).toBe(200);
    vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'));
    expect(
      (
        await call('PUT', `/v1/careers/${id}/seasons/2026`, {
          cookie: a.cookie,
          body: seasonBody(),
        })
      ).status,
    ).toBe(200);
    await new Promise((r) => setTimeout(r, 20));
    const r = chat.named(guildRoomName(a.guildId)).room;
    expect(r.missionState(WEEK, 1, a.profileId).mine).toBe(0);
  });
});
