import {
  DailyBoardResponseSchema,
  DailyMeResponseSchema,
  DailyStartResponseSchema,
  successEnvelope,
} from '@offside/contracts';
import { dailySpecFor } from '@offside/game/daily-player';
import { replayDaily, type DailyJournal } from '@offside/game/daily';
import { ENGINE_REV } from '@offside/game/engine-rev';
import { playDaily } from '@offside/game/__fixtures__/play-daily';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { createDb } from '../db/client.js';
import { challengeView, getChallenge } from '../db/repos/daily.js';
import { balanceVersions, dailyRuns, dailyStreaks } from '../db/schema.js';
import { createTestD1, spyDb, type TestD1 } from '../test/d1.js';
import { callJson, issueCookie, issueGoogleCookie } from '../test/http.js';
import { prepareDailyChallenge } from './cron.js';
import { finalizeDay, resetDailyFinalMemo, runDailyFinal } from './final.js';

const Start = successEnvelope(DailyStartResponseSchema);
const Me = successEnvelope(DailyMeResponseSchema);
const Board = successEnvelope(DailyBoardResponseSchema);
// 한국 시각 12월 1일 낮 12시.
const NOW = '2026-12-01T03:00:00.000Z';
const DAY = '2026-12-01';
// 받는 시간(다음 날 0시 + 여유)이 끝난 뒤.
const AFTER = '2026-12-01T16:00:00.000Z';

describe('오늘의 커리어 순위표 · 0시 확정 (T-11-865c)', () => {
  let ctx: TestD1;
  beforeEach(async () => {
    ctx = await createTestD1();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
    resetDailyFinalMemo();
    await ctx.db.insert(balanceVersions).values({
      version: 1,
      status: 'active',
      note: '',
      valuesJson: JSON.stringify({ dailyOpen: 1 }),
      createdBy: 'test',
      createdAt: NOW,
      updatedAt: NOW,
      activatedAt: NOW,
    });
    await prepareDailyChallenge(ctx.env, Date.parse(NOW));
  });
  afterEach(async () => {
    vi.useRealTimers();
    await ctx.dispose();
  });

  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(ctx.env, method, path, opts);

  /** 그날 조건으로 실제 한 판을 돌린 저널과, 서버가 재현하면 나올 점수 · 요약. */
  async function record(policy: number) {
    const ch = challengeView((await getChallenge(createDb(ctx.env.DB), DAY))!);
    const spec = dailySpecFor({
      day: ch.day,
      seed: ch.seed,
      bal: { v: ch.bal.v, values: ch.bal.values as never },
      cs: ch.cs,
    });
    const rec = playDaily(spec, policy);
    const j = JSON.parse(JSON.stringify(rec.run.j)) as DailyJournal;
    const r = replayDaily(spec, j);
    if (!r.ok) throw new Error(`replay ${r.error}`);
    return {
      journal: j,
      score: r.entry.score,
      summary: {
        retireAge: r.entry.age,
        seasons: r.s.career.length,
        peak: r.entry.peak,
        apps: r.entry.apps,
        goals: r.entry.goals,
        assists: r.entry.assists,
        trophies: r.entry.trophies,
        clubs: [],
      },
    };
  }

  async function submit(cookie: string, rec: Awaited<ReturnType<typeof record>>, score?: number) {
    const s = Start.parse(
      await (
        await call('POST', `/v1/daily/${DAY}/start`, { cookie, body: { rev: ENGINE_REV } })
      ).json(),
    ).data;
    const res = await call('POST', `/v1/daily/${DAY}/finish`, {
      cookie,
      body: {
        runId: s.runId,
        rev: ENGINE_REV,
        score: score ?? rec.score,
        summary: rec.summary,
        journal: { ...rec.journal, cid: rec.journal.cid },
      },
    });
    expect(res.status).toBe(200);
    return s.runId;
  }

  const board = async (day = DAY) => {
    const res = await call('GET', `/v1/daily/${day}/board`);
    return {
      status: res.status,
      body: res.status === 200 ? Board.parse(await res.json()).data : null,
    };
  };

  it('공개 순위표는 쿠키가 있어도 세션을 읽지 않고, 로그인 구단주만 점수 → 먼저 끝낸 순으로 보인다', async () => {
    const a = await issueGoogleCookie(ctx, { nickname: '가나' });
    const b = await issueGoogleCookie(ctx, { nickname: '다라' });
    const anon = await issueCookie(ctx);
    const rec = await record(7);
    await submit(a.cookie, rec, 500);
    vi.setSystemTime(new Date('2026-12-01T04:00:00.000Z'));
    await submit(b.cookie, rec, 900);
    await submit(anon.cookie, rec, 5000);
    const { DB, seen } = spyDb(ctx.env.DB);
    const res = await createApp().request(
      `/v1/daily/${DAY}/board`,
      { headers: { Cookie: a.cookie } },
      { ...ctx.env, DB },
    );
    expect(res.status).toBe(200);
    expect(seen.filter((q) => /"sessions"|from "profiles" where/i.test(q))).toEqual([]);
    const data = Board.parse(await res.json()).data;
    expect(data).toMatchObject({ day: DAY, final: false, total: 2 });
    expect(data.rows.map((r) => [r.rank, r.score, r.status])).toEqual([
      [1, 900, 'finished'],
      [2, 500, 'finished'],
    ]);
    // 그날이 끝나기 전에는 요약(어떤 판인지)을 감춘다.
    expect(data.rows.every((r) => r.summary === null)).toBe(true);
    // 내일 · 보관 기간 밖은 없다.
    expect((await board('2026-12-02')).status).toBe(404);
    expect((await board('2026-10-01')).status).toBe(404);
  });

  it('받는 시간이 지나야 확정하고, 재현이 맞으면 verified · 다르면 rejected(순위에서 빠짐) · 한 번만 돈다', async () => {
    const good = await issueGoogleCookie(ctx);
    const cheat = await issueGoogleCookie(ctx);
    const rec = await record(11);
    await submit(good.cookie, rec);
    await submit(cheat.cookie, rec, rec.score + 1000);
    // 아직 받는 시간.
    expect(await runDailyFinal(ctx.env, Date.parse('2026-12-01T15:10:00.000Z'))).toBeNull();
    vi.setSystemTime(new Date(AFTER));
    const t0 = performance.now();
    const out = await runDailyFinal(ctx.env, Date.parse(AFTER));
    const ms = performance.now() - t0;
    expect(out).toMatchObject({ day: DAY, verified: 1, rejected: 1, unverifiable: 0, replays: 2 });
    // Worker CPU 한도(120초) 안: 한 판 재현은 수십 ms 단위다(상한 80판).
    expect(ms / 2).toBeLessThan(1000);
    const rows = await ctx.db.select().from(dailyRuns);
    expect(Object.fromEntries(rows.map((r) => [r.profileId, r.status]))).toEqual({
      [good.profileId]: 'verified',
      [cheat.profileId]: 'rejected',
    });
    // T-11-970 거절한 까닭을 남긴다(맞은 판은 비워 둔다).
    const note = (id: string) => rows.find((r) => r.profileId === id)!.verifyNote;
    expect(note(cheat.profileId)).toBe(`mismatch: score ${rec.score + 1000}!=${rec.score}`);
    expect(note(good.profileId)).toBeNull();
    // 다음 날 홈 칸의 어제 1위 점수는 확정된 점수다.
    const next = (await (await call('GET', '/v1/daily/today')).json()) as {
      data: { day: string; lastTop: number | null };
    };
    expect(next.data).toMatchObject({ day: '2026-12-02', lastTop: rec.score });
    const b = (await board()).body!;
    expect(b).toMatchObject({ final: true, total: 1 });
    expect(b.rows).toHaveLength(1);
    expect(b.rows[0]).toMatchObject({ rank: 1, score: rec.score, status: 'verified' });
    expect(b.rows[0]!.summary).not.toBeNull();
    // 1위 표식 · 연속 참여 1일.
    const me = Me.parse(
      await (await call('GET', `/v1/daily/${DAY}/me`, { cookie: good.cookie })).json(),
    ).data;
    expect(me).toMatchObject({
      status: 'verified',
      rank: 1,
      mark: 1,
      streak: { current: 1, best: 1 },
    });
    // 거절된 판은 연속 참여에 들지 않는다.
    expect(
      await ctx.db.select().from(dailyStreaks).where(eq(dailyStreaks.profileId, cheat.profileId)),
    ).toEqual([]);
    // 두 번 돌리지 않는다(같은 아이솔레이트 · 새 아이솔레이트 모두).
    expect(await runDailyFinal(ctx.env, Date.parse(AFTER) + 300_000)).toBeNull();
    resetDailyFinalMemo();
    expect(await runDailyFinal(ctx.env, Date.parse(AFTER) + 600_000)).toBeNull();
  });

  it('그날 엔진 판이 바뀐 판은 재현하지 않고 unverifiable(순위는 남는다), 저널이 사라졌으면 거절하지 않고 unverifiable', async () => {
    const old = await issueGoogleCookie(ctx);
    const lost = await issueGoogleCookie(ctx);
    const rec = await record(3);
    const oldRun = await submit(old.cookie, rec, 700);
    const lostRun = await submit(lost.cookie, rec, 600);
    await ctx.db
      .update(dailyRuns)
      .set({ rev: ENGINE_REV - 1 })
      .where(eq(dailyRuns.runId, oldRun));
    await ctx.db
      .update(dailyRuns)
      .set({ journalJson: null, journalKey: null })
      .where(eq(dailyRuns.runId, lostRun));
    const out = await finalizeDay(ctx.env, createDb(ctx.env.DB), DAY, AFTER);
    expect(out).toMatchObject({ verified: 0, rejected: 0, unverifiable: 2, replays: 1 });
    vi.setSystemTime(new Date(AFTER));
    const b = (await board()).body!;
    expect(b.rows.map((r) => [r.score, r.status])).toEqual([
      [700, 'unverifiable'],
      [600, 'unverifiable'],
    ]);
    const notes = Object.fromEntries(
      (await ctx.db.select().from(dailyRuns)).map((r) => [r.runId, r.verifyNote]),
    );
    expect(notes[oldRun]).toBe(`rev ${ENGINE_REV - 1} != ${ENGINE_REV}`);
    expect(notes[lostRun]).toBe('journal missing');
  });

  it('연속 참여는 전날까지 이어졌으면 +1, 하루를 건너뛰면 1부터, 최고 기록은 남는다', async () => {
    const p = await issueGoogleCookie(ctx);
    const rec = await record(5);
    await submit(p.cookie, rec);
    await ctx.db
      .insert(dailyStreaks)
      .values({ profileId: p.profileId, current: 4, best: 6, lastDay: '2026-11-30' });
    await finalizeDay(ctx.env, createDb(ctx.env.DB), DAY, AFTER);
    let [s] = await ctx.db.select().from(dailyStreaks);
    expect(s).toMatchObject({ current: 5, best: 6, lastDay: DAY });
    await ctx.db
      .update(dailyStreaks)
      .set({ current: 9, best: 9, lastDay: '2026-11-28' })
      .where(eq(dailyStreaks.profileId, p.profileId));
    // 하루를 건너뛴 기록이면 1부터 다시(최고 기록은 그대로).
    await finalizeDay(ctx.env, createDb(ctx.env.DB), DAY, AFTER);
    [s] = await ctx.db.select().from(dailyStreaks);
    expect(s).toMatchObject({ current: 1, best: 9, lastDay: DAY });
  });

  it('0시 직후 확정 전에는 그제까지 이어진 연속 참여가 살아 있고, 확정되면 이어 붙는다 · final은 재현 밖 판에도 붙는다', async () => {
    const p = await issueGoogleCookie(ctx);
    await submit(p.cookie, await record(9));
    await ctx.db
      .insert(dailyStreaks)
      .values({ profileId: p.profileId, current: 4, best: 4, lastDay: '2026-11-30' });
    const me = async () =>
      Me.parse(await (await call('GET', `/v1/daily/${DAY}/me`, { cookie: p.cookie })).json()).data;
    // 한국 12월 2일 0시 10분: 어제(12-01)는 아직 받는 시간.
    vi.setSystemTime(new Date('2026-12-01T15:10:00.000Z'));
    expect(await me()).toMatchObject({ final: false, streak: { current: 4, best: 4 } });
    vi.setSystemTime(new Date(AFTER));
    await runDailyFinal(ctx.env, Date.parse(AFTER));
    expect(await me()).toMatchObject({ final: true, streak: { current: 5, best: 5 } });
  });

  it('하루 내내 확정하지 못한 날은 다음 날 cron이 오래된 날부터 이어서 확정한다', async () => {
    const p = await issueGoogleCookie(ctx);
    await submit(p.cookie, await record(13));
    // 한국 12월 3일 낮: 12-01은 확정되지 않은 채 지나갔다.
    const later = Date.parse('2026-12-03T03:00:00.000Z');
    vi.setSystemTime(new Date(later));
    expect(await runDailyFinal(ctx.env, later)).toMatchObject({ day: DAY, verified: 1 });
    // 12-02는 챌린지가 없어 건너뛴다.
    expect(await runDailyFinal(ctx.env, later + 300_000)).toBeNull();
  });

  /** BACKUP(R2)을 흉내 낸다. fail이 참이면 읽기가 던진다. */
  function fakeR2() {
    const files = new Map<string, string>();
    const r2 = { files, fail: false, failPut: false, gets: 0 };
    ctx.env.BACKUP = {
      put: async (k: string, v: string) => {
        if (r2.failPut) throw new Error('put down');
        files.set(k, v);
      },
      get: async (k: string) => {
        r2.gets++;
        if (r2.fail) throw new Error('r2 down');
        const v = files.get(k);
        return v === undefined ? null : { text: async () => v };
      },
      list: async () => ({ objects: [], truncated: false }),
      delete: async () => {},
    } as unknown as NonNullable<typeof ctx.env.BACKUP>;
    return r2;
  }

  it('저널은 R2에 쓴 뒤에만 D1에서 비우고, R2 쓰기가 실패하면 D1에 남아 그대로 확정된다 (T-11-970)', async () => {
    const r2 = fakeR2();
    const a = await issueGoogleCookie(ctx);
    const b = await issueGoogleCookie(ctx);
    const rec = await record(17);
    const inR2 = await submit(a.cookie, rec);
    r2.failPut = true;
    const inD1 = await submit(b.cookie, rec);
    const rows = await ctx.db.select().from(dailyRuns);
    const row = (id: string) => rows.find((r) => r.runId === id)!;
    expect(row(inR2).journalJson).toBeNull();
    expect(r2.files.has(row(inR2).journalKey!)).toBe(true);
    expect(row(inD1).journalKey).toBeNull();
    expect(row(inD1).journalJson).toContain('"ops"');
    vi.setSystemTime(new Date(AFTER));
    expect(await runDailyFinal(ctx.env, Date.parse(AFTER))).toMatchObject({
      verified: 2,
      rejected: 0,
      retry: 0,
    });
  });

  it('저널을 읽지 못하면 거절하지 않고 그날 확정을 미뤘다가, 다음 실행에서 남은 판만 다시 본다 (T-11-970)', async () => {
    const r2 = fakeR2();
    const a = await issueGoogleCookie(ctx);
    const b = await issueGoogleCookie(ctx);
    const rec = await record(19);
    const broken = await submit(a.cookie, rec);
    r2.failPut = true;
    await submit(b.cookie, rec);
    r2.fail = true;
    const at = Date.parse(AFTER);
    vi.setSystemTime(new Date(at));
    expect(await runDailyFinal(ctx.env, at)).toMatchObject({ verified: 1, rejected: 0, retry: 1 });
    expect(r2.gets).toBe(3);
    const row = async () =>
      (await ctx.db.select().from(dailyRuns).where(eq(dailyRuns.runId, broken)))[0]!;
    expect(await row()).toMatchObject({ status: 'finished', verifiedAt: null });
    expect((await row()).verifyNote).toContain('r2 down');
    // 아직 확정 전이라 연속 참여도 쌓지 않는다.
    expect((await board()).body!.final).toBe(false);
    expect(await ctx.db.select().from(dailyStreaks)).toEqual([]);
    r2.fail = false;
    expect(await runDailyFinal(ctx.env, at + 300_000)).toMatchObject({
      verified: 1,
      retry: 0,
      replays: 1,
    });
    expect(await row()).toMatchObject({ status: 'verified', verifyNote: null });
    expect(await ctx.db.select().from(dailyStreaks)).toHaveLength(2);
    expect(await runDailyFinal(ctx.env, at + 600_000)).toBeNull();
  });

  it('읽은 뒤의 예외는 다시 해도 같으므로 미루지 않고 바로 확인 보류로 확정한다 (T-11-970)', async () => {
    const rec = await record(25);
    const runs = [];
    for (let i = 0; i < 3; i++)
      runs.push(await submit((await issueGoogleCookie(ctx)).cookie, rec, rec.score + 10 - i));
    const [summary, journal, shape] = runs as [string, string, string];
    const set = (runId: string, v: Partial<typeof dailyRuns.$inferInsert>) =>
      ctx.db.update(dailyRuns).set(v).where(eq(dailyRuns.runId, runId));
    await set(summary, { summaryJson: '{broken', score: rec.score });
    await set(journal, { journalJson: '{"ops":[' });
    await set(shape, { journalJson: 'null' });
    vi.setSystemTime(new Date(AFTER));
    expect(await runDailyFinal(ctx.env, Date.parse(AFTER))).toMatchObject({
      verified: 0,
      rejected: 0,
      unverifiable: 3,
      retry: 0,
      replays: 3,
    });
    const rows = await ctx.db.select().from(dailyRuns);
    expect(rows.map((r) => r.status)).toEqual(Array(3).fill('unverifiable'));
    for (const r of rows) expect(r.verifyNote).toMatch(/^error: /);
    // 그날은 바로 확정되고(순위는 남는다) 다음 5분에 다시 돌리지 않는다.
    expect((await board()).body!).toMatchObject({ final: true, total: 3 });
    expect(await runDailyFinal(ctx.env, Date.parse(AFTER) + 300_000)).toBeNull();
  });

  it('R2가 내려가면 한 판만 기다려 보고 나머지는 바로 미루되, 시한이 지난 실행은 판마다 한 번씩 읽는다 (T-11-970)', async () => {
    const r2 = fakeR2();
    const rec = await record(27);
    for (let i = 0; i < 3; i++) await submit((await issueGoogleCookie(ctx)).cookie, rec);
    r2.failPut = true;
    // D1에 남은 저널은 R2와 상관없이 확인한다.
    await submit((await issueGoogleCookie(ctx)).cookie, rec);
    r2.fail = true;
    vi.setSystemTime(new Date(AFTER));
    expect(await runDailyFinal(ctx.env, Date.parse(AFTER))).toMatchObject({
      verified: 1,
      retry: 3,
      replays: 2,
    });
    expect(r2.gets).toBe(3);
    r2.gets = 0;
    const late = Date.parse('2026-12-01T21:00:00.000Z');
    vi.setSystemTime(new Date(late));
    expect(await runDailyFinal(ctx.env, late)).toMatchObject({ unverifiable: 3, retry: 0 });
    expect(r2.gets).toBe(5);
  });

  it('그날이 끝나고 6시간이 지나도 읽지 못하면 확인 보류로 두고 확정한다 (T-11-970)', async () => {
    const r2 = fakeR2();
    const a = await issueGoogleCookie(ctx);
    await submit(a.cookie, await record(21));
    r2.fail = true;
    const late = Date.parse('2026-12-01T21:00:00.000Z');
    vi.setSystemTime(new Date(late));
    expect(await runDailyFinal(ctx.env, late)).toMatchObject({
      rejected: 0,
      unverifiable: 1,
      retry: 0,
    });
    expect((await board()).body!).toMatchObject({ final: true, total: 1 });
  });

  it('다시 돌릴 수 없는 저널은 멈춘 자리와 까닭을 남기고 거절한다 (T-11-970)', async () => {
    const a = await issueGoogleCookie(ctx);
    const rec = await record(23);
    const ops = [...rec.journal.ops.slice(0, 2), { t: 'ev', id: 'nope', c: 0 }];
    await submit(a.cookie, { ...rec, journal: { ...rec.journal, ops } as DailyJournal });
    await finalizeDay(ctx.env, createDb(ctx.env.DB), DAY, AFTER);
    const [r] = await ctx.db.select().from(dailyRuns);
    expect(r!.status).toBe('rejected');
    expect(r!.verifyNote).toMatch(/^replay@\d+: /);
  });

  it('여러 판을 이어서 다시 돌려도 앞 판이 뒤 판 결과를 바꾸지 않는다 (T-11-970)', async () => {
    const recs = [];
    for (const policy of [31, 32, 33, 34, 35, 36]) {
      const p = await issueGoogleCookie(ctx);
      const rec = await record(policy);
      await submit(p.cookie, rec);
      recs.push(rec);
    }
    expect(new Set(recs.map((r) => r.score)).size).toBeGreaterThan(1);
    expect(await finalizeDay(ctx.env, createDb(ctx.env.DB), DAY, AFTER)).toMatchObject({
      verified: recs.length,
      rejected: 0,
    });
  });
});
