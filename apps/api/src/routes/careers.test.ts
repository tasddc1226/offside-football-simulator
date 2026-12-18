import { authAttempts } from '../db/opsSchema.js';
import {
  ErrorEnvelopeSchema,
  MyCareersResponseSchema,
  MyActiveCareerResponseSchema,
  RetirementResponseSchema,
  successEnvelope,
} from '@offside/contracts';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  controlPoints,
  legendScoreOfRecord,
  legendTermsOfRecord,
} from '@offside/contracts/hof-rules';
import { cardValue, retireValue } from '@offside/contracts/market-value';
import { gzipToR2 } from '../cron/backup.js';
import { createApp } from '../app.js';
import { SEASON_PER_MINUTE, UPLOAD_LIMIT } from './careers.js';
import { cards, careers, careerSeasons, profiles, seasonTelemetry } from '../db/schema.js';
import { createTestD1, spyDb, type TestD1 } from '../test/d1.js';
import {
  deleteProfile,
  issueCookie,
  ORIGIN,
  putJson,
  putSeasonsFor,
  TEST_CAREER,
} from '../test/http.js';

function jsonInit(input: {
  method: 'PUT' | 'POST';
  body?: unknown;
  cookie?: string;
  origin?: string | null;
}): RequestInit {
  const { method, body, cookie, origin = ORIGIN } = input;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (origin !== null) headers.Origin = origin;
  if (cookie) headers.Cookie = cookie;
  return { method, headers, body: JSON.stringify(body ?? {}) };
}

const CAREER_ID = '9f2c9b1a-6f0f-4a4b-9c3a-1e2f3a4b5c6d';

function seasonBody(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    career: TEST_CAREER,
    season: {
      age: 18,
      club: '테스트 FC',
      league: '고교리그',
      apps: 20,
      goals: 10,
      assists: 3,
      rating: 7.2,
      rank: 1,
      ovr: 60,
      honors: ['고교리그 우승'],
    },
    events: [{ k: 'ev', id: 'rookie-1', c: 0, ok: true, h: 1 }],
    ...overrides,
  };
}

function retirementBody() {
  return {
    retireAge: 34,
    peak: 88,
    legendScore: 420,
    apps: 300,
    goals: 120,
    assists: 60,
    trophies: 4,
    awards: 2,
    caps: 30,
    ballon: 0,
    lastClub: '테스트 FC',
  };
}

describe('PUT /v1/careers/:careerId/seasons/:year', () => {
  let ctx: TestD1;

  beforeEach(async () => {
    ctx = await createTestD1();
  });

  afterEach(async () => {
    await ctx.dispose();
  });

  async function compactFixture() {
    // T-11-207 이전에 쌓인 행처럼 career_seasons에 선택 로그가 남아 있는 상태에서 보관한다.
    await ctx.env.DB.prepare(
      `UPDATE career_seasons SET events_json='[{"legacy":1}]' WHERE career_id=?`,
    )
      .bind(CAREER_ID)
      .run();
    const rows = (
      await ctx.env.DB.prepare(
        'SELECT year, events_json, signals_json, growth_json FROM career_seasons WHERE career_id=? ORDER BY year LIMIT 3',
      )
        .bind(CAREER_ID)
        .all()
    ).results;
    const key = `career-details/local/${CAREER_ID}/route-test.json.gz`;
    await gzipToR2(ctx.env.BACKUP!, key, 'application/json', async (write) => {
      await write(JSON.stringify({ version: 1, careerId: CAREER_ID, rows }));
    });
    await ctx.env.DB.batch([
      ctx.env.DB.prepare('UPDATE careers SET detail_archive_key=? WHERE id=?').bind(key, CAREER_ID),
      ctx.env.DB.prepare(
        "UPDATE career_seasons SET events_json='[]', signals_json=NULL, growth_json=NULL WHERE career_id=? AND year IN (SELECT json_extract(value,'$.year') FROM json_each(?))",
      ).bind(CAREER_ID, JSON.stringify(rows)),
    ]);
    return { rows, key };
  }

  it('archived season upload restores previous logs before storing the next season; another owner cannot restore', async () => {
    const owner = await issueCookie(ctx);
    const app = createApp();
    const put = (cookie: string, year: number, body = seasonBody()) =>
      app.request(
        `/v1/careers/${CAREER_ID}/seasons/${year}`,
        jsonInit({ method: 'PUT', body, cookie }),
        ctx.env,
      );
    expect((await put(owner.cookie, 2026)).status).toBe(200);
    const { rows, key } = await compactFixture();
    const other = await issueCookie(ctx);
    expect((await put(other.cookie, 2027)).status).toBe(409);
    expect(await ctx.env.BACKUP!.head(key)).not.toBeNull();
    const next = seasonBody();
    next.season.age = 19;
    expect((await put(owner.cookie, 2027, next)).status).toBe(200);
    const restored = await ctx.env.DB.prepare(
      'SELECT events_json FROM career_seasons WHERE career_id=? AND year=2026',
    )
      .bind(CAREER_ID)
      .first();
    expect(restored).toEqual({ events_json: rows[0]!.events_json });
    expect(
      (await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID)))[0]!.detailArchiveKey,
    ).toBeNull();
    expect(await ctx.env.BACKUP!.head(key)).not.toBeNull();
  });

  it('T-11-468 지운 버린 커리어를 다시 올리면 원래 서비스 시즌으로 되살리고, 다른 프로필은 가져가지 못한다', async () => {
    const owner = await issueCookie(ctx);
    const app = createApp();
    const put = (cookie: string, year: number, body = seasonBody()) =>
      app.request(
        `/v1/careers/${CAREER_ID}/seasons/${year}`,
        jsonInit({ method: 'PUT', body, cookie }),
        ctx.env,
      );
    expect((await put(owner.cookie, 2026)).status).toBe(200);
    // 매일 단계가 지운 상태: 커리어 · 시즌이 없고 흔적만 남았다(처음 올라온 시즌은 프리시즌).
    await ctx.env.DB.batch([
      ctx.env.DB.prepare(
        "INSERT INTO pruned_careers (career_id, profile_id, service_season, pruned_at) VALUES (?, ?, 0, '2026-10-20T19:00:00.000Z')",
      ).bind(CAREER_ID, owner.profileId),
      ctx.env.DB.prepare('DELETE FROM career_seasons WHERE career_id = ?').bind(CAREER_ID),
      ctx.env.DB.prepare('DELETE FROM careers WHERE id = ?').bind(CAREER_ID),
    ]);
    const other = await issueCookie(ctx);
    const next = seasonBody();
    next.season.age = 19;
    expect((await put(other.cookie, 2027, next)).status).toBe(409);
    expect(await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID))).toEqual([]);
    expect((await put(owner.cookie, 2027, next)).status).toBe(200);
    const [row] = await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID));
    expect(row).toMatchObject({ profileId: owner.profileId, serviceSeason: 0 });
  });

  it('archived retirement restores logs and retains normal retirement/card behavior', async () => {
    const owner = await issueCookie(ctx);
    await putSeasonsFor(ctx.env, owner.cookie, CAREER_ID, retirementBody());
    const { rows, key } = await compactFixture();
    const res = await createApp().request(
      `/v1/careers/${CAREER_ID}/retirement`,
      jsonInit({ method: 'PUT', body: retirementBody(), cookie: owner.cookie }),
      ctx.env,
    );
    expect(res.status).toBe(200);
    const [career] = await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID));
    expect(career).toMatchObject({ status: 'retired', detailArchiveKey: null, legendScore: 420 });
    expect((await ctx.db.select().from(cards).where(eq(cards.careerId, CAREER_ID))).length).toBe(1);
    const restored = await ctx.env.DB.prepare(
      'SELECT events_json FROM career_seasons WHERE career_id=? AND year=?',
    )
      .bind(CAREER_ID, rows[0]!.year)
      .first();
    expect(restored).toEqual({ events_json: rows[0]!.events_json });
    expect(await ctx.env.BACKUP!.head(key)).not.toBeNull();
  });

  it('T-10-006: 시즌 상세(무실점·리그 기록·A매치)를 저장하고 대회별·커리어 하이는 버린다(T-11-829)', async () => {
    const owner = await issueCookie(ctx);
    const app = createApp();
    const detail = {
      cs: 12,
      lgApps: 18,
      lgGoals: 8,
      caps: 3,
      comps: [{ type: 'cup', name: '코리아컵', stage: '8강', apps: 2, g: 2, a: 1 }],
      ch: ['goals', 'cs'],
    };
    const body = seasonBody();
    const res = await app.request(
      `/v1/careers/${CAREER_ID}/seasons/2026`,
      jsonInit({
        method: 'PUT',
        body: { ...body, season: { ...body.season, ...detail } },
        cookie: owner.cookie,
      }),
      ctx.env,
    );
    expect(res.status).toBe(200);
    const [row] = await ctx.db
      .select()
      .from(careerSeasons)
      .where(eq(careerSeasons.careerId, CAREER_ID));
    expect(row).toMatchObject({ cs: 12, lgApps: 18, lgGoals: 8, caps: 3 });
    expect(row?.compsJson).toBeNull();
    expect(row?.chJson).toBeNull();
  });

  it('T-10-006: 대회 기록 형식이 틀리면 400', async () => {
    const owner = await issueCookie(ctx);
    const app = createApp();
    const body = seasonBody();
    const res = await app.request(
      `/v1/careers/${CAREER_ID}/seasons/2026`,
      jsonInit({
        method: 'PUT',
        body: {
          ...body,
          season: {
            ...body.season,
            comps: [{ type: 'league', name: 'x', stage: '', apps: 1, g: 0, a: 0 }],
          },
        },
        cookie: owner.cookie,
      }),
      ctx.env,
    );
    expect(res.status).toBe(400);
  });

  it('T-10-066: 클럽 id를 저장하고, id 없는 옛 클라이언트의 은퇴 재전송은 저장된 id를 지우지 않는다', async () => {
    const { cookie } = await issueCookie(ctx);
    const put = (path: string, body: unknown) => putJson(ctx, cookie, path, body);
    const body = seasonBody();
    expect(
      (
        await put(`/v1/careers/${CAREER_ID}/seasons/2026`, {
          ...body,
          season: { ...body.season, clubId: 'pl-15' },
        })
      ).status,
    ).toBe(200);
    const [season] = await ctx.db
      .select()
      .from(careerSeasons)
      .where(eq(careerSeasons.careerId, CAREER_ID));
    expect(season?.clubId).toBe('pl-15');

    await putSeasonsFor(ctx.env, cookie, CAREER_ID, retirementBody());
    expect(
      (
        await put(`/v1/careers/${CAREER_ID}/retirement`, {
          ...retirementBody(),
          lastClubId: 'pl-15',
        })
      ).status,
    ).toBe(200);
    expect((await put(`/v1/careers/${CAREER_ID}/retirement`, retirementBody())).status).toBe(200);
    const [row] = await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID));
    expect(row?.lastClubId).toBe('pl-15');
  });

  it('T-11-037: 나이별 OVR 상한을 크게 넘은 시즌은 잘라 저장하고 커리어를 숨긴다', async () => {
    const { cookie } = await issueCookie(ctx);
    const put = (path: string, body: unknown) => putJson(ctx, cookie, path, body);
    const body = seasonBody();
    const rowOf = async () =>
      (await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID)))[0]!;
    // 18세 상한(81)에 딱 붙은 값은 정상이다.
    expect(
      (
        await put(`/v1/careers/${CAREER_ID}/seasons/2026`, {
          ...body,
          season: { ...body.season, ovr: 81 },
        })
      ).status,
    ).toBe(200);
    expect((await rowOf()).hidden).toBe(0);
    expect(
      (
        await put(`/v1/careers/${CAREER_ID}/seasons/2027`, {
          ...body,
          season: { ...body.season, ovr: 86 },
        })
      ).status,
    ).toBe(200);
    expect((await rowOf()).hidden).toBe(1);
  });

  it('T-11-097: 성장 기록에 세이브를 고친 흔적(시즌 중 급상승·지난 시즌보다 높은 시작 OVR)이 있으면 숨긴다', async () => {
    const { cookie } = await issueCookie(ctx);
    const put = (path: string, body: unknown) => putJson(ctx, cookie, path, body);
    const body = seasonBody();
    const growth = (o0: number, ph: number[]) => ({
      v: 1,
      o0,
      ph,
      a0: [60, 60, 60, 60, 60, 60],
      a1: [61, 61, 61, 61, 61, 61],
      s0: [],
      s1: [],
      pot: { s: 75, b: 0, bl: 0, r: 2 },
    });
    const send = (id: string, year: number, age: number, ovr: number, g: unknown) =>
      put(`/v1/careers/${id}/seasons/${year}`, {
        ...body,
        season: { ...body.season, age, ovr, growth: g },
      });
    const hiddenOf = async (id: string) =>
      (await ctx.db.select().from(careers).where(eq(careers.id, id)))[0]!.hidden;

    // 정상 성장(구간마다 몇씩)은 그대로 둔다.
    expect((await send(CAREER_ID, 2026, 29, 67, growth(65, [65, 66, 66]))).status).toBe(200);
    expect(await hiddenOf(CAREER_ID)).toBe(0);
    // 만 30세(나이별 상한 없음)에 구간 사이 67 → 90: 상한에 안 걸리지만 숨긴다.
    expect((await send(CAREER_ID, 2027, 30, 91, growth(67, [90, 90, 91]))).status).toBe(200);
    expect(await hiddenOf(CAREER_ID)).toBe(1);

    // 시즌 시작 OVR이 지난 시즌 저장값(상한으로 잘린 81)보다 높다 — 시즌 사이에 고쳤다.
    const other = '7a1c9b1a-6f0f-4a4b-9c3a-1e2f3a4b5c6e';
    expect((await send(other, 2026, 18, 81, growth(60, [60, 61, 62]))).status).toBe(200);
    expect(await hiddenOf(other)).toBe(0);
    expect((await send(other, 2027, 19, 87, growth(95, [95, 95, 96]))).status).toBe(200);
    expect(await hiddenOf(other)).toBe(1);
  });

  it('T-11-462: 스카우트권 없이 높은 잠재력 선수만 모은 구단주의 새 높은 잠재력 커리어는 첫 업로드에 숨긴다', async () => {
    const { cookie } = await issueCookie(ctx);
    const body = seasonBody();
    const send = (id: string, pot: number) =>
      putJson(ctx, cookie, `/v1/careers/${id}/seasons/2026`, {
        ...body,
        career: { ...body.career, pot },
      });
    const hiddenOf = async (id: string) =>
      (await ctx.db.select().from(careers).where(eq(careers.id, id)))[0]!.hidden;
    const ids = Array.from({ length: 14 }, () => crypto.randomUUID());
    for (const id of ids) expect((await send(id, 96)).status).toBe(200);
    // T-11-613 허용치(10명 + 3%)를 조금 넘을 때는 그대로, 1.2배를 넘은 뒤부터 숨긴다. 보통 선수는 묻지 않는다.
    expect(await hiddenOf(ids[11]!)).toBe(0);
    expect(await hiddenOf(ids[12]!)).toBe(1);
    expect(await hiddenOf(ids[13]!)).toBe(1);
    const normal = crypto.randomUUID();
    expect((await send(normal, 75)).status).toBe(200);
    expect(await hiddenOf(normal)).toBe(0);
  });

  it('T-11-030: 처음 스카우트 평가는 한 번만 저장하고, 은퇴 때 실제 잠재력을 저장한다', async () => {
    const { cookie } = await issueCookie(ctx);
    const put = (path: string, body: unknown) => putJson(ctx, cookie, path, body);
    const base = seasonBody();
    const withPot = (pot: unknown) => ({ ...base, career: { ...base.career, pot } });
    // pot 없이 먼저 올라온 옛 기록 → 나중에 pot이 오면 채운다 → 그다음 값은 무시한다.
    expect((await put(`/v1/careers/${CAREER_ID}/seasons/2026`, base)).status).toBe(200);
    const potOf = async () =>
      (await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID)))[0]!;
    expect((await potOf()).pot).toBeNull();
    expect((await put(`/v1/careers/${CAREER_ID}/seasons/2026`, withPot(78))).status).toBe(200);
    expect((await put(`/v1/careers/${CAREER_ID}/seasons/2027`, withPot(90))).status).toBe(200);
    expect((await potOf()).pot).toBe(78);
    // 범위 밖·잘못된 모양은 기록을 막지 않고 버린다.
    expect((await put(`/v1/careers/${CAREER_ID}/seasons/2028`, withPot(500))).status).toBe(200);
    expect((await potOf()).pot).toBe(78);

    await putSeasonsFor(ctx.env, cookie, CAREER_ID, retirementBody());
    expect(
      (await put(`/v1/careers/${CAREER_ID}/retirement`, { ...retirementBody(), potReal: 84 }))
        .status,
    ).toBe(200);
    expect((await potOf()).potReal).toBe(84);
  });

  it('T-11-191 은퇴 때 보낸 도트 선수 꾸미기를 저장하고 명예의 전당 목록에 싣는다(다시 보내도 바뀌지 않는다)', async () => {
    const { cookie } = await issueCookie(ctx);
    const put = (body: unknown) =>
      putJson(ctx, cookie, `/v1/careers/${CAREER_ID}/retirement`, body);
    await putSeasonsFor(ctx.env, cookie, CAREER_ID, retirementBody());
    expect((await put({ ...retirementBody(), look: 's3y6g5' })).status).toBe(200);
    const lookOf = async () =>
      (await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID)))[0]!.look;
    expect(await lookOf()).toBe('s3y6g5');
    // 재전송(이름 공개 토글)은 꾸미기를 바꾸지 않는다 — 별도 외형 API만 바꾼다.
    expect((await put({ ...retirementBody(), look: 'h1' })).status).toBe(200);
    expect(await lookOf()).toBe('s3y6g5');
    const hof = (await (await createApp().request('/v1/hof', {}, ctx.env)).json()) as {
      data: { entries: { id: string; look?: string | null }[] };
    };
    expect(hof.data.entries.find((e) => e.id === CAREER_ID)?.look).toBe('s3y6g5');
    // A late retirement retry must not overwrite an explicit post-retirement appearance edit.
    expect(
      (await putJson(ctx, cookie, `/v1/careers/${CAREER_ID}/look`, { look: 'y8' })).status,
    ).toBe(200);
    expect((await put({ ...retirementBody(), look: 'h1' })).status).toBe(200);
    expect(await lookOf()).toBe('y8');
  });

  it('T-11-191 꾸미기 코드 모양이 틀려도 은퇴는 받고 꾸미기만 버린다', async () => {
    const { cookie } = await issueCookie(ctx);
    await putSeasonsFor(ctx.env, cookie, CAREER_ID, retirementBody());
    const res = await putJson(ctx, cookie, `/v1/careers/${CAREER_ID}/retirement`, {
      ...retirementBody(),
      look: '<script>',
    });
    expect(res.status).toBe(200);
    expect(
      (await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID)))[0]!.look,
    ).toBeNull();
  });

  it('T-10-066: 클럽 id 형식이 틀리면 400', async () => {
    const { cookie } = await issueCookie(ctx);
    const body = seasonBody();
    const res = await putJson(ctx, cookie, `/v1/careers/${CAREER_ID}/seasons/2026`, {
      ...body,
      season: { ...body.season, clubId: '<script>' },
    });
    expect(res.status).toBe(400);
  });

  it('프로필당 분당 시즌 업로드 한도를 넘으면 D1에 쓰기 전에 429, 한도 안과 다른 프로필은 200', async () => {
    const heavy = await issueCookie(ctx);
    const other = await issueCookie(ctx);
    // Workers 분당 한도 바인딩을 키별 카운터로 흉내낸다(운영 설정과 같은 한도).
    const counts = new Map<string, number>();
    const env = {
      ...ctx.env,
      SEASON_UPLOAD_LIMITER: {
        limit: async ({ key }: { key: string }) => {
          counts.set(key, (counts.get(key) ?? 0) + 1);
          return { success: counts.get(key)! <= SEASON_PER_MINUTE };
        },
      },
    };
    const app = createApp();
    const put = (cookie: string, careerId: string, year = 2026) =>
      app.request(
        `/v1/careers/${careerId}/seasons/${year}`,
        jsonInit({ method: 'PUT', body: seasonBody(), cookie }),
        env,
      );
    // 한 커리어의 시즌 전부(28건)를 한꺼번에 다시 올려도 막히지 않는다.
    for (let i = 0; i < 28; i++)
      expect((await put(heavy.cookie, CAREER_ID, 2026 + i)).status).toBe(200);
    counts.set(heavy.profileId, SEASON_PER_MINUTE - 1);
    expect((await put(heavy.cookie, CAREER_ID)).status).toBe(200);
    const limited = await put(heavy.cookie, CAREER_ID);
    expect(limited.status).toBe(429);
    expect(ErrorEnvelopeSchema.parse(await limited.json()).error).toMatchObject({
      code: 'RATE_LIMITED',
      retryable: true,
    });
    // 분당 한도에 걸린 요청은 시간당 한도를 쓰지 않는다.
    const counter = await ctx.ops
      .select({ count: authAttempts.count })
      .from(authAttempts)
      .where(
        and(eq(authAttempts.kind, 'CAREER_SEASON'), eq(authAttempts.subject, heavy.profileId)),
      );
    expect(counter[0]!.count).toBe(29);
    const otherId = '7a1c9b1a-6f0f-4a4b-9c3a-1e2f3a4b5c6e';
    expect((await put(other.cookie, otherId)).status).toBe(200);
  });

  it('T-11-040: 프로필당 시간당 시즌 업로드 한도를 넘으면 429, 다른 프로필은 영향이 없다', async () => {
    const heavy = await issueCookie(ctx);
    const other = await issueCookie(ctx);
    const app = createApp();
    const put = (cookie: string, careerId: string) =>
      app.request(
        `/v1/careers/${careerId}/seasons/2026`,
        jsonInit({ method: 'PUT', body: seasonBody(), cookie }),
        ctx.env,
      );
    // 한도 직전까지 쓴 상태를 바로 만든다 — 한도만큼 PUT하면 느리다. 그 한 번은 통과하고 다음부터 429다.
    expect((await put(heavy.cookie, CAREER_ID)).status).toBe(200);
    await ctx.ops
      .update(authAttempts)
      .set({ count: UPLOAD_LIMIT.CAREER_SEASON - 1 })
      .where(
        and(eq(authAttempts.kind, 'CAREER_SEASON'), eq(authAttempts.subject, heavy.profileId)),
      );
    expect((await put(heavy.cookie, CAREER_ID)).status).toBe(200);
    const limited = await put(heavy.cookie, CAREER_ID);
    expect(limited.status).toBe(429);
    expect(ErrorEnvelopeSchema.parse(await limited.json()).error).toMatchObject({
      code: 'RATE_LIMITED',
      retryable: true,
    });
    // Rejected retries must not keep rewriting the exhausted D1 counter.
    const rejected = await Promise.all(
      Array.from({ length: 4 }, async () => put(heavy.cookie, CAREER_ID)),
    );
    expect(rejected.every((res) => res.status === 429)).toBe(true);
    const counter = await ctx.ops
      .select({ count: authAttempts.count })
      .from(authAttempts)
      .where(
        and(eq(authAttempts.kind, 'CAREER_SEASON'), eq(authAttempts.subject, heavy.profileId)),
      );
    expect(counter[0]!.count).toBe(UPLOAD_LIMIT.CAREER_SEASON);
    const otherId = '7a1c9b1a-6f0f-4a4b-9c3a-1e2f3a4b5c6e';
    expect((await put(other.cookie, otherId)).status).toBe(200);
  });

  it('T-11-048·T-11-207: 시즌 성장 기록은 측정 기록 테이블에 업로드마다 덧붙고, 시즌 행에는 쓰지 않는다', async () => {
    const owner = await issueCookie(ctx);
    const app = createApp();
    const growth = {
      v: 1,
      o0: 52,
      ph: [52, 54, 55],
      a0: [50, 51, 52, 53, 54, 55],
      a1: [52, 53, 54, 55, 56, 57],
      s0: [50.5, 51],
      s1: [52.5, 53],
      pot: { s: 74, b: 1, bl: -2.4, r: 0 },
    };
    const send = (extra: Record<string, unknown>) => {
      const b = seasonBody();
      return app.request(
        `/v1/careers/${CAREER_ID}/seasons/2026`,
        jsonInit({
          method: 'PUT',
          body: { ...b, season: { ...b.season, ...extra } },
          cookie: owner.cookie,
        }),
        ctx.env,
      );
    };
    const growths = async () =>
      (
        await ctx.db
          .select()
          .from(seasonTelemetry)
          .where(eq(seasonTelemetry.careerId, CAREER_ID))
          .orderBy(seasonTelemetry.id)
      ).map((r) => (r.growthJson ? (JSON.parse(r.growthJson) as typeof growth) : null));

    expect((await send({ growth })).status).toBe(200);
    expect(await growths()).toEqual([growth]);

    // 성장 기록 없는 재전송도 선택 로그가 있으면 한 행 덧붙는다(성장 기록은 NULL). 앞 기록은 그대로다.
    expect((await send({})).status).toBe(200);
    expect(await growths()).toEqual([growth, null]);

    // 새 성장 기록은 새 행으로 쌓인다.
    expect((await send({ growth: { ...growth, o0: 53 } })).status).toBe(200);
    expect((await growths()).at(-1)!.o0).toBe(53);

    // T-11-394 결정적 장면 기록(km)도 성장 기록에 실려 그대로 쌓인다.
    const km = [
      { ph: 1, at: 'l', sit: 'c-1v1', c: 'chip', b: 34, p: 31, ok: true },
      { ph: 2, at: 'f', sit: 'g-cross', c: 'to', b: 58, p: 58, ok: false },
    ];
    expect((await send({ growth: { ...growth, km } })).status).toBe(200);
    expect((await growths()).at(-1)).toEqual({ ...growth, km });

    const [season] = await ctx.db
      .select()
      .from(careerSeasons)
      .where(eq(careerSeasons.careerId, CAREER_ID));
    expect(season).toMatchObject({ growthJson: null, eventsJson: '[]' });
  });

  it('T-11-486a: 앱 광고 이용 요약은 측정 기록에 덧붙고, 모양이 틀리면 버리고 시즌은 받는다', async () => {
    const owner = await issueCookie(ctx);
    const app = createApp();
    const ads = { af: false, rw: { c: 3, p: 1, b: 2 }, fr: { c: 0, p: 0, b: 0 }, it: 1 };
    const send = (year: number, extra: Record<string, unknown>) => {
      const b = seasonBody();
      return app.request(
        `/v1/careers/${CAREER_ID}/seasons/${year}`,
        jsonInit({
          method: 'PUT',
          body: { ...b, season: { ...b.season, age: 18 + year - 2026 }, events: [], ...extra },
          cookie: owner.cookie,
        }),
        ctx.env,
      );
    };
    const rows = async () =>
      (
        await ctx.db
          .select()
          .from(seasonTelemetry)
          .where(eq(seasonTelemetry.careerId, CAREER_ID))
          .orderBy(seasonTelemetry.id)
      ).map((r) => [r.year, r.adsJson && JSON.parse(r.adsJson)]);

    // 선택 로그 · 성장 기록이 없어도 광고 요약이 있으면 한 행을 남긴다.
    expect((await send(2026, { ads })).status).toBe(200);
    expect((await send(2027, { ads: { ...ads, rw: { c: -1 } } })).status).toBe(200);
    expect((await send(2028, {})).status).toBe(200);
    expect(await rows()).toEqual([[2026, ads]]);
  });

  it('T-11-048: 성장 기록 없이 올라온 첫 시즌은 NULL이고, 모양이 틀린 기록은 버리되 시즌은 받는다', async () => {
    const owner = await issueCookie(ctx);
    const app = createApp();
    const b = seasonBody();
    const res = await app.request(
      `/v1/careers/${CAREER_ID}/seasons/2026`,
      jsonInit({ method: 'PUT', body: b, cookie: owner.cookie }),
      ctx.env,
    );
    expect(res.status).toBe(200);
    const [r] = await ctx.db
      .select()
      .from(careerSeasons)
      .where(eq(careerSeasons.careerId, CAREER_ID));
    expect(r!.growthJson).toBeNull();
    // 모양이 틀린 성장 기록은 시즌을 막지 않고 이 값만 버린다.
    const bad = await app.request(
      `/v1/careers/${CAREER_ID}/seasons/2027`,
      jsonInit({
        method: 'PUT',
        body: { ...b, season: { ...b.season, growth: { v: 2, o0: 50 } } },
        cookie: owner.cookie,
      }),
      ctx.env,
    );
    expect(bad.status).toBe(200);
    const rows = await ctx.db
      .select()
      .from(careerSeasons)
      .where(eq(careerSeasons.careerId, CAREER_ID));
    expect(rows.map((x) => x.growthJson)).toEqual([null, null]);
  });

  it('happy path: 시즌 upsert 후 은퇴까지 정상 처리된다', async () => {
    const owner = await issueCookie(ctx);
    const app = createApp();

    const res = await app.request(
      `/v1/careers/${CAREER_ID}/seasons/2026`,
      jsonInit({ method: 'PUT', body: seasonBody(), cookie: owner.cookie }),
      ctx.env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { careerId: string; year: number; status: string } };
    expect(body.data).toEqual({ careerId: CAREER_ID, year: 2026, status: 'active' });

    const careerRows = await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID));
    expect(careerRows).toHaveLength(1);
    expect(careerRows[0]?.status).toBe('active');
    expect(careerRows[0]?.profileId).toBe(owner.profileId);

    const seasonRows = await ctx.db
      .select()
      .from(careerSeasons)
      .where(eq(careerSeasons.careerId, CAREER_ID));
    expect(seasonRows).toHaveLength(1);
    expect(seasonRows[0]?.goals).toBe(10);
    // T-10-006: 상세 필드가 없는 옛 페이로드는 NULL로 남는다.
    expect(seasonRows[0]?.cs).toBeNull();
    expect(seasonRows[0]?.clubId).toBeNull();
    expect(seasonRows[0]?.compsJson).toBeNull();

    await putSeasonsFor(ctx.env, owner.cookie, CAREER_ID, retirementBody());
    const retireRes = await app.request(
      `/v1/careers/${CAREER_ID}/retirement`,
      jsonInit({ method: 'PUT', body: retirementBody(), cookie: owner.cookie }),
      ctx.env,
    );
    expect(retireRes.status).toBe(200);
    const retireBody = (await retireRes.json()) as { data: { careerId: string; status: string } };
    expect(retireBody.data).toEqual({
      careerId: CAREER_ID,
      status: 'retired',
      retiredNumber: null,
      serviceSeason: expect.any(Number),
      title: null,
    });

    const retiredRow = (await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID)))[0];
    expect(retiredRow?.status).toBe('retired');
    expect(retiredRow?.legendScore).toBe(420);

    // 은퇴 후 예전 시즌을 다시 PUT해도 active로 되돌아가지 않는다.
    const staleSeasonRes = await app.request(
      `/v1/careers/${CAREER_ID}/seasons/2026`,
      jsonInit({ method: 'PUT', body: seasonBody(), cookie: owner.cookie }),
      ctx.env,
    );
    expect(staleSeasonRes.status).toBe(200);
    const stillRetired = (await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID)))[0];
    expect(stillRetired?.status).toBe('retired');
    // 은퇴 요약의 근거인 시즌 기록도 고쳐지지 않는다.
    const [kept] = await ctx.db
      .select()
      .from(careerSeasons)
      .where(eq(careerSeasons.careerId, CAREER_ID));
    expect(kept?.goals).toBe(8);
  });

  it('다른 프로필 소유의 careerId를 쓰면 409 CAREER_OWNER_MISMATCH', async () => {
    const owner = await issueCookie(ctx);
    const app = createApp();
    await app.request(
      `/v1/careers/${CAREER_ID}/seasons/2026`,
      jsonInit({ method: 'PUT', body: seasonBody(), cookie: owner.cookie }),
      ctx.env,
    );

    const intruder = await issueCookie(ctx);
    const res = await app.request(
      `/v1/careers/${CAREER_ID}/seasons/2027`,
      jsonInit({ method: 'PUT', body: seasonBody(), cookie: intruder.cookie }),
      ctx.env,
    );
    expect(res.status).toBe(409);
    const body = ErrorEnvelopeSchema.parse(await res.json());
    expect(body.error.code).toBe('CAREER_OWNER_MISMATCH');
  });

  it('honors 배열이 30개를 넘으면 400 VALIDATION_FAILED', async () => {
    const owner = await issueCookie(ctx);
    const app = createApp();

    const res = await app.request(
      `/v1/careers/${CAREER_ID}/seasons/2026`,
      jsonInit({
        method: 'PUT',
        body: seasonBody({
          season: {
            ...seasonBody().season,
            honors: Array.from({ length: 31 }, (_, i) => `honor-${i}`),
          },
        }),
        cookie: owner.cookie,
      }),
      ctx.env,
    );
    expect(res.status).toBe(400);
    const body = ErrorEnvelopeSchema.parse(await res.json());
    expect(body.error.code).toBe('VALIDATION_FAILED');
  });

  it('프로필 삭제 시 careers·career_seasons가 함께 삭제된다', async () => {
    const owner = await issueCookie(ctx);
    const app = createApp();
    await app.request(
      `/v1/careers/${CAREER_ID}/seasons/2026`,
      jsonInit({ method: 'PUT', body: seasonBody(), cookie: owner.cookie }),
      ctx.env,
    );

    // T-11-080 지금 가진 카드도 지운다. 다른 구단주가 가진 카드는 남는다.
    const at = new Date().toISOString();
    const card = {
      serviceSeason: 1,
      pos: 'FW',
      peak: 80,
      legendScore: 0,
      retireValue: 0,
      createdAt: at,
      updatedAt: at,
    } as const;
    await ctx.db.insert(cards).values([
      { ...card, careerId: CAREER_ID, ownerId: owner.profileId },
      { ...card, careerId: 'sold-card', ownerId: 'someone-else' },
    ]);

    expect((await deleteProfile(ctx.env, owner.cookie, 'idem-del')).status).toBe(204);

    expect((await ctx.db.select().from(cards)).map((c) => c.careerId)).toEqual(['sold-card']);
    const careerRows = await ctx.db
      .select()
      .from(careers)
      .where(eq(careers.profileId, owner.profileId));
    expect(careerRows).toHaveLength(0);
    const seasonRows = await ctx.db
      .select()
      .from(careerSeasons)
      .where(eq(careerSeasons.careerId, CAREER_ID));
    expect(seasonRows).toHaveLength(0);
  });
});

describe('GET /v1/careers/mine (T-10-013)', () => {
  let ctx: TestD1;

  beforeEach(async () => {
    ctx = await createTestD1();
  });

  afterEach(async () => {
    vi.useRealTimers();
    await ctx.dispose();
  });

  async function retire(cookie: string, careerId: string, legendScore: number, retireAge?: number) {
    const app = createApp();
    const body = { ...retirementBody(), legendScore, ...(retireAge ? { retireAge } : {}) };
    await putSeasonsFor(ctx.env, cookie, careerId, body);
    expect(
      (
        await app.request(
          `/v1/careers/${careerId}/retirement`,
          jsonInit({ method: 'PUT', body, cookie }),
          ctx.env,
        )
      ).status,
    ).toBe(200);
  }
  async function mine(cookie?: string) {
    const app = createApp();
    return app.request('/v1/careers/mine', cookie ? { headers: { Cookie: cookie } } : {}, ctx.env);
  }

  it('세션이 없으면 401', async () => {
    expect((await mine()).status).toBe(401);
  });

  it('익명 프로필은 linked=false, 목록은 비운다(웹은 기기 기록을 쓴다)', async () => {
    const me = await issueCookie(ctx);
    await retire(me.cookie, CAREER_ID, 300);
    const res = await mine(me.cookie);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(successEnvelope(MyCareersResponseSchema).parse(await res.json()).data).toEqual({
      linked: false,
      entries: [],
    });
  });

  it('T-11-889 ?active=1은 최근 14일 안에 시즌을 올린 내 진행 중 커리어 하나만 돌려준다', async () => {
    const me = await issueCookie(ctx);
    const other = await issueCookie(ctx);
    const active = async (cookie: string) => {
      const res = await createApp().request(
        '/v1/careers/mine?active=1',
        { headers: { Cookie: cookie } },
        ctx.env,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe('private, no-store');
      return successEnvelope(MyActiveCareerResponseSchema).parse(await res.json()).data.active;
    };
    expect(await active(me.cookie)).toBeNull();
    const old = '11111111-1111-4111-8111-111111111111';
    const recent = '22222222-2222-4222-8222-222222222222';
    const done = '33333333-3333-4333-8333-333333333333';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T00:00:00.000Z'));
    await createApp().request(
      `/v1/careers/${old}/seasons/2026`,
      jsonInit({ method: 'PUT', body: seasonBody(), cookie: me.cookie }),
      ctx.env,
    );
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
    await createApp().request(
      `/v1/careers/${recent}/seasons/2026`,
      jsonInit({ method: 'PUT', body: seasonBody(), cookie: me.cookie }),
      ctx.env,
    );
    // 은퇴한 커리어 · 다른 프로필의 커리어는 세지 않는다.
    vi.setSystemTime(new Date('2026-12-02T00:00:00.000Z'));
    await retire(me.cookie, done, 100);
    await createApp().request(
      '/v1/careers/44444444-4444-4444-8444-444444444444/seasons/2026',
      jsonInit({ method: 'PUT', body: seasonBody(), cookie: other.cookie }),
      ctx.env,
    );
    vi.setSystemTime(new Date('2026-12-05T00:00:00.000Z'));
    expect(await active(me.cookie)).toEqual({
      careerId: recent,
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    // 14일이 지나면 안내하지 않는다.
    vi.setSystemTime(new Date('2026-12-20T00:00:00.000Z'));
    expect(await active(me.cookie)).toBeNull();
  });

  it('계정에 연결된 프로필은 자기 은퇴 선수만 점수순으로 받는다', async () => {
    const me = await issueCookie(ctx);
    const other = await issueCookie(ctx);
    await ctx.db.update(profiles).set({ googleSub: 'sub-me' }).where(eq(profiles.id, me.profileId));
    const low = '11111111-1111-4111-8111-111111111111';
    const high = '22222222-2222-4222-8222-222222222222';
    await retire(me.cookie, low, 100);
    await retire(me.cookie, high, 300, 22); // 짧은 커리어도 내 선수에는 남는다(T-10-032).
    await retire(other.cookie, '33333333-3333-4333-8333-333333333333', 900);
    // 은퇴하지 않은 커리어는 빠진다.
    const app = createApp();
    await app.request(
      '/v1/careers/44444444-4444-4444-8444-444444444444/seasons/2026',
      jsonInit({ method: 'PUT', body: seasonBody(), cookie: me.cookie }),
      ctx.env,
    );

    const data = successEnvelope(MyCareersResponseSchema).parse(
      await (await mine(me.cookie)).json(),
    ).data;
    expect(data.linked).toBe(true);
    expect(data.entries.map((e) => [e.id, e.legendScore])).toEqual([
      [high, 300],
      [low, 100],
    ]);
  });

  it('T-11-029: 내 선수 항목과 은퇴 응답이 선수의 서비스 시즌(0 = 프리시즌)을 알려 준다', async () => {
    const me = await issueCookie(ctx);
    await ctx.db.update(profiles).set({ googleSub: 'sub-me' }).where(eq(profiles.id, me.profileId));
    const pre = '55555555-5555-4555-8555-555555555555';
    const s1 = '66666666-6666-4666-8666-666666666666';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-30T00:00:00.000Z')); // 프리시즌
    await putSeasonsFor(ctx.env, me.cookie, pre, retirementBody());
    vi.setSystemTime(new Date('2026-10-10T00:00:00.000Z')); // 시즌 1
    await putSeasonsFor(ctx.env, me.cookie, s1, retirementBody());
    // 프리시즌 선수가 시즌 중에 은퇴해도 시즌은 첫 업로드 때 정해진 그대로다.
    const retireRes = async (id: string) =>
      successEnvelope(RetirementResponseSchema).parse(
        await (
          await createApp().request(
            `/v1/careers/${id}/retirement`,
            jsonInit({
              method: 'PUT',
              body: { ...retirementBody(), legendScore: id === pre ? 100 : 200 },
              cookie: me.cookie,
            }),
            ctx.env,
          )
        ).json(),
      ).data;
    expect((await retireRes(pre)).serviceSeason).toBe(0);
    expect((await retireRes(s1)).serviceSeason).toBe(1);

    const data = successEnvelope(MyCareersResponseSchema).parse(
      await (await mine(me.cookie)).json(),
    ).data;
    expect(Object.fromEntries(data.entries.map((e) => [e.id, e.season]))).toEqual({
      [pre]: 0,
      [s1]: 1,
    });
  });
});

// 브라우저에서 값을 고쳐 보낸 기록이 서버 기록·순위를 부풀리지 못한다.
describe('조작된 기록 보정', () => {
  let ctx: TestD1;
  let cookie: string;
  const put = (path: string, body: unknown) => putJson(ctx, cookie, path, body);
  const row = async () =>
    (await ctx.db.select().from(careers).where(eq(careers.id, CAREER_ID)))[0]!;

  beforeEach(async () => {
    ctx = await createTestD1();
    cookie = (await issueCookie(ctx)).cookie;
  });
  afterEach(async () => {
    await ctx.dispose();
  });

  it('게임에서 나올 수 없는 시즌 값은 거부하지 않고 잘라서 저장한다', async () => {
    const body = seasonBody();
    const res = await put(`/v1/careers/${CAREER_ID}/seasons/2026`, {
      ...body,
      season: {
        ...body.season,
        age: 99,
        clubId: 'pl-999',
        apps: 900,
        goals: 1000,
        assists: 1000,
        cs: 1000,
        caps: 200,
        ovr: 200,
        honors: [...Array.from({ length: 25 }, (_, i) => `상 ${i}`), '상 0', ' 상 1 '],
      },
    });
    expect(res.status).toBe(200);
    const [s] = await ctx.db
      .select()
      .from(careerSeasons)
      .where(eq(careerSeasons.careerId, CAREER_ID));
    expect(s).toMatchObject({
      age: 45,
      clubId: null,
      apps: 80,
      goals: 100,
      assists: 80,
      cs: 60,
      caps: 30,
      ovr: 99,
    });
    const honors = JSON.parse(s!.honorsJson) as string[];
    expect(honors).toHaveLength(20);
    expect(new Set(honors).size).toBe(20);
  });

  it('T-11-024: 입력 없이 시즌만 올라온(자동 플레이) 커리어는 공개 순위에서 빼고, 사람 입력이 있으면 그대로 둔다', async () => {
    const signals = (clicks: number) => ({
      ms: 14_000,
      clicks,
      keys: 0,
      touches: 0,
      moves: 0,
      synthetic: 0,
      hiddenMs: 0,
      webdriver: false,
    });
    const upload = (careerId: string, clicks: number) =>
      [2026, 2027].map(async (year) => {
        const body = seasonBody({ signals: signals(clicks) });
        return put(`/v1/careers/${careerId}/seasons/${year}`, {
          ...body,
          season: { ...body.season, age: 29 + year - 2026 },
        });
      });
    const idle = CAREER_ID;
    const human = '1b6f3c52-0d6e-4a9e-8c1a-6c7a2d1f9e10';
    for (const r of await Promise.all(upload(idle, 0))) expect(r.status).toBe(200);
    for (const r of await Promise.all(upload(human, 14))) expect(r.status).toBe(200);
    const hiddenOf = async (id: string) =>
      (await ctx.db.select().from(careers).where(eq(careers.id, id)))[0]!.hidden;
    expect(await hiddenOf(idle)).toBe(1);
    expect(await hiddenOf(human)).toBe(0);

    expect((await put(`/v1/careers/${idle}/retirement`, retirementBody())).status).toBe(200);
    expect((await put(`/v1/careers/${human}/retirement`, retirementBody())).status).toBe(200);
    const list = await createApp().request('/v1/hof', {}, ctx.env);
    const ids = ((await list.json()) as { data: { entries: { id: string }[] } }).data.entries.map(
      (e) => e.id,
    );
    expect(ids).toContain(human);
    expect(ids).not.toContain(idle);
  });

  it('포지션·유형 같은 커리어 메타는 처음 값을 지킨다', async () => {
    await put(`/v1/careers/${CAREER_ID}/seasons/2026`, seasonBody());
    await put(`/v1/careers/${CAREER_ID}/seasons/2027`, {
      ...seasonBody(),
      career: { ...TEST_CAREER, pos: 'GK', type: 'wall', appVersion: '1.0.1' },
    });
    expect(await row()).toMatchObject({ pos: 'FW', type: 'poacher', appVersion: '1.0.1' });
  });

  it('T-10-091: 세부 포지션은 처음 값을 지키고, 큰 포지션과 어긋나면 버린다', async () => {
    await put(`/v1/careers/${CAREER_ID}/seasons/2026`, {
      ...seasonBody(),
      career: { ...TEST_CAREER, dpos: 'W' },
    });
    await put(`/v1/careers/${CAREER_ID}/seasons/2027`, {
      ...seasonBody(),
      career: { ...TEST_CAREER, dpos: 'ST' },
    });
    expect(await row()).toMatchObject({ pos: 'FW', dpos: 'W' });

    const other = '55555555-5555-4555-8555-555555555555';
    await put(`/v1/careers/${other}/seasons/2026`, {
      ...seasonBody(),
      career: { ...TEST_CAREER, dpos: 'CB' },
    });
    const [r] = await ctx.db.select().from(careers).where(eq(careers.id, other));
    expect(r).toMatchObject({ pos: 'FW', dpos: null });
    expect(
      (
        await put(`/v1/careers/${other}/seasons/2027`, {
          ...seasonBody(),
          career: { ...TEST_CAREER, dpos: 'UNKNOWN' },
        })
      ).status,
    ).toBe(400);
    const winger = '77777777-7777-4777-8777-777777777777';
    expect(
      (
        await put(`/v1/careers/${winger}/seasons/2026`, {
          ...seasonBody(),
          career: { ...TEST_CAREER, dpos: 'LW' },
        })
      ).status,
    ).toBe(200);
    expect((await ctx.db.select().from(careers).where(eq(careers.id, winger)))[0]).toMatchObject({
      pos: 'FW',
      dpos: 'LW',
    });
  });

  it('T-10-092 · T-11-197: 최고 시점 능력치는 자리별 실력을 최고 OVR + 2 아래로 잘라 남기고, 모양이 틀려도 은퇴는 받는다', async () => {
    await putSeasonsFor(ctx.env, cookie, CAREER_ID, { ...retirementBody(), retireAge: 25 });
    const profile = {
      attrs: { pac: 91, sho: 70, pas: 66, dri: 80, def: 40, phy: 72 },
      roles: { GK: 20, CB: 45, FB: 60, DM: 55, CM: 64, AM: 75, W: 99, ST: 86 },
    };
    const res = await put(`/v1/careers/${CAREER_ID}/retirement`, {
      ...retirementBody(),
      peak: 150,
      profile,
    });
    expect(res.status).toBe(200);
    const r = await row();
    expect(r.peak).toBe(88);
    expect(JSON.parse(r.peakProfile!)).toEqual({
      attrs: profile.attrs,
      roles: { ...profile.roles, W: 90 },
    });

    const other = '66666666-6666-4666-8666-666666666666';
    await putSeasonsFor(ctx.env, cookie, other, { ...retirementBody(), retireAge: 25 });
    const bad = await put(`/v1/careers/${other}/retirement`, {
      ...retirementBody(),
      profile: { attrs: {}, roles: { ST: 'x' } },
    });
    expect(bad.status).toBe(200);
    const [o] = await ctx.db.select().from(careers).where(eq(careers.id, other));
    expect(o).toMatchObject({ status: 'retired', peakProfile: null });
  });

  it('은퇴 요약은 받아 둔 시즌 기록에 맞추고, 레전드 점수는 그 기록으로 낼 수 있는 만큼만 받는다', async () => {
    await putSeasonsFor(ctx.env, cookie, CAREER_ID, { ...retirementBody(), retireAge: 25 });
    const res = await put(`/v1/careers/${CAREER_ID}/retirement`, {
      ...retirementBody(),
      retireAge: 40,
      legendScore: 99_999,
      apps: 99_999,
      goals: 99_999,
      assists: 99_999,
      trophies: 9_999,
      awards: 9_999,
      caps: 9_999,
      ballon: 999,
      peak: 150,
      lastClubId: 'zz-1',
    });
    expect(res.status).toBe(200);
    const r = await row();
    // 18–24세 7시즌: 출전·골·도움은 시즌 합계, 우승·수상은 시즌 영예(6개) + 여유 3, A매치는 시즌 합계.
    expect(r).toMatchObject({
      retireAge: 25,
      apps: 300,
      goals: 120,
      assists: 60,
      trophies: 9,
      awards: 0,
      caps: 30,
      ballon: 0,
      peak: 88,
      lastClubId: null,
    });
    // 120×0.42 + 60×0.35 + 300×0.05 + 9×10 + 30×0.4 + 88×2 + 7시즌×30×0.6 = 490.4
    expect(r.legendScore).toBe(491);
  });

  it.each(['AM', 'CM'] as const)(
    'T-11-187: 옛 %s 점수를 보낸 은퇴는 서버 공식으로 저장하고 재전송해도 유지한다',
    async (dpos) => {
      await putSeasonsFor(ctx.env, cookie, CAREER_ID, retirementBody());
      await ctx.db.update(careers).set({ pos: 'MF', dpos }).where(eq(careers.id, CAREER_ID));
      const season = (year: number, age: number) => ({
        year,
        age,
        club: '테스트 FC',
        league: 'K리그1',
        apps: 30,
        goals: 12,
        assists: 6,
        cs: 0,
        rating: 7.4,
        rank: 2,
        ovr: 88,
        honors: [],
      });
      const snapshot = {
        number: 10,
        pos: 'FW',
        age: 34,
        peak: 88,
        lastClub: '테스트 FC',
        career: [season(2040, 30), season(2041, 31)],
        trophies: [{ year: 2041, t: 'K리그1 우승', club: '테스트 FC' }],
        awards: [{ year: 2041, t: '리그 베스트 11' }],
        ballon: [{ year: 2041, rank: 12 }],
        nat: { caps: 20 },
        storyLog: [],
        miles: [],
      };
      // 스냅샷의 포지션보다 서버가 처음 저장한 포지션을 쓴다.
      const record = { ...snapshot, pos: 'MF', dpos };
      const expected = legendScoreOfRecord(record);
      const raw = Object.values(legendTermsOfRecord(record)).reduce((sum, v) => sum + v, 0);
      const oldScore = Math.round(raw + 0.5 * controlPoints(snapshot.career));
      const body = { ...retirementBody(), legendScore: oldScore, snapshot };
      const res = await put(`/v1/careers/${CAREER_ID}/retirement`, body);
      expect(res.status).toBe(200);
      const r = await row();
      expect(oldScore).toBeGreaterThan(expected);
      expect(r.legendScore).toBe(expected);
      const [card] = await ctx.db.select().from(cards).where(eq(cards.careerId, CAREER_ID));
      expect(card?.legendScore).toBe(expected);
      expect((await put(`/v1/careers/${CAREER_ID}/retirement`, body)).status).toBe(200);
      expect((await row()).legendScore).toBe(expected);
    },
  );

  it('T-11-448 카드 기준가·은퇴 가치는 스냅샷 시즌이 아니라 받아 둔 시즌으로 매긴다', async () => {
    const stored = [
      { year: 2030, age: 22, ovr: 74 },
      { year: 2031, age: 23, ovr: 80 },
      { year: 2032, age: 24, ovr: 85 },
    ];
    for (const s of stored) {
      const body = seasonBody();
      const res = await put(`/v1/careers/${CAREER_ID}/seasons/${s.year}`, {
        ...body,
        season: { ...body.season, age: s.age, league: 'K리그1', ovr: s.ovr, honors: [] },
      });
      expect(res.status).toBe(200);
    }
    const forged = (year: number, age: number) => ({
      year,
      age,
      club: '테스트 FC',
      league: '프리미어리그',
      apps: 40,
      goals: 30,
      assists: 10,
      cs: 0,
      rating: 9,
      rank: 1,
      ovr: 200,
      honors: [],
    });
    const snapshot = {
      number: 10,
      pos: 'FW',
      age: 25,
      peak: 200,
      lastClub: '테스트 FC',
      // 받아 둔 세 시즌을 부풀리고, 받아 둔 적 없는 해도 하나 덧붙였다.
      career: [...stored.map((s) => forged(s.year, s.age)), forged(2029, 18)],
      trophies: [],
      awards: [],
      ballon: [],
      nat: { caps: 0 },
      storyLog: [],
      miles: [],
      // T-11-735 대표 소장품 · 은퇴 유산은 구단주 업적용 열로도 남는다.
      items: [
        { k: 'watch', g: 4 },
        { k: 'wine', g: 2 },
      ],
      legacy: { k: 'academy', t: 3 },
    };
    const res = await put(`/v1/careers/${CAREER_ID}/retirement`, {
      ...retirementBody(),
      retireAge: 25,
      peak: 200,
      apps: 60,
      goals: 30,
      assists: 9,
      trophies: 0,
      awards: 0,
      caps: 0,
      snapshot,
    });
    expect(res.status).toBe(200);
    const rows = stored.map((s) => ({ league: 'K리그1', age: s.age, ovr: s.ovr }));
    const r = await row();
    expect(r.peak).toBe(85);
    expect(r.value).toBe(retireValue(rows, r.legendScore!));
    expect(r).toMatchObject({ itemTop: 4, legacyTier: 3 });
    const [card] = await ctx.db.select().from(cards).where(eq(cards.careerId, CAREER_ID));
    expect(card?.cardValue).toBe(cardValue(rows, 85));
    expect(card?.cardValue).toBeLessThan(cardValue(snapshot.career, 200));
  });

  it('은퇴를 다시 보내면 공개 이름만 바뀌고 요약은 첫 은퇴 그대로다', async () => {
    await putSeasonsFor(ctx.env, cookie, CAREER_ID, retirementBody());
    await put(`/v1/careers/${CAREER_ID}/retirement`, retirementBody());
    const res = await put(`/v1/careers/${CAREER_ID}/retirement`, {
      ...retirementBody(),
      legendScore: 1,
      goals: 1,
      publicName: '김오프',
    });
    expect(res.status).toBe(200);
    expect(await row()).toMatchObject({ legendScore: 420, goals: 120, publicName: '김오프' });
  });

  it('T-11-266 익명으로 은퇴한 내 선수만 나중에 이름을 붙이고, 공개된 이름·남의 커리어·가린 이름은 그대로 둔다', async () => {
    await putSeasonsFor(ctx.env, cookie, CAREER_ID, retirementBody());
    await put(`/v1/careers/${CAREER_ID}/retirement`, retirementBody());
    const named = '0d000000-0000-4000-8000-000000000002';
    await putSeasonsFor(ctx.env, cookie, named, retirementBody());
    await put(`/v1/careers/${named}/retirement`, { ...retirementBody(), publicName: '김공개' });
    const theirs = '0d000000-0000-4000-8000-000000000003';
    const other = (await issueCookie(ctx)).cookie;
    await putSeasonsFor(ctx.env, other, theirs, retirementBody());
    await putJson(ctx, other, `/v1/careers/${theirs}/retirement`, retirementBody());
    // 이름 없는 내 선수 목록은 내가 키운 익명 커리어만 담는다(이적시장에 팔린 카드도 careers 기준이라 같이 나온다).
    const anonIds = async () =>
      (
        (await (
          await createApp().request(
            '/v1/careers/mine/anonymous',
            { headers: { Cookie: cookie } },
            ctx.env,
          )
        ).json()) as { data: { ids: string[] } }
      ).data.ids;
    expect(await anonIds()).toEqual([CAREER_ID]);
    const names = (body: unknown) => put('/v1/careers/public-names', body);
    const res = await names({
      items: [
        { careerId: CAREER_ID, publicName: '김익명' },
        { careerId: named, publicName: '바꾼이름' },
        { careerId: theirs, publicName: '남의선수' },
      ],
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ data: { updated: 1 } });
    const nameOf = async (id: string) =>
      (await ctx.db.select().from(careers).where(eq(careers.id, id)))[0]!.publicName;
    expect([await nameOf(CAREER_ID), await nameOf(named), await nameOf(theirs)]).toEqual([
      '김익명',
      '김공개',
      null,
    ]);
    expect(await anonIds()).toEqual([]);
    expect((await names({ items: [{ careerId: named, publicName: '시발' }] })).status).toBe(400);
    expect((await names({ items: [] })).status).toBe(400);
  });

  it('받아 둔 시즌이 없는 커리어의 은퇴는 400', async () => {
    const other = '0d000000-0000-4000-8000-000000000001';
    await put(`/v1/careers/${other}/seasons/2026`, seasonBody());
    await ctx.db.delete(careerSeasons).where(eq(careerSeasons.careerId, other));
    const res = await put(`/v1/careers/${other}/retirement`, retirementBody());
    expect(res.status).toBe(400);
    expect(ErrorEnvelopeSchema.parse(await res.json()).error.details).toMatchObject({
      reason: 'NO_SEASONS',
    });
  });
});

describe('T-11-276 업로드의 D1 왕복 수', () => {
  // 은퇴·시즌 PUT의 응답 시간은 쿼리 비용(1ms 아래)이 아니라 D1 왕복 수다. 응답 전에 읽는 것은 한 batch로, 쓰기 뒤 판정은
  // 나란히 보내 왕복을 줄였다 — 조회를 하나 더하거나 빼면 여기서 바로 보인다(수를 올리는 변경은 PR에 이유를 적는다).
  // 응답 뒤로 미룬 구단주 점수·칭호 갱신(waitUntil)도 첫 조회는 응답 전에 시작하므로 수에 들어간다(각 1).
  let ctx: TestD1;
  let cookie: string;
  beforeEach(async () => {
    ctx = await createTestD1();
    cookie = (await issueCookie(ctx)).cookie;
    // 운영처럼 영구결번 소급 심사는 끝난 상태로 둔다 — 빈 D1에서는 첫 심사가 소급 훑기(왕복 3회)를 먼저 돈다.
    await ctx.env.DB.prepare(
      "insert into app_meta (key, value) values ('retired_numbers_backfill', '1')",
    ).run();
  });
  afterEach(async () => {
    await ctx.dispose();
  });
  // T-11-662 한도(요청 횟수 제한)는 운영 기록 DB로 간다. 두 DB 왕복을 함께 센다.
  const spied = async (path: string, body: unknown) => {
    const { DB, trips } = spyDb(ctx.env.DB);
    const ops = spyDb(ctx.env.OPS_DB!);
    const res = await createApp().request(path, jsonInit({ method: 'PUT', body, cookie }), {
      ...ctx.env,
      DB,
      OPS_DB: ops.DB,
    });
    expect(res.status).toBe(200);
    expect(ops.trips.n, ops.trips.log.join('\n')).toBe(1);
    return { n: trips.n + ops.trips.n, log: [...trips.log, ...ops.trips.log] };
  };

  it('시즌 PUT: 세션 1 · 머리+지난 OVR 1 · 한도 1 · 저장과 판정 근거 읽기 1 · 보유 기록 읽기와 쓰기 2 = 6', async () => {
    await putSeasonsFor(ctx.env, cookie, CAREER_ID);
    const body = seasonBody({ season: { ...seasonBody().season, age: 19 } });
    const { n, log } = await spied(`/v1/careers/${CAREER_ID}/seasons/2027`, body);
    expect(n, log.join('\n')).toBe(6);
  });

  it('첫 은퇴 PUT: 세션 1 · 읽기 batch 1 · 한도 1 · 저장 1 · 나란히(심사 1 · 레전드 기록 3 · 초대 1) · 응답 뒤 2 = 11, 이름 토글 재전송은 8', async () => {
    await putSeasonsFor(ctx.env, cookie, CAREER_ID, retirementBody());
    const first = await spied(`/v1/careers/${CAREER_ID}/retirement`, retirementBody());
    // 변경 전엔 16이었다(머리 · 시즌 · 밸런스 각각 읽기, 심사가 시즌 · 구단명을 다시 읽기, 응답 칭호를 위해 머리 다시 읽기).
    expect(first.n, first.log.join('\n')).toBe(11);
    // 재전송: 세션 · 읽기 batch · 한도 · 갱신 · 심사 · 초대 · 응답 뒤 2.
    const again = await spied(`/v1/careers/${CAREER_ID}/retirement`, {
      ...retirementBody(),
      publicName: '김오프',
    });
    expect(again.n, again.log.join('\n')).toBe(8);
  });
});

describe('T-11-063 개막 첫 업로드 경계', () => {
  let ctx: TestD1;
  beforeEach(async () => {
    ctx = await createTestD1();
  });
  afterEach(async () => {
    vi.useRealTimers();
    await ctx.dispose();
  });

  it('개막 직전/정각의 첫 업로드를 구분하고 늦은 재전송이 소속 시즌을 바꾸지 않는다', async () => {
    const me = await issueCookie(ctx);
    const app = createApp();
    const pre = '77777777-7777-4777-8777-777777777777';
    const s1 = '88888888-8888-4888-8888-888888888888';
    const late = '99999999-9999-4999-8999-999999999999';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-05T14:59:59.999Z'));
    const upload = async (id: string, body = seasonBody()) => {
      const res = await app.request(
        `/v1/careers/${id}/seasons/2026`,
        jsonInit({ method: 'PUT', body, cookie: me.cookie }),
        ctx.env,
      );
      expect(res.status).toBe(200);
    };
    await upload(pre);
    vi.setSystemTime(new Date('2026-10-05T15:00:00.000Z'));
    await upload(s1, seasonBody({ career: { ...TEST_CAREER, dpos: 'ST' } }));
    await upload(pre);
    // T-11-095 세부 포지션 없이 만든(프리시즌 규칙) 선수는 개막 뒤에 처음 올라와도 프리시즌이다.
    await upload(late);
    const rows = await ctx.db
      .select({ id: careers.id, season: careers.serviceSeason, dpos: careers.dpos })
      .from(careers);
    expect(Object.fromEntries(rows.map((r) => [r.id, [r.season, r.dpos]]))).toEqual({
      [pre]: [0, null],
      [s1]: [1, 'ST'],
      [late]: [0, null],
    });
  });
});
