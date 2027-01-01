import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { cardValue } from '@offside/contracts/market-value';
import { retireAtOf } from '@offside/contracts/service-seasons';
import { boundValueRows } from '../../plausibility.js';
import { createTestD1, syncCards, type TestD1 } from '../../test/d1.js';
import { packSeasons } from '../../test/seasonPacks.js';
import { careers, careerSeasonPacks, careerSeasons } from '../schema.js';
import { createDb } from '../client.js';
import { sweepAnomalies, sweepAnomaliesPage } from './anomalies.js';
import {
  blockingReasons,
  blockingReasonsOf,
  signalTotals,
  type SignalTotals,
} from './automation.js';
import { automationEnforcement, sweepAutomation } from './automationEnforcement.js';
import { readBest11, runBest11Daily, type Best11DailyCursor } from './best11.js';
import { storedSeasonsOf } from './careers.js';
import { recordCareerFirsts, rejudgeCareer, runFirstsRescan } from './firsts.js';
import {
  gameCenterExpandedProgress,
  gameCenterProgress,
  gameServicesProgress,
} from './gameCenter.js';
import { MAIN_CLUB_STATE_KEY, runMainClubBackfill } from './mainClub.js';
import { managerOriginOf } from './managers.js';
import { cardForListing, listingCeilingBase } from './market.js';
import { proClubsOf, seasonCareersOf } from './ownerTeams.js';
import { firstPortrait } from './portraits.js';
import { ensureRetiredNumbersBackfilled, retiredNumberProgress } from './retiredNumbers.js';
import {
  decodeSeasonPack,
  encodeSeasonPack,
  PACK_FIELDS,
  seasonRowsOf,
  unpackStatements,
  UNPACKED_HASH,
} from './seasonPacks.js';

const NOW = '2026-10-21T00:00:00.000Z';
const T0 = '2026-10-10T01:02:03.456Z';
type Season = typeof careerSeasons.$inferInsert;

const sig = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    ms: 40_000,
    clicks: 25,
    keys: 0,
    touches: 0,
    moves: 100,
    synthetic: 0,
    hiddenMs: 0,
    webdriver: false,
    headless: false,
    ...over,
  });
const season = (careerId: string, i: number, over: Partial<Season> = {}): Season => ({
  careerId,
  year: 2026 + i,
  age: 18 + i,
  club: '맨체스터 스카이블루',
  clubId: 'pl-0',
  league: '프리미어리그',
  apps: 38,
  goals: 30,
  assists: 10,
  rating: 7.8,
  rank: '1',
  ovr: 70 + i,
  honorsJson: '[]',
  mil: 0,
  cs: 0,
  lgApps: 30,
  lgGoals: 20,
  caps: 5,
  eventsJson: '[]',
  createdAt: new Date(Date.parse(T0) + i * 1001).toISOString(),
  ...over,
});

/** 선수 넷: 스타 · 옛 기록(빈 칸과 까다로운 글자) · 조작 의심 · 앱 선수. 다섯째는 진행 중이라 묶이지 않는다. */
const PLAYERS: Record<string, Season[]> = {
  star: [
    season('star', 0, { club: '서울고', clubId: 'hs-1', league: '고교 리그', ovr: 60 }),
    season('star', 1, { club: '국군', clubId: null, league: 'K리그2', mil: 1, ovr: 64 }),
    ...Array.from({ length: 11 }, (_, i) =>
      season('star', i + 2, {
        ovr: 80 + Math.min(i, 10),
        honorsJson: JSON.stringify(
          i % 2
            ? ['프리미어리그 우승', 'UEFA 챔피언스리그 우승', '발롱도르']
            : ['프리미어리그 우승', 'UEFA 챔피언스리그 우승', '발롱도르', 'FIFA 월드컵 우승'],
        ),
        signalsJson: sig(),
      }),
    ),
    // 가격을 매기는 시즌(최고 OVR). 라리가라 판매 상한은 프리미어리그 값으로 다시 계산된다.
    season('star', 13, { club: '마드리드', clubId: 'll-0', league: '라리가', ovr: 92 }),
  ],
  old: [
    season('old', 0, {
      club: `O'Neil "FC" \\ 한글\n`,
      clubId: null,
      league: '테스트 리그',
      rating: 6.25,
      rank: '-',
      cs: null,
      lgApps: null,
      lgGoals: null,
      caps: null,
      honorsJson: 'broken',
    }),
    season('old', 1, { clubId: null, club: '경주 원자력', league: 'K3', rating: 7, goals: 0 }),
  ],
  bot: [
    season('bot', 0, { ovr: 99, signalsJson: sig({ clicks: 0 }) }),
    season('bot', 1, { ovr: 60, signalsJson: null }),
    season('bot', 2, { ovr: 95, signalsJson: sig({ clicks: 0 }) }),
  ],
  app: [
    season('app', 0, { signalsJson: sig({ clicks: 0, app: true, touches: 300, same: 290 }) }),
    season('app', 1, { signalsJson: 'broken' }),
  ],
  live: [season('live', 0, { signalsJson: sig() })],
};
const RETIRED = ['star', 'old', 'bot', 'app'];

async function seed(ctx: TestD1, packs: string[]) {
  await ctx.env.DB.prepare(
    "INSERT INTO profiles (id, google_sub, settings_json, created_at, last_seen_at) VALUES ('me', 'g', '{}', ?1, ?1), ('other', NULL, '{}', ?1, ?1)",
  )
    .bind(T0)
    .run();
  for (const [id, rows] of Object.entries(PLAYERS)) {
    const retired = id !== 'live';
    await ctx.db.insert(careers).values({
      id,
      profileId: 'me',
      pos: 'FW',
      dpos: 'ST',
      foot: '오른발',
      type: 'poacher',
      trait: 'late',
      startYear: 2026,
      status: retired ? 'retired' : 'active',
      appVersion: '1',
      createdAt: T0,
      updatedAt: T0,
      serviceSeason: 1,
      ...(retired && {
        retiredAt: '2026-10-20T03:00:00.000Z',
        retireAge: 36,
        peak: 92,
        legendScore: 2000,
        caps: 60,
        ballon: id === 'star' ? 4 : 0,
        publicName: `선수 ${id}`,
        shirtNumber: 9,
        snapshotJson: JSON.stringify({
          number: 9,
          career: rows.map((r) => ({
            year: r.year,
            age: r.age,
            club: r.club,
            clubId: r.clubId ?? undefined,
            league: r.league,
            ovr: 99,
            mil: !!r.mil,
          })),
        }),
      }),
    });
    for (const row of rows) await ctx.db.insert(careerSeasons).values(row);
  }
  await syncCards(ctx, 1);
  if (packs.length) await packSeasons(ctx, packs);
}

describe('T-11-1015 시즌 묶음', () => {
  /** 같은 선수들을 줄로만 · 섞어서 · 묶음으로만 둔 D1 셋. */
  const layouts: Record<string, TestD1> = {};
  beforeAll(async () => {
    for (const [name, packs] of [
      ['rows', []],
      ['mixed', ['star', 'bot']],
      ['packs', RETIRED],
    ] as const) {
      layouts[name] = await createTestD1();
      await seed(layouts[name], [...packs]);
    }
  }, 60_000);
  afterAll(async () => {
    for (const ctx of Object.values(layouts)) await ctx.dispose();
  });
  // 판정 결과는 테스트마다 비운다.
  beforeEach(async () => {
    for (const ctx of Object.values(layouts))
      await ctx.env.DB.batch(
        [
          'UPDATE careers SET hidden = 0',
          'DELETE FROM server_firsts',
          'DELETE FROM server_records',
          'DELETE FROM firsts_repairs',
          'DELETE FROM app_meta',
        ].map((q) => ctx.env.DB.prepare(q)),
      );
  });

  const all = async (ctx: TestD1, q: string) => (await ctx.env.DB.prepare(q).all()).results;
  /** 세 배치에서 결과가 같은지 보고 그 값을 돌려준다. */
  async function same<T>(read: (ctx: TestD1) => Promise<T>): Promise<T> {
    const rows = await read(layouts.rows!);
    expect(await read(layouts.mixed!)).toEqual(rows);
    expect(await read(layouts.packs!)).toEqual(rows);
    return rows;
  }

  it('v1 칸 순서와 모양을 고정한다', () => {
    expect(PACK_FIELDS).toEqual([
      'year',
      'age',
      'club',
      'clubId',
      'league',
      'apps',
      'goals',
      'assists',
      'rating',
      'rank',
      'ovr',
      'honorsJson',
      'mil',
      'cs',
      'lgApps',
      'lgGoals',
      'caps',
      'createdAt',
    ]);
    const row = {
      ...season('x', 1, { honorsJson: '["컵"]', rating: 7.25 }),
      clubId: null,
      cs: 3,
      lgApps: null,
      lgGoals: 2,
      caps: 1,
      signalsJson: sig({ app: true, touches: 10, same: 4 }),
    };
    expect(encodeSeasonPack([row, { ...row, year: 2026, signalsJson: null }])).toEqual({
      n: 2,
      seasons:
        '[[2026,19,"맨체스터 스카이블루",null,"프리미어리그",38,30,10,7.25,"1",71,"[\\"컵\\"]",0,3,null,2,1,"2026-10-10T01:02:04.457Z"],' +
        '[2027,19,"맨체스터 스카이블루",null,"프리미어리그",38,30,10,7.25,"1",71,"[\\"컵\\"]",0,3,null,2,1,"2026-10-10T01:02:04.457Z"]]',
      signals:
        '{"seasons":1,"webdriver":0,"headless":0,"synthetic":0,"clicks":25,"touches":10,"moves":100,"noInput":0,"appTouches":10,"same":4}',
    });
    // 칸이 뒤에 더해지기 전의 묶음은 없는 칸을 NULL로 읽는다.
    expect(
      decodeSeasonPack({ careerId: 'x', seasons: '[[2026,18]]' }, ['year', 'createdAt']),
    ).toEqual([{ careerId: 'x', year: 2026, createdAt: null }]);
  });

  it('조작 요약 합계로 본 판정이 원문으로 본 판정과 같다', () => {
    const cases: (string | null)[][] = [
      [sig({ webdriver: true })],
      [sig({ headless: true })],
      [sig({ synthetic: 3, clicks: 2 }), sig({ synthetic: 3, clicks: 2 })],
      [sig({ synthetic: 5, clicks: 5 })],
      [sig({ clicks: 0 }), sig({ clicks: 0 })],
      [sig({ clicks: 0 }), null, 'broken'],
      [sig({ clicks: 0, app: true }), sig({ clicks: 0, app: true })],
    ];
    for (const c of cases) {
      const totals = JSON.parse(JSON.stringify(signalTotals(c))) as SignalTotals;
      expect(blockingReasonsOf(totals)).toEqual(blockingReasons(c));
    }
    expect(signalTotals([null, 'broken'])).toBeNull();
  });

  it('모든 칸이 그대로 돌아온다(빈 칸 · 깨진 수상 · 까다로운 글자)', async () => {
    const rows = await same(async (ctx) =>
      (await seasonRowsOf(ctx.db, Object.keys(PLAYERS), PACK_FIELDS)).sort(
        (a, b) => a.careerId.localeCompare(b.careerId) || a.year - b.year,
      ),
    );
    expect(rows).toHaveLength(22);
    expect(rows.find((r) => r.careerId === 'old')).toMatchObject({
      club: `O'Neil "FC" \\ 한글\n`,
      honorsJson: 'broken',
      rating: 6.25,
      caps: null,
    });
  });

  it('구단주 업적 · 같은 구단 · 영구결번 · 베스트 11 재료가 같다', async () => {
    const mine = await same((ctx) => seasonCareersOf(ctx.db, 'me', 1));
    expect(mine.find((c) => c.id === 'star')?.seasons).toHaveLength(14);
    const clubs = await same(async (ctx) =>
      [...(await proClubsOf(ctx.db, Object.keys(PLAYERS), []))].sort(([a], [b]) =>
        a.localeCompare(b),
      ),
    );
    expect(Object.fromEntries(clubs).star).toEqual(['pl-0', 'll-0']);
    expect((await same((ctx) => storedSeasonsOf(ctx.db, RETIRED))).get('star')).toHaveLength(14);
    await same((ctx) => retiredNumberProgress(ctx.db, 'star', 9));

    const numbers = await same(async (ctx) => {
      await ctx.env.DB.prepare('DELETE FROM retired_numbers').run();
      while (await ensureRetiredNumbersBackfilled(ctx.db));
      return all(ctx, 'SELECT * FROM retired_numbers ORDER BY career_id');
    });
    expect(numbers.length).toBeGreaterThan(0);
    const slots = await same(async (ctx) => {
      let cursor: Best11DailyCursor | undefined;
      for (;;) {
        const r = await runBest11Daily(ctx.db, NOW, cursor);
        if (r.done) break;
        cursor = r.cursor;
      }
      return (await readBest11(ctx.db, 1)).slots;
    });
    expect(slots.some((s) => s.player)).toBe(true);
  });

  it('서버 최초 기록 · 서버 기록이 같다(다시 훑기 · 업로드 판정 · 한 선수 다시 판정)', async () => {
    const held = async (ctx: TestD1) => [
      await all(ctx, 'SELECT * FROM server_firsts ORDER BY season, id'),
      await all(ctx, 'SELECT * FROM server_records ORDER BY season, id'),
    ];
    const clear = (ctx: TestD1) =>
      ctx.env.DB.batch([
        ctx.env.DB.prepare('DELETE FROM server_firsts'),
        ctx.env.DB.prepare('DELETE FROM server_records'),
        ctx.env.DB.prepare('DELETE FROM firsts_repairs'),
      ]);
    const scanned = await same(async (ctx) => {
      await runFirstsRescan(ctx.db);
      return held(ctx);
    });
    expect(scanned[0]!.length).toBeGreaterThan(5);
    expect(scanned[1]!.length).toBeGreaterThan(3);
    const uploaded = await same(async (ctx) => {
      await clear(ctx);
      expect(await recordCareerFirsts(ctx.db, 'star')).toBe(true);
      return held(ctx);
    });
    expect(uploaded[0]!.length).toBeGreaterThan(5);
    const rejudged = await same(async (ctx) => {
      await clear(ctx);
      await ctx.env.DB.prepare(
        "INSERT INTO firsts_repairs (seq, work, season, kind, id, cursor) VALUES (1, 1, 1, 'career', 'star', 0)",
      ).run();
      await rejudgeCareer(ctx.db, 'star', 1);
      return held(ctx);
    });
    expect(rejudged).toEqual(uploaded);
  });

  it('이적시장 상한 · 감독 시작값 · 게임 업적 · 초상 · 주 구단이 같다', async () => {
    // 저장된 기준가가 시즌 기록으로 다시 계산한 값과 같을 때만 상한이 기준가와 달라진다.
    const value = cardValue(
      boundValueRows(
        PLAYERS.star!.map((r) => ({ year: r.year, age: r.age, league: r.league, ovr: 99 })),
        PLAYERS.star!.map((r) => ({ ...r, clubId: r.clubId ?? null, mil: !!r.mil })),
        retireAtOf(1),
      ),
      92,
    );
    const ceiling = await same(async (ctx) => {
      await ctx.env.DB.prepare("UPDATE cards SET card_value = ? WHERE career_id = 'star'")
        .bind(value)
        .run();
      const card = (await cardForListing(ctx.db, 'star'))!;
      return listingCeilingBase(ctx.db, { ...ctx.env }, 'star', card);
    });
    expect(ceiling).toBeGreaterThan(value);
    expect(await same((ctx) => managerOriginOf(ctx.db, 'star'))).toMatchObject({
      seasons: 12,
      clubs: 2,
    });
    expect(await same((ctx) => managerOriginOf(ctx.db, 'old'))).toMatchObject({
      seasons: 2,
      clubs: 2,
    });
    const progress = await same((ctx) => gameCenterProgress(ctx.db, 'me'));
    expect(progress.achievements).toEqual(
      expect.arrayContaining(['first_europe', 'first_national_title']),
    );
    await same((ctx) => gameCenterExpandedProgress(ctx.db, 'me', NOW));
    await same((ctx) => gameServicesProgress(ctx.db, 'me', NOW, 'play-games'));
    // 유럽 리그 · 대표팀 우승이 없는 선수만 남으면 두 업적은 없다.
    await Promise.all(
      Object.values(layouts).map((ctx) =>
        ctx.env.DB.prepare("UPDATE careers SET hidden = 1 WHERE id <> 'old'").run(),
      ),
    );
    expect((await same((ctx) => gameCenterProgress(ctx.db, 'me'))).achievements).toEqual([
      'first_retirement',
    ]);

    const grants = await same(async (ctx) => {
      // 진행 중 선수의 시즌이 없어도 묶인 은퇴 선수만으로 받는다.
      const move = (to: string) =>
        ctx.env.DB.prepare("UPDATE careers SET profile_id = ? WHERE id = 'live'").bind(to).run();
      await move('other');
      await ctx.env.DB.prepare('DELETE FROM portrait_grants').run();
      await firstPortrait(ctx.env.DB, 'me').run();
      await move('me');
      return all(ctx, 'SELECT profile_id, period, qty FROM portrait_grants');
    });
    expect(grants).toEqual([{ profile_id: 'me', period: 'first', qty: 1 }]);

    const main = await same(async (ctx) => {
      await ctx.env.DB.prepare('UPDATE careers SET main_league = NULL, main_club = NULL').run();
      while (!(await runMainClubBackfill(ctx.env.DB))?.done);
      await ctx.env.DB.prepare('DELETE FROM app_meta WHERE key = ?')
        .bind(MAIN_CLUB_STATE_KEY)
        .run();
      return all(
        ctx,
        "SELECT id, main_league, main_club FROM careers WHERE status = 'retired' ORDER BY id",
      );
    });
    expect(main).toContainEqual({ id: 'star', main_league: 'pl', main_club: 'pl-0' });
    expect(main).toContainEqual({ id: 'old', main_league: '', main_club: '' });
  });

  it('자동 플레이 점검이 같다(전체 · 이어서 · 최근 갱신 · 업로드 판정)', async () => {
    const judged = async (ctx: TestD1) => ({
      hidden: await all(ctx, 'SELECT id, hidden FROM careers ORDER BY id'),
      actions: (await automationEnforcement(ctx.db, true)).actions.map((a) => ({
        careerId: a.careerId,
        reasons: a.reasons,
        seasons: a.seasons,
      })),
    });
    const full = await same(async (ctx) => {
      const r = await sweepAutomation(ctx.env.DB, Date.parse(NOW));
      return {
        checked: r!.checked,
        newlyHidden: r!.hidden,
        status: r!.status,
        ...(await judged(ctx)),
      };
    });
    expect(full).toMatchObject({
      checked: 4,
      newlyHidden: 1,
      status: 'complete',
      actions: [{ careerId: 'bot', reasons: ['noInput'], seasons: 2 }],
    });
    const reset = (ctx: TestD1) =>
      ctx.env.DB.batch([
        ctx.env.DB.prepare('DELETE FROM app_meta'),
        ctx.env.DB.prepare('UPDATE careers SET hidden = 0'),
      ]);
    // 한 명씩 끊어도 묶인 선수와 안 묶인 선수를 빠뜨리거나 두 번 세지 않는다.
    await same(async (ctx) => {
      await reset(ctx);
      const budget = { pageSize: 1, maxPages: 1 };
      const cursors: string[] = [];
      let r = await sweepAutomation(ctx.env.DB, Date.parse(NOW), false, budget);
      for (; r!.status !== 'complete';)
        r =
          (cursors.push(r!.cursor),
          await sweepAutomation(ctx.env.DB, Date.parse(NOW), true, budget));
      expect(cursors).toEqual(['app', 'bot', 'live', 'star']);
      return judged(ctx);
    });
    await same(async (ctx) => {
      await reset(ctx);
      await ctx.env.DB.prepare("INSERT INTO app_meta (key, value) VALUES ('automation:sweep', ?)")
        .bind(
          JSON.stringify({
            since: '',
            through: T0,
            cursor: '',
            checked: 0,
            hidden: 0,
            status: 'complete',
            updatedAt: T0,
            ruleVersion: '1',
          }),
        )
        .run();
      const r = await sweepAutomation(ctx.env.DB, Date.parse(NOW));
      expect(r).toMatchObject({ checked: 4, hidden: 1 });
      return judged(ctx);
    });
    await same(async (ctx) => {
      await reset(ctx);
      for (const id of RETIRED) await recordCareerFirsts(ctx.db, id);
      const r = await judged(ctx);
      expect(r.actions).toEqual([{ careerId: 'bot', reasons: ['noInput'], seasons: 3 }]);
      return r;
    });
  });

  it('기록 이상 점검의 전체 훑기가 같다', async () => {
    const found = (ctx: TestD1) =>
      all(ctx, "SELECT key, value FROM app_meta WHERE key LIKE 'anomaly_found:%' ORDER BY key");
    const full = await same(async (ctx) => {
      const r = await sweepAnomalies(ctx.env.DB, Date.parse(NOW));
      return { r, found: await found(ctx) };
    });
    expect(full.r.detail.map((d) => d.career)).toContain('bot');
    await same(async (ctx) => {
      await ctx.env.DB.batch([
        ctx.env.DB.prepare('DELETE FROM app_meta'),
        ctx.env.DB.prepare('UPDATE careers SET hidden = 0'),
      ]);
      const r = await sweepAnomaliesPage(ctx.env.DB, Date.parse(NOW));
      expect(r.hidden).toBe(full.r.hidden);
      return { r, found: await found(ctx) };
    });
  });

  it('묶음은 기본 키로만 찾는다(전체 훑기 없음)', async () => {
    const ctx = layouts.packs!;
    const seen = new Map<string, unknown[]>();
    const DB = new Proxy(ctx.env.DB, {
      get(target, key) {
        if (key !== 'prepare') return Reflect.get(target, key) as unknown;
        return (query: string) => {
          seen.set(query, []);
          return new Proxy(target.prepare(query), {
            get(stmt, prop) {
              const value = Reflect.get(stmt, prop) as unknown;
              if (prop === 'bind')
                return (...params: unknown[]) => (seen.set(query, params), stmt.bind(...params));
              return typeof value === 'function' ? (value.bind(stmt) as unknown) : value;
            },
          });
        };
      },
    });
    const db = createDb(DB);
    await seasonCareersOf(db, 'me', 1);
    await proClubsOf(db, RETIRED, []);
    await runFirstsRescan(db);
    await recordCareerFirsts(db, 'star');
    await managerOriginOf(db, 'star');
    await gameCenterProgress(db, 'me');
    await firstPortrait(DB, 'me').run();
    await runMainClubBackfill(DB);
    await sweepAutomation(DB, Date.parse(NOW));
    await sweepAutomation(DB, Date.parse(NOW) + 1000);
    await sweepAnomaliesPage(DB, Date.parse(NOW));
    await db.batch(unpackStatements(db, 'none'));
    const queries = [...seen].filter(([q]) => q.includes('career_season_packs'));
    expect(queries.length).toBeGreaterThanOrEqual(11);
    for (const [q, params] of queries) {
      expect(params.length).toBeLessThanOrEqual(100);
      const plan = await ctx.env.DB.prepare(`EXPLAIN QUERY PLAN ${q}`)
        .bind(...params)
        .all<{ detail: string }>();
      const steps = plan.results.map((r) => r.detail);
      expect(
        steps.filter((s) => /^SCAN (p|career_season_packs|career_seasons)\b/.test(s)),
        `${q}\n${steps.join('\n')}`,
      ).toEqual([]);
      expect(steps.join('\n')).toContain('sqlite_autoindex_career_season_packs_1');
    }
  });

  it('풀면 시즌 줄이 그대로 돌아오고 묶음은 지워진다', async () => {
    const ctx = layouts.mixed!;
    const before = await seasonRowsOf(ctx.db, ['bot'], PACK_FIELDS);
    await ctx.db.batch(unpackStatements(ctx.db, 'bot'));
    const rows = await ctx.db
      .select()
      .from(careerSeasons)
      .where(eq(careerSeasons.careerId, 'bot'))
      .orderBy(asc(careerSeasons.year));
    expect(rows).toEqual(
      before.map((r) => ({
        ...r,
        eventsJson: '[]',
        compsJson: null,
        chJson: null,
        signalsJson: null,
        growthJson: null,
        uploadHash: UNPACKED_HASH,
        uploadRevision: 0,
      })),
    );
    expect(
      await ctx.db.select().from(careerSeasonPacks).where(eq(careerSeasonPacks.careerId, 'bot')),
    ).toEqual([]);
  });

  /**
   * career_seasons를 직접 읽는 파일. 은퇴 선수의 시즌을 이 표에서만 읽으면 묶인 선수의 기록이 조용히 빠진다. 새 파일이 걸리면
   * seasonPacks.ts의 seasonRowsOf · seasonsOfSql로 읽는다. 최근 기록이나 진행 중 선수만 보는 것이 확실할 때만 이유와 함께 더한다.
   */
  it('career_seasons를 직접 읽는 파일이 늘지 않는다', () => {
    const allowed = [
      // 최근에 올라온 시즌만(길어야 7일).
      'db/repos/automation.ts',
      'db/repos/kpi.ts',
      'db/repos/live.ts',
      'db/repos/liveMap.ts',
      'db/repos/ticker.ts',
      // 진행 중 선수만.
      'cron/careerRetention.ts',
      'cron/pruneAbandoned.ts',
      // 시즌 줄에 남은 옛 열을 비우는 작업. 다 비운 뒤에만 묶는다.
      'cron/growthArchive.ts',
      'cron/seasonCompsTrim.ts',
      'cron/seasonEventsArchive.ts',
      // 구단 id가 빈 시즌을 채운다. 그런 시즌이 있는 선수는 묶지 않는다.
      'db/repos/clubIds.ts',
      // 묶음도 함께 읽는다.
      'db/repos/anomalies.ts',
      'db/repos/automationEnforcement.ts',
      'db/repos/careers.ts',
      'db/repos/firsts.ts',
      'db/repos/gameCenter.ts',
      'db/repos/mainClub.ts',
      'db/repos/ownerTeams.ts',
      'db/repos/portraits.ts',
      'db/repos/seasonPacks.ts',
      // 표 정의.
      'db/schema.ts',
    ];
    const src = path.resolve(import.meta.dirname, '../..');
    const readers = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.startsWith('test/'))
      .filter((f) =>
        /\bcareer_seasons\b|\bcareerSeasons\b/.test(
          readFileSync(path.join(src, f), 'utf8')
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/(^|\s)\/\/.*$/gm, ''),
        ),
      )
      .sort();
    expect(readers).toEqual(allowed.sort());
  });
});
