import { guildRoomName } from '@offside/contracts/chat';
import {
  guildMissionCap,
  guildMissionTargets,
  guildWeekScore,
  guildWeekXp,
} from '@offside/contracts/guild';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { balanceVersions } from '../db/schema.js';
import { fakeRoom } from '../test/chatRoom.js';
import { createTestD1, spyDb, type TestD1 } from '../test/d1.js';
import { issueCookie } from '../test/http.js';
import { GUILD_SETTLE_BATCH, resetGuildWeeksMemo, runGuildWeeks } from './guildWeeks.js';

// T-11-928 주간 마감 cron의 정산 단계(길드 경험치 · 주간 점수 · 순위).

/** 시즌 미션 주(월 2026-11-30 04:00 KST 시작), 마감 직후 · 결과 알림 시각. */
const WEEK = '2026-11-30';
const CLOSE_AT = '2026-12-06T20:00:00.000Z';
const RESULT_AT = '2026-12-07T03:00:00.000Z';

describe('길드 주간 정산 (T-11-928)', () => {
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
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await ctx.dispose();
  });

  let seq = 0;
  /** 길드 줄만 바로 넣는다(길드원 · 팀은 정산에 쓰지 않는다). */
  async function guild(members: number, opts: { hidden?: boolean; disbandedAt?: string } = {}) {
    const id = `gld_00000000-0000-0000-0000-${String(++seq).padStart(12, '0')}`;
    await ctx.env.DB.prepare(
      `INSERT INTO guilds (id, name, name_key, code, emblem_json, intro, lang, join_mode, welcome_new, member_count,
         hidden, created_at, last_active_at, disbanded_at)
       VALUES (?, ?, ?, ?, '{}', '', 'ko', 'open', 0, ?, ?, '2026-11-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z', ?)`,
    )
      .bind(
        id,
        `길드${seq}`,
        `길드${seq}`,
        `CODE${String(seq).padStart(2, '0')}`,
        members,
        opts.hidden ? 1 : 0,
        opts.disbandedAt ?? null,
      )
      .run();
    return id;
  }
  const room = (id: string) => chat.named(guildRoomName(id)).room;
  /** 길드원 people명이 저마다 n개씩 시즌을 올린다(목표는 처음 부를 때의 인원 members로 굳는다). */
  const seasons = (id: string, members: number, people: number, n: number, week = WEEK) => {
    for (let p = 0; p < people; p++)
      for (let i = 0; i < n; i++)
        room(id).missionAdd({
          week,
          profileId: `${id}:p${p}`,
          members,
          activity: { kind: 'season', key: `s:${p}:${i}` },
        });
  };
  const run = async (at: string) => runGuildWeeks(env, Date.parse(at));
  const xpOf = async (id: string) =>
    (await ctx.env.DB.prepare('SELECT xp FROM guilds WHERE id = ?')
      .bind(id)
      .first<{ xp: number }>())!.xp;
  const weekRow = (id: string, week = WEEK) =>
    ctx.env.DB.prepare('SELECT * FROM guild_weeks WHERE guild_id = ? AND week = ?')
      .bind(id, week)
      .first<{
        target: number | null;
        base_members: number | null;
        active: number | null;
        score: number | null;
        rank: number | null;
        xp: number | null;
        progress: number;
        stage: number;
      }>();
  const metaKeys = async () =>
    (
      await ctx.env.DB.prepare('SELECT key FROM app_meta ORDER BY key').all<{ key: string }>()
    ).results
      .map((r) => r.key)
      .filter((k) => k.startsWith('guild-week'));

  /** 마감 → (정오) 알림까지 한 주 동안 cron을 돌린다. 돌 때마다 D1 문장 수를 남긴다. */
  async function weekOfCrons() {
    const spy = spyDb(ctx.env.DB);
    env = { ...env, DB: spy.DB };
    const counts: number[] = [];
    const results: unknown[] = [];
    for (const at of [
      CLOSE_AT,
      '2026-12-06T20:05:00.000Z',
      '2026-12-06T20:10:00.000Z',
      RESULT_AT,
      '2026-12-07T03:05:00.000Z',
      '2026-12-07T03:10:00.000Z',
    ]) {
      const before = spy.seen.length;
      results.push(await run(at));
      counts.push(spy.seen.length - before);
    }
    env = { ...env, DB: ctx.env.DB };
    return { counts, results };
  }

  it('guildLevel이 0이면 마감 · 알림 cron의 D1 문장 수와 결과가 지금과 같고 정산하지 않는다', async () => {
    await balance({ guildOpen: 1 });
    const a = await guild(3);
    seasons(a, 3, 2, 2);
    const { counts, results } = await weekOfCrons();
    // T-11-927까지의 cron(이 변경 전 guildWeeks.ts로 잰 값)과 같은 문장 수 — 마감 1번 · 알림 1번, 그 사이와 뒤에는 0.
    expect(counts).toEqual([7, 0, 0, 5, 0, 0]);
    expect(results).toEqual([
      { week: WEEK, closed: 1 },
      null,
      null,
      { week: WEEK, pushed: 0 },
      null,
      null,
    ]);
    expect(await weekRow(a)).toMatchObject({ rank: null, score: null, xp: null });
    expect(await xpOf(a)).toBe(0);
    expect(await metaKeys()).toEqual([`guild-week-push:${WEEK}`, `guild-week:${WEEK}`]);
  });

  it('켜져 있으면 마감 뒤 정산하고, 다시 돌려도 경험치는 한 번만 오른다', async () => {
    await balance({ guildOpen: 1, guildLevel: 1 });
    const a = await guild(5);
    const b = await guild(3);
    const cap = guildMissionCap(guildMissionTargets('seasons', 5));
    seasons(a, 5, 5, cap);
    seasons(b, 3, 1, 10);
    expect(await run(CLOSE_AT)).toEqual({ week: WEEK, closed: 2 });
    expect(await run('2026-12-06T20:05:00.000Z')).toEqual({ week: WEEK, settled: 2 });
    expect(await run('2026-12-06T20:10:00.000Z')).toEqual({ week: WEEK, settled: 0 });
    expect(await run('2026-12-06T20:15:00.000Z')).toBeNull();
    expect(await weekRow(a)).toMatchObject({
      target: 300,
      base_members: 5,
      active: 5,
      score: 1000,
      rank: 1,
      xp: 35,
      stage: 3,
    });
    const bScore = guildWeekScore({ progress: 10, target: 300, active: 1, baseMembers: 3 });
    expect(await weekRow(b)).toMatchObject({ active: 1, score: bScore, rank: 2, xp: 1 });
    expect(await xpOf(a)).toBe(35);
    expect(await xpOf(b)).toBe(1);
    expect(await metaKeys()).toContain(`guild-week-rank:${WEEK}`);

    // 다른 아이솔레이트가 정산 표시 없이 다시 돌려도(표시가 지워졌어도) 경험치는 그대로다.
    await ctx.env.DB.prepare('DELETE FROM app_meta WHERE key = ?')
      .bind(`guild-week-rank:${WEEK}`)
      .run();
    resetGuildWeeksMemo();
    expect(await run('2026-12-06T20:20:00.000Z')).toEqual({ week: WEEK, settled: 0 });
    expect(await xpOf(a)).toBe(35);
    expect(await xpOf(b)).toBe(1);
    // 알림은 정산 뒤 그대로 나간다.
    expect(await run(RESULT_AT)).toEqual({ week: WEEK, pushed: 0 });
  });

  it('밀린 주를 오래된 주부터 한 주씩 정산하고, target이 빈 옛 줄은 길드 방에서 다시 받는다', async () => {
    await balance({ guildOpen: 1, guildLevel: 1 });
    const a = await guild(7);
    // T-11-928 전에 마감한 두 주(정산 재료가 없다). 11-16 주는 길드 방에서 이미 지워졌고, 11-23 주는 남아 있다(members NULL).
    const old = (week: string, mission: string, progress: number, stage: number) =>
      ctx.env.DB.prepare(
        `INSERT INTO guild_weeks (guild_id, week, mission, progress, stage, members, closed_at)
         VALUES (?, ?, ?, ?, ?, 7, '2026-11-01T00:00:00.000Z')`,
      )
        .bind(a, week, mission, progress, stage)
        .run();
    await old('2026-11-16', 'legend', 2, 1);
    await old('2026-11-23', 'positions', 4, 1);
    // 11-16 주 기여자 두 명이 D1에 남아 있다.
    for (let i = 0; i < 2; i++)
      await ctx.env.DB.prepare(
        `INSERT INTO guild_week_members (week, profile_id, guild_id, contribution) VALUES ('2026-11-16', ?, ?, 1)`,
      )
        .bind((await issueCookie(ctx)).profileId, a)
        .run();
    const r = room(a);
    for (const [p, pos] of [
      ['p1', 'ST'],
      ['p2', 'CB'],
      ['p3', 'GK'],
      ['p4', 'LW'],
    ] as const)
      r.missionAdd({
        week: '2026-11-23',
        profileId: p,
        members: 7,
        activity: { kind: 'retire', key: `r:${p}`, legend: false, pos },
      });
    (r as unknown as { sql: SqlStorage }).sql.exec(
      "UPDATE mission_weeks SET members = NULL WHERE week = '2026-11-23'",
    );
    seasons(a, 7, 2, 3);

    expect(await run(CLOSE_AT)).toEqual({ week: WEEK, closed: 1 });
    expect(await run('2026-12-06T20:05:00.000Z')).toEqual({ week: WEEK, settled: 1 });
    // 가장 오래된 11-16 주 먼저. 길드 방에 없어 마감 인원으로 목표를 근사하고, 참여는 D1 기여자 수.
    const target16 = guildMissionTargets('legend', 7)[2];
    expect(await weekRow(a, '2026-11-16')).toMatchObject({
      target: target16,
      base_members: 7,
      rank: 1,
    });
    expect(await weekRow(a, '2026-11-23')).toMatchObject({ rank: null });
    expect(await run('2026-12-06T20:10:00.000Z')).toEqual({ week: WEEK, settled: 1 });
    // 11-23 주는 길드 방의 목표 · 미션 기여자 수(members NULL이라 참여 인원 대신).
    expect(await weekRow(a, '2026-11-23')).toMatchObject({
      target: guildMissionTargets('positions', 7)[2],
      active: 4,
      rank: 1,
    });
    expect(await run('2026-12-06T20:15:00.000Z')).toEqual({ week: WEEK, settled: 1 });
    expect(await weekRow(a)).toMatchObject({ active: 2, base_members: 7, rank: 1 });
    expect(await run('2026-12-06T20:20:00.000Z')).toEqual({ week: WEEK, settled: 0 });
    // 경험치 = 세 주 합.
    const xp16 = guildWeekXp(1, 2);
    const xp23 = guildWeekXp(1, 4);
    const xp30 = guildWeekXp(0, 2);
    expect(await xpOf(a)).toBe(xp16 + xp23 + xp30);
    // 정산 재호출이 지워진 주를 길드 방에 다시 만들지 않는다.
    expect(r.missionPeek('2026-11-16')).toBeNull();
  });

  it('마감 뒤 가입 · 추방(인원 변화)은 점수를 바꾸지 않는다', async () => {
    await balance({ guildOpen: 1, guildLevel: 1 });
    const a = await guild(5);
    seasons(a, 5, 3, 4);
    expect(await run(CLOSE_AT)).toEqual({ week: WEEK, closed: 1 });
    // 마감 뒤 15명이 들어왔다.
    await ctx.env.DB.prepare('UPDATE guilds SET member_count = 20 WHERE id = ?').bind(a).run();
    await run('2026-12-06T20:05:00.000Z');
    expect(await weekRow(a)).toMatchObject({
      base_members: 5,
      active: 3,
      score: guildWeekScore({ progress: 12, target: 300, active: 3, baseMembers: 5 }),
    });
  });

  it('해산 · 숨김 · 0점 길드는 순위가 0이고, 나머지는 표준 순위(1 · 1 · 3)다', async () => {
    await balance({ guildOpen: 1, guildLevel: 1 });
    const one = await guild(5);
    const two = await guild(5);
    const three = await guild(5);
    const hidden = await guild(5, { hidden: true });
    const gone = await guild(5, { disbandedAt: '2026-12-03T00:00:00.000Z' });
    const idle = await guild(5);
    for (const id of [one, two, hidden, gone]) seasons(id, 5, 2, 5);
    seasons(three, 5, 1, 5);
    expect(await run(CLOSE_AT)).toEqual({ week: WEEK, closed: 6 });
    await run('2026-12-06T20:05:00.000Z');
    const ranks = await Promise.all([one, two, three, hidden, gone, idle].map((id) => weekRow(id)));
    expect(ranks.map((r) => r?.rank)).toEqual([1, 1, 3, 0, 0, 0]);
    expect(ranks[5]).toMatchObject({ score: 0, xp: 0 });
    // 해산 · 숨김 길드도 경험치는 쌓인다.
    expect(await xpOf(hidden)).toBe(guildWeekXp(0, 2));
    expect(await xpOf(gone)).toBe(guildWeekXp(0, 2));
  });

  it('정산이 계속 실패해도 알림은 나가고, 주 끝 + 12시간이 지나면 그 아이솔레이트는 더 시도하지 않는다', async () => {
    await balance({ guildOpen: 1, guildLevel: 1 });
    const a = await guild(3);
    seasons(a, 3, 1, 2);
    expect(await run(CLOSE_AT)).toEqual({ week: WEEK, closed: 1 });
    // 정산의 첫 조회(밀린 주 찾기)가 매번 실패하는 DB.
    const spy = spyDb(ctx.env.DB);
    const failing = new Proxy(spy.DB, {
      get(target, key) {
        if (key === 'prepare')
          return (q: string) => {
            if (q.includes('WHERE rank IS NULL AND week <=')) throw new Error('D1 down');
            return target.prepare(q);
          };
        return Reflect.get(target, key) as unknown;
      },
    });
    env = { ...env, DB: failing };
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await run('2026-12-06T20:05:00.000Z')).toBeNull();
    expect(await run('2026-12-06T20:10:00.000Z')).toBeNull();
    // 정산이 실패해도 결과 알림은 나간다.
    expect(await run(RESULT_AT)).toEqual({ week: WEEK, pushed: 0 });
    expect(await metaKeys()).toContain(`guild-week-push:${WEEK}`);
    // 포기 시각(월 16:00 KST) 전에는 계속 다시 시도한다.
    expect(await run('2026-12-07T06:55:00.000Z')).toBeNull();
    expect(errors).toHaveBeenCalledTimes(4);
    // 포기 시각이 지나 한 번 더 실패하면 기억하고, 그 뒤 cron은 D1을 읽지 않는다.
    expect(await run('2026-12-07T07:00:00.000Z')).toBeNull();
    expect(errors).toHaveBeenCalledTimes(5);
    expect(String(errors.mock.calls.at(-1)?.[0])).toContain('"giveUp":true');
    const before = spy.seen.length;
    expect(await run('2026-12-07T07:05:00.000Z')).toBeNull();
    expect(await run('2026-12-08T07:05:00.000Z')).toBeNull();
    expect(spy.seen.length).toBe(before);
    expect(errors).toHaveBeenCalledTimes(5);
    errors.mockRestore();
    // 정산 키는 남기지 않아 다음 주 정산이 이 주를 다시 집어 든다.
    expect(await metaKeys()).not.toContain(`guild-week-rank:${WEEK}`);
    expect(await weekRow(a)).toMatchObject({ rank: null });
  });

  it(`한 cron에 ${GUILD_SETTLE_BATCH}길드까지만 쓰고 나머지는 다음 cron이 이어서 같은 순위로 쓴다`, async () => {
    await balance({ guildOpen: 1, guildLevel: 1 });
    const ids: string[] = [];
    for (let i = 0; i < GUILD_SETTLE_BATCH + 3; i++) ids.push(await guild(5));
    // 마지막 길드만 활동 — 순위 1, 나머지는 0점.
    seasons(ids.at(-1)!, 5, 1, 1);
    for (let i = 0; i < 2; i++) await run(CLOSE_AT);
    expect(await run('2026-12-06T20:05:00.000Z')).toEqual({
      week: WEEK,
      settled: GUILD_SETTLE_BATCH,
    });
    expect(await run('2026-12-06T20:10:00.000Z')).toEqual({ week: WEEK, settled: 3 });
    expect(await weekRow(ids.at(-1)!)).toMatchObject({ rank: 1 });
    const unsettled = await ctx.env.DB.prepare(
      'SELECT count(*) AS n FROM guild_weeks WHERE rank IS NULL',
    ).first<{ n: number }>();
    expect(unsettled?.n).toBe(0);
  });
});
