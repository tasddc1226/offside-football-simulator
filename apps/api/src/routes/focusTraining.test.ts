import {
  EnhanceMineResponseSchema,
  EnhanceStateResponseSchema,
  ErrorEnvelopeSchema,
  FocusStopResponseSchema,
  FocusTryResponseSchema,
  MarketMeResponseSchema,
  successEnvelope,
  type FocusStartBody,
  type FocusState,
  type FocusTryBody,
} from '@offside/contracts';
import { ENHANCE_COSTS, enhanceDownBp, enhanceRateBp } from '@offside/contracts/card-enhance';
import { planCup } from '@offside/contracts/cup';
import { FOCUS_RULES, focusCost, type FocusCoach } from '@offside/contracts/focus-training';
import { and, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  balanceVersions,
  cardEnhanceLog,
  cards,
  careers,
  cupEntries,
  cups,
  focusRuns,
  ownerFundLedger,
  ownerFunds,
  ownerTeams,
} from '../db/schema.js';
import { claimExchange } from '../db/repos/cardExchanges.js';
import { deleteCareersStatements } from '../db/repos/careers.js';
import { buyListing, insertListing, releaseCards } from '../db/repos/market.js';
import { careersByIds, eligibleMap } from '../db/repos/ownerTeams.js';
import { buildLineup, lineupOvr } from '../team/sim.js';
import {
  createTestD1,
  fundLedgerMismatches,
  seedFunds,
  syncCards,
  type TestD1,
} from '../test/d1.js';
import { callJson, issueGoogleCookie } from '../test/http.js';
import { loadEnhanceStats } from './cardEnhance.js';

// T-11-1001 집중 훈련 API. 규칙 · 확률표는 contracts focus-training.test.ts가 보고, 여기는 DB · 요청 · 거래 처리를 본다.
const StateRes = successEnvelope(EnhanceStateResponseSchema);
const TryRes = successEnvelope(FocusTryResponseSchema);
const StopRes = successEnvelope(FocusStopResponseSchema);
const MineRes = successEnvelope(EnhanceMineResponseSchema);
const MeRes = successEnvelope(MarketMeResponseSchema);

const NOW = '2026-09-30T03:00:00.000Z';
const RICH = 10_000_000_000;
const GAUGE = { enhanceGaugeFrom: 5, enhanceGaugeStep: 1, enhanceGaugeMax: 8 };
const ON = { enhanceOpen: 1, focusTraining: 1, ...GAUGE };
const OFF = { enhanceOpen: 1, focusTraining: 0, ...GAUGE };

describe('집중 훈련 (T-11-1001)', () => {
  let ctx: TestD1;
  let seq = 0;
  let version = 0;
  beforeAll(async () => {
    ctx = await createTestD1();
  });
  afterAll(() => ctx.dispose());
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
    await setBalance(ON);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    expect(await fundLedgerMismatches(ctx)).toEqual([]);
  });

  async function setBalance(values: Record<string, number>) {
    await ctx.db.delete(balanceVersions);
    await ctx.db.insert(balanceVersions).values({
      version: ++version,
      status: 'active',
      note: '',
      valuesJson: JSON.stringify(values),
      createdBy: 'test',
      createdAt: NOW,
      updatedAt: NOW,
      activatedAt: NOW,
    });
  }
  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(ctx.env, method, path, opts);
  const reason = async (res: Response) => {
    expect(res.status).toBe(409);
    return (
      ErrorEnvelopeSchema.parse(await res.json()).error.details as { reason?: string } | undefined
    )?.reason;
  };
  /** 다음 판정 난수(만분율)를 고정한다. */
  const nextRoll = (r: number) =>
    vi.spyOn(crypto, 'getRandomValues').mockImplementationOnce(((a: Uint32Array) => {
      a[0] = r;
      return a;
    }) as unknown as typeof crypto.getRandomValues);

  async function addCard(profileId: string, set: Partial<typeof cards.$inferInsert> = {}) {
    const id = crypto.randomUUID();
    const at = '2026-09-28T00:00:00.000Z';
    await ctx.db.insert(careers).values({
      id,
      profileId,
      pos: 'FW',
      foot: '오른발',
      type: 'poacher',
      trait: 'late',
      startYear: 2026,
      status: 'retired',
      appVersion: '1.0.0',
      createdAt: at,
      updatedAt: at,
      retiredAt: at,
      retireAge: 34,
      peak: 85,
      legendScore: 300,
      shirtNumber: 9,
      serviceSeason: 0,
      value: 3_000_000,
      publicName: '훈련 선수',
    });
    await syncCards(ctx, 1_000_000);
    if (Object.keys(set).length) await ctx.db.update(cards).set(set).where(eq(cards.careerId, id));
    return id;
  }
  async function ready(set: Partial<typeof cards.$inferInsert> = {}, balance = RICH) {
    const owner = await issueGoogleCookie(ctx);
    const id = await addCard(owner.profileId, set);
    await seedFunds(ctx, owner.profileId, balance);
    return { ...owner, id };
  }
  const cardOf = async (id: string) =>
    (await ctx.db.select().from(cards).where(eq(cards.careerId, id)))[0]!;
  const runOf = async (id: string) =>
    (await ctx.db.select().from(focusRuns).where(eq(focusRuns.careerId, id)))[0];
  const logsOf = (id: string) =>
    ctx.db.select().from(cardEnhanceLog).where(eq(cardEnhanceLog.careerId, id));
  const balanceOf = async (profileId: string) =>
    (await ctx.db.select().from(ownerFunds).where(eq(ownerFunds.profileId, profileId)))[0]!.balance;
  const state = async (o: { cookie: string; id: string }) =>
    StateRes.parse(await (await call('GET', `/v1/cards/${o.id}/enhance`, o)).json()).data;
  const focus = async (o: { cookie: string; id: string }) => (await state(o)).focus!;
  const post = (
    o: { cookie: string; id: string },
    step: 'start' | 'try' | 'stop',
    body: unknown,
    key = `ft-${++seq}-key`,
  ) =>
    call('POST', `/v1/cards/${o.id}/focus/${step}`, {
      cookie: o.cookie,
      headers: { 'Idempotency-Key': key },
      body,
    });
  const seen = (s: FocusState, next: { cost: number; odds: FocusStartBody['odds'] }) => ({
    level: s.card.level,
    focus: s.card.focus,
    zone: s.card.zone,
    miss: s.card.miss,
    cost: next.cost,
    odds: next.odds,
  });
  const startBody = (s: FocusState, coach: FocusCoach = 'steady'): FocusStartBody => ({
    coach,
    ...seen(s, s.coaches.find((c) => c.coach === coach)!.next),
  });
  const tryBody = (s: FocusState): FocusTryBody => ({
    runId: s.run!.id,
    tries: s.run!.tries,
    ...seen(s, s.run!.next),
  });
  const data = async (res: Response) => {
    expect(res.status).toBe(200);
    return TryRes.parse(await res.json()).data;
  };
  /** 한 번 친다(훈련이 있으면 이어 치고, 없으면 시작한다). */
  const hit = async (
    o: { cookie: string; id: string },
    s: FocusState,
    roll: number,
    coach?: FocusCoach,
  ) => {
    nextRoll(roll);
    return data(await (s.run ? post(o, 'try', tryBody(s)) : post(o, 'start', startBody(s, coach))));
  };
  const KEEP = 9_999; // +0 안정형은 하락이 없어 맨 끝 난수가 유지다.

  it('꺼져 있으면 조회 · 이적시장 응답이 지금과 같고 새 주소는 판정하지 않는다', async () => {
    const o = await ready();
    const on = startBody(await focus(o));
    expect(
      MeRes.parse(await (await call('GET', '/v1/market/me', o)).json()).data.rules.focusTraining,
    ).toBe(true);
    await setBalance(OFF);
    expect(await state(o)).toEqual({
      rules: { open: true, costScale: 1, rateScale: 1, gauge: { from: 5, step: 1, max: 8 } },
      card: { level: 0, fails: 0, tier: 'normal', gauge: 0 },
      balance: RICH,
    });
    const me = MeRes.parse(await (await call('GET', '/v1/market/me', o)).json()).data;
    expect(me.rules).toEqual({ releaseRate: 1, feeRate: 0.05, priceMin: 0.5, priceMax: 3 });
    expect('focusTraining' in me.rules).toBe(false);
    expect(await reason(await post(o, 'start', on))).toBe('FOCUS_CLOSED');
    expect(await reason(await post(o, 'stop', { runId: 'x' }))).toBe('FOCUS_CLOSED');
    expect(await logsOf(o.id)).toHaveLength(0);
  });

  it('첫 시도가 훈련을 시작하고, 이어 치면 단계 · 자금 · 기록 · 훈련이 한 번에 바뀌며 조회로 이어 한다', async () => {
    const o = await ready();
    const s0 = await focus(o);
    expect(s0).toMatchObject({ open: true, run: null, card: { level: 0, miss: 0, sureLeft: 15 } });
    expect(s0.coaches.map((c) => c.coach)).toEqual(['steady', 'comeback', 'burst']);
    const a = await hit(o, s0, 0, 'burst'); // 대성공 +2
    expect(a).toMatchObject({ kind: 'great', from: 0, to: 2, end: null, balance: RICH - a.cost });
    expect(a.cost).toBe(ENHANCE_COSTS[0]! + FOCUS_RULES.fee[0]);
    expect(await focus(o)).toEqual(a.focus);
    const b = await hit(o, a.focus, 700); // +2 맹공형 성공(대성공 5%)
    expect(b).toMatchObject({ kind: 'up', from: 2, to: 3, end: null });
    expect(b.cost).toBe(ENHANCE_COSTS[2]); // 코치비는 첫 시도에만
    expect(b.focus.run).toMatchObject({ coach: 'burst', start: 0, tries: 2 });
    const c = await hit(o, b.focus, 9_999); // 하락: 시작 단계 아래로, +0이 바닥
    expect(c).toMatchObject({ kind: 'down', from: 3, to: 0, end: 'down' });
    expect(c.focus.run).toBeNull();
    expect(c.focus.card).toMatchObject({ level: 0, focus: 2, miss: 1 });
    expect(await focus(o)).toEqual(c.focus);
    expect(await cardOf(o.id)).toMatchObject({ enhance: 0, ftFocus: 2, ftZone: 0, ftMiss: 1 });
    const logs = await logsOf(o.id);
    expect(logs.map((l) => [l.runTry, l.kind, l.success, l.fromLevel, l.toLevel])).toEqual([
      [1, 'great', true, 0, 2],
      [2, 'up', true, 2, 3],
      [3, 'down', false, 3, 0],
    ]);
    expect(new Set(logs.map((l) => l.runId)).size).toBe(1);
    // 표시 확률 = 판정 확률 = 기록.
    const p = b.focus.run!.next.odds;
    expect(logs[2]).toMatchObject({ rateBp: p.great + p.up, greatBp: p.great, downBp: p.down });
    expect(await balanceOf(o.profileId)).toBe(RICH - a.cost - b.cost - c.cost);
    expect(
      await ctx.db.select().from(ownerFundLedger).where(eq(ownerFundLedger.ref, o.id)),
    ).toHaveLength(3);
  });

  it('같은 요청을 다시 보내면 한 번만 판정하고 같은 결과를 돌려준다', async () => {
    const o = await ready();
    const s = await focus(o);
    nextRoll(300);
    const first = await data(await post(o, 'start', startBody(s), 'ft-same-key'));
    const again = await data(await post(o, 'start', startBody(s), 'ft-same-key'));
    expect(again).toEqual(first);
    // 다음 시도로 넘어간 뒤 늦게 온 재전송도 그때 결과를 돌려주고 상태는 지금 것이다.
    const b = await hit(o, first.focus, 8_000); // 유지
    const late = await data(await post(o, 'start', startBody(s), 'ft-same-key'));
    expect(late).toMatchObject({ kind: first.kind, from: 0, to: 1, focus: b.focus });
    expect(await logsOf(o.id)).toHaveLength(2);
    // 같은 키가 동시에 두 번 와도 한 번이다.
    const body = tryBody(b.focus);
    const both = await Promise.all([
      post(o, 'try', body, 'ft-twin-key'),
      post(o, 'try', body, 'ft-twin-key'),
    ]);
    const [x, y] = await Promise.all(both.map(data));
    expect(x).toEqual(y);
    expect(await logsOf(o.id)).toHaveLength(3);
    // 응답을 받기 전에 새 방식을 껐어도 돈을 낸 시도의 결과는 돌려준다.
    await setBalance(OFF);
    const off = await data(await post(o, 'try', body, 'ft-twin-key'));
    expect(off).toMatchObject({ kind: x!.kind, from: x!.from, to: x!.to, cost: x!.cost });
    expect(off.focus.open).toBe(false);
    expect(await reason(await post(o, 'try', body, 'ft-off-key'))).toBe('FOCUS_CLOSED');
    expect(await logsOf(o.id)).toHaveLength(3);
  });

  it('두 기기가 같은 상태로 동시에 치면 하나만 판정하고 나머지는 거절한다', async () => {
    const o = await ready();
    const s = await focus(o);
    const starts = await Promise.all([1, 2, 3].map(async () => post(o, 'start', startBody(s))));
    expect(starts.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(await logsOf(o.id)).toHaveLength(1);
    const s1 = await focus(o);
    const tries = await Promise.all([1, 2, 3].map(async () => post(o, 'try', tryBody(s1))));
    expect(tries.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    for (const r of [...starts, ...tries].filter((x) => x.status === 409))
      expect(await reason(r)).toBe('FOCUS_STALE');
    const logs = await logsOf(o.id);
    expect(logs).toHaveLength(2);
    expect(await balanceOf(o.profileId)).toBe(RICH - logs[0]!.cost - logs[1]!.cost);
    expect((await runOf(o.id))!.tries).toBe(2);
  });

  it('본 상태가 하나라도 다르면 판정하지 않는다', async () => {
    const o = await ready();
    const s = await focus(o);
    const body = startBody(s);
    for (const bad of [
      { ...body, level: 1 },
      { ...body, focus: 1 },
      { ...body, zone: 1 },
      { ...body, miss: 1 },
      { ...body, cost: body.cost + 100 },
      { ...body, coach: 'burst' as const },
      { ...body, odds: { ...body.odds, up: body.odds.up + 100, keep: body.odds.keep - 100 } },
    ])
      expect(await reason(await post(o, 'start', bad))).toBe('FOCUS_STALE');
    const a = await hit(o, s, KEEP);
    const next = tryBody(a.focus);
    expect(await reason(await post(o, 'try', { ...next, tries: 2 }))).toBe('FOCUS_STALE');
    expect(await reason(await post(o, 'try', { ...next, runId: 'frn_other' }))).toBe('FOCUS_STALE');
    // 진행 중에는 새로 시작할 수 없다.
    expect(await reason(await post(o, 'start', startBody(a.focus)))).toBe('FOCUS_STALE');
    expect(await logsOf(o.id)).toHaveLength(1);
    const other = await issueGoogleCookie(ctx);
    expect((await post({ ...other, id: o.id }, 'try', next)).status).toBe(404);
  });

  it('자금이 모자라면 판정하지 않고, 훈련은 그대로 남아 멈출 수 있다', async () => {
    const cost = focusCost(3, true, { costScale: 1 })!;
    const o = await ready({ enhance: 3 }, cost + 1);
    const a = await hit(o, await focus(o), 8_000); // 유지
    expect(a).toMatchObject({ kind: 'keep', balance: 1, end: null });
    expect(await reason(await post(o, 'try', tryBody(a.focus)))).toBe('FUNDS_SHORT');
    expect((await focus(o)).run).toMatchObject({ tries: 1 });
    // 읽은 뒤 판정 전에 자금이 빠져도 batch가 막는다(두 카드를 동시에 치는 경우).
    const two = await ready({}, focusCost(0, true, { costScale: 1 })! + 10);
    const second = { ...two, id: await addCard(two.profileId) };
    const [s1, s2] = [await focus(two), await focus(second)];
    const rs = await Promise.all([
      post(two, 'start', startBody(s1)),
      post(second, 'start', startBody(s2)),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await balanceOf(two.profileId)).toBe(10);
    const stop = await post(o, 'stop', { runId: a.focus.run!.id });
    expect(StopRes.parse(await stop.json()).data.focus.run).toBeNull();
  });

  it('멈추면 단계 · 집중력 · 횟수가 남고, 다시 멈춰도 같으며, 새 훈련은 코치비를 다시 낸다', async () => {
    const o = await ready({ enhance: 2 });
    const a = await hit(o, await focus(o), 9_000); // 유지
    const b = await hit(o, a.focus, 200); // 성공
    expect(b.to).toBe(3);
    const runId = b.focus.run!.id;
    const stopped = StopRes.parse(await (await post(o, 'stop', { runId })).json()).data;
    expect(stopped.focus).toMatchObject({ run: null, card: { level: 3, focus: 1, miss: 0 } });
    expect(StopRes.parse(await (await post(o, 'stop', { runId })).json()).data).toEqual(stopped);
    expect(await reason(await post(o, 'try', tryBody(b.focus)))).toBe('FOCUS_STALE');
    expect(stopped.focus.coaches[0]!.next.cost).toBe(ENHANCE_COSTS[3]! + FOCUS_RULES.fee[3]);
  });

  it('24시간 동안 치지 않으면 그 단계로 끝난 훈련이 되고, 팔거나 새로 시작할 수 있다', async () => {
    const o = await ready();
    const a = await hit(o, await focus(o), 300);
    expect(a.to).toBe(1);
    vi.setSystemTime(new Date(Date.parse(NOW) + 24 * 3600_000 - 1));
    expect((await focus(o)).run!.id).toBe(a.focus.run!.id);
    vi.setSystemTime(new Date(Date.parse(NOW) + 24 * 3600_000));
    const s = await focus(o);
    expect(s).toMatchObject({ run: null, card: { level: 1 } });
    expect(await reason(await post(o, 'try', tryBody(a.focus)))).toBe('FOCUS_STALE');
    const b = await hit(o, s, 300);
    expect(b.focus.run).toMatchObject({ start: 1, tries: 1 });
    expect(b.focus.run!.id).not.toBe(a.focus.run!.id);
  });

  it('훈련 중인 카드는 판매 등록 · 방출 · 카드 과제를 할 수 없고, 멈추면 된다', async () => {
    const o = await ready();
    const a = await hit(o, await focus(o), KEEP);
    const list = () =>
      call('POST', '/v1/market/listings', {
        cookie: o.cookie,
        headers: { 'Idempotency-Key': `ft-list-${++seq}` },
        body: { careerId: o.id, price: 1_000_000 },
      });
    const release = () =>
      call('POST', '/v1/cards/release', {
        cookie: o.cookie,
        headers: { 'Idempotency-Key': `ft-rel-${++seq}` },
        body: { careerIds: [o.id] },
      });
    expect(await reason(await list())).toBe('FOCUS_TRAINING');
    expect(await reason(await release())).toBe('FOCUS_TRAINING');
    // 확인과 쓰기 사이에 훈련이 시작돼도 문장 안의 조건이 막는다.
    const l = { careerId: o.id, sellerId: o.profileId, price: 1_000_000, enhance: 0, now: NOW };
    expect(await insertListing(ctx.db, { ...l, id: 'lst_ft', focusOn: true })).toBe(false);
    const rel = { profileId: o.profileId, careerIds: [o.id], rate: 1, now: NOW };
    expect((await releaseCards(ctx.db, { ...rel, focusOn: true })).released).toBe(0);
    await expect(
      claimExchange(ctx.db, {
        id: 'xch_ft',
        profileId: o.profileId,
        def: { id: 'ft-test' } as never,
        dayIds: ['ft-test'],
        reward: [],
        careerIds: [o.id],
        focusOn: true,
        now: NOW,
      }),
    ).rejects.toThrow('CHECK');
    await post(o, 'stop', { runId: a.focus.run!.id });
    expect((await list()).status).toBe(201);
    // 판매 중에는 시작할 수 없다.
    expect(await reason(await post(o, 'start', startBody(await focus(o))))).toBe('CARD_LISTED');
  });

  it('새 방식을 끄면 남은 훈련 행이 판매 · 방출을 막지 않는다', async () => {
    const o = await ready();
    await hit(o, await focus(o), KEEP);
    await setBalance(OFF);
    const res = await call('POST', '/v1/cards/release', {
      cookie: o.cookie,
      headers: { 'Idempotency-Key': `ft-rel-${++seq}` },
      body: { careerIds: [o.id] },
    });
    expect(res.status).toBe(200);
  });

  it('팔린 카드는 집중력 · 남은 집중 · 횟수 · 옛 게이지가 비고, 끈 동안의 거래는 게이지를 남긴다', async () => {
    const sell = async (focusOn: boolean, id: string, seller: string) => {
      const buyer = await issueGoogleCookie(ctx);
      await seedFunds(ctx, buyer.profileId, RICH);
      const lst = `lst_${++seq}`;
      const enhance = (await cardOf(id)).enhance;
      const base = { id: lst, careerId: id, sellerId: seller, price: 100_000 };
      expect(await insertListing(ctx.db, { ...base, enhance, focusOn, now: NOW })).toBe(true);
      const res = await buyListing(ctx.db, {
        id: lst,
        sellerId: seller,
        price: base.price,
        buyerId: buyer.profileId,
        fee: 0,
        focusOn,
        now: NOW,
        daily: { season: 0, posGroup: 'FW', band: 85, day: '2026-09-30', ratio: 100 },
      });
      expect(res.won).toBe(true);
      return { ...buyer, id };
    };
    const full = {
      enhance: 8,
      ftFocus: 5,
      ftZone: 1,
      ftMiss: 12,
      enhanceGauge: 8,
      enhanceFails: 9,
    };
    const a = await ready(full);
    const buyer = await sell(true, a.id, a.profileId);
    expect(await cardOf(a.id)).toMatchObject({
      ownerId: buyer.profileId,
      enhance: 8,
      ftFocus: 0,
      ftZone: 0,
      ftMiss: 0,
      enhanceGauge: 0,
      enhanceFails: 0,
    });
    expect((await focus(buyer)).card).toMatchObject({ level: 8, focus: 0, miss: 0, sureLeft: 20 });
    // 켜기 전에 산 카드의 게이지는 카드에 남고, 켠 뒤 횟수로 옮겨 읽는다.
    const b = await ready({ enhance: 8, enhanceGauge: 8, enhanceFails: 9 });
    const early = await sell(false, b.id, b.profileId);
    expect(await cardOf(b.id)).toMatchObject({ enhanceGauge: 8, enhanceFails: 9 });
    expect((await focus(early)).card.sureLeft).toBe(0);
  });

  it('가득 찬 게이지는 어느 단계 · 코치 · 난수에서도 다음 시도가 확정 성공이고, 한 번만 옮겨진다', async () => {
    const owner = await ready();
    let i = 0;
    for (const level of [0, 5, 7, 8, 9])
      for (const coach of ['steady', 'comeback', 'burst'] as const) {
        const id = await addCard(owner.profileId, { enhance: level, enhanceGauge: 8 });
        const o = { ...owner, id };
        const s = await focus(o);
        expect(s.card.sureLeft).toBe(0);
        const r = await hit(o, s, [9_999, 5_000, 0][i++ % 3]!, coach);
        expect(r.sure).toBe(true);
        expect(r.to).toBeGreaterThan(level);
        expect(r.focus.card.miss).toBe(0);
        expect(await cardOf(id)).toMatchObject({ enhanceGauge: 0, ftMiss: 0 });
      }
    // 덜 찬 게이지: 4칸 ÷ 8 × 15 = 8번. 치면 9번이 되고 게이지는 0이라 다시 더해지지 않는다.
    const id = await addCard(owner.profileId, { enhance: 5, enhanceGauge: 4 });
    const o = { ...owner, id };
    const s = await focus(o);
    expect(s.card).toMatchObject({ miss: 8, sureLeft: 7 });
    expect((await focus(o)).card.miss).toBe(8);
    const r = await hit(o, s, 9_000); // 유지
    expect(r.kind).toBe('keep');
    expect(r.focus.card.miss).toBe(9);
    expect((await focus(o)).card.miss).toBe(9);
    expect(await cardOf(id)).toMatchObject({ enhanceGauge: 0, ftMiss: 9 });
  });

  it('되돌리기: 끄면 횟수를 게이지로 읽고, 가득 찬 카드는 지금 방식에서도 확정 성공이며 한 번만 옮겨진다', async () => {
    const o = await ready({ enhance: 8, ftMiss: 20 });
    const half = { ...o, id: await addCard(o.profileId, { enhance: 5, ftMiss: 8 }) };
    const auto = { ...o, id: await addCard(o.profileId, { enhance: 9, ftMiss: 25 }) };
    await setBalance(OFF);
    const old = (x: typeof o, step: string, body: unknown) =>
      call('POST', `/v1/cards/${x.id}/enhance${step}`, {
        cookie: x.cookie,
        headers: { 'Idempotency-Key': `ft-old-${++seq}` },
        body,
      });
    expect((await state(o)).card.gauge).toBe(8);
    nextRoll(9_999);
    const full = await old(o, '', {
      level: 8,
      fails: 0,
      gauge: 8,
      cost: ENHANCE_COSTS[8],
      rateBp: 10_000,
      downBp: 0,
    });
    expect(((await full.json()) as { data: unknown }).data).toMatchObject({ success: true, to: 9 });
    expect(await cardOf(o.id)).toMatchObject({ enhanceGauge: 0, ftMiss: 0 });
    // 자동 강화도 같다.
    nextRoll(9_999);
    const a = await old(auto, '/auto', { level: 9, fails: 0, gauge: 8, target: 10, budget: RICH });
    expect(((await a.json()) as { data: unknown }).data).toMatchObject({ stop: 'target' });
    expect(await cardOf(auto.id)).toMatchObject({ enhance: 10, enhanceGauge: 0, ftMiss: 0 });
    // 8 ÷ 15 × 8 = 4.3 → 5칸. 실패하면 6칸이 되고 횟수는 비어 다시 더해지지 않는다.
    expect((await state(half)).card.gauge).toBe(5);
    nextRoll(5_000);
    const miss = await old(half, '', {
      level: 5,
      fails: 0,
      gauge: 5,
      cost: ENHANCE_COSTS[5],
      rateBp: enhanceRateBp(5, { rateScale: 1 }),
      downBp: enhanceDownBp(5, { rateScale: 1 }),
    });
    expect(miss.status).toBe(200);
    expect(await cardOf(half.id)).toMatchObject({ enhanceGauge: 6, ftMiss: 0 });
    expect((await state(half)).card.gauge).toBe(6);
  });

  it('켜져 있으면 옛 주소(한 번 · 자동)는 판정하지 않고 쉬는 중으로 막는다', async () => {
    const o = await ready();
    const s = await state(o);
    expect(s.rules.open).toBe(false);
    const old = (step: string, body: unknown) =>
      call('POST', `/v1/cards/${o.id}/enhance${step}`, {
        cookie: o.cookie,
        headers: { 'Idempotency-Key': `ft-old-${++seq}` },
        body,
      });
    const one = { level: 0, fails: 0, cost: ENHANCE_COSTS[0], rateBp: 9_000, downBp: 0 };
    expect(await reason(await old('', one))).toBe('ENHANCE_CLOSED');
    expect(await reason(await old('/auto', { level: 0, fails: 0, target: 3, budget: RICH }))).toBe(
      'ENHANCE_CLOSED',
    );
    expect(await logsOf(o.id)).toHaveLength(0);
  });

  it('강화를 쉬면(enhanceOpen 0) 새 방식도 시도를 받지 않지만 멈추기는 된다', async () => {
    const o = await ready();
    const a = await hit(o, await focus(o), KEEP);
    await setBalance({ ...ON, enhanceOpen: 0 });
    const s = await focus(o);
    expect(s.open).toBe(false);
    expect(await reason(await post(o, 'try', tryBody(s)))).toBe('ENHANCE_CLOSED');
    expect((await post(o, 'stop', { runId: a.focus.run!.id })).status).toBe(200);
    expect((await runOf(o.id))!.over).toBe(true);
  });

  it('컵: 훈련 중인 선수가 명단에 있으면 신청을 막고, 추첨 뒤에는 대성공(+2)까지 구간 상한을 잰다', async () => {
    const o = await ready();
    const players = [
      o.id,
      ...(await Promise.all(Array.from({ length: 10 }, () => addCard(o.profileId)))),
    ];
    const cup = planCup({ id: 's1-9', season: 1, edition: 9, opensOn: '2026-10-08', capacity: 64 });
    const team = { id: `tem_${crypto.randomUUID()}`, profileId: o.profileId };
    const rows = await careersByIds(ctx.db, players);
    const ovrAt = (level: number) =>
      lineupOvr(
        buildLineup(
          '4-3-3',
          players,
          eligibleMap(
            rows.map((r) => (r.id === o.id ? { ...r, enhance: level } : r)),
            o.profileId,
            1,
            true,
          ),
        ),
      );
    // +1로는 팀 OVR이 그대로이고 +2면 오르는 단계(대성공만 상한을 넘는다).
    const level = [...Array(8).keys()].find(
      (l) => ovrAt(l + 1) === ovrAt(l) && ovrAt(l + 2) > ovrAt(l),
    )!;
    expect(level).toBeDefined();
    const ovr = ovrAt(level);
    await ctx.db.update(cards).set({ enhance: level }).where(eq(cards.careerId, o.id));
    await ctx.db.insert(ownerTeams).values({
      ...team,
      season: 1,
      name: '훈련 FC',
      manager: '감독',
      formation: '4-3-3',
      slotsJson: JSON.stringify(players),
      filled: 11,
      ovr,
      createdAt: '2026-08-01T00:00:00.000Z',
      updatedAt: '2026-08-01T00:00:00.000Z',
    });
    await ctx.db.insert(cups).values({
      id: cup.id,
      season: 1,
      edition: 9,
      opensAt: cup.opensAt,
      closesAt: cup.closesAt,
      drawAt: cup.drawAt,
      roundsJson: JSON.stringify(cup.rounds),
      capacity: 64,
      minFilled: 8,
      createdAt: cup.opensAt,
      division: 'junior',
      ovrMax: ovr,
    });
    vi.setSystemTime(new Date(Date.parse(cup.opensAt) + 60_000));
    const enter = () =>
      call('POST', `/v1/cups/${cup.id}/entries`, {
        cookie: o.cookie,
        headers: { 'Idempotency-Key': `ft-cup-${++seq}` },
      });
    const mine = and(eq(cupEntries.cupId, cup.id), eq(cupEntries.profileId, o.profileId));
    const a = await hit(o, await focus(o), 9_400); // 유지
    expect(a.kind).toBe('keep');
    expect(await reason(await enter())).toBe('FOCUS_TRAINING');
    expect(await ctx.db.select().from(cupEntries).where(mine)).toHaveLength(0);
    await post(o, 'stop', { runId: a.focus.run!.id });
    expect((await enter()).status).toBe(204);
    // 추첨 뒤: 대성공이 상한을 넘으므로 막고, 상한이 +2까지 넉넉하면 친다.
    vi.setSystemTime(new Date(cup.drawAt));
    const s = await focus(o);
    expect(s.coaches.find((c) => c.coach === 'burst')!.next.odds.great).toBeGreaterThan(0);
    expect(await reason(await post(o, 'start', startBody(s, 'burst')))).toBe('CUP_OVR_CAP');
    await ctx.db
      .update(cups)
      .set({ ovrMax: ovrAt(level + 2) })
      .where(eq(cups.id, cup.id));
    const g = await hit(o, s, 0, 'burst');
    expect(g).toMatchObject({ kind: 'great', to: level + 2 });
    const [saved] = await ctx.db.select().from(ownerTeams).where(eq(ownerTeams.id, team.id));
    expect(saved!.ovr).toBe(ovrAt(level + 2));
  });

  it('새 구단주 할인은 코치비까지 더한 값에 붙는다', async () => {
    await setBalance({ ...ON, rookieEnhanceDays: 30, rookieEnhanceScale: 0.6 });
    const o = await ready();
    const at = '2026-09-29T00:00:00.000Z';
    await ctx.db.insert(ownerTeams).values({
      id: `tem_${crypto.randomUUID()}`,
      profileId: o.profileId,
      season: 0,
      name: '새 FC',
      manager: '감독',
      formation: '4-3-3',
      slotsJson: JSON.stringify([o.id, ...Array<null>(10).fill(null)]),
      filled: 1,
      ovr: 60,
      createdAt: at,
      updatedAt: at,
    });
    const s = await focus(o);
    const next = s.coaches[0]!.next;
    const list = ENHANCE_COSTS[0]! + FOCUS_RULES.fee[0];
    expect(next).toMatchObject({ cost: Math.round((list * 0.6) / 100) * 100, listCost: list });
    expect((await hit(o, s, KEEP)).cost).toBe(next.cost);
  });

  it('강화 통계와 내 강화 기록에 대성공 · 확정 성공이 함께 세어진다', async () => {
    const o = await ready({ enhance: 5, enhanceGauge: 8 });
    const mine = async () =>
      MineRes.parse(await (await call('GET', '/v1/card-enhance/mine', o)).json()).data;
    expect('focus' in (await mine())).toBe(false);
    const a = await hit(o, await focus(o), 9_999); // 확정 성공
    const b = await hit(o, a.focus, 9_000); // 유지
    const m = await mine();
    expect(m).toMatchObject({ tries: 2, success: 1, spent: a.cost + b.cost });
    expect(m.focus).toMatchObject({ tries: 2, great: 0, sure: 1, sureSuccess: 1 });
    expect(m.expectedBp).toBe(10_000 + a.focus.run!.next.odds.great + a.focus.run!.next.odds.up);
    const stats = await loadEnhanceStats(ctx.env.DB, Date.parse(NOW), 1_000_000, 0);
    expect(stats.focus!.sure).toBe(stats.focus!.sureSuccess);
    expect(stats.focus!.sure).toBeGreaterThan(0);
  });

  it('프로필을 지우면 내가 한 훈련 행만 지운다(판 카드의 것도)', async () => {
    const o = await ready();
    const other = await ready();
    const sold = await addCard(o.profileId);
    await hit(o, await focus(o), KEEP);
    await hit({ ...o, id: sold }, await focus({ ...o, id: sold }), KEEP);
    await ctx.db.update(cards).set({ ownerId: other.profileId }).where(eq(cards.careerId, sold));
    await hit(other, await focus(other), KEEP);
    const [first, ...rest] = deleteCareersStatements(ctx.db, o.profileId);
    await ctx.db.batch([first, ...rest]);
    expect(await runOf(o.id)).toBeUndefined();
    expect(await runOf(sold)).toBeUndefined();
    expect(await runOf(other.id)).toBeDefined();
  });
});
