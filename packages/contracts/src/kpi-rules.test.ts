import { describe, expect, it } from 'vitest';
import { KPI_EXTERNAL_METRICS, KPI_REGION_COUNTRIES, kpiRegion } from './kpi-rules.js';

describe('국가 묶음 (T-11-976)', () => {
  it('두 글자 · 세 글자 코드를 묶음으로 옮긴다', () => {
    expect(kpiRegion('KR')).toBe('kr');
    expect(kpiRegion('kor')).toBe('kr');
    expect(kpiRegion('HKG')).toBe('twhk');
    expect(kpiRegion('tw')).toBe('twhk');
    expect(kpiRegion('JPN')).toBe('jp');
    expect(kpiRegion('US')).toBe('en_adv');
    expect(kpiRegion('SGP')).toBe('sea');
    expect(kpiRegion('IN')).toBe('other');
    expect(kpiRegion('ZAF')).toBe('other');
  });

  it('비었거나 코드가 아니면 unknown', () => {
    expect(kpiRegion(null)).toBe('unknown');
    expect(kpiRegion('')).toBe('unknown');
    expect(kpiRegion('(not set)')).toBe('unknown');
  });

  it('한 나라는 한 묶음에만 든다', () => {
    const all = Object.values(KPI_REGION_COUNTRIES).flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it('묶음 · 언어 지표는 GA4 원천만 넣는다', () => {
    for (const m of ['dau_region', 'd7_retained_region', 'reward_earned_lang'])
      expect(KPI_EXTERNAL_METRICS.ga4).toContain(m);
  });
});
