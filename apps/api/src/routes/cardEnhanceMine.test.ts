import {
  EnhanceMineResponseSchema,
  ErrorEnvelopeSchema,
  successEnvelope,
} from '@offside/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { createTestD1, spyDb, type TestD1 } from '../test/d1.js';
import { issueCookie, issueGoogleCookie } from '../test/http.js';

const MineRes = successEnvelope(EnhanceMineResponseSchema);

describe('내 강화 기록 (T-11-938)', () => {
  let ctx: TestD1;
  let seq = 0;
  beforeEach(async () => {
    ctx = await createTestD1();
  });
  afterEach(async () => {
    await ctx.dispose();
  });

  /** profileId가 from 단계에서 rateBp 확률로 시도한 기록 한 줄. */
  const row = (
    profileId: string,
    from: number,
    success: boolean,
    rateBp: number,
    cost: number,
    at: string,
  ) =>
    ctx.env.DB.prepare(
      `INSERT INTO card_enhance_log (id, profile_id, career_id, request_key, from_level, to_level, fails, success, rate_bp, down_bp, roll, cost, created_at)
       VALUES (?1, ?2, 'c1', ?1, ?3, ?4, 0, ?5, ?6, 0, 0, ?7, ?8)`,
    ).bind(
      `e${seq++}`,
      profileId,
      from,
      success ? from + 1 : from,
      success ? 1 : 0,
      rateBp,
      cost,
      at,
    );

  const get = (cookie: string, DB = ctx.env.DB) =>
    createApp().request(
      '/v1/card-enhance/mine',
      { headers: { Cookie: cookie } },
      { ...ctx.env, DB },
    );

  it('내 시도만 단계별로 묶어 시도 · 성공 · 표시 확률 합 · 쓴 자금을 준다', async () => {
    const me = await issueGoogleCookie(ctx);
    await ctx.env.DB.batch([
      row(me.profileId, 0, true, 9000, 1000, '2026-11-06T00:00:00.000Z'),
      row(me.profileId, 1, false, 7500, 2000, '2026-11-07T00:00:00.000Z'),
      row(me.profileId, 1, true, 7500, 2000, '2026-11-08T00:00:00.000Z'),
      row(me.profileId, 5, false, 2500, 9000, '2026-11-09T00:00:00.000Z'),
      // 다른 구단주의 시도는 세지 않는다.
      row('someone-else', 0, true, 9000, 1000, '2026-11-01T00:00:00.000Z'),
    ]);
    const res = await get(me.cookie);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('no-store');
    const data = MineRes.parse(await res.json()).data;
    expect(data).toEqual({
      tries: 4,
      success: 2,
      expectedBp: 26_500,
      spent: 14_000,
      since: '2026-11-06T00:00:00.000Z',
      steps: [
        { from: 0, tries: 1, success: 1, expectedBp: 9000 },
        { from: 1, tries: 2, success: 1, expectedBp: 15_000 },
        { from: 5, tries: 1, success: 0, expectedBp: 2500 },
      ],
    });
  });

  it('기록이 없으면 0과 빈 표다', async () => {
    const me = await issueGoogleCookie(ctx);
    const data = MineRes.parse(await (await get(me.cookie)).json()).data;
    expect(data).toEqual({ tries: 0, success: 0, expectedBp: 0, spent: 0, since: null, steps: [] });
  });

  it('로그인하지 않은 프로필은 403이다', async () => {
    const anon = await issueCookie(ctx);
    const res = await get(anon.cookie);
    expect(res.status).toBe(403);
    expect(ErrorEnvelopeSchema.parse(await res.json()).error.details).toMatchObject({
      reason: 'GOOGLE_LOGIN_REQUIRED',
    });
  });

  it('profile_id로 시작하는 인덱스로 그 구단주 행만 읽는다(표 전체를 훑지 않는다)', async () => {
    const me = await issueGoogleCookie(ctx);
    const plan = await ctx.env.DB.prepare(
      `EXPLAIN QUERY PLAN SELECT from_level, COUNT(*), SUM(success), SUM(rate_bp), SUM(cost), MIN(created_at)
         FROM card_enhance_log WHERE profile_id = ?1 GROUP BY from_level`,
    )
      .bind(me.profileId)
      .all<{ detail: string }>();
    const detail = plan.results.map((r) => r.detail).join('\n');
    // profile_idx(profile_id, created_at)와 request_unique(profile_id, request_key) 모두 profile_id 범위다.
    expect(detail).toMatch(
      /USING (COVERING )?INDEX card_enhance_log_(profile_idx|request_unique) \(profile_id=\?\)/,
    );
    expect(detail).not.toMatch(/SCAN card_enhance_log(?! USING)/);
    const { DB, seen } = spyDb(ctx.env.DB);
    await get(me.cookie, DB);
    expect(seen.filter((q) => /card_enhance_log/.test(q))).toHaveLength(1);
  });
});
