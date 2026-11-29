import { describe, expect, it } from 'vitest';
import { generateCandidates, candidatePotentialGrades } from './candidates.js';
import { scoutOdds } from './premiumScout.js';
import { applyBalance } from './balance.js';
import { newGame } from './engine.js';
import { rnd, createRng, getActiveRng, setActiveRng } from './rng.js';
import { ATTR_KEYS, focusMod, focusOfType, typeForFocus, TYPES } from './data.js';
import { applyTraining, focusOf } from './engine.js';

describe('generateCandidates', () => {
  it('세 후보는 능력치 총합이 모두 같다(분포만 다르다)', () => {
    const cands = generateCandidates('FW', ['sho', 'pac']);
    expect(cands).toHaveLength(3);
    const totals = cands.map((c) => c.total);
    expect(totals[0]).toBe(totals[1]);
    expect(totals[1]).toBe(totals[2]);
  });

  it('각 능력치는 20~70 범위를 유지한다', () => {
    const cands = generateCandidates('GK', ['phy', 'def']);
    for (const c of cands)
      for (const k of ATTR_KEYS) {
        expect(c.attrs[k]).toBeGreaterThanOrEqual(20);
        expect(c.attrs[k]).toBeLessThanOrEqual(70);
      }
  });

  it('메인 게임 RNG(시드) 상태를 전혀 소비하지 않는다', () => {
    setActiveRng(createRng(11));
    const before = getActiveRng().getState();
    generateCandidates('DF', ['def', 'phy']);
    const after = getActiveRng().getState();
    expect(after).toEqual(before);
  });

  it('newGame()에 presetAttrs 없이 호출하면 기존 RNG 소비 동작이 그대로다(패리티 보존)', () => {
    setActiveRng(createRng(5));
    const a = newGame(
      { name: 'a', number: 1, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
      5,
    );
    setActiveRng(createRng(5));
    const b = newGame(
      { name: 'a', number: 1, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
      5,
    );
    expect(a.attrs).toEqual(b.attrs);
    expect(a.rng).toEqual(b.rng);
  });

  it('presetAttrs를 넘기면 능력치 분포가 preset을 따라간다(세부 능력치 파생 후 syncFace로 재계산되므로 완전히 동일하진 않지만, 몰아준 지표가 확실히 앞선다)', () => {
    setActiveRng(createRng(5));
    const shoHeavy = newGame(
      { name: 'a', number: 1, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
      5,
      { pac: 25, sho: 70, pas: 25, dri: 25, def: 25, phy: 25 },
    );
    setActiveRng(createRng(5));
    const defHeavy = newGame(
      { name: 'a', number: 1, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
      5,
      { pac: 25, sho: 25, pas: 25, dri: 25, def: 70, phy: 25 },
    );
    expect(shoHeavy.attrs.sho).toBeGreaterThan(defHeavy.attrs.sho);
    expect(defHeavy.attrs.def).toBeGreaterThan(shoHeavy.attrs.def);
  });

  it('주력 능력치는 모든 후보에서 기준선 아래로 내려가지 않는다(T-10-008)', () => {
    for (let n = 0; n < 20; n++) {
      const [base, ...rest] = generateCandidates('MF', ['dri', 'sho']);
      for (const c of rest) {
        expect(c.attrs.dri).toBeGreaterThanOrEqual(base!.attrs.dri);
        expect(c.attrs.sho).toBeGreaterThanOrEqual(base!.attrs.sho);
      }
    }
  });
});

describe('주력 능력치 (T-10-008)', () => {
  it('focusMod는 주력 두 개를 올리고 비주력 두 개를 내린다(순합 +5)', () => {
    const mod = focusMod('FW', ['sho', 'pac']);
    expect(mod.sho).toBeGreaterThan(0);
    expect(mod.pac).toBeGreaterThan(0);
    expect(Object.values(mod).filter((v) => v! < 0)).toHaveLength(2);
    expect(Object.values(mod).reduce((a, b) => a! + b!, 0)).toBe(5);
    expect(mod.def).toBeLessThan(0); // 공격수에서 OVR 가중치가 가장 낮은 능력치
  });

  it('유형 ↔ 주력 변환이 서로 맞물린다', () => {
    for (const pos of ['FW', 'MF', 'DF', 'GK'] as const)
      for (const t of TYPES[pos])
        expect(typeForFocus(pos, focusOfType(pos, t.id), t.only?.[0])).toBe(t.id);
  });

  it('newGame에 focus를 넘기면 저장되고 type은 가장 가까운 유형으로 파생된다', () => {
    setActiveRng(createRng(3));
    const s = newGame(
      { name: 'a', number: 1, pos: 'DF', foot: '오른발', focus: ['pac', 'pas'], trait: 'late' },
      3,
    );
    expect(s.focus).toEqual(['pac', 'pas']);
    expect(s.type).toBe('fullback');
  });

  it('옛 저장본(focus 없음)은 유형에서 주력을 구한다', () => {
    setActiveRng(createRng(3));
    const s = newGame(
      { name: 'a', number: 1, pos: 'FW', foot: '오른발', type: 'target', trait: 'late' },
      3,
    );
    delete s.focus;
    expect(focusOf(s)).toEqual(['phy', 'sho']);
  });

  it('주력 훈련이 같은 조건의 비주력 훈련보다 더 많이 오른다', () => {
    const gain = (k: 'sho' | 'pas') => {
      setActiveRng(createRng(9));
      const s = newGame(
        { name: 'a', number: 1, pos: 'FW', foot: '오른발', focus: ['sho', 'pac'], trait: 'late' },
        9,
        { pac: 50, sho: 50, pas: 50, dri: 50, def: 30, phy: 45 },
      );
      s.cond = 100;
      setActiveRng(createRng(21));
      const before = s.attrs[k];
      s.training = k;
      applyTraining(s);
      return s.attrs[k] - before;
    };
    expect(gain('sho')).toBeGreaterThan(gain('pas'));
  });
});

// T-10-112 스카우트 시드 고정 — 다시 뽑아 고르는 리세 방지
describe('generateCandidates 시드 고정', () => {
  const attrsOf = (c: ReturnType<typeof generateCandidates>) => c.map((x) => x.attrs);
  it('같은 시드·조건이면 몇 번을 뽑아도 같은 후보다(주력 순서와 무관)', () => {
    const a = generateCandidates('FW', ['sho', 'dri'], null, 1234);
    expect(attrsOf(generateCandidates('FW', ['sho', 'dri'], null, 1234))).toEqual(attrsOf(a));
    expect(attrsOf(generateCandidates('FW', ['dri', 'sho'], null, 1234))).toEqual(attrsOf(a));
  });
  it('시드나 조건이 바뀌면 다른 후보가 나온다', () => {
    const a = attrsOf(generateCandidates('FW', ['sho', 'dri'], null, 1234));
    expect(attrsOf(generateCandidates('FW', ['sho', 'dri'], null, 1235))).not.toEqual(a);
    expect(attrsOf(generateCandidates('FW', ['sho', 'pac'], null, 1234))).not.toEqual(a);
  });
});

describe('candidate potential', () => {
  it('locks three independent draws across form edits and keeps the game RNG unchanged', () => {
    setActiveRng(createRng(123));
    const a = generateCandidates('FW', ['sho', 'pac'], 'ST', 999);
    const b = generateCandidates('MF', ['pas', 'def'], 'CM', 999);
    expect(a.map((x) => x.potential)).toEqual(b.map((x) => x.potential));
    expect(a.map((x) => x.potential.value)).not.toEqual([
      a[0]!.potential.value,
      a[0]!.potential.value,
      a[0]!.potential.value,
    ]);
    for (const c of a) {
      expect(c.potential.value).toBeGreaterThanOrEqual(c.potential.min);
      expect(c.potential.value).toBeLessThanOrEqual(c.potential.max);
    }
    const expected = createRng(123).next();
    expect(rnd()).toBe(expected);
  });
  it('uses the selected potential at kickoff and preserves normal newGame RNG consumption', () => {
    const c = generateCandidates('FW', ['sho', 'pac'], 'ST', 50)[1]!;
    const o = {
      name: 'test',
      number: 7,
      pos: 'FW' as const,
      foot: '오른발' as const,
      type: 'poacher',
      trait: 'late',
      retireAt: 45,
    };
    setActiveRng(createRng(5));
    const normal = newGame(o, 5, c.attrs);
    setActiveRng(createRng(5));
    const selected = newGame(o, 5, c.attrs, c.potential);
    expect(selected.pot + selected.bloom).toBe(c.potential.value);
    expect(selected.pot).toBe(c.potential.scouted);
    expect(selected.rng).toEqual(normal.rng);
  });
});

describe('candidate grade range display', () => {
  it.each([
    [55, 59, 'D', 'D'],
    [60, 69, 'D', 'D'],
    [70, 79, 'C', 'B'],
    [80, 89, 'B', 'A'],
    [90, 96, 'S', 'S'],
  ] as const)('maps %i–%i to grade bounds %s–%s', (min, max, lo, hi) => {
    expect(candidatePotentialGrades({ min, max })).toEqual({ min: lo, max: hi });
  });
});

describe('T-11-196 프리미엄 스카우트', () => {
  const N = 20000;
  const sRate = (premium: boolean, dpos: 'ST' | null) => {
    let s = 0,
      sure = 0,
      sureOk = 0;
    for (let seed = 1; seed <= N; seed++)
      for (const c of generateCandidates('FW', ['sho', 'pac'], dpos, seed * 7919, 3, premium)) {
        if (c.potential.value >= 90) s++;
        if (c.guaranteed) {
          sure++;
          if (c.potential.value >= 84) sureOk++;
        }
      }
    return { s: s / (N * 3), sure, sureOk };
  };

  it('확률표: 일반 S 확률은 정규분포 꼬리, 프리미엄은 정확히 2배이고 각 표의 합은 1', () => {
    for (const dpos of ['ST', null] as const) {
      const o = scoutOdds(dpos);
      for (const t of [o.normal, o.sure, o.rest])
        expect(Object.values(t).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
      expect(o.sure.S).toBe(2 * o.normal.S);
      expect(o.rest.S).toBe(2 * o.normal.S);
      expect(o.rest.A / o.rest.B).toBeCloseTo(o.normal.A / o.normal.B, 12);
    }
    // 평균 75, 표준편차 6: P(x ≥ 89.5) = 1 − Φ(2.41667) ≈ 0.00783
    expect(scoutOdds('ST').normal.S).toBeCloseTo(0.00783, 5);
  });

  it('T-11-450 프리미엄 S 배수(premiumSMult)를 올리면 확률표와 뽑힌 결과가 함께 오른다', () => {
    applyBalance({ premiumSMult: 3 });
    try {
      const o = scoutOdds('ST');
      expect(o.sure.S).toBeCloseTo(3 * o.normal.S, 12);
      expect(o.rest.S).toBeCloseTo(3 * o.normal.S, 12);
      for (const t of [o.normal, o.sure, o.rest])
        expect(Object.values(t).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
      const p = o.normal.S;
      const tol = (q: number) => 4 * Math.sqrt((q * (1 - q)) / (N * 3));
      expect(Math.abs(sRate(true, 'ST').s - 3 * p)).toBeLessThan(tol(3 * p));
    } finally {
      applyBalance();
    }
  });

  it('보장 후보는 세 명 중 한 명이고 늘 A 이상이다', () => {
    const r = sRate(true, 'ST');
    expect(r.sure).toBe(N);
    expect(r.sureOk).toBe(N);
    expect(generateCandidates('FW', ['sho', 'pac'], 'ST', 1).some((c) => c.guaranteed)).toBe(false);
  });

  it('뽑힌 결과의 S 비율이 확률표와 맞는다(일반 대비 2배)', () => {
    for (const dpos of ['ST', null] as const) {
      const p = scoutOdds(dpos).normal.S;
      const normal = sRate(false, dpos).s,
        premium = sRate(true, dpos).s;
      const tol = (q: number) => 4 * Math.sqrt((q * (1 - q)) / (N * 3));
      expect(Math.abs(normal - p)).toBeLessThan(tol(p));
      expect(Math.abs(premium - 2 * p)).toBeLessThan(tol(2 * p));
    }
  });

  it('T-11-244 천장: sure면 보장 후보가 S, elite면 잠재력 최고치(96)이고 나머지 두 명은 프리미엄과 같다', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const base = generateCandidates('FW', ['sho', 'pac'], 'ST', seed, 3, true);
      for (const mode of ['sure', 'elite'] as const) {
        const got = generateCandidates('FW', ['sho', 'pac'], 'ST', seed, 3, mode);
        const i = got.findIndex((c) => c.guaranteed);
        expect(i).toBe(base.findIndex((c) => c.guaranteed));
        expect(got[i]!.pity).toBe(mode);
        expect(got[i]!.potential.value).toBeGreaterThanOrEqual(mode === 'elite' ? 96 : 90);
        got.forEach((c, j) => j !== i && expect(c).toEqual(base[j]));
      }
    }
  });

  it('T-11-853 하한 92를 주면 S 확정 후보는 92 이상, 나머지 두 명과 특급 · 하한 없는 S 확정은 그대로다', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 400; seed++) {
      const plain = generateCandidates('DF', ['def', 'phy'], 'CB', seed, 3, 'sure');
      const floored = generateCandidates('DF', ['def', 'phy'], 'CB', seed, 3, 'sure', 92);
      const i = floored.findIndex((c) => c.guaranteed);
      expect(i).toBe(plain.findIndex((c) => c.guaranteed));
      expect(floored[i]!.pity).toBe('sure');
      expect(floored[i]!.potential.value).toBeGreaterThanOrEqual(92);
      expect(floored[i]!.potential.value).toBeGreaterThanOrEqual(plain[i]!.potential.value);
      seen.add(floored[i]!.potential.value);
      floored.forEach((c, j) => j !== i && expect(c).toEqual(plain[j]));
      expect(generateCandidates('DF', ['def', 'phy'], 'CB', seed, 3, 'elite', 92)).toEqual(
        generateCandidates('DF', ['def', 'phy'], 'CB', seed, 3, 'elite'),
      );
    }
    // 92 · 93 · 94 · 95 · 96이 모두 나온다(위쪽 꼬리만 뽑되 한 값에 몰리지 않는다).
    expect([...seen].sort()).toEqual([92, 93, 94, 95, 96]);
  });

  it('프리미엄이 아니면 후보가 그대로다(일반 경로 불변)', () => {
    const a = generateCandidates('MF', ['pas', 'dri'], 'CM', 42);
    const b = generateCandidates('MF', ['pas', 'dri'], 'CM', 42, 3, false);
    expect(a).toEqual(b);
  });
});

describe('T-11-844 공격수 윙어 유형', () => {
  it('LW · RW 공격수는 드리블 주력이면 윙어가 되고, 스트라이커는 그대로다', () => {
    for (const dpos of ['LW', 'RW'] as const) {
      expect(typeForFocus('FW', ['pac', 'dri'], dpos)).toBe('winger');
      expect(typeForFocus('FW', ['dri', 'pas'], dpos)).toBe('winger');
      expect(typeForFocus('FW', ['pac', 'phy'], dpos)).toBe('winger');
      expect(typeForFocus('FW', ['pac', 'pas'], dpos)).toBe('speed');
      expect(typeForFocus('FW', ['pac', 'def'], dpos)).toBe('speed');
      expect(typeForFocus('FW', ['sho', 'dri'], dpos)).toBe('poacher');
    }
    for (const dpos of ['ST', 'CF', 'SS', undefined] as const) {
      expect(typeForFocus('FW', ['pac', 'dri'], dpos)).toBe('speed');
      expect(typeForFocus('FW', ['dri', 'pas'], dpos)).toBe('speed');
    }
  });
  it('미드필더 윙어는 세부 포지션과 상관없이 그대로다', () => {
    expect(typeForFocus('MF', ['pac', 'dri'])).toBe('winger');
    expect(typeForFocus('MF', ['pac', 'dri'], 'CM')).toBe('winger');
  });
});
