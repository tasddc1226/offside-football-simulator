import { RN_OWNERS_SQL } from '../db/repos/rnOwners.js';
import {
  RnBoardSchema,
  RnBookSchema,
  HofDetailResponseSchema,
  RetiredNumberProgressSchema,
  RetiredNumberCheckResponseSchema,
  RetiredNumbersResponseSchema,
  RetiredNumbersSummarySchema,
  RetirementResponseSchema,
  successEnvelope,
} from '@offside/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { ensureRetiredNumbersBackfilled } from '../db/repos/retiredNumbers.js';
import { EDGE } from '../edgeKeys.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { flushEdge, installFakeEdgeCache } from '../test/edgeCache.js';
import { fakeHub } from '../test/liveHub.js';
import {
  callJson,
  deleteProfile,
  issueCookie,
  putJson,
  RETIREMENT,
  seasonBody,
} from '../test/http.js';

const A = '0c000000-0000-4000-8000-00000000000a';
const B = '0c000000-0000-4000-8000-00000000000b';
const C = '0c000000-0000-4000-8000-00000000000c';

// 프리미어리그 한 구단에서 8시즌 — 해마다 리그·챔스 우승 + 발롱도르(구단 기여 1,000점 넘게).
const legendSeason = (year: number, club: string, clubId?: string) => ({
  year,
  age: year - 2008,
  club,
  ...(clubId ? { clubId } : {}),
  league: '프리미어리그',
  apps: 38,
  goals: 30,
  assists: 10,
  cs: 0,
  rating: 7.8,
  rank: 1,
  ovr: 88,
  honors: ['프리미어리그 우승', 'UEFA 챔피언스리그 우승', '발롱도르'],
});
type Season = ReturnType<typeof legendSeason>;
const quietSeason = (year: number, club: string, clubId: string) => ({
  ...legendSeason(year, club, clubId),
  goals: 3,
  assists: 1,
  honors: [],
});
const years = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
const snapshot = (number: number, career: Season[]) => ({
  number,
  pos: 'FW',
  age: 34,
  peak: 90,
  lastClub: '맨체스터 스카이블루',
  career,
  trophies: [],
  awards: [],
  ballon: [],
  nat: { caps: 0 },
  storyLog: [],
  miles: [],
});
const skyBlue = (number: number, seasons = 8) =>
  snapshot(
    number,
    years(2030, seasons).map((y) => legendSeason(y, '맨체스터 스카이블루', 'pl-0')),
  );
/** 스카이블루 8시즌 + 리버풀 더 레즈 8시즌(둘 다 자격). */
const twoClubs = (number: number) =>
  snapshot(number, [
    ...years(2030, 8).map((y) => legendSeason(y, '맨체스터 스카이블루', 'pl-0')),
    ...years(2038, 7).map((y) => legendSeason(y, '리버풀 더 레즈', 'pl-1')),
  ]);

// 시즌 기록을 수십 번 올리는 테스트가 있어 제한 시간을 늘린다.
describe('영구결번 (T-10-076)', () => {
  let ctx: TestD1;
  let cookie: string;

  beforeEach(async () => {
    // 기본 데이터는 프리시즌 선수다. 실제 시즌 개막과 무관하게 같은 기준으로 검증한다.
    ctx = await createTestD1();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-30T00:00:00.000Z'));
    cookie = (await issueCookie(ctx)).cookie;
  });
  afterEach(async () => {
    vi.useRealTimers();
    await ctx.dispose();
  });

  /** 시즌 기록을 올린다 — 판정은 서버가 받아 둔 시즌으로 한다(스냅샷은 보기용). */
  const putSeasons = async (id: string, seasons: Season[], who = cookie, env = ctx.env) => {
    for (const { year, ...season } of seasons) {
      const res = await callJson(env, 'PUT', `/v1/careers/${id}/seasons/${year}`, {
        cookie: who,
        body: { ...seasonBody(), season },
      });
      expect(res.status).toBe(200);
    }
  };
  const retire = async (
    id: string,
    snap: { career: Season[] },
    publicName: string | null,
    who = cookie,
    env = ctx.env,
  ) => {
    const put = (path: string, body: unknown) => callJson(env, 'PUT', path, { cookie: who, body });
    const { career } = snap;
    await putSeasons(id, career, who, env);
    const res = await put(`/v1/careers/${id}/retirement`, {
      ...RETIREMENT,
      retireAge: career.at(-1)!.age + 1,
      publicName,
      snapshot: snap,
    });
    expect(res.status).toBe(200);
    const data = successEnvelope(RetirementResponseSchema).parse(await res.json()).data;
    lastMiss = data.retiredNumberMiss;
    return data.retiredNumber;
  };
  /** T-11-180 마지막 은퇴 응답의 못 받은 이유. */
  let lastMiss: unknown;
  const list = async (env = ctx.env, query = '') => {
    const res = await createApp().request(`/v1/retired-numbers${query}`, {}, env);
    expect(res.status).toBe(200);
    return successEnvelope(RetiredNumbersResponseSchema).parse(await res.json()).data.items;
  };

  it('진행 중 도전 조회는 저장된 시즌과 같은 시즌의 선점만 보여 주고 결번을 부여하지 않는다', async () => {
    await retire(A, skyBlue(10), '선점');
    await putSeasons(B, twoClubs(10).career);
    const read = async (number = 10, who = cookie) =>
      createApp().request(
        `/v1/careers/${B}/retired-number-progress?number=${number}`,
        { headers: { cookie: who } },
        ctx.env,
      );
    const response = await read();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const data = successEnvelope(RetiredNumberProgressSchema).parse(await response.json()).data;
    expect(data).toMatchObject({ season: 0, number: 10, minSeasons: 6, recordedSeasons: 15 });
    expect(data.clubs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          clubId: 'pl-0',
          seasons: 8,
          progress: 100,
          eligible: true,
          candidate: true,
          availability: 'taken',
        }),
        expect.objectContaining({
          clubId: 'pl-1',
          seasons: 7,
          progress: 100,
          eligible: true,
          candidate: true,
          availability: 'open',
        }),
      ]),
    );
    expect(data.clubs[0]).not.toHaveProperty('score');
    // T-11-429 이적 위험은 지금 구단(마지막 시즌의 구단)에만 생긴다 — 이미 떠난 구단은 늘 false.
    expect(data.clubs.every((club) => typeof club.leaveRisk === 'boolean')).toBe(true);
    expect(data.clubs.find((club) => club.clubId === 'pl-0')?.leaveRisk).toBe(false);
    expect(await list()).toHaveLength(1);
    expect((await read(0)).status).toBe(400);
    const other = (await issueCookie(ctx)).cookie;
    expect((await read(10, other)).status).toBe(409);
    await ctx.env.DB.prepare('UPDATE careers SET service_season = 1 WHERE id = ?').bind(B).run();
    const current = successEnvelope(RetiredNumberProgressSchema).parse(
      await (await read()).json(),
    ).data;
    expect(current.season).toBe(1);
    expect(current.clubs.every((club) => club.availability === 'open')).toBe(true);
    expect(await list()).toHaveLength(1);
  });

  it('도전 조회는 아마추어·복무 시즌을 제외하고 짧은 구단 경력을 조건 충족으로 표시하지 않는다', async () => {
    await putSeasons(B, [quietSeason(2030, '맨체스터 스카이블루', 'pl-0')]);
    const { year: militaryYear, ...military } = quietSeason(2031, '맨체스터 스카이블루', 'pl-0');
    const saved = await callJson(ctx.env, 'PUT', `/v1/careers/${B}/seasons/${militaryYear}`, {
      cookie,
      body: { ...seasonBody(), season: { ...military, mil: true } },
    });
    expect(saved.status).toBe(200);
    const response = await createApp().request(
      `/v1/careers/${B}/retired-number-progress?number=7`,
      { headers: { cookie } },
      ctx.env,
    );
    const data = successEnvelope(RetiredNumberProgressSchema).parse(await response.json()).data;
    expect(data.clubs).toMatchObject([
      { seasons: 1, progress: 0, eligible: false, candidate: false, availability: 'unknown' },
    ]);
    expect(data.recordedSeasons).toBe(2);
  });

  it('이름을 공개한 자격자는 결번을 받고, 명예의 전당 상세·목록에 보인다', async () => {
    expect(await retire(A, skyBlue(10), '김결번')).toMatchObject({
      kind: 'granted',
      clubId: 'pl-0',
      club: '맨체스터 스카이블루',
      number: 10,
      seq: 1,
    });
    expect(await list()).toMatchObject([{ careerId: A, name: '김결번', number: 10, seq: 1 }]);
    // 판정 기준(구단 기여 점수)은 서버 밖으로 내보내지 않는다.
    expect((await list())[0]).not.toHaveProperty('score');
    const res = await createApp().request(`/v1/hof/${A}`, {}, ctx.env);
    const detail = successEnvelope(HofDetailResponseSchema).parse(await res.json()).data;
    expect(detail.entry.retiredNumber).toEqual({
      clubId: 'pl-0',
      club: '맨체스터 스카이블루',
      number: 10,
      seq: 1,
    });
  });

  it('T-11-244 결번을 처음 받은 커리어만 프리미엄 스카우트권 1장을 받는다(익명·재심사·찬 자리는 없음)', async () => {
    const scouts = async () =>
      (
        await ctx.env.DB.prepare(
          `SELECT coalesce(sum(qty), 0) AS n FROM owner_items WHERE item = 'scout'`,
        ).first<{ n: number }>()
      )?.n ?? 0;
    await retire(A, skyBlue(10), null);
    expect(await scouts()).toBe(0);
    await retire(A, skyBlue(10), '김결번');
    expect(await scouts()).toBe(1);
    await retire(A, skyBlue(10), '김결번');
    await retire(B, skyBlue(10), '늦은자');
    expect(await scouts()).toBe(1);
    const inbox = await ctx.env.DB.prepare(
      `SELECT count(*) AS n FROM notifications WHERE source_key LIKE 'retired-number:%'`,
    ).first<{ n: number }>();
    expect(inbox?.n).toBe(1);
  });

  it('자리를 막 잡은 순간에만 앱을 열어 둔 브라우저에 알린다(재전송·익명·이미 찬 자리는 알리지 않는다)', async () => {
    const hub = fakeHub();
    const env = { ...ctx.env, LIVE: hub.ns };
    await retire(A, skyBlue(10), null, cookie, env);
    await retire(A, skyBlue(10), '김결번', cookie, env);
    await vi.waitFor(() => expect(hub.retiredNumbers).toHaveLength(1));
    expect(hub.retiredNumbers[0]).toEqual({
      careerId: A,
      name: '김결번',
      pos: 'FW',
      clubId: 'pl-0',
      club: '맨체스터 스카이블루',
      number: 10,
      seq: 1,
      season: expect.any(Number),
      at: expect.any(String),
    });
    await retire(A, skyBlue(10), '김결번', cookie, env);
    await retire(B, skyBlue(10), '늦은자', cookie, env);
    await new Promise((r) => setTimeout(r, 200));
    expect(hub.retiredNumbers).toHaveLength(1);
  });

  it('자리가 찼으면 두 번째 구단 번호를, 그마저 없으면 보유자를 알려 준다', async () => {
    await retire(A, twoClubs(10), '먼저온');
    expect(await retire(B, twoClubs(10), '두번째')).toMatchObject({
      kind: 'granted',
      clubId: 'pl-1',
      number: 10,
      seq: 2,
    });
    expect(await retire(C, skyBlue(10), '세번째')).toMatchObject({
      kind: 'taken',
      clubId: 'pl-0',
      number: 10,
      holder: '먼저온',
    });
    // 번호가 다르면 같은 구단이라도 받는다.
    const D = '0c000000-0000-4000-8000-00000000000d';
    expect(await retire(D, skyBlue(7), '일곱')).toMatchObject({ kind: 'granted', number: 7 });
  });

  const check = async (id: string) => {
    const res = await callJson(ctx.env, 'GET', `/v1/careers/${id}/retired-number`, { cookie });
    expect(res.status).toBe(200);
    return successEnvelope(RetiredNumberCheckResponseSchema).parse(await res.json()).data
      .retiredNumber;
  };
  const detail = async (id: string) => {
    const res = await createApp().request(`/v1/hof/${id}`, {}, ctx.env);
    expect(res.status).toBe(200);
    return successEnvelope(HofDetailResponseSchema).parse(await res.json()).data;
  };

  it('명예의 벽을 서버에 한 번 기록하고 대표 칭호를 보존하며 구버전 재업로드로 잃지 않는다', async () => {
    await retire(A, skyBlue(10), '선점');
    const snap = { ...skyBlue(10), titles: [{ id: 'goals100', year: 2031 }] };
    await putSeasons(B, snap.career);
    const put = (body: unknown) =>
      callJson(ctx.env, 'PUT', `/v1/careers/${B}/retirement`, { cookie, body });
    const body = {
      ...RETIREMENT,
      retireAge: 34,
      publicName: '후배',
      title: 'goals100',
      snapshot: snap,
    };
    expect((await retire(C, twoClubs(10), '두구단'))?.kind).toBe('granted');
    const res = await put(body);
    expect(
      successEnvelope(RetirementResponseSchema).parse(await res.json()).data.retiredNumber,
    ).toMatchObject({ kind: 'taken', wallOfHonor: true });
    let d = await detail(B);
    expect(d.entry.title).toBe('goals100');
    expect(d.entry.retiredNumber).toBeNull();
    expect(d.entry.wallOfHonor).toBe(true);
    expect(d.snapshot?.titles?.filter((t) => t.id === 'wall_of_honor')).toHaveLength(1);
    const before = await ctx.env.DB.prepare('SELECT wall_of_honor_json FROM careers WHERE id = ?')
      .bind(B)
      .first();
    await put({ ...RETIREMENT, publicName: '후배' }); // no snapshot/title, old client
    await check(B);
    expect(
      await ctx.env.DB.prepare('SELECT wall_of_honor_json FROM careers WHERE id = ?')
        .bind(B)
        .first(),
    ).toEqual(before);
    d = await detail(B);
    expect(d.entry.title).toBe('goals100');
    const selected = await put({ ...body, title: 'wall_of_honor' });
    expect(successEnvelope(RetirementResponseSchema).parse(await selected.json()).data.title).toBe(
      'wall_of_honor',
    );
    const selectedCheck = await callJson(ctx.env, 'GET', `/v1/careers/${B}/retired-number`, {
      cookie,
    });
    expect(
      successEnvelope(RetiredNumberCheckResponseSchema).parse(await selectedCheck.json()).data
        .title,
    ).toBe('wall_of_honor');
    expect((await detail(B)).entry.title).toBe('wall_of_honor');
    await put({ ...body, title: 'goals100', publicName: null });
    expect((await detail(B)).entry.title).toBe('goals100');
    expect(await check(B)).toMatchObject({ wallOfHonor: true });
    await ctx.env.DB.prepare('DELETE FROM retired_numbers WHERE career_id = ?').bind(A).run();
    expect(await check(B)).toMatchObject({ kind: 'taken', wallOfHonor: true, holder: null });
    expect((await list()).some((x) => x.careerId === B)).toBe(false);
  });

  it('스냅샷·대표 칭호 위조는 첫 은퇴와 늦은 스냅샷 업로드·공개 읽기에서 거른다', async () => {
    const forged = {
      ...skyBlue(10),
      titles: [
        { id: 'wall_of_honor', year: 2037 },
        { id: 'goals100', year: 2032 },
      ],
    };
    await putSeasons(A, forged.career);
    const body = {
      ...RETIREMENT,
      retireAge: 34,
      publicName: '선수',
      snapshot: forged,
      title: 'wall_of_honor',
    };
    await callJson(ctx.env, 'PUT', `/v1/careers/${A}/retirement`, { cookie, body });
    expect((await detail(A)).entry.title).toBeNull();
    expect((await detail(A)).snapshot?.titles).toEqual([{ id: 'goals100', year: 2032 }]);
    await ctx.env.DB.prepare('UPDATE careers SET snapshot_json = NULL WHERE id = ?').bind(A).run();
    await callJson(ctx.env, 'PUT', `/v1/careers/${A}/retirement`, { cookie, body });
    expect((await detail(A)).snapshot?.titles?.some((t) => t.id === 'wall_of_honor')).toBe(false);
    // Pre-feature forged data must also be sanitized in public responses.
    await ctx.env.DB.prepare('UPDATE careers SET snapshot_json = ?, title = ? WHERE id = ?')
      .bind(JSON.stringify(forged), 'wall_of_honor', A)
      .run();
    expect((await detail(A)).entry.title).toBeNull();
    expect((await detail(A)).snapshot?.titles?.some((t) => t.id === 'wall_of_honor')).toBe(false);
  });

  it('구버전 은퇴에 없던 번호는 늦은 스냅샷으로 만들어 칭호를 받지 못한다', async () => {
    await retire(A, skyBlue(10), '선점');
    await putSeasons(B, skyBlue(10).career);
    await callJson(ctx.env, 'PUT', `/v1/careers/${B}/retirement`, {
      cookie,
      body: { ...RETIREMENT, retireAge: 34, publicName: '옛선수' },
    });
    await callJson(ctx.env, 'PUT', `/v1/careers/${B}/retirement`, {
      cookie,
      body: { ...RETIREMENT, retireAge: 34, publicName: '옛선수', snapshot: skyBlue(10) },
    });
    expect(await check(B)).toBeNull();
    const d = await detail(B);
    expect(d.entry.number).toBeNull();
    expect(d.entry.wallOfHonor).toBe(false);
    expect(d.snapshot?.number).toBe(10); // display detail can still be recovered
  });

  it('기존 커리어는 당시 시즌 기준·은퇴 전 기록과 모든 후보의 선점 시각이 증명될 때만 복원한다', async () => {
    await retire(A, skyBlue(10), '먼저');
    await retire(B, skyBlue(10), '나중');
    await ctx.env.DB.prepare('UPDATE careers SET wall_of_honor_json = NULL WHERE id = ?')
      .bind(B)
      .run();
    // Same preseason career, now in season 1 with a stricter cutoff.
    vi.setSystemTime(new Date('2026-10-10T00:00:00.000Z'));
    expect(await check(B)).toMatchObject({ kind: 'taken', wallOfHonor: true });
    await ctx.env.DB.prepare('UPDATE careers SET wall_of_honor_json = NULL WHERE id = ?')
      .bind(B)
      .run();
    await ctx.env.DB.prepare('UPDATE retired_numbers SET granted_at = ? WHERE career_id = ?')
      .bind('2026-10-01T00:00:00.000Z', A)
      .run();
    expect(await check(B)).toMatchObject({ kind: 'taken', wallOfHonor: false });
    await ctx.env.DB.prepare('UPDATE retired_numbers SET granted_at = ? WHERE career_id = ?')
      .bind('2026-09-29T00:00:00.000Z', A)
      .run();
    await ctx.env.DB.prepare('UPDATE career_seasons SET created_at = ? WHERE career_id = ?')
      .bind('2026-10-01T00:00:00.000Z', B)
      .run();
    expect(await check(B)).toMatchObject({ kind: 'taken', wallOfHonor: false });
  });

  it('두 번째 후보가 비어 있거나 익명·숨김·미달·짧은 커리어면 명예의 벽을 주지 않는다', async () => {
    await retire(A, skyBlue(10), '선점');
    expect(await retire(B, twoClubs(10), '두번째빈번호')).toMatchObject({ kind: 'granted' });
    expect((await detail(B)).entry.wallOfHonor).toBe(false);
    expect(await retire(C, skyBlue(10), null)).toMatchObject({ kind: 'anonymous' });
    await ctx.env.DB.prepare('UPDATE careers SET hidden = 1, public_name = ? WHERE id = ?')
      .bind('가림', C)
      .run();
    expect(await check(C)).toBeNull();
    expect(
      await ctx.env.DB.prepare('SELECT wall_of_honor_json FROM careers WHERE id = ?')
        .bind(C)
        .first(),
    ).toEqual({ wall_of_honor_json: null });
    await ctx.env.DB.prepare('UPDATE careers SET hidden = 0, retire_age = 29 WHERE id = ?')
      .bind(C)
      .run();
    expect(await check(C)).toBeNull();
  });

  it('drives the owner snapshot from retired numbers and only probes careers and profiles by key', async () => {
    const { results } = await ctx.env.DB.prepare('EXPLAIN QUERY PLAN ' + RN_OWNERS_SQL).all<{
      detail: string;
    }>();
    const plan = results.map((r) => r.detail);
    expect(plan[0]).toMatch(/^SCAN r\b/);
    for (const alias of ['c', 'p'])
      expect(
        plan.some((step) => step.startsWith('SEARCH ' + alias + ' ') && step.includes('id=?')),
      ).toBe(true);
  });
  it('구단주 순위는 계정별로 합산하고 비공개 이름·숨긴 선수와 내부 키를 보호한다', async () => {
    await retire(A, skyBlue(10), '같은이름');
    await retire(B, skyBlue(11), '같은이름');
    await retire(C, skyBlue(12), '숨긴이름');
    await ctx.env.DB.prepare('UPDATE careers SET hidden = 1 WHERE id = ?').bind(C).run();
    await ctx.env.DB.prepare('UPDATE careers SET public_name = NULL WHERE id = ?').bind(B).run();
    const url = '/v1/retired-numbers/owners';
    const get = (path: string) => createApp().request(url + path, {}, ctx.env);
    const response = await get('?season=0');
    const data = successEnvelope(RnBoardSchema).parse(await response.json()).data;
    expect(data.rows).toEqual([{ nickname: null, anchor: A, count: 2, lifetime: 2, rank: 1 }]);
    expect((await get('/me')).status).toBe(401);
    const other = await issueCookie(ctx);
    const empty = await createApp().request(
      url + '/me',
      { headers: { cookie: other.cookie } },
      ctx.env,
    );
    expect(successEnvelope(RnBookSchema).parse(await empty.json()).data).toBeNull();
    const mine = await createApp().request(url + '/me', { headers: { cookie } }, ctx.env);
    expect(mine.headers.get('cache-control')).toContain('no-store');
    const json = await mine.json();
    const book = successEnvelope(RnBookSchema).parse(json).data;
    expect(book?.items).toHaveLength(2);
    expect(book?.items).toContainEqual(
      expect.objectContaining({ careerId: null, name: null, number: 11 }),
    );
    expect(JSON.stringify(json)).not.toContain('profileId');
    expect(JSON.stringify(json)).not.toContain(B);
    const detail = await get('/by/' + A);
    expect(successEnvelope(RnBookSchema).parse(await detail.json()).data).toEqual(book);
    expect((await get('?page=0')).status).toBe(400);
  });

  it('T-11-101: 벽 첫 화면은 구단별 수·최근 결번만, 구단·최신순 페이지는 따로 받는다', async () => {
    await retire(A, twoClubs(10), '먼저온'); // pl-0 10번, seq 1
    await retire(B, twoClubs(10), '두번째'); // pl-1 10번, seq 2
    const D = '0c000000-0000-4000-8000-00000000000d';
    await retire(D, skyBlue(7), '일곱'); // pl-0 7번, seq 3
    await ctx.env.DB.prepare('UPDATE careers SET dpos = ? WHERE id = ?').bind('W', D).run();

    const res = await createApp().request('/v1/retired-numbers/summary?season=0', {}, ctx.env);
    expect(res.status).toBe(200);
    const sum = successEnvelope(RetiredNumbersSummarySchema).parse(await res.json()).data;
    expect(sum).toMatchObject({
      season: 0,
      total: 3,
      clubs: [
        { clubId: 'pl-0', count: 2 },
        { clubId: 'pl-1', count: 1 },
      ],
      recent: [{ careerId: D }, { careerId: B }, { careerId: A }],
    });
    // 한 구단은 등번호 순.
    expect(await list(ctx.env, '?season=0&club=pl-0')).toMatchObject([
      { careerId: D, number: 7, dpos: 'W' },
      { careerId: A, number: 10 },
    ]);
    expect(await list(ctx.env, '?season=0&club=pl-9')).toEqual([]);
    const page = async (before: number) => {
      const r = await createApp().request(
        `/v1/retired-numbers?season=0&before=${before}`,
        {},
        ctx.env,
      );
      return successEnvelope(RetiredNumbersResponseSchema).parse(await r.json()).data;
    };
    expect(await page(0)).toMatchObject({
      items: [{ seq: 3 }, { seq: 2 }, { seq: 1 }],
      next: null,
    });
    expect(await page(3)).toMatchObject({ items: [{ seq: 2 }, { seq: 1 }], next: null });
    expect((await createApp().request('/v1/retired-numbers?club=PL 0', {}, ctx.env)).status).toBe(
      400,
    );
    expect((await createApp().request('/v1/retired-numbers?before=-1', {}, ctx.env)).status).toBe(
      400,
    );
    // 게임에 없는 구단은 캐시 키를 늘리지 않게 400.
    expect((await createApp().request('/v1/retired-numbers?club=zz-0', {}, ctx.env)).status).toBe(
      400,
    );
  });

  it('T-11-121: 벽 첫 화면 요약에 그 시즌 명예의 벽이 실리고, 칭호를 막 주면 요약 캐시를 지운다', async () => {
    const edge = installFakeEdgeCache();
    try {
      const summary = async (season: number) => {
        const res = await createApp().request(
          `/v1/retired-numbers/summary?season=${season}`,
          {},
          ctx.env,
        );
        return successEnvelope(RetiredNumbersSummarySchema).parse(await res.json()).data;
      };
      await retire(A, skyBlue(10), '선점');
      await retire(C, twoClubs(10), '두구단');
      expect((await summary(0)).wall).toEqual([]);
      await flushEdge();
      edge.purged.length = 0;
      expect(await retire(B, skyBlue(10), '후배')).toMatchObject({ wallOfHonor: true });
      await flushEdge();
      expect(edge.purged).toContain(`http://localhost${EDGE.retiredNumbersSummary(0)}`);
      expect(edge.purged).toContain(`http://localhost${EDGE.retiredNumbersClub(0, 'pl-0')}`);
      expect(await summary(0)).toMatchObject({
        wall: [{ careerId: B, name: '후배', clubId: 'pl-0', number: 10 }],
        wallTotal: 1,
      });
      // T-11-234 구단 화면은 요약 상한과 상관없이 구단 응답에서 그 구단 명예의 벽을 받는다.
      const club = async (clubId: string) => {
        const res = await createApp().request(
          `/v1/retired-numbers?season=0&club=${clubId}`,
          {},
          ctx.env,
        );
        return successEnvelope(RetiredNumbersResponseSchema).parse(await res.json()).data;
      };
      expect((await club('pl-0')).wall).toMatchObject([{ careerId: B, number: 10 }]);
      expect((await club('pl-1')).wall).toEqual([]);
      // 다른 시즌 요약엔 없다.
      expect((await summary(1)).wall).toEqual([]);
    } finally {
      edge.uninstall();
    }
  });

  it('익명이면 자리를 잡지 않고, 이름을 공개하는 순간 잡는다(나중에 숨겨도 유지)', async () => {
    expect(await retire(A, skyBlue(10), null)).toMatchObject({ kind: 'anonymous', number: 10 });
    expect(await list()).toEqual([]);
    expect(await retire(B, skyBlue(10), '공개함')).toMatchObject({ kind: 'granted' });
    // A가 뒤늦게 이름을 공개해도 먼저 공개한 B의 자리다.
    expect(await retire(A, skyBlue(10), '늦게공개')).toMatchObject({
      kind: 'taken',
      holder: '공개함',
    });
    expect(await retire(B, skyBlue(10), null)).toMatchObject({ kind: 'granted', seq: 1 });
  });

  it('기준에 못 미치거나 한 구단 시즌이 짧으면 null', async () => {
    const quiet = snapshot(
      9,
      years(2030, 10).map((y) => quietSeason(y, '맨체스터 스카이블루', 'pl-0')),
    );
    expect(await retire(A, quiet, '평범')).toBeNull();
    // T-11-264 한 구단에서 3시즌 이상 뛰었으면 점수가 기준의 절반 아래라도 어디서 모자랐는지 알려 준다(시즌 수·점수 함께).
    expect(lastMiss).toMatchObject({
      reason: 'score',
      club: '맨체스터 스카이블루',
      seasons: 10,
      need: 6,
    });
    expect((lastMiss as { pct: number }).pct).toBeLessThan(50);
    const short = snapshot(
      9,
      years(2030, 5).map((y) => legendSeason(y, '맨체스터 스카이블루', 'pl-0')),
    );
    expect(await retire(B, short, '짧음')).toBeNull();
    expect(lastMiss).toBeUndefined(); // 20대 은퇴는 결번 심사 자체가 없다
    // T-11-180 점수는 넘었지만 한 구단 시즌이 모자란 이유를 알려 준다(공개 명예의 전당에 오르는 30세 이상 은퇴).
    const late = snapshot(
      9,
      years(2040, 5).map((y) => legendSeason(y, '맨체스터 스카이블루', 'pl-0')),
    );
    expect(await retire(C, late, '늦게')).toBeNull();
    expect(lastMiss).toEqual({
      reason: 'seasons',
      club: '맨체스터 스카이블루',
      seasons: 5,
      need: 6,
      pct: 100,
    });
  });

  it('보유자 프로필이 지워지면 자리가 빈다', async () => {
    const other = (await issueCookie(ctx)).cookie;
    await retire(A, skyBlue(10), '지울사람', other);
    expect((await deleteProfile(ctx.env, other, 'idem-rn-del')).status).toBe(204);
    expect(await list()).toEqual([]);
    expect(await retire(B, skyBlue(10), '다음')).toMatchObject({ kind: 'granted' });
  });

  it('처음 배포 때 기존 은퇴를 은퇴 시각 순서로 소급한다(옛 기록은 구단 이름·바꾼 이름으로 찾는다)', async () => {
    const other = (await issueCookie(ctx)).cookie;
    // 옛 기록: 시즌에 clubId가 없다. B는 구단 이름을 바꿔 뛰었다.
    const oldSky = snapshot(
      10,
      years(2030, 8).map((y) => legendSeason(y, '맨체스터 스카이블루')),
    );
    const renamed = snapshot(
      10,
      years(2030, 8).map((y) => legendSeason(y, '우리 시티')),
    );
    await retire(A, oldSky, '나중은퇴');
    await retire(B, renamed, '먼저은퇴', other);
    await putJson(ctx, other, '/v1/club-custom', {
      clubs: { 'pl-0': { name: '우리 시티' } },
      updatedAt: new Date().toISOString(),
    });
    // 규칙 도입 전 상태로 되돌리고, B가 먼저 은퇴한 것으로 바꾼다.
    const db = ctx.env.DB;
    await db.batch([
      db.prepare('DELETE FROM retired_numbers'),
      db.prepare("DELETE FROM app_meta WHERE key LIKE 'retired_numbers_%'"),
      db
        .prepare('UPDATE careers SET retired_at = ?1 WHERE id = ?2')
        .bind('2026-01-01T00:00:00.000Z', B),
    ]);
    expect(await ensureRetiredNumbersBackfilled(ctx.db, 1)).toBe(true);
    expect(await ensureRetiredNumbersBackfilled(ctx.db, 1)).toBe(true);
    expect(await ensureRetiredNumbersBackfilled(ctx.db, 1)).toBe(false);
    expect(await list()).toMatchObject([
      { careerId: B, clubId: 'pl-0', seq: 1, grantedAt: '2026-01-01T00:00:00.000Z' },
    ]);
    expect(await ensureRetiredNumbersBackfilled(ctx.db, 1)).toBe(false);
  });

  it('소급이 끝나기 전의 은퇴는 옛 은퇴가 먼저 자리를 잡은 뒤에 심사한다', async () => {
    const other = (await issueCookie(ctx)).cookie;
    await retire(B, skyBlue(10), '옛레전드', other);
    const db = ctx.env.DB;
    await db.batch([
      db.prepare('DELETE FROM retired_numbers'),
      db.prepare("DELETE FROM app_meta WHERE key LIKE 'retired_numbers_%'"),
    ]);
    // 고정된 시각에서도 새 은퇴가 기존 은퇴보다 뒤임을 명시한다.
    vi.setSystemTime(new Date(Date.now() + 1000));
    expect(await retire(A, skyBlue(10), '새레전드')).toMatchObject({
      kind: 'taken',
      holder: '옛레전드',
    });
  });
  it('내 선수 심사 조회: 소급으로 받은 결번·이미 찬 자리를 알려 주고, 남의 커리어는 거부한다', async () => {
    const other = (await issueCookie(ctx)).cookie;
    await retire(B, skyBlue(10), '옛레전드', other);
    await retire(A, skyBlue(10), '새레전드');
    // 배포 전 은퇴처럼 응답을 못 받은 기록을 흉내 낸다 — 자리는 서버에만 있다.
    const check = async (id: string, who: string) => {
      const res = await callJson(ctx.env, 'GET', `/v1/careers/${id}/retired-number`, {
        cookie: who,
      });
      return { status: res.status, body: (await res.json()) as unknown };
    };
    const mine = await check(A, cookie);
    expect(mine.status).toBe(200);
    expect(
      successEnvelope(RetiredNumberCheckResponseSchema).parse(mine.body).data.retiredNumber,
    ).toMatchObject({ kind: 'taken', holder: '옛레전드' });
    const theirs = await check(B, other);
    expect(
      successEnvelope(RetiredNumberCheckResponseSchema).parse(theirs.body).data.retiredNumber,
    ).toMatchObject({ kind: 'granted', seq: 1 });
    expect((await check(B, cookie)).status).toBe(409);
  });
  it('스냅샷을 부풀려 보내도 받아 둔 시즌 기록으로 판정한다', async () => {
    const quiet = years(2030, 8).map((y) => quietSeason(y, '맨체스터 스카이블루', 'pl-0'));
    await putSeasons(A, quiet);
    const res = await callJson(ctx.env, 'PUT', `/v1/careers/${A}/retirement`, {
      cookie,
      body: { ...RETIREMENT, publicName: '부풀림', snapshot: skyBlue(10) },
    });
    expect(
      successEnvelope(RetirementResponseSchema).parse(await res.json()).data.retiredNumber,
    ).toBeNull();
    expect(await list()).toEqual([]);
  });

  it('은퇴 뒤에 덧붙인 시즌·게임에 없는 클럽 id는 세지 않는다', async () => {
    // 5시즌(자격 미달)으로 은퇴한 뒤 레전드 시즌을 덧붙이고 이름 공개로 다시 심사받는다.
    const five = snapshot(
      10,
      years(2030, 5).map((y) => legendSeason(y, '맨체스터 스카이블루', 'pl-0')),
    );
    expect(await retire(A, five, null)).toBeNull();
    await putSeasons(
      A,
      years(2035, 5).map((y) => legendSeason(y, '맨체스터 스카이블루', 'pl-0')),
    );
    expect(await retire(A, skyBlue(10), '덧붙임')).toBeNull();
    // 없는 클럽 id + 모르는 구단 이름은 어느 구단의 결번도 아니다.
    const fake = snapshot(
      10,
      years(2030, 8).map((y) => legendSeason(y, '가짜 구단', 'pl-99')),
    );
    expect(await retire(B, fake, '가짜')).toBeNull();
  });

  it('T-11-029: 시즌 1 선수는 프리시즌 선수와 같은 구단·번호의 결번을 받고, seq도 시즌마다 센다', async () => {
    const hub = fakeHub();
    const env = { ...ctx.env, LIVE: hub.ns };
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-30T00:00:00.000Z')); // 프리시즌
    expect(await retire(A, skyBlue(10), '프리시즌', cookie, env)).toMatchObject({
      kind: 'granted',
      number: 10,
      seq: 1,
    });
    expect(await retire(B, skyBlue(7), '프리일곱', cookie, env)).toMatchObject({ seq: 2 });
    // 개막 전 기본 목록은 프리시즌.
    expect(await list()).toMatchObject([{ careerId: A }, { careerId: B }]);

    vi.setSystemTime(new Date('2026-10-10T00:00:00.000Z')); // 시즌 1
    // 프리시즌 선수가 시즌 중에 자리를 차지했어도 시즌 1 선수가 같은 번호를 받는다.
    expect(await retire(C, skyBlue(10, 12), '시즌일', cookie, env)).toMatchObject({
      kind: 'granted',
      clubId: 'pl-0',
      number: 10,
      seq: 1,
    });
    await vi.waitFor(() => expect(hub.retiredNumbers.map((r) => r.season)).toEqual([0, 0, 1]));
    // 시즌 안에서는 여전히 먼저 잡은 쪽이 영구 보유한다.
    const D = '0c000000-0000-4000-8000-00000000000d';
    expect(await retire(D, skyBlue(10, 12), '시즌이', cookie, env)).toMatchObject({
      kind: 'taken',
      holder: '시즌일',
    });
    // T-11-094 프리시즌엔 결번을 받던 8시즌 공격수도 시즌 1 기준(포지션별)엔 못 미친다.
    const E = '0c000000-0000-4000-8000-00000000000e';
    expect(await retire(E, skyBlue(9), '시즌삼', cookie, env)).toBeNull();
    // 기본 목록은 지금 시즌, ?season=으로 프리시즌 목록.
    expect(await list()).toMatchObject([{ careerId: C, seq: 1 }]);
    expect(await list(ctx.env, '?season=1')).toMatchObject([{ careerId: C, seq: 1 }]);
    expect(await list(ctx.env, '?season=0')).toMatchObject([
      { careerId: A, seq: 1 },
      { careerId: B, seq: 2 },
    ]);
    const res = await createApp().request('/v1/retired-numbers?season=0', {}, ctx.env);
    expect(successEnvelope(RetiredNumbersResponseSchema).parse(await res.json()).data.season).toBe(
      0,
    );
    expect((await createApp().request('/v1/retired-numbers?season=9', {}, ctx.env)).status).toBe(
      400,
    );
    // 명예의 전당 상세의 결번은 그 선수 시즌 것이다.
    const detail = await createApp().request(`/v1/hof/${C}`, {}, ctx.env);
    expect(
      successEnvelope(HofDetailResponseSchema).parse(await detail.json()).data.entry.retiredNumber,
    ).toMatchObject({ number: 10, seq: 1 });
  });
});
