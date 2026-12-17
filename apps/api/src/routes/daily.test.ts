import {
  DailyMeResponseSchema,
  DailyStartResponseSchema,
  DailyTodayResponseSchema,
  successEnvelope,
} from '@offside/contracts';
import { ENGINE_REV } from '@offside/game/engine-rev';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { prepareDailyChallenge } from '../daily/cron.js';
import { balanceVersions, dailyChallenges, dailyRuns } from '../db/schema.js';
import { createTestD1, spyDb, type TestD1 } from '../test/d1.js';
import { callJson, issueCookie, issueGoogleCookie } from '../test/http.js';

const Today = successEnvelope(DailyTodayResponseSchema);
const Start = successEnvelope(DailyStartResponseSchema);
const Me = successEnvelope(DailyMeResponseSchema);
// 한국 시각 12월 1일 낮 12시.
const NOW = '2026-12-01T03:00:00.000Z';
const DAY = '2026-12-01';
const CID = '00000000-0000-4000-8000-0000000000aa';

const summary = {
  retireAge: 35,
  seasons: 17,
  peak: 88,
  apps: 500,
  goals: 120,
  assists: 60,
  trophies: 4,
  clubs: ['k1-ulsan', 'epl-ars'],
};

describe('오늘의 커리어 API (T-11-865)', () => {
  let ctx: TestD1;
  let v = 0;
  beforeEach(async () => {
    ctx = await createTestD1();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
    v = 0;
  });
  afterEach(async () => {
    vi.useRealTimers();
    await ctx.dispose();
  });

  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(ctx.env, method, path, opts);
  /** 활성 밸런스 버전을 새로 건다(이전 활성은 archived). */
  async function balance(values: Record<string, number>) {
    await ctx.db
      .update(balanceVersions)
      .set({ status: 'archived' })
      .where(eq(balanceVersions.status, 'active'));
    await ctx.db.insert(balanceVersions).values({
      version: ++v,
      status: 'active',
      note: '',
      valuesJson: JSON.stringify(values),
      createdBy: 'test',
      createdAt: NOW,
      updatedAt: NOW,
      activatedAt: NOW,
    });
  }
  const open = () => balance({ dailyOpen: 1, potMean: 77 });
  const today = async () => Today.parse(await (await call('GET', '/v1/daily/today')).json()).data;
  const start = (cookie: string, rev = ENGINE_REV) =>
    call('POST', `/v1/daily/${DAY}/start`, { cookie, body: { rev } });
  const journal = (seed: number, over: Record<string, unknown> = {}) => ({
    v: 1,
    rev: ENGINE_REV,
    day: DAY,
    seed,
    cid: CID,
    name: '오늘선수',
    number: 10,
    ops: [{ t: 'phase', tr: 'rest' }, { t: 'retire' }],
    ...over,
  });
  async function play(cookie: string, score: number, over: Record<string, unknown> = {}) {
    const s = Start.parse(await (await start(cookie)).json()).data;
    return call('POST', `/v1/daily/${DAY}/finish`, {
      cookie,
      body: {
        runId: s.runId,
        rev: ENGINE_REV,
        score,
        summary,
        journal: journal(s.challenge.seed),
        ...over,
      },
    });
  }

  it('닫혀 있으면 시드를 공개하지 않고 도전을 받지 않는다', async () => {
    expect(await today()).toMatchObject({ day: DAY, open: false, challenge: null, players: 0 });
    const { cookie } = await issueCookie(ctx);
    const res = await start(cookie);
    expect(res.status).toBe(404);
    expect(await ctx.db.select().from(dailyChallenges)).toEqual([]);
  });

  it('공개 today는 쿠키가 있어도 세션 · 프로필을 읽지 않는다', async () => {
    await open();
    const { cookie } = await issueCookie(ctx);
    const { DB, seen } = spyDb(ctx.env.DB);
    const res = await createApp().request(
      '/v1/daily/today',
      { headers: { Cookie: cookie } },
      { ...ctx.env, DB },
    );
    expect(res.status).toBe(200);
    expect(seen.filter((q) => /"sessions"|from "profiles"|"profiles"\."id" = \?/.test(q))).toEqual(
      [],
    );
  });

  it('그날 챌린지는 한 번만 만들고, 뒤에 밸런스가 바뀌어도 그날 값은 그대로다', async () => {
    await open();
    // 공개 today는 만들지 않는다(준비 중).
    expect(await today()).toMatchObject({ open: true, challenge: null });
    expect(await ctx.db.select().from(dailyChallenges)).toEqual([]);
    expect(await prepareDailyChallenge(ctx.env, Date.parse(NOW))).toBe('created');
    // 엣지 캐시는 테스트 환경에 없어 바로 보인다.
    const a = await today();
    expect(a.open).toBe(true);
    expect(a.challenge).toMatchObject({ day: DAY, rev: ENGINE_REV, bal: { v: 1 } });
    expect(a.challenge!.bal.values.potMean).toBe(77);
    await balance({ dailyOpen: 1, potMean: 60 });
    const b = await today();
    expect(b.challenge).toEqual(a.challenge);
    expect(await ctx.db.select().from(dailyChallenges)).toHaveLength(1);
  });

  it('5분 cron이 열려 있을 때만 그날 챌린지를 미리 만든다', async () => {
    const at = Date.parse(NOW);
    expect(await prepareDailyChallenge(ctx.env, at)).toBe('closed');
    await open();
    expect(await prepareDailyChallenge(ctx.env, at)).toBe('created');
    expect(await prepareDailyChallenge(ctx.env, at)).toBe('exists');
  });

  it('시작: 세션이 있어야 하고, 오늘이 아니거나 엔진 판이 다르면 거절, 다시 부르면 같은 도전권', async () => {
    await open();
    expect(
      (await callJson(ctx.env, 'POST', `/v1/daily/${DAY}/start`, { body: { rev: 1 } })).status,
    ).toBe(401);
    const { cookie } = await issueCookie(ctx);
    const yesterday = await call('POST', '/v1/daily/2026-11-30/start', {
      cookie,
      body: { rev: ENGINE_REV },
    });
    expect(yesterday.status).toBe(409);
    const old = await start(cookie, ENGINE_REV - 1);
    expect(old.status).toBe(409);
    expect(
      ((await old.json()) as { error: { details: { reason: string } } }).error.details.reason,
    ).toBe('DAILY_REV');
    const a = Start.parse(await (await start(cookie)).json()).data;
    // 이미 시작한 도전권은 기기 판이 달라져도 그대로 돌려준다(그날 배포로 엔진 판이 바뀐 경우).
    const b = Start.parse(await (await start(cookie, ENGINE_REV + 1)).json()).data;
    expect(b.runId).toBe(a.runId);
    expect(b.rev).toBe(ENGINE_REV);
    expect(a.status).toBe('started');
    // 처음 받은 도전권만 fresh다(기기에 저널이 없는데 fresh가 아니면 새로 시작하지 않는다).
    expect(a.fresh).toBe(true);
    expect(b.fresh).toBe(false);
    // 그날 판보다 새 엔진의 기기는 그 판으로 시작한다(확정 때 서버 판과 다르면 재현하지 않는다).
    const newer = await issueCookie(ctx);
    const n = Start.parse(await (await start(newer.cookie, ENGINE_REV + 1)).json()).data;
    expect(n.rev).toBe(ENGINE_REV + 1);
    expect((await today()).players).toBeGreaterThanOrEqual(0);
  });

  it('결과: 도전권 · 저널이 맞을 때 한 번만 받고, 재시도는 그대로 돌려준다', async () => {
    await open();
    const { cookie } = await issueGoogleCookie(ctx);
    const s = Start.parse(await (await start(cookie)).json()).data;
    const body = {
      runId: s.runId,
      rev: ENGINE_REV,
      score: 1200,
      summary,
      journal: journal(s.challenge.seed),
    };
    const fin = (b: Record<string, unknown>) =>
      call('POST', `/v1/daily/${DAY}/finish`, { cookie, body: { ...body, ...b } });
    expect((await fin({ runId: 'dly_other' })).status).toBe(409);
    expect((await fin({ journal: journal(s.challenge.seed + 1) })).status).toBe(409);
    expect((await fin({ journal: journal(s.challenge.seed, { day: '2026-11-30' }) })).status).toBe(
      409,
    );
    const ok = Me.parse(await (await fin({})).json()).data;
    expect(ok).toMatchObject({ status: 'finished', score: 1200, rank: 1, ranked: 1, linked: true });
    // 재시도(다른 점수)는 다시 쓰지 않는다.
    const again = Me.parse(await (await fin({ score: 9999 })).json()).data;
    expect(again.score).toBe(1200);
    const [row] = await ctx.db.select().from(dailyRuns);
    expect(row!.journalKey ?? row!.journalJson).toBeTruthy();
  });

  it('그날이 끝나고 여유 시간이 지나면 결과를 받지 않는다', async () => {
    await open();
    const { cookie } = await issueGoogleCookie(ctx);
    const s = Start.parse(await (await start(cookie)).json()).data;
    vi.setSystemTime(new Date('2026-12-01T15:31:00.000Z'));
    const res = await call('POST', `/v1/daily/${DAY}/finish`, {
      cookie,
      body: {
        runId: s.runId,
        rev: ENGINE_REV,
        score: 10,
        summary,
        journal: journal(s.challenge.seed),
      },
    });
    expect(res.status).toBe(409);
  });

  it('순위는 로그인 구단주만 · 점수 → 먼저 끝낸 순, 익명은 결과만 보인다', async () => {
    await open();
    const a = await issueGoogleCookie(ctx);
    const b = await issueGoogleCookie(ctx);
    const c = await issueGoogleCookie(ctx);
    const anon = await issueCookie(ctx);
    expect((await play(a.cookie, 900)).status).toBe(200);
    vi.setSystemTime(new Date('2026-12-01T04:00:00.000Z'));
    expect((await play(b.cookie, 1500)).status).toBe(200);
    vi.setSystemTime(new Date('2026-12-01T05:00:00.000Z'));
    expect((await play(c.cookie, 900)).status).toBe(200);
    const anonMe = Me.parse(await (await play(anon.cookie, 3000)).json()).data;
    expect(anonMe).toMatchObject({ status: 'finished', rank: null, linked: false, ranked: 3 });
    const me = async (cookie: string) =>
      Me.parse(await (await call('GET', `/v1/daily/${DAY}/me`, { cookie })).json()).data.rank;
    expect([await me(b.cookie), await me(a.cookie), await me(c.cookie)]).toEqual([1, 2, 3]);
    const none = await issueCookie(ctx);
    expect(
      Me.parse(await (await call('GET', `/v1/daily/${DAY}/me`, { cookie: none.cookie })).json())
        .data,
    ).toMatchObject({
      status: null,
      runId: null,
      rank: null,
    });
  });

  it('시즌 기록: 뛰는 중인 내 판에만, 앞으로만 남긴다 (T-11-970)', async () => {
    await open();
    const { cookie } = await issueCookie(ctx);
    const other = await issueCookie(ctx);
    const s = Start.parse(await (await start(cookie)).json()).data;
    await start(other.cookie);
    const progress = (ck: string | undefined, body: unknown, day = DAY) =>
      call('POST', `/v1/daily/${day}/progress`, { ...(ck ? { cookie: ck } : {}), body });
    const row = async () =>
      (await ctx.db.select().from(dailyRuns).where(eq(dailyRuns.runId, s.runId)))[0]!;
    expect(await row()).toMatchObject({ channel: 'web', lastSeason: null, progressAt: null });
    expect((await progress(undefined, { runId: s.runId, season: 1, age: 18 })).status).toBe(401);
    expect((await progress(cookie, { runId: s.runId, season: 0, age: 18 })).status).toBe(400);
    expect((await progress(cookie, { runId: s.runId, season: 3, age: 20 })).status).toBe(200);
    expect(await row()).toMatchObject({ lastSeason: 3, lastAge: 20, progressAt: NOW });
    // 늦게 온 앞 시즌 · 남의 판 번호 · 받는 시간이 지난 날은 조용히 넘긴다.
    expect((await progress(cookie, { runId: s.runId, season: 2, age: 19 })).status).toBe(200);
    expect((await progress(other.cookie, { runId: s.runId, season: 9, age: 30 })).status).toBe(200);
    vi.setSystemTime(new Date('2026-12-01T15:31:00.000Z'));
    expect((await progress(cookie, { runId: s.runId, season: 5, age: 22 })).status).toBe(200);
    expect(await row()).toMatchObject({ lastSeason: 3, lastAge: 20 });
    // 끝낸 판은 바꾸지 않는다.
    vi.setSystemTime(new Date(NOW));
    expect((await play(cookie, 100)).status).toBe(200);
    await progress(cookie, { runId: s.runId, season: 8, age: 25 });
    expect(await row()).toMatchObject({ status: 'finished', lastSeason: 3 });
  });
});
