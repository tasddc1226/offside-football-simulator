import { describe, expect, it } from 'vitest';
import {
  newGame,
  applyInvest,
  investCard,
  investCost,
  investHelp,
  investTarget,
  investDef,
  INVESTS,
} from './engine.js';
import { createRng, getActiveRng, rnd, setActiveRng } from './rng.js';
import { ovr, syncFace } from './attributes.js';
import type { GameState } from './types.js';

// T-11-012: 자기 투자 — 비용·효과·자금 부족·기존 저장 호환.
const fw = (): GameState => {
  setActiveRng(createRng(7));
  const s = newGame(
    { name: '테스트', number: 9, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'normal' },
    3,
  );
  s.cond = 50;
  s.morale = 50;
  s.money = 1_000_000;
  return s;
};
const inv = (id: string) => INVESTS.find((d) => d.id === id)!;

describe('자기 투자 (T-11-012)', () => {
  it('비용은 연봉 비례, 계약이 없으면 최소 금액', () => {
    const s = fw();
    expect(s.contract).toBeNull();
    expect(investCost(s, inv('weak'))).toBe(300);
    expect(investCost(s, inv('medical'))).toBe(200);
    expect(investCost(s, inv('mental'))).toBe(150);
    expect(investCost(s, inv('none'))).toBe(0);
    s.contract = { years: 2, salary: 50_000 };
    expect(investCost(s, inv('weak'))).toBe(5_000);
    expect(investCost(s, inv('medical'))).toBe(3_000);
  });

  it('고르지 않은 커리어(옛 저장)는 아무것도 바꾸지 않고 RNG도 쓰지 않는다', () => {
    const s = fw();
    expect(investDef(s).id).toBe('none');
    const before = JSON.stringify(s);
    applyInvest(s);
    expect(JSON.stringify(s)).toBe(before);
    const next = rnd();
    fw();
    expect(rnd()).toBe(next);
  });

  it('약점 보강은 가장 낮은 핵심 능력치를 올리고 자금을 쓴다', () => {
    const s = fw();
    const k = investTarget(s, 'weak');
    const a = s.attrs[k];
    s.invest = 'weak';
    applyInvest(s);
    expect(s.attrs[k]).toBeGreaterThan(a);
    expect(s.money).toBe(1_000_000 - 300);
    expect(s.cond).toBe(47);
    expect(investCard(s, inv('weak')).effect[0]).toContain('▲');
  });

  it('강점 특화는 가장 높은 핵심 능력치를 겨눈다', () => {
    const s = fw();
    const w = investTarget(s, 'weak');
    const b = investTarget(s, 'best');
    expect(s.attrs[b]).toBeGreaterThanOrEqual(s.attrs[w]);
  });

  it('메디컬은 컨디션을 올리고 결장을 줄인다, 멘탈은 사기를 올린다', () => {
    const s = fw();
    s.injury = 5;
    s.invest = 'medical';
    applyInvest(s);
    expect(s.cond).toBe(65);
    expect(s.injury).toBe(2);
    s.invest = 'mental';
    applyInvest(s);
    expect(s.morale).toBe(60);
  });

  it('자금이 모자라면 건너뛰고 투자 안 함으로 돌린다', () => {
    const s = fw();
    s.money = 100;
    s.invest = 'weak';
    const attrs = { ...s.attrs };
    applyInvest(s);
    expect(s.money).toBe(100);
    expect(s.attrs).toEqual(attrs);
    expect(s.invest).toBe('none');
    expect(s.log[0]!.text).toContain('자금이 부족');
    expect(investCard(s, inv('medical'))).toMatchObject({ affordable: false, tag: '자금 부족' });
    expect(investCard(s, inv('none')).affordable).toBe(true);
  });
});

describe('거의 오르지 않는 특훈 (T-11-1018 · T-11-1022)', () => {
  const weak = inv('weak');
  /** 나이 · 잠재력까지 남은 여유만 바꾼 같은 선수. */
  const at = (age: number, gap: number) => {
    const s = fw();
    s.age = age;
    s.bloom = 0;
    s.pot = ovr(s) + gap;
    return s;
  };
  /** 실제로 특훈했을 때 능력치가 그대로인 비율. */
  const zeroRate = (s: GameState) => {
    const k = investTarget(s, 'weak');
    setActiveRng(createRng(11));
    let zero = 0;
    for (let i = 0; i < 300; i++) {
      const x = structuredClone(s);
      x.invest = 'weak';
      applyInvest(x);
      if (x.attrs[k] === s.attrs[k]) zero++;
    }
    return zero / 300;
  };

  it('잘 오르는 선수에게는 알리지 않는다', () => {
    const s = at(20, 15);
    expect(investCard(s, weak).note).toBe('');
    expect(investCard(s, weak).effect[0]).toContain('▲');
    expect(investHelp(s, weak)).toContain('40% 정도 올라요');
    expect(investHelp(s, weak)).not.toMatch(/0\.1|가능성이 커요/);
    expect(zeroRate(s)).toBe(0);
  });

  it('31세 · 잠재력에 닿은 선수는 오르지 않을 가능성이 크다고 알리고 ▲를 뺀다', () => {
    const s = at(31, 0);
    expect(investCard(s, weak).note).toBe('거의 안 올라요');
    expect(investCard(s, weak).effect).toEqual(['컨디션 −3']);
    expect(investHelp(s, weak)).toContain('오르지 않을 가능성이 커요');
    expect(investHelp(s, weak)).not.toContain('40% 정도 올라요');
    expect(zeroRate(s)).toBeGreaterThan(0.9);
    // 전성기 연장은 성장에 영향이 없다.
    s.prime = { lv: 3, fails: 0, log: [] };
    expect(investHelp(s, weak)).toContain('오르지 않을 가능성이 커요');
  });

  it('조금 오르는 선수는 0일 때가 있는지에 따라 문장이 갈린다', () => {
    const seen = new Set<string>();
    for (let age = 26; age <= 33; age++)
      for (let gap = 0; gap <= 12; gap++) {
        const s = at(age, gap);
        const help = investHelp(s, weak);
        if (!investCard(s, weak).note) continue;
        const z = zeroRate(s);
        if (help.includes('0.1 안팎만 올라요')) {
          seen.add('tiny');
          expect(z).toBe(0);
        } else if (help.includes('0.1도 안 오를 때가')) {
          seen.add('maybe');
          expect(z).toBeGreaterThan(0);
        } else {
          seen.add('stuck');
          expect(z).toBeGreaterThan(0.9);
        }
      }
    expect([...seen].sort()).toEqual(['maybe', 'stuck', 'tiny']);
  });

  it('세부 능력치가 모두 99면 최고치 도달을 알린다', () => {
    const s = at(20, 15);
    for (const k of Object.keys(s.sub)) s.sub[k] = 99;
    syncFace(s);
    expect(investCard(s, weak).note).toContain('최고치 도달');
    expect(investCard(s, weak).effect).toEqual(['컨디션 −3']);
    expect(zeroRate(s)).toBe(1);
  });

  it('안내를 그리는 것만으로 상태와 게임 난수를 바꾸지 않는다', () => {
    const s = at(31, 0);
    const rng = getActiveRng().getState();
    const before = JSON.stringify(s);
    investCard(s, weak);
    investHelp(s, weak);
    expect(JSON.stringify(s)).toBe(before);
    expect(getActiveRng().getState()).toEqual(rng);
  });
});
