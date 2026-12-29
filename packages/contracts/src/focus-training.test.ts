import { describe, expect, it } from 'vitest';
import { ENHANCE_MAX, ENHANCE_TIERS } from './card-enhance.js';
import {
  FOCUS_COACHES,
  FOCUS_RULES,
  focusApply,
  focusCost,
  focusFallTo,
  focusFreshRun,
  focusGaugeFromMiss,
  focusKindOf,
  focusMissFromGauge,
  focusNext,
  focusOdds,
  focusSure,
  focusTopTo,
} from './focus-training.js';
import fixture from './focus-training.fixture.json' with { type: 'json' };

const rules = { costScale: 1 };
/** 평소 · 집중 상태 · 확정 성공. */
const ZONE_SURE = [
  { zone: 0, sure: 0 },
  { zone: 2, sure: 0 },
  { zone: 0, sure: 1 },
];
const levels = Array.from({ length: ENHANCE_MAX }, (_, i) => i);

describe('집중 훈련 규칙표 (T-11-1001)', () => {
  // 확정한 규칙(설계 문서의 sim/rules.mjs)이 낸 값 그대로다. 표를 손으로 고치면 여기서 깨진다.
  it('모든 단계 · 코치 · OVR 구간의 확률과 비용이 확정한 규칙과 같다', () => {
    const got: Record<string, string> = {};
    for (const coach of FOCUS_COACHES)
      for (const tier of ENHANCE_TIERS)
        got[`${coach}/${tier}`] = levels
          .flatMap((level) =>
            [0, 1, 2, 3].flatMap((stack) =>
              [0, 1, 2, 3].flatMap((gain) =>
                gain > level || stack > FOCUS_RULES.coach[coach].stackMax
                  ? []
                  : ZONE_SURE.map(({ zone, sure }) => {
                      const run = { start: level - gain, level, stack };
                      const o = focusOdds(coach, tier, run, { zone, miss: sure ? 99 : 0 });
                      return [level, stack, gain, zone, sure, o.great, o.up, o.keep, o.down].join(
                        ' ',
                      );
                    }),
              ),
            ),
          )
          .join('|');
    expect(got).toEqual(fixture.odds);
    expect(levels.map((l) => [focusCost(l, true, rules), focusCost(l, false, rules)])).toEqual(
      fixture.cost,
    );
    const rookie = { costScale: 1, rookie: { until: '', scale: 0.6 } };
    expect(levels.map((l) => [focusCost(l, true, rookie), focusCost(l, false, rookie)])).toEqual(
      fixture.rookieCost,
    );
  });

  it('같은 난수로 친 훈련이 확정한 규칙과 한 번도 어긋나지 않는다', () => {
    for (const t of fixture.runs) {
      const coach = t.coach as (typeof FOCUS_COACHES)[number];
      const tier = t.tier as (typeof ENHANCE_TIERS)[number];
      let card = { focus: 0, zone: 0, miss: 0 };
      let run = focusFreshRun(t.level);
      const got: string[] = [];
      for (const roll of t.rolls.split(' ').map(Number)) {
        if (run.level >= ENHANCE_MAX) run = focusFreshRun(5);
        const kind = focusKindOf(focusOdds(coach, tier, run, card), roll);
        const out = focusApply(coach, run, card, kind);
        card = out.card;
        got.push(
          [kind, out.run.level, card.focus, card.zone, card.miss, out.end ? 1 : 0].join(' '),
        );
        run = out.end ? focusFreshRun(out.run.level) : out.run;
      }
      expect(got.join('|')).toBe(t.out);
    }
  });

  it('확률의 합은 늘 100%이고 정수 %다', () => {
    for (const coach of FOCUS_COACHES)
      for (const tier of ENHANCE_TIERS)
        for (const level of [...levels, ENHANCE_MAX])
          for (const start of levels.filter((s) => s <= level))
            for (const zone of [0, 1])
              for (const miss of [0, 25]) {
                const o = focusOdds(coach, tier, { start, level, stack: 3 }, { zone, miss });
                expect(o.great + o.up + o.keep + o.down).toBe(10_000);
                for (const v of Object.values(o)) {
                  expect(v % 100).toBe(0);
                  expect(v).toBeGreaterThanOrEqual(0);
                }
              }
  });

  it('확정 성공은 어떤 난수에도 오르고, 남은 집중을 쓰지 않으며, 0부터 다시 센다', () => {
    for (const coach of FOCUS_COACHES)
      for (const tier of ENHANCE_TIERS)
        for (const level of levels) {
          const card = { focus: 3, zone: 2, miss: FOCUS_RULES.sure[level]! };
          const run = focusFreshRun(level);
          const o = focusOdds(coach, tier, run, card);
          // 난수 10,000개를 모두 넣는다. 어긋난 난수만 모아 한 번에 본다.
          const bad: number[] = [];
          for (let roll = 0; roll < 10_000; roll++) {
            const out = focusApply(coach, run, card, focusKindOf(o, roll));
            const c = out.card;
            if (out.run.level <= level || c.focus !== 3 || c.zone !== 2 || c.miss !== 0)
              bad.push(roll);
          }
          expect(bad).toEqual([]);
          expect(focusKindOf(o, 9999)).toBe('up');
        }
  });

  it('하락은 시작 단계 - 1에서 끝나고, 안정형은 오른 뒤면 시작 단계를 지킨다', () => {
    expect(focusFallTo('steady', 4, 6)).toBe(4);
    expect(focusFallTo('steady', 4, 4)).toBe(3);
    expect(focusFallTo('burst', 4, 6)).toBe(3);
    expect(focusFallTo('comeback', 0, 1)).toBe(0);
  });

  it('10번째 시도와 +10은 훈련을 끝내고, 대성공은 +10을 넘지 않는다', () => {
    const card = { focus: 0, zone: 0, miss: 0 };
    expect(focusApply('steady', { start: 3, level: 3, stack: 0, tries: 9 }, card, 'keep').end).toBe(
      'tries',
    );
    const top = focusApply('burst', { start: 9, level: 9, stack: 0, tries: 1 }, card, 'great');
    expect([top.run.level, top.end]).toEqual([10, 'max']);
    expect(focusTopTo(4, { great: 100, up: 0, keep: 0, down: 0 })).toBe(6);
    expect(focusTopTo(8, { great: 0, up: 500, keep: 0, down: 0 })).toBe(9);
  });

  it('다음 시도에 코치비 · 할인 전 값 · 바뀌기 전 확률을 싣고 +10이면 없다', () => {
    const card = { focus: 0, zone: 2, miss: 0 };
    const n = focusNext('steady', 'normal', focusFreshRun(3), card, {
      costScale: 1,
      rookie: { until: '', scale: 0.6 },
    })!;
    expect(n).toMatchObject({ cost: 480_000, fee: 60_000, listCost: 800_000, zone: true });
    expect(n.base).toEqual({ great: 100, up: 3700, keep: 5800, down: 400 });
    expect(n.odds).toEqual({ great: 200, up: 5600, keep: 4200, down: 0 });
    expect(focusNext('steady', 'normal', focusFreshRun(10), card, rules)).toBeNull();
  });
});

describe('게이지 옮기기', () => {
  it('설계 표와 같다', () => {
    const row = (level: number) =>
      [1, 2, 3, 4, 5, 6, 7, 8].map((g) => focusMissFromGauge(level, g, 8));
    expect(row(7)).toEqual([2, 4, 6, 8, 10, 12, 14, 15]);
    expect(row(2)).toEqual(row(7));
    expect(row(8)).toEqual([3, 5, 8, 10, 13, 15, 18, 20]);
    expect(row(9)).toEqual([4, 7, 10, 13, 16, 19, 22, 25]);
  });

  it('가득 찬 게이지는 어느 단계 · 최대치에서도 확정이고, 덜 찬 게이지는 확정이 아니다', () => {
    for (const level of levels)
      for (const max of [1, 8, 10, 80, 100, 1000]) {
        expect(focusSure(level, focusMissFromGauge(level, max, max))).toBe(true);
        expect(focusGaugeFromMiss(level, FOCUS_RULES.sure[level]!, max)).toBe(max);
      }
    for (const level of levels)
      expect(focusSure(level, focusMissFromGauge(level, 7, 8))).toBe(false);
  });

  it('되돌리면 확정이 지켜지고, 게이지를 옮겼다가 되돌려도 줄지 않는다', () => {
    for (const level of levels) {
      for (let miss = 1; miss <= 25; miss++) {
        const g = focusGaugeFromMiss(level, miss, 8);
        if (focusSure(level, miss)) expect(g).toBe(8);
        else expect(g).toBeGreaterThan(0);
      }
      for (let g = 0; g <= 8; g++)
        expect(
          focusGaugeFromMiss(level, focusMissFromGauge(level, g, 8), 8),
        ).toBeGreaterThanOrEqual(g);
    }
  });

  it('게이지 최대치가 꺼져 있어도 가득 찬 카드는 확정이다', () => {
    expect(focusSure(6, focusMissFromGauge(6, 8, 0))).toBe(true);
  });
});
