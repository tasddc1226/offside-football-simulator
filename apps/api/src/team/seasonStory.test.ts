import { SeasonRecapResponseSchema, STORY_TOP_LEVELS, successEnvelope } from '@offside/contracts';
import { applySeasonSchedule } from '@offside/contracts/service-seasons';
import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setMeta } from '../db/repos/firsts.js';
import { best11Seasons, cards, careers } from '../db/schema.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { saveSeasonSchedule } from '../seasonSchedule.js';
import { callJson, issueGoogleCookie } from '../test/http.js';
import { closeMetaKey, runSeasonClose, specialMetaKey } from './seasonClose.js';
import { closeStory, storyMetaKey, storyTotalsOf, topCuts } from './seasonStory.js';

const RecapRes = successEnvelope(SeasonRecapResponseSchema);
const CUTOFF = '2026-12-31T15:00:00.000Z';
/** 시즌 2 마감은 코드가 아니라 서버 일정에 있다. */
const SCHEDULE = [
  { id: 1, startsAt: '2026-10-05T15:00:00.000Z', endsAt: '2026-10-30T15:00:00.000Z', retireAt: 45 },
  { id: 2, startsAt: '2026-10-30T15:00:00.000Z', endsAt: CUTOFF, retireAt: 46 },
  { id: 3, startsAt: CUTOFF, endsAt: null, retireAt: 47 },
];
const shift = (ms: number) => new Date(Date.parse(CUTOFF) + ms).toISOString();
const BEFORE = shift(-86_400_000);
const AFTER = shift(3_600_000);

describe('T-11-1005 이야기 결산', () => {
  let ctx: TestD1;
  beforeEach(async () => {
    ctx = await createTestD1();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(shift(7_200_000)));
    applySeasonSchedule(SCHEDULE);
    await saveSeasonSchedule(ctx.env.DB, SCHEDULE);
    // 앞 시즌은 이미 굳었고, 시즌 2 BEST 11 명단은 확정됐다.
    for (const season of [0, 1]) {
      await setMeta(ctx.db, closeMetaKey(season), JSON.stringify({ step: 'done', cutoff: BEFORE }));
      await setMeta(ctx.db, specialMetaKey(season), '{}');
    }
    await ctx.db.insert(best11Seasons).values({ season: 2, finalAt: AFTER, updatedAt: AFTER });
  });
  afterEach(async () => {
    vi.useRealTimers();
    applySeasonSchedule([]);
    await ctx.dispose();
  });

  async function addCareer(
    profileId: string,
    o: Partial<typeof careers.$inferInsert> & { ownerId?: string | null } = {},
  ) {
    const id = crypto.randomUUID();
    const { ownerId = profileId, ...over } = o;
    const row = {
      id,
      profileId,
      pos: 'FW' as const,
      foot: '오른발' as const,
      type: 'poacher',
      trait: 'late',
      startYear: 2026,
      status: 'retired' as const,
      appVersion: '1.0.0',
      createdAt: BEFORE,
      updatedAt: BEFORE,
      retiredAt: BEFORE,
      retireAge: 36,
      peak: 80,
      apps: 300,
      goals: 10,
      trophies: 1,
      legendScore: 300,
      serviceSeason: 2,
      ...over,
    };
    await ctx.db.insert(careers).values(row);
    await ctx.db.insert(cards).values({
      careerId: id,
      ownerId,
      serviceSeason: 2,
      pos: row.pos,
      peak: row.peak,
      legendScore: row.legendScore,
      retireValue: 0,
      createdAt: BEFORE,
      updatedAt: BEFORE,
    } as typeof cards.$inferInsert);
    return id;
  }
  const addTeam = (profileId: string, slots: (string | null)[], streak = 0) =>
    ctx.db.run(sql`
      insert into owner_teams (id, profile_id, season, name, formation, slots_json, filled, ovr, rating, best_streak, created_at, updated_at)
      values (${crypto.randomUUID()}, ${profileId}, 2, '첫걸음FC', '4-3-3', ${JSON.stringify(slots)},
        ${slots.filter(Boolean).length}, 60, 1000, ${streak}, ${BEFORE}, ${BEFORE})`);
  const slots = (...ids: string[]) => Array.from({ length: 11 }, (_, i) => ids[i] ?? null);

  async function closeAll() {
    const steps: string[] = [];
    for (let i = 0; i < 40; i++) {
      const r = await runSeasonClose(ctx.db, new Date().toISOString());
      if (!r) return steps;
      if (r.season === 2) steps.push(r.step);
    }
    throw new Error('마감이 끝나지 않음');
  }
  const recapOf = async (cookie: string, season = 2) =>
    RecapRes.parse(
      await (
        await callJson(ctx.env, 'GET', `/v1/owner/season-recap?season=${season}`, { cookie })
      ).json(),
    ).data;

  it('단계 값은 그 비율 안에 드는 가장 작은 값이고, 같은 값을 나누지 않는다', () => {
    const at = (cuts: (number | null)[], level: number) =>
      cuts[(STORY_TOP_LEVELS as readonly number[]).indexOf(level)];
    const cuts = topCuts(
      [
        { v: 900, n: 1 },
        { v: 500, n: 4 },
        { v: 100, n: 20 },
        { v: 0, n: 75 },
      ],
      100,
    );
    expect(at(cuts, 1)).toBe(900);
    expect(at(cuts, 3)).toBe(900);
    expect(at(cuts, 5)).toBe(500);
    expect(at(cuts, 20)).toBe(500);
    expect(at(cuts, 25)).toBe(100);
    // 0은 순위로 말하지 않는다.
    expect(at(cuts, 50)).toBe(100);
    expect(topCuts([{ v: 3, n: 2 }], 2).every((c) => c === null)).toBe(true);
    expect(topCuts([], 0).every((c) => c === null)).toBe(true);
  });

  it('마감 뒤 한 번만 집계하고, 내 유형과 마지막 선발을 함께 준다', async () => {
    const a = await issueGoogleCookie(ctx);
    const b = await issueGoogleCookie(ctx);
    const own = await addCareer(a.profileId, {
      goals: 360,
      publicName: '이태오',
      retireAge: 46,
      mainClub: 'k1-seoul',
      mainLeague: 'K1',
    });
    for (const pos of ['MF', 'DF', 'GK'] as const)
      await addCareer(a.profileId, { pos, mainClub: 'k1-seoul', mainLeague: 'EPL' });
    // 마감 뒤 은퇴 · 숨긴 선수는 세지 않는다.
    await addCareer(a.profileId, { retiredAt: AFTER, goals: 999 });
    await addCareer(a.profileId, { hidden: 1, goals: 999 });
    const bought = await addCareer(b.profileId, { goals: 5, publicName: '백승하' });
    // 시즌이 끝난 뒤 판 선수도 그 시즌 선발에 남는다.
    const sold = await addCareer(a.profileId, { ownerId: b.profileId, publicName: '한도윤' });
    await addTeam(a.profileId, slots(own, bought, sold), 7);

    const steps = await closeAll();
    expect(steps.at(-1)).toBe('story');
    expect(steps.filter((s) => s === 'story')).toHaveLength(1);
    expect(await closeAll()).toEqual([]);

    // 개막 뒤 친선전용으로 바꾼 편성은 시즌 2 스쿼드에 나오지 않는다.
    await ctx.db.run(
      sql`update owner_teams set friendly_json = ${JSON.stringify({
        name: '다른 팀',
        slotsJson: JSON.stringify(slots()),
      })} where profile_id = ${a.profileId}`,
    );
    const { recap } = await recapOf(a.cookie);
    const story = recap!.story!;
    expect(story.totals).toMatchObject({
      owners: 2,
      keepers: 2,
      retired: 6,
      goals: 360 + 10 * 4 + 5,
      apps: 1800,
      positions: { FW: 2, MF: 1, DF: 1, GK: 1 },
      kinds: { streak: 1, veteran: 1, positions: 1, leagues: 0, loyal: 1 },
    });
    expect(story.totals.cuts.goals.at(-1)).toBe(400);
    // 구단주를 한 명씩 나눠 읽어도(마지막 묶음이 꽉 차는 경우 포함) 합이 같다.
    for (const chunk of [1, 2]) {
      await closeStory(ctx.db, 2, CUTOFF, chunk);
      expect(await storyTotalsOf(ctx.db, 2)).toEqual(story.totals);
    }
    expect(story.mine).toEqual({
      positions: { FW: 2, MF: 1, DF: 1, GK: 1 },
      kinds: { streak: 7, veteran: 46, positions: 4, leagues: 2, loyal: 4 },
    });
    expect(story.lineup!.slots.slice(0, 4).map((s) => [s.careerId, s.name])).toEqual([
      [own, '이태오'],
      [bought, '백승하'],
      [sold, '한도윤'],
      [null, '유스 선수'],
    ]);
    expect(story.lineup!.raised.map((x) => x.careerId).sort()).toEqual([own, sold].sort());

    // 팀이 없던 구단주는 명단 없이 받는다.
    expect((await recapOf(b.cookie)).recap!.story).toMatchObject({
      lineup: null,
      mine: { positions: { FW: 1, MF: 0, DF: 0, GK: 0 } },
    });
  });

  it('집계 전에는 지금 결산과 같은 응답을 준다', async () => {
    const a = await issueGoogleCookie(ctx);
    await addCareer(a.profileId);
    await closeAll();
    await ctx.db.run(sql`delete from app_meta where key = ${storyMetaKey(2)}`);
    const r = await recapOf(a.cookie);
    expect(r.status).toBe('ready');
    expect(r.recap).not.toHaveProperty('story');
  });
});
