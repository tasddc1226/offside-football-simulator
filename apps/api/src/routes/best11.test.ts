import { Best11ResponseSchema, successEnvelope } from '@offside/contracts';
import {
  BEST11_REWARD,
  BEST11_SLOTS,
  best11Gate,
  best11Keep,
  best11Raw,
  rankBest11,
  type Best11Candidate,
} from '@offside/contracts/best11-rules';
import type { DetailPos } from '@offside/contracts/positions';
import { applySeasonSchedule, closeSeasonSchedule } from '@offside/contracts/service-seasons';
import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import {
  best11ScanQuery,
  offerRetiredBest11,
  readBest11,
  recomputeBest11,
  runBest11Daily,
} from '../db/repos/best11.js';
import { storedSeasonsOf } from '../db/repos/careers.js';
import {
  best11Candidates,
  best11Changes,
  best11Seasons,
  best11Slots,
  careerSeasons,
  careers,
  notifications,
  ownerItems,
} from '../db/schema.js';
import { createTestD1, spyDb, type TestD1 } from '../test/d1.js';
import { issueCookie } from '../test/http.js';

const RETIRED = '2026-10-20T03:00:00.000Z';
const NOW = '2026-10-20T03:00:01.000Z';

let ctx: TestD1;
beforeEach(async () => {
  ctx = await createTestD1();
});
afterEach(async () => {
  applySeasonSchedule([]);
  await ctx.dispose();
});

type Opts = {
  dpos: string;
  rating?: number;
  honors?: string[];
  league?: string;
  name?: string | null;
  season?: number;
  seasons?: number;
};

/** 시즌 1 은퇴 선수 하나(프리미어리그 시즌 n개 · 시즌마다 60경기). */
async function addCareer(profileId: string, o: Opts): Promise<string> {
  const id = crypto.randomUUID();
  const t = '2026-10-10T00:00:00.000Z';
  await ctx.db.insert(careers).values({
    id,
    profileId,
    pos: o.dpos === 'GK' ? 'GK' : 'FW',
    dpos: o.dpos,
    foot: '오른발',
    type: 'poacher',
    trait: 'late',
    startYear: 2026,
    status: 'retired',
    appVersion: '1.0.0',
    createdAt: t,
    updatedAt: t,
    retiredAt: RETIRED,
    retireAge: 38,
    peak: 90,
    legendScore: 1000 + Math.round((o.rating ?? 7) * 100),
    publicName: o.name === undefined ? `선수 ${id.slice(0, 4)}` : o.name,
    serviceSeason: o.season ?? 1,
  });
  const n = o.seasons ?? 6;
  for (let i = 0; i < n; i++)
    await ctx.db.insert(careerSeasons).values({
      careerId: id,
      year: 2026 + i,
      age: 22 + i,
      club: '테스트 FC',
      league: o.league ?? '프리미어리그',
      apps: 60,
      goals: 20,
      assists: 10,
      rating: o.rating ?? 7,
      cs: 20,
      rank: '1',
      ovr: 85,
      honorsJson: JSON.stringify(i === 0 ? (o.honors ?? []) : []),
      mil: 0,
      eventsJson: '[]',
      createdAt: t,
    });
  return id;
}

async function offer(id: string) {
  const seasons = (await storedSeasonsOf(ctx.db, [id])).get(id) ?? [];
  const [row] = await ctx.db.select({ dpos: careers.dpos }).from(careers).where(eq(careers.id, id));
  return offerRetiredBest11(ctx.db, { id, dpos: row!.dpos }, seasons, NOW);
}

async function get(season = 1) {
  const res = await createApp().request(`/v1/best11?season=${season}`, {}, ctx.env);
  expect(res.status).toBe(200);
  return successEnvelope(Best11ResponseSchema).parse(await res.json()).data;
}

describe('T-11-463 시즌 BEST 11', () => {
  it('자격을 갖춘 공개 은퇴가 자리에 오르고, 더 나은 은퇴가 오면 자리 주인이 바뀐다', async () => {
    const a = await issueCookie(ctx);
    const b = await issueCookie(ctx);
    const first = await addCareer(a.profileId, { dpos: 'ST', rating: 7 });
    expect(await offer(first)).toBe(1);
    let data = await get();
    expect(data.finalAt).toBeNull();
    expect(data.slots.find((s) => s.slot === 'ST')?.player?.careerId).toBe(first);
    expect(data.slots.find((s) => s.slot === 'GK')?.player).toBeNull();

    const better = await addCareer(b.profileId, {
      dpos: 'CF',
      rating: 8,
      honors: ['발롱도르', '득점왕'],
    });
    expect(await offer(better)).toBe(1);
    data = await get();
    const st = data.slots.find((s) => s.slot === 'ST')!;
    expect(st.player?.careerId).toBe(better);
    // 둘 다 우승이 없어 팀 성과는 0, 개인 활약 · 개인 수상 1위라 50 + 20.
    expect(st.player?.index).toBe(70);
    expect(st.player?.facts).toMatchObject({ ballon: 1, posAwards: 1, apps: 360 });
    const ranking = data.rankings.find((r) => r.slot === 'ST')!.entries;
    expect(ranking.map((e) => e.careerId)).toEqual([better, first]);
    expect(ranking[0]).toMatchObject({ held: 'xi', at: 'ST' });
    expect(data.changes.map((c) => [c.slot, c.out])).toEqual([
      ['ST', expect.any(String)],
      ['ST', null],
    ]);
  });

  it('한 구단주는 한 자리만: 같은 구단주의 두 번째 선수는 held=owner로 순위표에만 남는다', async () => {
    const a = await issueCookie(ctx);
    const b = await issueCookie(ctx);
    const star = await addCareer(a.profileId, { dpos: 'ST', rating: 8.5, honors: ['발롱도르'] });
    const sameOwnerWinger = await addCareer(a.profileId, { dpos: 'LW', rating: 8 });
    const other = await addCareer(b.profileId, { dpos: 'LW', rating: 7 });
    for (const id of [star, sameOwnerWinger, other]) await offer(id);
    const data = await get();
    expect(data.slots.find((s) => s.slot === 'ST')?.player?.careerId).toBe(star);
    // 윙어 1위는 같은 구단주라 빠지고, 다른 구단주의 2위가 LW에 오른다(W는 좌우 어느 쪽도 아니라 LW · RW만 본다).
    expect(data.slots.find((s) => s.slot === 'LW')?.player?.careerId).toBe(other);
    const lw = data.rankings.find((r) => r.slot === 'LW')!.entries;
    expect(lw.find((e) => e.careerId === sameOwnerWinger)).toMatchObject({
      held: 'owner',
      at: null,
    });
  });

  it('익명 · 자격 미달 · 다른 시즌 · 마감 뒤 은퇴는 후보가 되지 않는다', async () => {
    const a = await issueCookie(ctx);
    const anon = await addCareer(a.profileId, { dpos: 'GK', name: null });
    const short = await addCareer(a.profileId, { dpos: 'GK', seasons: 4 });
    const preseason = await addCareer(a.profileId, { dpos: 'GK', season: 0 });
    for (const id of [anon, short, preseason]) expect(await offer(id)).toBeNull();
    expect(await ctx.db.select().from(best11Candidates)).toEqual([]);
  });

  it('숨김 처리된 후보는 다시 채울 때 빠지고 다음 순위가 자리를 잇는다', async () => {
    const a = await issueCookie(ctx);
    const b = await issueCookie(ctx);
    const top = await addCareer(a.profileId, { dpos: 'GK', rating: 8 });
    const next = await addCareer(b.profileId, { dpos: 'GK', rating: 7 });
    await offer(top);
    await offer(next);
    expect((await readBest11(ctx.db, 1)).slots[0]?.player?.careerId).toBe(top);
    await ctx.db.update(careers).set({ hidden: 1 }).where(eq(careers.id, top));
    expect(await recomputeBest11(ctx.db, 1, NOW)).toBe(true);
    expect((await readBest11(ctx.db, 1)).slots[0]?.player?.careerId).toBe(next);
    expect((await ctx.db.select().from(best11Candidates)).map((c) => c.careerId)).not.toContain(
      top,
    );
  });

  it('확정한 시즌은 새 은퇴 · 다시 채우기에도 바뀌지 않는다', async () => {
    const a = await issueCookie(ctx);
    const b = await issueCookie(ctx);
    const keep = await addCareer(a.profileId, { dpos: 'CM', rating: 7 });
    await offer(keep);
    await recomputeBest11(ctx.db, 1, NOW, true);
    const late = await addCareer(b.profileId, { dpos: 'CM', rating: 9, honors: ['발롱도르'] });
    expect(await offer(late)).toBeNull();
    const data = await get();
    expect(data.finalAt).toBe(NOW);
    expect(data.slots.find((s) => s.slot === 'CM')?.player?.careerId).toBe(keep);
    expect(await ctx.db.select().from(best11Changes)).toHaveLength(1);
  });

  it('매일 단계가 은퇴 PUT에서 빠진 후보(이름을 나중에 공개)를 채운다', async () => {
    const a = await issueCookie(ctx);
    const missed = await addCareer(a.profileId, { dpos: 'DM', rating: 7.5 });
    let cursor: Parameters<typeof runBest11Daily>[2];
    for (let i = 0; i < 10; i++) {
      const r = await runBest11Daily(ctx.db, NOW, cursor);
      cursor = r.cursor;
      if (r.done) break;
    }
    expect((await readBest11(ctx.db, 1)).slots.find((s) => s.slot === 'DM')?.player?.careerId).toBe(
      missed,
    );
  });

  it('T-11-463b 시즌이 마감되면 매일 단계가 확정하고 자리 주인 구단주에게 보상을 한 번만 준다', async () => {
    const a = await issueCookie(ctx);
    const b = await issueCookie(ctx);
    const c = await issueCookie(ctx);
    const st = await addCareer(a.profileId, { dpos: 'ST', rating: 8 });
    const gk = await addCareer(b.profileId, { dpos: 'GK', rating: 7 });
    // 같은 구단주의 두 번째 선수(GK 2위)는 자리에 오르지 않아 보상도 한 번이다.
    await addCareer(a.profileId, { dpos: 'GK', rating: 6.5 });
    const outside = await addCareer(c.profileId, { dpos: 'ST', rating: 6 });
    for (const id of [st, gk, outside]) await offer(id);
    // 마감 전에는 확정도 보상도 없다.
    expect((await runBest11Daily(ctx.db, NOW)).rewarded).toBe(0);
    expect(await ctx.db.select().from(ownerItems)).toEqual([]);

    applySeasonSchedule(closeSeasonSchedule(1, '2026-10-30T15:00:00.000Z', false));
    const at = '2026-10-30T19:00:00.000Z';
    const r = await runBest11Daily(ctx.db, at);
    expect(r).toMatchObject({ finalized: [1], rewarded: 2 });
    expect((await readBest11(ctx.db, 1)).finalAt).toBe(at);
    const items = await ctx.db.select().from(ownerItems);
    const qty = (p: string, item: string) =>
      items.find((i) => i.profileId === p && i.item === item)?.qty ?? 0;
    for (const p of [a.profileId, b.profileId]) {
      expect(qty(p, 'reroll')).toBe(BEST11_REWARD.rerolls);
      expect(qty(p, 'scout')).toBe(BEST11_REWARD.scouts);
      expect(qty(p, 'boost')).toBe(BEST11_REWARD.boosts);
    }
    expect(items.filter((i) => i.profileId === c.profileId)).toEqual([]);
    const sent = await ctx.db.select().from(notifications);
    expect(sent.map((n) => [n.profileId, n.sourceKey]).sort()).toEqual(
      [
        [a.profileId, 'best11:1:reward'],
        [b.profileId, 'best11:1:reward'],
      ].sort(),
    );
    expect(sent[0]!.title).toBe('시즌 1 BEST 11에 뽑혔어요');
    expect((await ctx.db.select().from(best11Slots)).every((s) => s.rewardedAt === at)).toBe(true);

    // 다음 날 다시 돌아도 확정 · 보상은 그대로다.
    const again = await runBest11Daily(ctx.db, '2026-10-31T19:00:00.000Z');
    expect(again).toMatchObject({ finalized: [], rewarded: 0 });
    expect(qty(a.profileId, 'reroll')).toBe(BEST11_REWARD.rerolls);
    const after = await ctx.db.select().from(ownerItems);
    expect(after.find((i) => i.profileId === a.profileId && i.item === 'reroll')?.qty).toBe(
      BEST11_REWARD.rerolls,
    );
    expect(await ctx.db.select().from(notifications)).toHaveLength(2);
  });

  it('공개 조회는 쿠키가 있어도 세션 · 프로필을 읽지 않는다', async () => {
    const a = await issueCookie(ctx);
    await offer(await addCareer(a.profileId, { dpos: 'ST' }));
    const { DB, seen } = spyDb(ctx.env.DB);
    const res = await createApp().request(
      '/v1/best11?season=1',
      { headers: { Cookie: a.cookie } },
      { ...ctx.env, DB },
    );
    expect(res.status).toBe(200);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((q) => /"sessions"|"profiles"/.test(q))).toEqual([]);
  });
});

describe('T-11-991 매일 단계가 읽는 은퇴 줄이기', () => {
  const ENDS = '2026-10-30T15:00:00.000Z';
  /** 마감 시각이 정해진 열린 시즌(마감 확정과 개막 사이). */
  const announceClose = () => applySeasonSchedule(closeSeasonSchedule(1, ENDS, false));

  /** 고치기 전 쿼리가 고르던 순서(은퇴 시각 인덱스로 전체를 읽고 레전드 점수로 정렬). 비교 기준으로만 둔다. */
  const oldScan = async (dpos: string, limit: number) =>
    (
      await ctx.env.DB.prepare(
        `SELECT id FROM careers INDEXED BY careers_status_retired_idx
         WHERE status = 'retired' AND legend_score IS NOT NULL AND retire_age >= 30 AND hidden = 0
           AND public_name IS NOT NULL AND name_hidden_at IS NULL AND dpos = ? AND service_season = 1
           AND retired_at < ? AND NOT EXISTS (SELECT 1 FROM best11_candidates b WHERE b.career_id = careers.id)
         ORDER BY legend_score DESC LIMIT ?`,
      )
        .bind(dpos, ENDS, limit)
        .all<{ id: string }>()
    ).results.map((r) => r.id);

  it('마감이 정해져도 포지션 인덱스로 상위만 읽는다(은퇴 커리어 전체를 훑지 않는다)', async () => {
    for (const endsAt of [null, ENDS]) {
      const q = best11ScanQuery(ctx.db, 1, endsAt, 'ST').toSQL();
      const { results } = await ctx.env.DB.prepare(`EXPLAIN QUERY PLAN ${q.sql}`)
        .bind(...q.params)
        .all<{ detail: string }>();
      const plan = results.map((r) => r.detail).join('\n');
      expect(plan).toMatch(
        /careers_hof_dpos_idx \(status=\? AND hidden=\? AND dpos=\? AND service_season=\?/,
      );
      expect(plan).not.toContain('careers_status_retired_idx');
      expect(plan).not.toContain('USE TEMP B-TREE FOR ORDER BY');
    }
  });

  it('동점 · 마감 뒤 은퇴가 섞여도 상한 안의 은퇴와 순서가 옛 쿼리와 같다', async () => {
    const { profileId } = await issueCookie(ctx);
    // 레전드 점수 20가지 · 은퇴 시각 7가지라 상한이 늘 동점 무리를 가른다. 11번마다 한 명은 마감 뒤에 은퇴했다.
    await ctx.db.run(sql`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 600)
      INSERT INTO careers (id, profile_id, pos, dpos, foot, type, trait, start_year, status, app_version,
        created_at, updated_at, retired_at, retire_age, legend_score, public_name, service_season, hidden)
      SELECT printf('c%04d', (i * 379) % 601), ${profileId}, 'FW', CASE WHEN i % 5 = 0 THEN 'CF' ELSE 'ST' END,
        '오른발', 'poacher', 'late', 2026, 'retired', '1.0.0', ${NOW}, ${NOW},
        CASE WHEN i % 11 = 0 THEN ${ENDS} ELSE printf('2026-10-%02dT03:00:00.000Z', 10 + (i * 5) % 7) END,
        38, 1000 + (i * 7) % 20, 'QA', 1, i % 13 = 0 FROM n`);
    for (const dpos of ['ST', 'CF', 'GK'] as const)
      for (const limit of [1, 37, 90, 400]) {
        const rows = await best11ScanQuery(ctx.db, 1, ENDS, dpos, limit);
        expect(rows.map((r) => r.id)).toEqual(await oldScan(dpos, limit));
      }
    expect(await oldScan('ST', 37)).toHaveLength(37);
  });

  const DPOS: DetailPos[] = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST', 'CF'];
  /** 세부 포지션마다 두 명(구단주 12명이 섞여 한 구단주 한 자리 규칙도 걸린다). */
  async function seedField() {
    const owners = [];
    for (let i = 0; i < 12; i++) owners.push((await issueCookie(ctx)).profileId);
    for (const [i, dpos] of DPOS.entries())
      for (const j of [0, 1])
        await addCareer(owners[(i * 5 + j * 3) % 12]!, {
          dpos,
          rating: 6.5 + ((i * 3 + j * 4) % 10) / 5,
          honors: (i + j) % 3 ? ['발롱도르'] : ['UEFA 챔피언스리그 우승'],
        });
  }
  /** 공개 은퇴 전부를 규칙(contracts)으로 바로 매긴 정답: 11자리 · 남길 후보 · 정규화 기준. */
  async function expected() {
    const rows = await ctx.db.select().from(careers);
    const seasons = await storedSeasonsOf(
      ctx.db,
      rows.map((r) => r.id),
    );
    const all: Best11Candidate[] = rows.map((r) => ({
      careerId: r.id,
      ownerId: r.profileId,
      dpos: r.dpos as DetailPos,
      retiredAt: r.retiredAt!,
      raw: best11Raw(r.dpos as DetailPos, seasons.get(r.id)!)!,
    }));
    const { pick } = rankBest11(all);
    const keep = best11Keep(all);
    return {
      slots: Object.fromEntries(
        BEST11_SLOTS.flatMap((s) => (pick[s] ? [[s, [pick[s].c.careerId, pick[s].index]]] : [])),
      ),
      candidates: [...keep].sort(),
      gate: best11Gate(all.filter((c) => keep.has(c.careerId))),
    };
  }
  async function stored() {
    const slots = await ctx.db.select().from(best11Slots);
    const [state] = await ctx.db.select().from(best11Seasons);
    return {
      slots: Object.fromEntries(slots.map((s) => [s.slot, [s.careerId, s.score]])),
      candidates: (await ctx.db.select().from(best11Candidates)).map((c) => c.careerId).sort(),
      gate: JSON.parse(state!.gateJson!) as unknown,
    };
  }
  type Cursor = Parameters<typeof runBest11Daily>[2];
  const toEnd = async (now: string, cursor?: Cursor) => {
    for (let i = 0; i < 20; i++) {
      const r = await runBest11Daily(ctx.db, now, cursor);
      if (r.done) return;
      cursor = r.cursor;
    }
    throw new Error('not done');
  };

  it('끊김 없이 · 도중 실패 뒤 이어서 · 날이 바뀌어 처음부터 다시 해도 11자리 · 후보 · 기준이 같다', async () => {
    announceClose();
    await seedField();
    const want = await expected();
    expect(Object.keys(want.slots)).toHaveLength(11);
    const reset = async () => {
      for (const t of [best11Candidates, best11Slots, best11Seasons, best11Changes])
        await ctx.db.delete(t);
    };

    await toEnd(NOW);
    expect(await stored()).toEqual(want);

    // 두 번째 틱이 세부 포지션 하나를 마친 뒤 D1 오류로 끝난다. 커서는 첫 틱 자리 그대로라 그 틱을 다시 한다.
    await reset();
    const first = await runBest11Daily(ctx.db, NOW);
    expect(first.done).toBe(false);
    const real = ctx.db.select.bind(ctx.db);
    let scans = 0;
    ctx.db.select = ((fields: Record<string, unknown>) => {
      if (fields && Object.keys(fields).join() === 'id,profileId,retiredAt' && ++scans === 2)
        throw new Error('Too many resources consumed within a 10 second window');
      return real(fields as never);
    }) as never;
    await expect(runBest11Daily(ctx.db, NOW, first.cursor)).rejects.toThrow('Too many resources');
    ctx.db.select = real as never;
    await toEnd(NOW, first.cursor);
    expect(await stored()).toEqual(want);

    // 하루 단계가 끝나지 않은 채 다음 날이 되면 커서 없이 처음부터 돈다(dailyRunner가 results를 비운다).
    await reset();
    await runBest11Daily(ctx.db, NOW);
    await toEnd('2026-10-21T19:00:00.000Z');
    expect(await stored()).toEqual(want);
  });

  it('커서가 남은 채 시즌이 마감돼도 확정 · 보상은 한 번이고, 다음 시즌은 처음부터 살핀다', async () => {
    announceClose();
    await seedField();
    await toEnd(NOW);
    const before = await stored();
    const cursor = { season: 1, dpos: 9 };
    // 마감 전에는 마감 시각이 정해졌어도 확정 · 보상이 없다.
    expect(await runBest11Daily(ctx.db, NOW, cursor)).toMatchObject({ finalized: [], rewarded: 0 });
    expect(await ctx.db.select().from(ownerItems)).toEqual([]);

    // 마감 시각 정각부터 확정한다. 시즌 2에만 은퇴가 있는 포지션을 앞쪽(GK)에 둬 커서를 이어 쓰지 않는지 본다.
    const next = await issueCookie(ctx);
    const gk2 = await addCareer(next.profileId, { dpos: 'GK', season: 2 });
    await ctx.db
      .update(careers)
      .set({ retiredAt: '2026-10-30T16:00:00.000Z' })
      .where(eq(careers.id, gk2));
    expect(await runBest11Daily(ctx.db, ENDS, cursor)).toMatchObject({
      finalized: [1],
      rewarded: 11,
    });
    expect((await runBest11Daily(ctx.db, ENDS, cursor)).rewarded).toBe(0);
    const s1 = (await ctx.db.select().from(best11Slots)).filter((s) => s.season === 1);
    expect(Object.fromEntries(s1.map((s) => [s.slot, [s.careerId, s.score]]))).toEqual(
      before.slots,
    );
    const rerolls = (await ctx.db.select().from(ownerItems)).filter((i) => i.item === 'reroll');
    expect(rerolls).toHaveLength(11);
    expect(rerolls.every((i) => i.qty === BEST11_REWARD.rerolls)).toBe(true);
    expect(await ctx.db.select().from(notifications)).toHaveLength(11);
    expect((await readBest11(ctx.db, 2)).slots[0]?.player?.careerId).toBe(gk2);
  });
});
