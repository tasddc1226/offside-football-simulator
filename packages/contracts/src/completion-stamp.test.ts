import { describe, expect, it } from 'vitest';
import { resolveBalance } from './balance-spec.js';
import {
  stampBucket,
  stampEligible,
  stampGroup,
  stampRules,
  stampShown,
} from './completion-stamp.js';

const ids = Array.from(
  { length: 20_000 },
  (_, i) =>
    `prf_${i.toString(16).padStart(8, '0')}-0000-4000-8000-${(i * 7919).toString(16).padStart(12, '0')}`,
);

describe('완주 도장 나누기', () => {
  it('기본값은 꺼짐이고, 켜기 전에는 아무에게도 열리지 않는다', () => {
    const rules = stampRules(resolveBalance());
    expect(rules.need).toBe(0);
    expect(ids.some((id) => stampShown(rules, id))).toBe(false);
    expect(stampShown({ ...rules, share: 1 }, ids[0]!)).toBe(false);
  });

  it('절반이면 고르게 둘로 나뉘고, 모두에게 열면 전부 열린다', () => {
    const half = { need: 5, weekCap: 1, share: 0.5 };
    const on = ids.filter((id) => stampShown(half, id));
    expect(on.length / ids.length).toBeGreaterThan(0.48);
    expect(on.length / ids.length).toBeLessThan(0.52);
    expect(on.every((id) => stampGroup(id) === 'treatment')).toBe(true);
    expect(ids.every((id) => stampShown({ ...half, share: 1 }, id))).toBe(true);
    expect(stampBucket(ids[0]!)).toBe(stampBucket(ids[0]!));
  });

  it('35세 · 시즌 3부터 · 숨기지 않은 커리어만 완주다', () => {
    const seasonAges = Array.from({ length: 14 }, (_, i) => 21 + i);
    const c = { retireAge: 35, serviceSeason: 3, hidden: false, seasonAges };
    expect(stampEligible(c)).toBe(true);
    expect(stampEligible({ ...c, serviceSeason: 4 })).toBe(true);
    expect(stampEligible({ ...c, retireAge: 34 })).toBe(false);
    expect(stampEligible({ ...c, serviceSeason: 2 })).toBe(false);
    expect(stampEligible({ ...c, serviceSeason: null })).toBe(false);
    expect(stampEligible({ ...c, hidden: true })).toBe(false);
    // 저장된 시즌은 서로 다른 나이로 14개부터다.
    expect(stampEligible({ ...c, seasonAges: seasonAges.slice(1) })).toBe(false);
    expect(stampEligible({ ...c, seasonAges: [...seasonAges.slice(1), 34] })).toBe(false);
  });
});
