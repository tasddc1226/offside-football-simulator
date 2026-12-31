import { afterEach, describe, expect, it, vi } from 'vitest';
import { BAL, setLatestBalance, useCareerBalance } from '@offside/game/balance';
import { gradeOf } from '@offside/game/stats';
import { BALANCE_KEYS } from '@offside/contracts/balance';
import { setLocale } from '@offside/contracts/i18n';
import { BALANCE_TEXT } from '@offside/contracts/balance-text';
import {
  atLeastOneOf3,
  fairnessView,
  gradeOdds,
  GRADES,
  historyRows,
  oddsPct,
  subscribeFairness,
} from './fairness';
import { ENHANCE_COSTS, ENHANCE_DOWN_RATES, ENHANCE_RATES } from '@offside/contracts/card-enhance';
import { balanceKeysText } from './i18n/ko/balanceKeys';
import { fairnessText } from './i18n/ko/fairness';
// @ts-expect-error SEO 빌드 전용 평범한 ESM이라 타입 선언이 없다.
import { FOCUS_NUMBERS } from './i18n/publicFocus.mjs';
// @ts-expect-error SEO 빌드 전용 평범한 ESM이라 타입 선언이 없다.
import focusKo from './i18n/ko/publicFocusTraining.mjs';
// @ts-expect-error SEO 빌드 전용 평범한 ESM이라 타입 선언이 없다.
import focusEn from './i18n/en/publicFocusTraining.mjs';
// @ts-expect-error SEO 빌드 전용 평범한 ESM이라 타입 선언이 없다.
import focusJa from './i18n/ja/publicFocusTraining.mjs';
// @ts-expect-error SEO 빌드 전용 평범한 ESM이라 타입 선언이 없다.
import focusZh from './i18n/zh/publicFocusTraining.mjs';
import {
  FOCUS_COACHES,
  FOCUS_RULES,
  focusCost,
  focusFreshRun,
  focusOdds,
} from '@offside/contracts/focus-training';

// 공개 페이지는 모듈을 읽을 때 문구를 정하므로 빌드 스위치의 두 상태를 따로 읽는다.
async function publicPages(enabled: boolean) {
  vi.resetModules();
  vi.doMock('./i18n/publicFocus.mjs', async (original) => ({
    ...(await original<object>()),
    FOCUS_GUIDE: enabled,
  }));
  try {
    return await Promise.all(
      ['ko', 'en', 'ja', 'zh'].map(async (lang) => {
        const { default: fair } = await import(`./i18n/${lang}/publicFairness.mjs`);
        const { default: guide } = await import(`./i18n/${lang}/publicGuide.mjs`);
        const { default: page } = await import(`./i18n/${lang}/publicGuidePage.mjs`);
        return { ...fair, ...page(guide) };
      }),
    );
  } finally {
    vi.doUnmock('./i18n/publicFocus.mjs');
    vi.resetModules();
  }
}

describe('fairness', () => {
  afterEach(() => {
    setLatestBalance(null);
    useCareerBalance(null);
  });

  it('표를 연 뒤 늦게 받은 최신 설정을 반영하고 구독 해제 뒤에는 갱신하지 않는다', () => {
    const render = vi.fn();
    const unsubscribe = subscribeFairness(render);
    expect(render.mock.lastCall![0].pot[0]).toEqual(['S', '0.8%', '2.6%']);
    setLatestBalance({ version: 2, values: { potMean: 77, premiumSMult: 3 } });
    const view = render.mock.lastCall![0];
    expect(view.pot[0]).toEqual(['S', '1.9%', '2.6%']);
    expect(view.potNotes.join(' ')).toContain('5.6%');
    expect(view.potNotes.join(' ')).toContain('버전 2');
    // 다시 뽑기 안내: 3명 중 S 5.5% → 평균 18번, 10번 연속 없음 56.9%.
    expect(view.potNotes.join(' ')).toContain('평균 18번에 한 번꼴');
    expect(view.potNotes.join(' ')).toContain('10번 연속 S 후보가 없을 확률도 56.9%');
    // 표 갱신은 현재 커리어 BAL을 덮어쓰지 않는다.
    expect(BAL.potMean).toBe(75);
    unsubscribe();
    const calls = render.mock.calls.length;
    setLatestBalance(null);
    expect(render).toHaveBeenCalledTimes(calls);
    // 재진입하면 이미 수신한 설정으로 바로 그린다.
    setLatestBalance({ version: 2, values: { potMean: 77 } });
    const stop = subscribeFairness(render);
    expect(render.mock.lastCall![0].pot[0][1]).toBe('1.9%');
    stop();
  });

  it('등급 확률은 합이 1이고 기본값(평균 75, 편차 6)에서 S는 1% 미만이다', () => {
    const o = gradeOdds(75, 6);
    expect(GRADES.reduce((a, g) => a + o[g], 0)).toBeCloseTo(1, 6);
    expect(o.S).toBeGreaterThan(0.006);
    expect(o.S).toBeLessThan(0.01);
    expect(atLeastOneOf3(o.S)).toBeCloseTo(0.0233, 3);
  });

  it('계산한 확률이 같은 방식의 표본 추출과 맞는다', () => {
    // 시드 고정(mulberry32) Box–Muller로 candidates.ts와 같은 반올림·등급 규칙을 흉내 낸다.
    let x = 12345;
    const rnd = () => {
      x = (x + 0x6d2b79f5) | 0;
      let t = Math.imul(x ^ (x >>> 15), 1 | x);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296;
    };
    const n = 200_000;
    const count: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const z = Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
      const g = gradeOf(Math.max(55, Math.min(96, Math.round(74 + z * 8))));
      count[g] = (count[g] ?? 0) + 1;
    }
    const o = gradeOdds(74, 8);
    for (const g of GRADES) expect((count[g] ?? 0) / n).toBeCloseTo(o[g], 2);
  });

  it('표는 기본 밸런스와 강화 4단계를 담는다', () => {
    const v = fairnessView();
    expect(v.pot.map(([g, season]) => `${g} ${season}`)).toEqual([
      'S 0.8%',
      'A 7.0%',
      'B 26.0%',
      'C 48.2%',
      'D 18.0%',
    ]);
    expect(v.boost.map(([, p]) => p)).toEqual([
      '50% (대성공 10%)',
      '35% (대성공 7%)',
      '25% (대성공 5%)',
      '15%',
    ]);
    expect(oddsPct(0.0004)).toBe('<0.1%');
    expect(oddsPct(0.026)).toBe('2.6%');
  });

  it('대성공 소수 확률과 확정 강화 예외를 최신 표에도 공개한다', () => {
    setLatestBalance({ version: 3, values: { boostGreat: 0.1 } });
    const view = fairnessView();
    expect(view.boost.map(([, p]) => p)).toEqual([
      '50% (대성공 5%)',
      '35% (대성공 3.5%)',
      '25% (대성공 2.5%)',
      '15%',
    ]);
    expect(view.boostNote).toContain('확정 강화는 별도');
    expect(view.boostNote).toContain('10%');
  });

  it('카드 강화 표는 단계별 성공 · 유지 · 실패 · 비용을 담고, 닫혀 있으면 그 사실도 알린다', () => {
    const view = fairnessView();
    expect(view.enhance).toHaveLength(10);
    expect(view.enhance[0]).toEqual(['+0 → +1', '90%', '10%', '0%', '10억']);
    expect(view.enhance[4]).toEqual(['+4 → +5', '30%', '50%', '20%', '100억']);
    expect(view.enhance[9]).toEqual(['+9 → +10', '10%', '70%', '20%', '1,000억']);
    expect(view.enhanceNotes).toEqual([fairnessText.enhanceNote, fairnessText.enhanceNoGauge]);
    setLatestBalance({ version: 9, values: { enhanceOpen: 0, enhanceRateScale: 0.5 } });
    const closed = fairnessView();
    expect(closed.enhance[0]?.[1]).toBe('45%');
    expect(closed.enhanceNotes).toContain(fairnessText.enhanceClosed);
  });

  it('T-11-864c 새 구단주 할인을 켜면 강화 안내에 기간 · 할인율을 더한다(끄면 없다)', () => {
    expect(fairnessView().enhanceNotes).toEqual([
      fairnessText.enhanceNote,
      fairnessText.enhanceNoGauge,
    ]);
    setLatestBalance({
      version: 9,
      values: { enhanceOpen: 1, rookieEnhanceDays: 30, rookieEnhanceScale: 0.5 },
    });
    expect(fairnessView().enhanceNotes).toEqual([
      fairnessText.enhanceNote,
      fairnessText.enhanceRookie({ days: 30, off: 50 }),
      fairnessText.enhanceNoGauge,
    ]);
  });

  it('T-11-939 강화 게이지를 켜면 규칙 한 줄을, 끄면 천장이 없다는 줄을 더한다(T-11-947)', () => {
    setLatestBalance({
      version: 9,
      values: { enhanceOpen: 1, enhanceGaugeStep: 0, enhanceGaugeMax: 8 },
    });
    expect(fairnessView().enhanceNotes).toEqual([
      fairnessText.enhanceNote,
      fairnessText.enhanceNoGauge,
    ]);
    setLatestBalance({
      version: 9,
      values: { enhanceOpen: 1, enhanceGaugeStep: 1, enhanceGaugeMax: 8 },
    });
    expect(fairnessView().enhanceNotes).toEqual([
      fairnessText.enhanceNote,
      fairnessText.enhanceGauge({ lv: 5, n: 8 }),
    ]);
  });

  it('공개 공정성 페이지의 옛 강화 확률 · 비용은 네 언어 모두 실제 표와 같다', async () => {
    const [fairKo, fairEn, fairJa, fairZh] = await publicPages(false);
    const rates = ENHANCE_RATES.map((r) => `${Math.round(r * 100)}%`);
    const downs = ENHANCE_DOWN_RATES.map((r) => `${Math.round(r * 100)}%`);
    for (const page of [fairKo, fairJa, fairZh, fairEn]) {
      const sep = page === fairEn ? ', ' : ' · ';
      expect(page.cardEnhance).toContain(rates.join(sep));
      expect(page.cardEnhance).toContain(downs.join(sep));
      expect(page.cardEnhance).toContain('0.9');
      expect(page.cardEnhance).toContain('0.8');
    }
    // ENHANCE_COSTS는 만 원 단위다. 영어는 billion, 나머지는 억으로 쓴다.
    const eok = ENHANCE_COSTS.map((c) => (c / 10_000).toLocaleString('en-US'));
    expect(fairKo.cardEnhance).toContain(eok.map((c) => `${c}억`).join(' · '));
    expect(fairJa.cardEnhance).toContain(eok.map((c) => `${c}億`).join(' · '));
    expect(fairZh.cardEnhance).toContain(eok.map((c) => `${c} 億`).join(' · '));
    const billion = ENHANCE_COSTS.map((c) => `₩${c / 100_000} billion`);
    expect(fairEn.cardEnhance).toContain(billion.join(', '));
  });

  it('집중 훈련을 공개하면 네 언어의 가이드 · FAQ · 공정성 페이지가 함께 바뀐다', async () => {
    const pages = await publicPages(true);
    const copy = [focusKo, focusEn, focusJa, focusZh];
    pages.forEach((page, i) => {
      expect(page.cardEnhance).toEqual(copy[i].fairness);
      expect(page.guide.sections).toContainEqual([expect.any(String), copy[i].guide]);
      expect(page.faq.items).toContainEqual([expect.any(String), copy[i].faq]);
    });
  });

  it('T-11-1001 집중 훈련을 켜면 코치별 표와 규칙이 판정과 같은 값으로 나오고, 끄면 없다', () => {
    expect('focus' in fairnessView()).toBe(false);
    setLatestBalance({
      version: 9,
      values: { focusTraining: 1, rookieEnhanceDays: 30, rookieEnhanceScale: 0.6 },
    });
    const { focus } = fairnessView();
    expect(focus!.coaches).toHaveLength(3);
    focus!.coaches.forEach((c, i) =>
      c.rows.forEach((row, level) => {
        const o = focusOdds(FOCUS_COACHES[i]!, 'normal', focusFreshRun(level), {
          zone: 0,
          miss: 0,
        });
        expect(row).toEqual([
          `+${level}`,
          ...[o.great, o.up, o.keep, o.down].map((bp) => `${bp / 100}%`),
        ]);
      }),
    );
    expect(focus!.costs[0]).toEqual(['+0', '10억', '-', '15']);
    expect(focus!.costs[9]).toEqual(['+9', '1,000억', '800억', '25']);
    expect(focus!.notes.join(' ')).toContain('40%');
  });

  it('T-11-1001 공개 가이드 · FAQ · 공정성의 집중 훈련 숫자는 네 언어 모두 규칙표와 같다', () => {
    for (const coach of FOCUS_COACHES) {
      const { great, up, down } = FOCUS_RULES.coach[coach];
      expect(FOCUS_NUMBERS[coach]).toEqual({ great, up, down });
    }
    expect(FOCUS_NUMBERS.cost).toEqual(ENHANCE_COSTS.map((c) => c / 10_000));
    expect(FOCUS_NUMBERS.fee).toEqual(FOCUS_RULES.fee.map((c) => c / 10_000));
    expect(focusCost(9, true, { costScale: 1 })).toBe(18_000_000);
    const R = FOCUS_RULES;
    for (const page of [focusKo, focusEn, focusJa, focusZh]) {
      expect(page.guide).toHaveLength(focusKo.guide.length);
      const sep = page === focusEn ? ', ' : ' · ';
      for (const text of [page.guide.join(' '), page.fairness]) {
        for (const coach of FOCUS_COACHES)
          for (const k of ['great', 'up', 'down'] as const)
            expect(text).toContain(R.coach[coach][k].map((v) => `${v}%`).join(sep));
        for (const n of [R.tier.high, R.tier.top, R.zoneUp, 1.3, 1.6, 1.9, R.maxTries, '40%'])
          expect(text).toContain(String(n));
      }
      for (const text of [page.faq, page.fairness])
        for (const n of [R.sure[0], R.sure[8], R.sure[9]]) expect(text).toContain(String(n));
    }
  });

  it('이력은 바로 앞 버전(맨 처음은 기본값)과 달라진 항목만 보여 준다', () => {
    const rows = historyRows({
      patches: [],
      versions: [
        {
          version: 2,
          values: { potMean: 76, eventWeight: { knock: 2 } },
          activatedAt: '2026-10-02T00:00:00.000Z',
          active: true,
        },
        {
          version: 1,
          values: { potMean: 76, injuryRate: 0.01 },
          activatedAt: '2026-10-01T00:00:00.000Z',
          active: false,
        },
      ],
    });
    expect(rows[0]!.changes).toEqual([
      [balanceKeysText.injuryRate, '1% → 1.2%'],
      [balanceKeysText.eventWeight({ n: 1 }), ''],
    ]);
    expect(rows[1]!.changes).toEqual([
      [balanceKeysText.potMean, '75 → 76'],
      [balanceKeysText.injuryRate, '1.2% → 1%'],
    ]);
  });

  describe('T-11-333 코드 배포 패치', () => {
    afterEach(() => setLocale('ko'));
    const patch = {
      id: 't-11-229-growth-targetman',
      appliedAt: '2026-10-12T16:28:05.431Z',
      title: { ko: '타겟맨 훈련', en: 'Target men' },
      items: { ko: ['헤딩으로 키워도 올라요'], en: ['Heading counts now'] },
      changes: [{ key: 'potGrowthFloor' as const, from: 0.04, to: 0.15 }],
      postId: 'pst_release_20261013',
    };
    const history = {
      versions: [
        {
          version: 1,
          values: { potMean: 76 },
          activatedAt: '2026-10-20T00:00:00.000Z',
          active: true,
        },
      ],
      patches: [
        patch,
        { ...patch, id: 'older', appliedAt: '2026-10-09T07:07:53.731Z', changes: [] },
      ],
    };

    it('버전과 섞어 최근 적용 순으로 늘어놓고, 키 변경은 버전 줄과 같은 모양으로 보여 준다', () => {
      const rows = historyRows(history);
      expect(rows.map((r) => [r.kind, r.id])).toEqual([
        ['version', 'v1'],
        ['patch', 't-11-229-growth-targetman'],
        ['patch', 'older'],
      ]);
      expect(rows[1]).toMatchObject({
        title: '타겟맨 훈련',
        items: ['헤딩으로 키워도 올라요'],
        postId: 'pst_release_20261013',
        changes: [[balanceKeysText.potGrowthFloor, '×0.04 → ×0.15']],
      });
      expect(rows[2]!.changes).toEqual([]);
    });

    it('패치 문구는 지금 언어로 고르고, 번역이 없으면 한국어다', () => {
      setLocale('en');
      expect(historyRows(history)[1]).toMatchObject({
        title: 'Target men',
        items: ['Heading counts now'],
      });
      setLocale('ja');
      expect(historyRows(history)[1]).toMatchObject({ title: '타겟맨 훈련' });
    });
  });

  it('밸런스 항목 이름은 운영 도구 이름(스펙 label)과 같다', () => {
    for (const k of BALANCE_KEYS) expect(balanceKeysText[k], k).toBe(BALANCE_TEXT[k].label);
  });
});
