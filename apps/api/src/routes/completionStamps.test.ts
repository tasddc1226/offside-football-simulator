import {
  OwnerItemsResponseSchema,
  RetirementResponseSchema,
  successEnvelope,
} from '@offside/contracts';
import { stampGroup } from '@offside/contracts/completion-stamp';
import { applySeasonSchedule } from '@offside/contracts/service-seasons';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { farmedOnUpload } from '../db/repos/potentialAudit.js';
import { balanceVersions } from '../db/schema.js';
import { forgetSeasonSchedule, saveSeasonSchedule } from '../seasonSchedule.js';
import { createTestD1, linkGoogle, type TestD1 } from '../test/d1.js';
import {
  callJson,
  deleteProfile,
  issueCookie,
  issueGoogleCookie,
  putJson,
  RETIREMENT,
  seasonBody,
} from '../test/http.js';

// T-11-1004 완주 도장. 2027-01-18은 월요일이라 그 주는 KST 01-18 0시(UTC 01-17 15:00)에 시작한다.
const MON = '2027-01-18T03:00:00.000Z';
const Retire = successEnvelope(RetirementResponseSchema);
const Items = successEnvelope(OwnerItemsResponseSchema);
type Who = { cookie: string; profileId: string };

describe('완주 도장', () => {
  let ctx: TestD1;
  beforeEach(async () => {
    ctx = await createTestD1();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(MON));
    await saveSeasonSchedule(ctx.env.DB, [
      {
        id: 1,
        startsAt: '2026-10-05T15:00:00.000Z',
        endsAt: '2026-10-30T15:00:00.000Z',
        retireAt: 45,
      },
      {
        id: 2,
        startsAt: '2026-10-30T15:00:00.000Z',
        endsAt: '2026-12-31T15:00:00.000Z',
        retireAt: 46,
      },
      { id: 3, startsAt: '2026-12-31T15:00:00.000Z', endsAt: null, retireAt: 47 },
    ]);
  });
  afterEach(async () => {
    vi.useRealTimers();
    applySeasonSchedule([]);
    forgetSeasonSchedule();
    await ctx.dispose();
  });

  /** 활성 밸런스를 바꾼다. need 0 = 꺼짐, share 0.5 = 절반, 1 = 모두. */
  async function rules(need: number, share = 1) {
    await ctx.env.DB.prepare("UPDATE balance_versions SET status = 'archived'").run();
    const now = new Date().toISOString();
    await ctx.db.insert(balanceVersions).values({
      status: 'active',
      valuesJson: JSON.stringify({ completionStampNeed: need, completionStampShare: share }),
      createdBy: 'test',
      createdAt: now,
      updatedAt: now,
      activatedAt: now,
    });
  }
  async function owner(group?: 'treatment' | 'control'): Promise<Who> {
    for (;;) {
      const who = await issueGoogleCookie(ctx);
      if (!group || stampGroup(who.profileId) === group) return who;
    }
  }
  /** 은퇴 직전까지의 시즌이 저장된 커리어. ages를 주면 그 나이의 시즌만 둔다(마지막 시즌은 항상 있다). */
  async function career(
    who: Who,
    age = 35,
    ages = Array.from({ length: age - 17 }, (_, i) => 17 + i),
  ) {
    const id = crypto.randomUUID();
    const res = await putJson(
      ctx,
      who.cookie,
      `/v1/careers/${id}/seasons/${2008 + age - 1}`,
      seasonBody({ age: age - 1, ovr: 80 }),
    );
    expect(res.status).toBe(200);
    // 앞 시즌은 올린 줄을 나이와 연도만 바꿔 넣는다(업로드를 되풀이하지 않는다).
    await ctx.env.DB.prepare(
      `INSERT INTO career_seasons (career_id, year, age, club, league, apps, goals, assists, rating, rank, ovr, honors_json, mil, events_json, created_at)
       SELECT s.career_id, 2008 + j.value, j.value, s.club, s.league, s.apps, s.goals, s.assists, s.rating, s.rank, s.ovr, s.honors_json, s.mil, s.events_json, s.created_at
         FROM career_seasons s, json_each(?2) j WHERE s.career_id = ?1 AND j.value <> s.age`,
    )
      .bind(id, JSON.stringify(ages))
      .run();
    return id;
  }
  const put = (who: Who, id: string, age = 35) =>
    putJson(ctx, who.cookie, `/v1/careers/${id}/retirement`, { ...RETIREMENT, retireAge: age });
  async function retire(who: Who, age = 35) {
    const res = await put(who, await career(who, age), age);
    expect(res.status).toBe(200);
    return Retire.parse(await res.json()).data.stamp;
  }
  const items = async (who: Who) =>
    Items.parse(await (await callJson(ctx.env, 'GET', '/v1/items', { cookie: who.cookie })).json())
      .data;
  const use = async (who: Who, body: { hit: boolean } | null = { hit: false }) =>
    Items.parse(
      await (
        await callJson(ctx.env, 'POST', '/v1/items/scout/use', {
          cookie: who.cookie,
          headers: { 'Idempotency-Key': crypto.randomUUID() },
          ...(body ? { body } : {}),
        })
      ).json(),
    ).data;
  const rows = async (table: string) =>
    (await ctx.env.DB.prepare(`SELECT * FROM ${table}`).all<Record<string, unknown>>()).results;
  const setState = (who: Who, set: string) =>
    ctx.env.DB.prepare(`UPDATE completion_stamps SET ${set} WHERE profile_id = ?`)
      .bind(who.profileId)
      .run();
  const give = (who: Who, qty: number) =>
    ctx.env.DB.prepare(
      `INSERT INTO owner_items VALUES (?, 'scout', ?, 'x')
       ON CONFLICT (profile_id, item) DO UPDATE SET qty = excluded.qty`,
    )
      .bind(who.profileId, qty)
      .run();

  it('꺼짐(기본값 · need 0)이면 응답 · 쓰기 · 아이템이 하나도 없다', async () => {
    const who = await owner();
    expect(await retire(who)).toBeUndefined();
    await rules(0);
    expect(await retire(who)).toBeUndefined();
    expect(await rows('completion_stamps')).toEqual([]);
    expect(await rows('completion_stamp_log')).toEqual([]);
    const mine = await items(who);
    expect(mine.scout).toBe(0);
    expect('stampSure' in mine).toBe(false);
  });

  it('35세는 세고 34세는 세지 않는다', async () => {
    await rules(5);
    const who = await owner();
    expect(await retire(who, 34)).toBeUndefined();
    expect(await rows('completion_stamps')).toEqual([]);
    expect(await retire(who)).toEqual({ state: 'stamp', have: 1, need: 5 });
  });

  it('저장된 시즌이 14개 이상인 완주만 세고, 다시 보내도 같다', async () => {
    await rules(5);
    const who = await owner();
    const span = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => from + i);
    const twice = async (ages: number[]) => {
      const id = await career(who, 35, ages);
      const out = [];
      for (let i = 0; i < 2; i++)
        out.push(Retire.parse(await (await put(who, id)).json()).data.stamp);
      return out;
    };
    expect(await twice(span(22, 34))).toEqual([undefined, undefined]);
    expect(await rows('completion_stamps')).toEqual([]);
    expect(await rows('completion_stamp_log')).toEqual([]);
    const first = { state: 'stamp', have: 1, need: 5 };
    expect(await twice(span(21, 34))).toEqual([first, first]);
    // 중간 두 시즌이 비어도 센다.
    const gap = span(17, 34).filter((a) => a !== 24 && a !== 25);
    expect(await twice(gap)).toEqual([
      { ...first, have: 2 },
      { ...first, have: 2 },
    ]);
    // 비로그인 안내도 완주로 셀 수 있을 때만 보인다.
    const guest = await issueCookie(ctx);
    const short = await career(guest, 35, span(22, 34));
    expect(Retire.parse(await (await put(guest, short)).json()).data.stamp).toBeUndefined();
    expect(await rows('completion_stamp_log')).toHaveLength(2);
  });

  it('5개를 모으면 확정권 1장, 그 주의 다음 완주는 세지 않고 월요일 0시 KST부터 다시 센다', async () => {
    await rules(5);
    const who = await owner();
    for (let i = 1; i <= 4; i++)
      expect(await retire(who)).toEqual({ state: 'stamp', have: i, need: 5 });
    expect(await retire(who)).toEqual({ state: 'grant', have: 5, need: 5 });
    expect(await items(who)).toMatchObject({ scout: 1, stampSure: 1 });
    // 일요일 23:59:59 KST까지는 같은 주다.
    vi.setSystemTime(new Date('2027-01-24T14:59:59.000Z'));
    expect(await retire(who)).toEqual({ state: 'capped', have: 0, need: 5 });
    vi.setSystemTime(new Date('2027-01-24T15:00:00.000Z'));
    expect(await retire(who)).toEqual({ state: 'stamp', have: 1, need: 5 });
    expect(await rows('completion_stamps')).toMatchObject([{ total: 6, stamps: 1, sure_left: 1 }]);
    expect((await rows('completion_stamp_log')).map((r) => r.kind)).toEqual([
      'stamp',
      'stamp',
      'stamp',
      'stamp',
      'grant',
      'capped',
      'stamp',
    ]);
  });

  it('같은 은퇴를 다시 · 동시에 보내도 한 번만 세고 같은 결과를 돌려준다', async () => {
    await rules(5);
    const who = await owner();
    const id = await career(who);
    const both = await Promise.all([put(who, id), put(who, id), put(who, id)]);
    both.push(await put(who, id));
    for (const res of both)
      expect(Retire.parse(await res.json()).data.stamp).toEqual({
        state: 'stamp',
        have: 1,
        need: 5,
      });
    expect(await rows('completion_stamps')).toMatchObject([{ total: 1, stamps: 1 }]);
    expect(await rows('completion_stamp_log')).toHaveLength(1);
  });

  it('서로 다른 완주가 동시에 와도 확정권은 한 장이다', async () => {
    await rules(5);
    const who = await owner();
    for (let i = 0; i < 4; i++) await retire(who);
    const ids = [await career(who), await career(who), await career(who)];
    const states = await Promise.all(
      ids.map(async (id) => Retire.parse(await (await put(who, id)).json()).data.stamp?.state),
    );
    expect(states.sort()).toEqual(['capped', 'capped', 'grant']);
    expect(await items(who)).toMatchObject({ scout: 1, stampSure: 1 });
  });

  it('로그인 전이면 안내만 하고 세지 않으며, 연결한 뒤의 완주부터 센다', async () => {
    await rules(5);
    const who = await issueCookie(ctx);
    expect(await retire(who)).toEqual({ state: 'guest', have: 0, need: 5 });
    expect(await rows('completion_stamp_log')).toEqual([]);
    await linkGoogle(ctx, who.profileId);
    expect(await retire(who)).toEqual({ state: 'stamp', have: 1, need: 5 });
  });

  it('시즌 2에서 시작한 커리어 · 숨긴 커리어 · 켜기 전 은퇴 · 오늘의 커리어는 세지 않는다', async () => {
    const who = await owner();
    const before = await career(who);
    await put(who, before);
    await rules(5);
    expect(Retire.parse(await (await put(who, before)).json()).data.stamp).toBeUndefined();
    const s2 = await career(who);
    await ctx.env.DB.prepare('UPDATE careers SET service_season = 2 WHERE id = ?').bind(s2).run();
    expect(Retire.parse(await (await put(who, s2)).json()).data.stamp).toBeUndefined();
    const hidden = await career(who);
    await ctx.env.DB.prepare('UPDATE careers SET hidden = 1 WHERE id = ?').bind(hidden).run();
    expect(Retire.parse(await (await put(who, hidden)).json()).data.stamp).toBeUndefined();
    // 오늘의 커리어는 커리어로 올라오지 않는다. 누가 그 도전권 id로 올려도 세지 않는다.
    const daily = await career(who);
    await ctx.env.DB.prepare(
      `INSERT INTO daily_runs (day, profile_id, run_id, status, rev, started_at) VALUES ('2027-01-18', ?, ?, 'started', 3, 'x')`,
    )
      .bind(who.profileId, daily)
      .run();
    expect(Retire.parse(await (await put(who, daily)).json()).data.stamp).toBeUndefined();
    expect(await rows('completion_stamp_log')).toEqual([]);
    expect(await rows('completion_stamps')).toEqual([]);
  });

  it('절반에게 켜면 나머지 절반은 화면 없이 세기만 하고, 모두에게 열면 밀린 확정권을 한 번 · 2장까지 준다', async () => {
    await rules(1, 0.5);
    const on = await owner('treatment');
    const off = await owner('control');
    expect(await retire(on)).toEqual({ state: 'grant', have: 1, need: 1 });
    for (const day of ['18', '25']) {
      vi.setSystemTime(new Date(`2027-01-${day}T03:00:00.000Z`));
      expect(await retire(off)).toBeUndefined();
      expect(await retire(off)).toBeUndefined();
    }
    vi.setSystemTime(new Date('2027-02-01T03:00:00.000Z'));
    expect(await retire(off)).toBeUndefined();
    const hidden = await items(off);
    expect(hidden.scout).toBe(0);
    expect('stampSure' in hidden).toBe(false);
    expect(
      (await rows('completion_stamps')).find((r) => r.profile_id === off.profileId),
    ).toMatchObject({ held: 3, total: 3, sure_left: 0 });

    await rules(1, 1);
    const both = await Promise.all([items(off), items(off)]);
    expect(both.map((x) => x.scout)).toContain(2);
    expect(await items(off)).toMatchObject({ scout: 2, stampSure: 2 });
    // 다시 밀린 것이 생겨도(절반으로 되돌림) 두 번 주지 않는다.
    await setState(off, 'held = 2');
    expect(await items(off)).toMatchObject({ scout: 2, stampSure: 2 });
    expect((await rows('completion_stamp_log')).filter((r) => r.kind === 'release')).toMatchObject([
      { profile_id: off.profileId, qty: 2, grp: 'control', shown: 1 },
    ]);
    // 이미 열린 절반은 그대로다.
    expect(await items(on)).toMatchObject({ scout: 1, stampSure: 1 });
  });

  it('도장 확정은 하한 없는 S 확정으로 쓰고 천장 카운트를 건드리지 않는다', async () => {
    await rules(1);
    const who = await owner();
    await give(who, 3);
    await use(who);
    await use(who);
    await retire(who);
    const r = await use(who, { hit: true });
    expect(r).toMatchObject({
      scout: 1,
      scoutMode: 'sure',
      stampUsed: true,
      pity: { used: 3, streak: 2, elites: 0 },
    });
    expect('scoutFloor' in r).toBe(false);
    expect('stampSure' in r).toBe(false);
    const next = await use(who);
    expect(next.scoutMode).toBe('normal');
    expect(next.pity).toEqual({ used: 4, streak: 3, elites: 0 });
    expect((await rows('completion_stamp_log')).at(-1)).toMatchObject({ kind: 'use', qty: 1 });
    expect(await rows('completion_stamps')).toMatchObject([{ sure_left: 0, sure_used: 1 }]);
  });

  it('처음 쓰는 스카우트권이어도 도장 확정을 쓴다', async () => {
    await rules(1);
    const who = await owner();
    await retire(who);
    expect(await use(who)).toMatchObject({
      scout: 0,
      stampUsed: true,
      pity: { used: 1, streak: 0, elites: 0 },
    });
  });

  it('천장 · 특급이 찬 장이면 그쪽을 먼저 쓰고 도장 확정은 다음 장으로 남는다', async () => {
    await rules(1);
    const who = await owner();
    await give(who, 4);
    await use(who);
    await retire(who);
    await ctx.env.DB.prepare('UPDATE scout_pity SET streak = 14, used = 20').run();
    const sure = await use(who);
    expect(sure).toMatchObject({ scoutMode: 'sure', scoutFloor: 92, stampSure: 1 });
    expect('stampUsed' in sure).toBe(false);
    await ctx.env.DB.prepare('UPDATE scout_pity SET used = 49').run();
    expect(await use(who)).toMatchObject({ scoutMode: 'elite', stampSure: 1 });
    expect(await use(who)).toMatchObject({ scoutMode: 'sure', stampUsed: true });
  });

  it('확정을 모르는 옛 앱(본문 없음)에서는 쓰지 않고 남겨 둔다', async () => {
    await rules(1);
    const who = await owner();
    await retire(who);
    await give(who, 2);
    const old = await use(who, null);
    expect(old).toMatchObject({ scout: 1, scoutMode: 'normal', stampSure: 1 });
    expect(await use(who)).toMatchObject({ scoutMode: 'sure', stampUsed: true });
  });

  it('꺼도 이미 받은 확정권은 그대로 쓰고, 새 완주는 세지 않는다', async () => {
    await rules(1);
    const who = await owner();
    await retire(who);
    await rules(0);
    expect(await retire(who)).toBeUndefined();
    expect(await rows('completion_stamp_log')).toHaveLength(1);
    expect(await items(who)).toMatchObject({ scout: 1, stampSure: 1 });
    expect(await use(who)).toMatchObject({ scoutMode: 'sure', stampUsed: true });
  });

  it('도장 확정으로 쓴 장도 잠재력 감사 허용치에 한 장으로 들어간다', async () => {
    await rules(1);
    const who = await owner();
    await retire(who);
    // 확정권을 쓰기 전에는 숨김 기준(허용치 10.03 × 1.2)을 막 넘는 수, 한 장을 쓰면 기준 아래다.
    await ctx.env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 12)
       INSERT INTO careers (id, profile_id, pos, foot, type, trait, start_year, status, app_version, created_at, updated_at, pot)
       SELECT 'c' || i, ?1, 'FW', '오른발', 'poacher', 'late', 2026, 'active', '1', ?2, ?2, 95 FROM n`,
    )
      .bind(who.profileId, new Date().toISOString())
      .run();
    const now = new Date().toISOString();
    expect(await farmedOnUpload(ctx.db, who.profileId, 95, now)).toBe(true);
    await use(who);
    expect(await farmedOnUpload(ctx.db, who.profileId, 95, now)).toBe(false);
  });

  it('계정을 지우면 도장과 기록도 지운다', async () => {
    await rules(5);
    const who = await owner();
    await retire(who);
    expect((await deleteProfile(ctx.env, who.cookie, 'del')).status).toBe(204);
    expect(await rows('completion_stamps')).toEqual([]);
    expect(await rows('completion_stamp_log')).toEqual([]);
  });
});
