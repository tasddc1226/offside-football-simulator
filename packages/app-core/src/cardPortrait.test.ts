import { describe, expect, it } from 'vitest';
import { cardNameUnits, cardRim } from './cardPortrait.js';

describe('cardPortrait', () => {
  it('rims only the dark tiers', () => {
    expect(['icon', 'legend'].every((t) => cardRim(t))).toBe(true);
    expect(['elite', 'gold', 'silver', 'bronze', 'youth'].some((t) => cardRim(t))).toBe(false);
  });
  it('estimates Hangul wider than Latin letters and spaces', () => {
    expect(cardNameUnits('로빈 반 페르시')).toBeCloseTo(6.3, 1);
    expect(cardNameUnits('Luka')).toBeLessThan(cardNameUnits('한지호'));
    expect(cardNameUnits('')).toBe(1);
  });
});
