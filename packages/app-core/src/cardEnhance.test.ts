import {
  DEFAULT_ENHANCE_RULES,
  ENHANCE_COSTS,
  enhanceCost,
  enhanceExpectedCost,
  enhanceValue,
  rookieEnhanceOf,
} from '@offside/contracts/card-enhance';
import { fmtValue } from './format.js';
import type { EnhanceAutoBody, EnhanceAutoResponse } from '@offside/contracts';
import { describe, expect, it } from 'vitest';
import {
  rankIncomeHint,
  rankIncomePlace,
  enhanceAutoBudgets,
  enhanceAutoExpected,
  enhanceAutoSummary,
  enhanceAutoTargets,
  enhanceErrorText,
  enhanceFxBig,
  enhanceAutoHoldMs,
  enhanceStatsNow,
  enhanceStatsView,
  enhanceMineView,
  enhanceFxMs,
  enhanceParticles,
  enhanceResultKind,
  enhanceResultText,
  enhanceSellNote,
  enhanceLossNote,
  showsPosOvr,
  enhanceButtonText,
  enhanceEffectText,
  enhanceView,
  runEnhanceAuto,
  enhanceAutoFinal,
  enhanceAutoTickMs,
  enhanceTryMetrics,
} from './cardEnhance.js';
import { createEnhanceTry, enhanceTryParams } from './enhanceMetrics.js';
import { cardEnhanceText as L } from './i18n/ko/cardEnhance.js';

describe('카드 강화 창 (T-11-373)', () => {
  const open = { ...DEFAULT_ENHANCE_RULES, open: true };
  const card = { level: 0, fails: 0, tier: 'normal' as const };

  it('시도할 수 있으면 서버에 보낼 본 값을 만든다', () => {
    const v = enhanceView(card, open, 1_000_000);
    expect(v.block).toBeNull();
    expect(v.ratePct).toBe('90%');
    expect(v.body).toEqual({ level: 0, fails: 0, cost: 100_000, rateBp: 9000, downBp: 0 });
    expect(v.ovrText).toBe(L.ovr({ now: 0, next: 1 }));
    expect(v).toMatchObject({ keepPct: '10%', downPct: '0%', failText: L.failSafe });
    expect(enhanceView({ ...card, level: 3 }, open, 1_000_000)).toMatchObject({
      ratePct: '45%',
      keepPct: '40%',
      downPct: '15%',
      failText: L.failNote({ lv: 2 }),
    });
  });

  it('실패해도 확률이 그대로이고, 막는 이유를 차례로 알린다', () => {
    // 실패해도 확률은 그대로다(천장 없음).
    expect(enhanceView({ ...card, fails: 9 }, open, 1_000_000).ratePct).toBe('90%');
    expect(enhanceView(card, DEFAULT_ENHANCE_RULES, 1_000_000).block).toBe(L.closed);
    expect(enhanceView(card, open, 1_000_000, true).block).toBe(L.listed);
    expect(enhanceView(card, open, 99_999).block).toBe(L.short);
    expect(enhanceView({ ...card, level: 10 }, open, 1_000_000)).toMatchObject({
      block: L.max,
      ovrText: null,
    });
  });

  it('최고 OVR이 높은 카드는 낮은 확률과 이유를 보여 주고, 본 값도 그 확률이다', () => {
    const top = enhanceView({ ...card, tier: 'top' }, open, 1_000_000);
    expect(top).toMatchObject({ ratePct: '72%', keepPct: '28%', tierText: L.tierTop });
    expect(top.body?.rateBp).toBe(7200);
    expect(enhanceView({ ...card, tier: 'high' }, open, 1_000_000).ratePct).toBe('81%');
    expect(enhanceView(card, open, 1_000_000).tierText).toBeNull();
  });

  it('결과 문구: 성공 · 유지 · 실패(-1)', () => {
    expect(enhanceResultKind({ success: true, from: 3, to: 4 })).toBe('success');
    expect(enhanceResultKind({ success: false, from: 3, to: 3 })).toBe('keep');
    expect(enhanceResultKind({ success: false, from: 3, to: 2 })).toBe('down');
    expect(enhanceResultText({ success: false, from: 3, to: 2 })).toBe(
      L.failDown({ from: 3, to: 2 }),
    );
    expect(enhanceResultText({ success: false, from: 3, to: 3 })).toBe(L.failKeep({ lv: 3 }));
  });

  it('거절 이유 · 판매 안내', () => {
    expect(enhanceErrorText({ reason: 'FUNDS_SHORT' })).toBe(L.short);
    expect(enhanceErrorText({ reason: 'X', message: '서버 문구' })).toBe('서버 문구');
    expect(enhanceSellNote(0)).toBeNull();
    expect(enhanceSellNote(2)).toContain('+2');
  });

  it('자리 OVR은 제 자리가 아니거나 강화한 카드면 따로 보인다', () => {
    expect(showsPosOvr(84, 84, 0)).toBe(false);
    // T-11-728 제 자리라도 강화했으면 강화 OVR이 들어간 자리 실력을 보인다.
    expect(showsPosOvr(84, 87, 3)).toBe(true);
    expect(showsPosOvr(84, 79, 0)).toBe(true);
    expect(showsPosOvr(84, 82, 3)).toBe(true);
    // 강화 덕에 최고 OVR과 숫자가 같아져도 제 자리가 아니면 보인다(제 자리면 87이다).
    expect(showsPosOvr(84, 84, 3)).toBe(true);
    expect(showsPosOvr(84, 87, null)).toBe(true);
  });

  it('방출 · 과제 확인에는 강화한 선수가 있을 때만 경고한다', () => {
    expect(enhanceLossNote([{ enhance: 0 }, {}])).toBeNull();
    expect(enhanceLossNote([{ enhance: 3 }, { enhance: 1 }, {}])).toBe(L.lossNote({ n: 2 }));
  });
});

describe('T-11-639 강화 연출 값', () => {
  it('높은 단계 성공만 크게, 길이는 결과마다 다르다', () => {
    expect(enhanceFxBig({ success: true, to: 7 })).toBe(true);
    expect(enhanceFxBig({ success: true, to: 6 })).toBe(false);
    expect(enhanceFxBig({ success: false, to: 8 })).toBe(false);
    expect(enhanceFxMs({ success: true, from: 7, to: 8 })).toBeGreaterThan(
      enhanceFxMs({ success: true, from: 1, to: 2 }),
    );
    expect(enhanceFxMs({ success: false, from: 2, to: 2 })).toBeLessThan(
      enhanceFxMs({ success: false, from: 2, to: 1 }),
    );
  });
  it('입자 배치는 범위 안의 고정값이다', () => {
    const a = enhanceParticles(24);
    expect(a).toHaveLength(24);
    expect(a).toEqual(enhanceParticles(24));
    for (const x of a) {
      expect(x.dist).toBeGreaterThanOrEqual(0.55);
      expect(x.dist).toBeLessThanOrEqual(1);
      expect(x.delay).toBeLessThan(1);
    }
  });
});

describe('T-11-679 자동 강화', () => {
  const rules = { ...DEFAULT_ENHANCE_RULES, open: true };
  const card = { level: 2, fails: 0, tier: 'normal' as const };

  it('목표는 다음 단계부터 +10까지, 기대 비용은 0에서 잰 값의 차이다', () => {
    expect(enhanceAutoTargets(8)).toEqual([9, 10]);
    expect(enhanceAutoTargets(10)).toEqual([]);
    const want = Math.round(enhanceExpectedCost(5).cost - enhanceExpectedCost(2).cost);
    expect(enhanceAutoExpected(card, 5, rules)).toBe(want);
    // 높은 구간 카드는 확률이 낮아 더 든다.
    expect(enhanceAutoExpected({ ...card, tier: 'top' }, 5, rules)).toBeGreaterThan(want);
  });

  it('쓸 금액 후보: 기대 비용 배수(1억 단위 올림)와 가진 자금 전부, 기본은 1.5배', () => {
    const { list, pick } = enhanceAutoBudgets(1_234_567, 100_000_000, 400_000);
    expect(list.map((b) => b.value)).toEqual([
      1_240_000, 1_860_000, 2_470_000, 3_710_000, 100_000_000,
    ]);
    expect(pick).toBe(1_860_000);
    expect(list.at(-1)!.label).toContain('가진 자금 전부');
    // 가진 자금보다 큰 배수는 빠지고, 1.5배가 없으면 가진 자금 전부가 기본이다.
    const poor = enhanceAutoBudgets(1_234_567, 1_500_000, 400_000);
    expect(poor.list.map((b) => b.value)).toEqual([1_240_000, 1_500_000]);
    expect(poor.pick).toBe(1_500_000);
    // 한 번도 못 하면 후보가 없다.
    expect(enhanceAutoBudgets(1_000_000, 100_000, 400_000).list).toEqual([]);
  });

  const reply = (d: Partial<EnhanceAutoResponse>): EnhanceAutoResponse => ({
    tries: [],
    spent: 0,
    balance: 0,
    card,
    stop: 'target',
    ...d,
  });

  it('more면 남은 금액 · 새 상태로 이어서 보내고, 결과를 모아 멈춘 이유를 남긴다', async () => {
    const sent: { body: EnhanceAutoBody; key: string }[] = [];
    const replies = [
      reply({
        tries: [
          { success: false, from: 2, to: 1, cost: 400_000 },
          { success: true, from: 1, to: 2, cost: 200_000 },
        ],
        spent: 600_000,
        balance: 9_400_000,
        card: { level: 2, fails: 0, tier: 'normal' },
        stop: 'more',
      }),
      reply({
        tries: [{ success: true, from: 2, to: 3, cost: 400_000 }],
        spent: 400_000,
        balance: 9_000_000,
        card: { level: 3, fails: 0, tier: 'normal' },
        stop: 'target',
        titles: ['t1'],
      }),
    ];
    let k = 0;
    const chunks: number[][] = [];
    const run = await runEnhanceAuto({
      start: card,
      target: 3,
      budget: 5_000_000,
      balance: 10_000_000,
      send: async (body, key) => {
        sent.push({ body, key });
        return { ok: true, data: replies.shift()! };
      },
      newKey: () => `key-${++k}`,
      cancelled: () => false,
      onChunk: (_r, tries) => chunks.push(tries.map((t) => t.to)),
    });
    expect(chunks).toEqual([[1, 2], [3]]);
    expect(enhanceAutoFinal(run, 2)).toMatchObject({
      success: true,
      from: 2,
      to: 3,
      cost: 1_000_000,
    });
    expect(
      enhanceResultKind(enhanceAutoFinal({ ...run, card: { ...run.card, level: 1 } }, 2)),
    ).toBe('down');
    expect(sent.map((s) => s.body.budget)).toEqual([5_000_000, 4_400_000]);
    expect(sent.map((s) => s.key)).toEqual(['key-1', 'key-2']);
    expect(run).toMatchObject({
      tries: 3,
      up: 2,
      keep: 0,
      down: 1,
      spent: 1_000_000,
      stop: 'target',
      titles: ['t1'],
    });
    expect(enhanceAutoSummary(run, 3)).toEqual({
      done: L.autoDone({ n: 3, up: 2, keep: 0, down: 1, spent: '100억' }),
      why: L.stopTarget({ lv: 3 }),
    });
  });

  it('응답을 받지 못하면 같은 키로 두 번까지 다시 보내고, 거절이면 이유를 남기며, 멈추기를 누르면 다음 묶음을 보내지 않는다', async () => {
    const keys: string[] = [];
    const lost = { ok: false as const, error: { code: 'NETWORK', message: '', retryable: true } };
    const answers = [
      lost,
      lost,
      {
        ok: true as const,
        data: reply({
          stop: 'more',
          tries: [{ success: false, from: 2, to: 2, cost: 1 }],
          spent: 1,
        }),
      },
    ];
    let stop = false;
    const run = await runEnhanceAuto({
      start: card,
      target: 5,
      budget: 10,
      balance: 10,
      send: async (_b, key) => {
        keys.push(key);
        stop = true;
        return answers.shift()!;
      },
      newKey: () => 'same',
      cancelled: () => stop,
    });
    expect(keys).toEqual(['same', 'same', 'same']);
    expect(run.stop).toBe('user');
    const refused = await runEnhanceAuto({
      start: card,
      target: 5,
      budget: 10,
      balance: 10,
      send: async () => ({
        ok: false,
        error: { code: 'CONFLICT', reason: 'ENHANCE_AUTO_BUDGET', message: 'x', retryable: false },
      }),
      newKey: () => 'k',
      cancelled: () => false,
    });
    expect(refused).toMatchObject({ stop: 'error', error: L.autoBudgetLow, tries: 0 });
    expect(enhanceAutoSummary(refused, 5)).toEqual({ done: null, why: L.autoBudgetLow });
  });
});

describe('enhanceAutoTickMs', () => {
  it('시도가 많을수록 빨라지되 80~320ms 안에 둔다', () => {
    expect(enhanceAutoTickMs(1)).toBe(320);
    expect(enhanceAutoTickMs(20)).toBe(200);
    expect(enhanceAutoTickMs(100)).toBe(80);
    expect(enhanceAutoTickMs(0)).toBe(320);
  });

  it('T-11-728 강화 버튼은 강화한 뒤에도 강화라는 말을 남기고, 창 첫 줄은 지금 효과를 알린다', () => {
    expect(enhanceButtonText(0)).toBe('강화');
    expect(enhanceButtonText(undefined)).toBe('강화');
    expect(enhanceButtonText(5)).toBe('강화 +5');
    expect(enhanceEffectText(0)).toBeNull();
    expect(enhanceEffectText(5)).toBe('지금 자리 실력 · 팀 OVR +5');
  });
});

describe('T-11-757 자동 강화 뒤 버튼 막기', () => {
  it('결과 연출이 끝난 뒤까지 막는다', () => {
    for (const r of [
      { success: true, from: 6, to: 8 },
      { success: true, from: 1, to: 2 },
      { success: false, from: 5, to: 4 },
      { success: false, from: 3, to: 3 },
    ])
      expect(enhanceAutoHoldMs(r)).toBeGreaterThan(enhanceFxMs(r));
  });
});

describe('T-11-758 강화 실제 결과 표', () => {
  const data = {
    generatedAt: '2026-11-19T03:00:00.000Z',
    attempts: 12_345,
    since: '2026-11-05T02:12:42.987Z',
    rows: [
      { rateBp: 7200, attempts: 2678, success: 1943 },
      { rateBp: 3600, attempts: 7322, success: 2652 },
    ],
  };
  it('표시 확률 · 실제 성공률 · 시도 수를 표 문구로 바꾸고, 모인 줄이 없으면 표를 만들지 않는다', () => {
    const v = enhanceStatsView(data)!;
    expect(v.lines).toEqual([
      { rateBp: 7200, shown: '72%', actual: '72.6%', tries: '2,678' },
      { rateBp: 3600, shown: '36%', actual: '36.2%', tries: '7,322' },
    ]);
    expect(v.note).toContain('12,345');
    expect(enhanceStatsView({ ...data, rows: [] })).toBeNull();
  });
  it('강화 창 한 줄은 지금 확률의 실제 성공률만 말하고, 그 확률의 기록이 없거나 최고 단계면 없다', () => {
    const now = enhanceStatsNow(data, 3600)!;
    expect(now).toContain('36%');
    expect(now).toContain('36.2%');
    expect(now).toContain('7,322');
    expect(enhanceStatsNow(data, 9000)).toBeNull();
    expect(enhanceStatsNow(data, null)).toBeNull();
  });
});

describe('T-11-864c 새 구단주 강화 할인 표시', () => {
  const card = { level: 0, fails: 0, tier: 'normal' as const };
  const base = { open: true, costScale: 1, rateScale: 1 };
  const now = Date.parse('2026-12-01T00:00:00.000Z');
  const rookie = { ...base, rookie: { until: '2026-12-24T12:00:00.000Z', scale: 0.5 } };

  it('기간 안이면 +1~+4는 할인 비용 · 정가 · 남은 날을 보이고, 본 값은 할인 비용이다', () => {
    const v = enhanceView(card, rookie, 1_000_000, false, now);
    expect(v.cost).toBe(ENHANCE_COSTS[0] / 2);
    expect(v.body?.cost).toBe(ENHANCE_COSTS[0] / 2);
    expect(v.listCostText).toBe(L.rookieList({ cost: fmtValue(ENHANCE_COSTS[0]) }));
    expect(v.rookieText).toBe(L.rookie({ off: 50, days: 24 }));
    // +5 시도부터는 정가(정가 줄 없음), 안내 줄은 기간 동안 남는다.
    const at4 = enhanceView({ ...card, level: 4 }, rookie, 10_000_000, false, now);
    expect(at4).toMatchObject({ cost: ENHANCE_COSTS[4], listCostText: null });
    expect(at4.rookieText).not.toBeNull();
  });

  it('할인이 없으면(일반 구단주) 비용 · 문구가 전과 같고, 강화 가치는 기본 표다', () => {
    const v = enhanceView(card, base, 1_000_000, false, now);
    expect(v).toMatchObject({ cost: ENHANCE_COSTS[0], listCostText: null, rookieText: null });
    expect([0, 1, 2, 3, 4].map((l) => enhanceCost(l, base))).toEqual(ENHANCE_COSTS.slice(0, 5));
    expect(enhanceCost(3, rookie)).toBe(ENHANCE_COSTS[3] / 2);
    expect(enhanceCost(4, rookie)).toBe(ENHANCE_COSTS[4]);
    expect(enhanceValue(4)).toBe(Math.round(enhanceExpectedCost(4).cost / 2 / 100) * 100);
    expect(enhanceExpectedCost(4, rookie).cost).toBeCloseTo(enhanceExpectedCost(4, base).cost / 2);
  });

  it('rookieEnhanceOf: 첫 팀 · 날수 · 배율로 기간을 정한다', () => {
    const at = '2026-12-01T00:00:00.000Z';
    expect(rookieEnhanceOf('2026-11-15T00:00:00.000Z', 30, 0.5, at)).toEqual({
      until: '2026-12-15T00:00:00.000Z',
      scale: 0.5,
    });
    expect(rookieEnhanceOf('2026-11-01T00:00:00.000Z', 30, 0.5, at)).toBeUndefined();
    expect(rookieEnhanceOf(null, 30, 0.5, at)).toBeUndefined();
    expect(rookieEnhanceOf('2026-11-15T00:00:00.000Z', 0, 0.5, at)).toBeUndefined();
    expect(rookieEnhanceOf('2026-11-15T00:00:00.000Z', 30, 1, at)).toBeUndefined();
  });
});

describe('T-11-939 강화 게이지 화면 · 계측', () => {
  const open = { ...DEFAULT_ENHANCE_RULES, open: true };
  const on = { ...open, gauge: { from: 5, step: 1, max: 8 } };
  const card5 = { level: 5, fails: 0, tier: 'normal' as const };

  it('꺼져 있으면 게이지 칸이 없고 보낼 본 값도 게이지 이전과 같다', () => {
    const v = enhanceView({ ...card5, gauge: 3 }, open, 1e9);
    expect(v.gauge).toBeNull();
    expect(v.body).toEqual({
      level: 5,
      fails: 0,
      cost: ENHANCE_COSTS[5],
      rateBp: 2500,
      downBp: 2000,
    });
    expect(enhanceTryMetrics(open, card5, [{ success: false, from: 5, to: 5 }], 'one')).toEqual([]);
  });

  it('켜면 남은 실패 수 · 확정 성공 · 시작 단계 안내를 보이고, 본 게이지를 함께 보낸다', () => {
    const v = enhanceView({ ...card5, gauge: 5 }, on, 1e9);
    expect(v.gauge).toMatchObject({ value: 5, max: 8, sure: false, text: L.gaugeLeft({ n: 3 }) });
    expect(v.body).toMatchObject({ gauge: 5, rateBp: 2500 });
    const full = enhanceView({ ...card5, gauge: 8 }, on, 1e9);
    expect(full.gauge).toMatchObject({ sure: true, pct: 1, text: L.gaugeSure });
    expect(full.ratePct).toBe('100%');
    expect(full.downPct).toBe('0%');
    expect(full.failText).toBeNull();
    expect(full.body).toMatchObject({ rateBp: 10_000, downBp: 0, gauge: 8 });
    const low = enhanceView({ level: 3, fails: 0, tier: 'normal', gauge: 0 }, on, 1e9);
    expect(low.gauge?.text).toBe(L.gaugeFrom({ lv: 5 }));
  });

  it('계측 값은 서버와 같은 규칙으로 시도마다 게이지를 센다', () => {
    const tries = [
      { success: false, from: 5, to: 5 },
      { success: false, from: 5, to: 4 },
      { success: false, from: 4, to: 4 },
      { success: true, from: 4, to: 5, sure: true },
    ];
    expect(
      enhanceTryMetrics(on, { ...card5, gauge: 6 }, tries, 'auto').map((m) => [m.gauge, m.sure]),
    ).toEqual([
      [6, false],
      [7, false],
      [8, false],
      [8, true],
    ]);
    const sent: [string, Record<string, string>][] = [];
    const track = createEnhanceTry({ allowed: () => true, send: (n, p) => sent.push([n, p]) });
    track({ level: 7, gauge: 8, max: 8, success: true, sure: true, mode: 'one' });
    expect(sent).toEqual([
      [
        'enhance_try',
        { level: '7', gauge: '8', gauge_max: '8', success: '1', sure: '1', mode: 'one' },
      ],
    ]);
    expect(
      enhanceTryParams({ level: 12, gauge: 0, max: 8, success: false, sure: false, mode: 'one' }),
    ).toBeNull();
    createEnhanceTry({ allowed: () => false, send: (n, p) => sent.push([n, p]) })({
      level: 5,
      gauge: 0,
      max: 8,
      success: false,
      sure: false,
      mode: 'one',
    });
    expect(sent).toHaveLength(1);
  });
});

describe('T-11-938 내 강화 기록', () => {
  const data = {
    tries: 1234,
    success: 517,
    expectedBp: 5_126_500,
    spent: 1_250_000,
    since: '2026-11-06T00:00:00.000Z',
    steps: [
      { from: 0, tries: 1000, success: 905, expectedBp: 9_000_000 },
      { from: 8, tries: 3, success: 0, expectedBp: 3000 },
    ],
  };
  it('요약 한 줄에 시도 · 성공 · 표시 확률대로면 몇 번인지 넣고, 단계별 표를 만든다', () => {
    const v = enhanceMineView(data)!;
    expect(v.summary).toBe(L.mineSummary({ n: '1,234', m: '517', k: '513' }));
    expect(v.summary).toContain('1,234');
    expect(v.lines).toEqual([
      { from: 0, step: '+0 → +1', tries: '1,000', success: '905', expected: '900.0' },
      { from: 8, step: '+8 → +9', tries: '3', success: '0', expected: '0.3' },
    ]);
    expect(v.spent).toContain(fmtValue(1_250_000));
    expect(v.since).toBe(L.mineSince({ day: '26.11.06' }));
  });
  it('시도가 없으면 빈 상태(null)다', () => {
    expect(
      enhanceMineView({
        ...data,
        tries: 0,
        success: 0,
        expectedBp: 0,
        spent: 0,
        since: null,
        steps: [],
      }),
    ).toBeNull();
  });
});

describe('T-11-934 강화 창 랭크 경기 수입 줄', () => {
  const v = { rankMatchIncome: 60000, rankWinIncome: 40000 };
  it('밸런스 금액과 오늘 남은 경기 수를 쓴다', () => {
    expect(rankIncomeHint(3, v)).toBe(
      `${L.rankIncome({ match: fmtValue(60000), win: fmtValue(100000) })} ${L.rankIncomeLeft({ n: 3 })}`,
    );
  });
  it('남은 경기가 없으면 금액만', () => {
    expect(rankIncomeHint(0, v)).toBe(
      L.rankIncome({ match: fmtValue(60000), win: fmtValue(100000) }),
    );
  });
  it('중계권료가 꺼져 있으면 줄을 뺀다', () => {
    expect(rankIncomeHint(5, { rankMatchIncome: 0, rankWinIncome: 40000 })).toBeNull();
  });
  it('자금이 모자라 막혔을 때만 막힘 안내 밑에 둔다', () => {
    expect(rankIncomePlace(L.short)).toBe('rank_short');
    expect(rankIncomePlace(null)).toBe('rank_enhance');
    expect(rankIncomePlace(L.listed)).toBe('rank_enhance');
  });
  it('기본값은 부팅 때 받은 최신 밸런스', () => {
    expect(rankIncomeHint(0)).toContain(fmtValue(30000));
  });
});
