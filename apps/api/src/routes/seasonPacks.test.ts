import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestD1, spyDb, type TestD1 } from '../test/d1.js';
import {
  deleteProfile,
  issueCookie,
  putJson,
  putSeasonsFor,
  RETIREMENT,
  seasonBody,
} from '../test/http.js';
import { packSeasons } from '../test/seasonPacks.js';

// T-11-1015 묶인 은퇴 선수의 늦은 시즌 · 은퇴 다시 보내기 · 삭제. 읽는 곳의 비교는 db/repos/seasonPacks.test.ts.
const PACKED = '0c000000-0000-4000-8000-00000000000a';
const ROWS = '0c000000-0000-4000-8000-00000000000b';
const SUMMARY = { ...RETIREMENT, retireAge: 24, publicName: '묶인 선수' };
/** putSeasonsFor가 올리는 첫 해와 마지막 해(18~23세, 연도 = 2008 + 나이). */
const [FIRST, LAST] = [2026, 2031];

describe('묶인 은퇴 선수 업로드', () => {
  let ctx: TestD1;
  let cookie: string;
  beforeEach(async () => {
    ctx = await createTestD1();
    cookie = (await issueCookie(ctx)).cookie;
    for (const id of [PACKED, ROWS]) {
      await putSeasonsFor(ctx.env, cookie, id, SUMMARY);
      expect((await putJson(ctx, cookie, `/v1/careers/${id}/retirement`, SUMMARY)).status).toBe(
        200,
      );
    }
    await packSeasons(ctx, [PACKED]);
  });
  afterEach(() => ctx.dispose());

  const all = async (q: string, ...binds: unknown[]) =>
    (
      await ctx.env.DB.prepare(q)
        .bind(...binds)
        .all<Record<string, unknown>>()
    ).results;
  const putSeason = async (id: string, year: number, over = {}, who = cookie) =>
    putJson(ctx, who, `/v1/careers/${id}/seasons/${year}`, {
      ...seasonBody({ age: year - 2008, ...over }),
      events: [],
    });
  /** 게임 DB의 모든 표(쓰기가 하나라도 있었는지 본다). */
  const dump = async () => {
    const tables = await all(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'",
    );
    return Promise.all(tables.map((t) => all(`SELECT * FROM "${String(t.name)}"`)));
  };
  /** 시즌 기록(업로드 확인값 · 조작 요약은 묶을 때 버리므로 뺀다). */
  const seasons = (id: string) =>
    all(
      `SELECT year, age, club, club_id, league, apps, goals, assists, rating, rank, ovr, honors_json, mil, cs, lg_apps, lg_goals, caps
       FROM career_seasons WHERE career_id = ? ORDER BY year`,
      id,
    );

  it('이미 묶인 연도는 아무것도 쓰지 않고 지금과 같은 모양의 성공으로 답한다', async () => {
    const before = await dump();
    const spy = spyDb(ctx.env.DB);
    const res = await putJson(
      { ...ctx, env: { ...ctx.env, DB: spy.DB } },
      cookie,
      `/v1/careers/${PACKED}/seasons/${FIRST + 1}`,
      seasonBody({ age: 19, goals: 99, ovr: 99 }),
    );
    expect(res.status).toBe(200);
    const same = await putSeason(ROWS, FIRST + 1);
    const shape = async (r: Response) => {
      const { data, meta } = (await r.json()) as { data: object; meta: object };
      return { data, meta: Object.keys(meta) };
    };
    const rows = await shape(same);
    expect(await shape(res)).toEqual({ ...rows, data: { ...rows.data, careerId: PACKED } });
    expect(rows.data).toEqual({ careerId: ROWS, year: FIRST + 1, status: 'retired' });
    expect(spy.seen.filter((q) => /^\s*(insert|update|delete)/i.test(q))).toEqual([]);
    // 비교용으로 보낸 안 묶인 선수의 갱신만 남는다.
    const after = await dump();
    const mine = (xs: Record<string, unknown>[][]) =>
      xs.map((t) => t.filter((r) => Object.values(r).includes(PACKED)));
    expect(mine(after)).toEqual(mine(before));
  });

  it('없던 연도는 묶음을 줄로 풀고 저장한다. 결과가 묶지 않은 선수와 같다', async () => {
    const [created] = await all('SELECT seasons FROM career_season_packs');
    for (const id of [PACKED, ROWS])
      expect((await putSeason(id, LAST + 1, { goals: 7 })).status).toBe(200);
    expect(await all('SELECT * FROM career_season_packs')).toEqual([]);
    expect(await seasons(PACKED)).toHaveLength(LAST - FIRST + 2);
    expect(await seasons(PACKED)).toEqual(await seasons(ROWS));
    // 올라온 시각은 최초 기록의 동점 판정에 쓴다.
    const times = await all(
      'SELECT created_at FROM career_seasons WHERE career_id = ? AND year <= ? ORDER BY year',
      PACKED,
      LAST,
    );
    expect(times.map((t) => t.created_at)).toEqual(
      (JSON.parse(String(created!.seasons)) as unknown[][]).map((s) => s.at(-1)),
    );

    // 풀린 뒤 옛 연도를 다시 보내도(다른 값이어도) 새 기록으로 착각하지 않는다.
    const state = () =>
      Promise.all([
        all('SELECT updated_at, app_version FROM careers WHERE id = ?', PACKED),
        all('SELECT count(*) AS n FROM season_telemetry'),
        seasons(PACKED),
      ]);
    const before = await state();
    expect((await putSeason(PACKED, FIRST, { goals: 99 })).status).toBe(200);
    expect(await state()).toEqual(before);
  });

  it('저장이 실패하면 풀기도 되돌아가 묶음이 남는다', async () => {
    const pack = await all('SELECT * FROM career_season_packs');
    await ctx.env.DB.prepare(
      `CREATE TRIGGER reject_late BEFORE INSERT ON career_seasons WHEN NEW.year = ${LAST + 1} BEGIN SELECT RAISE(ABORT, 'test'); END`,
    ).run();
    expect((await putSeason(PACKED, LAST + 1)).status).toBe(503);
    expect(await all('SELECT * FROM career_season_packs')).toEqual(pack);
    expect(await seasons(PACKED)).toEqual([]);
  });

  it('성장 기록 조작 판정은 묶음의 지난 시즌 OVR도 본다', async () => {
    const stats = [50, 50, 50, 50, 50, 50];
    const growth = {
      v: 1,
      o0: 99,
      ph: [],
      a0: stats,
      a1: stats,
      s0: [],
      s1: [],
      pot: { s: 90, b: 0, bl: 0, r: 0 },
    };
    const send = (id: string) =>
      putJson(ctx, cookie, `/v1/careers/${id}/seasons/${LAST + 1}`, {
        ...seasonBody({ age: 24, ovr: 88 }),
        season: { ...seasonBody({ age: 24, ovr: 88 }).season, growth },
      });
    const statuses = [(await send(PACKED)).status, (await send(ROWS)).status];
    expect(statuses).toEqual([200, 200]);
    expect(await all('SELECT id, hidden FROM careers ORDER BY id')).toEqual([
      { id: PACKED, hidden: 1 },
      { id: ROWS, hidden: 1 },
    ]);
  });

  it('진행 중 선수의 업로드에는 푸는 문장이 붙지 않는다', async () => {
    const spy = spyDb(ctx.env.DB);
    const id = '0c000000-0000-4000-8000-00000000000c';
    const env = { ...ctx.env, DB: spy.DB };
    expect(
      (await putJson({ ...ctx, env }, cookie, `/v1/careers/${id}/seasons/2026`, seasonBody()))
        .status,
    ).toBe(200);
    expect(spy.seen.filter((q) => q.includes('career_season_packs'))).toHaveLength(1);
  });

  it('은퇴를 다시 보내도 묶지 않은 선수와 답이 같고, 남의 묶인 선수에는 쓰지 못한다', async () => {
    const again = async (id: string) => {
      const res = await putJson(ctx, cookie, `/v1/careers/${id}/retirement`, SUMMARY);
      return { status: res.status, data: ((await res.json()) as { data: object }).data };
    };
    const rows = await again(ROWS);
    expect(await again(PACKED)).toEqual({ ...rows, data: { ...rows.data, careerId: PACKED } });
    const other = (await issueCookie(ctx)).cookie;
    expect((await putSeason(PACKED, FIRST, {}, other)).status).toBe(409);
    expect((await putSeason(PACKED, LAST + 1, {}, other)).status).toBe(409);
    expect(await all('SELECT career_id FROM career_season_packs')).toEqual([{ career_id: PACKED }]);
  });

  it('계정을 지우면 묶음도 바로 지워지고, 커리어 행만 지워도 남지 않는다', async () => {
    const other = (await issueCookie(ctx)).cookie;
    const kept = '0c000000-0000-4000-8000-00000000000d';
    await putSeasonsFor(ctx.env, other, kept, SUMMARY);
    await putJson(ctx, other, `/v1/careers/${kept}/retirement`, SUMMARY);
    await packSeasons(ctx, [kept]);
    expect((await deleteProfile(ctx.env, cookie, 'pack')).status).toBeLessThan(300);
    expect(await all('SELECT career_id FROM career_season_packs')).toEqual([{ career_id: kept }]);
    expect(await all('SELECT career_id FROM career_seasons')).toEqual([]);
    await ctx.env.DB.prepare('DELETE FROM careers WHERE id = ?').bind(kept).run();
    expect(await all('SELECT career_id FROM career_season_packs')).toEqual([]);
  });
});
