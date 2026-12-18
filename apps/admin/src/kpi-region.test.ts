import type { KpiReport } from '@offside/contracts';
import { describe, expect, it } from 'vitest';
import { viewOf } from './kpi-page.ts';
import { langTable, overseasShare, regionTable } from './kpi-region.ts';

const days = ['2026-12-15', '2026-12-16'];
const view = (rows: KpiReport['rows']) => viewOf({ generatedAt: '', days, rows, sources: [] });
const r = (day: string, metric: string, dim: string, value: number) => ({
  day,
  metric,
  dim,
  value,
});

describe('국가 묶음 · 언어 표 (T-11-976)', () => {
  it('수집 전이면 비어 있다', () => {
    const v = view([r(days[1]!, 'dau', 'web', 10)]);
    expect(regionTable(v)).toEqual([]);
    expect(langTable(v)).toEqual([]);
    expect(overseasShare(v)).toBeNull();
  });

  it('GA4 묶음 지표가 없어도 스토어 국가별 결제가 있으면 그 열로 표를 보인다', () => {
    const v = view([
      r(days[1]!, 'iap_krw_region', 'jp', 5500),
      r(days[1]!, 'iap_count_region', 'jp', 1),
    ]);
    const t = regionTable(v);
    expect(t.map((x) => [x.key, x.dau, x.share, x.iapKrw, x.iapCount])).toEqual([
      ['jp', 0, null, 5500, 1],
    ]);
    expect(overseasShare(v)).toBeNull();
    expect(langTable(v)).toEqual([]);
  });

  it('묶음마다 플랫폼을 더하고, 재방문은 가중 평균 · 앱만 따로 낸다', () => {
    const v = view([
      r(days[0]!, 'dau_region', 'kr:ios', 200),
      r(days[0]!, 'dau_region', 'kr:web', 100),
      r(days[1]!, 'dau_region', 'kr:ios', 300),
      r(days[0]!, 'dau_region', 'twhk:android', 60),
      r(days[1]!, 'dau_region', 'twhk:android', 140),
      r(days[1]!, 'dau_region', 'unknown:web', 2),
      r(days[1]!, 'new_users_region', 'twhk:android', 30),
      r(days[1]!, 'reward_earned_region', 'twhk:android', 90),
      r(days[0]!, 'retention_cohort_region', 'kr:ios', 100),
      r(days[0]!, 'd1_retained_region', 'kr:ios', 40),
      r(days[0]!, 'retention_cohort_region', 'kr:web', 100),
      r(days[0]!, 'd1_retained_region', 'kr:web', 10),
      // D7 분자가 아직 없는 코호트는 D7에 세지 않는다.
      r(days[1]!, 'retention_cohort_region', 'kr:ios', 50),
      r(days[1]!, 'd7_retained_region', 'kr:ios', 5),
      r(days[1]!, 'iap_krw_region', 'kr', 5500),
      r(days[1]!, 'iap_count_region', 'kr', 2),
      r(days[1]!, 'iap_krw_region', 'unknown', 1100),
      r(days[1]!, 'iap_count_region', 'unknown', 1),
    ]);
    const t = regionTable(v);
    expect(t.map((x) => x.key)).toEqual(['kr', 'twhk', 'unknown']);
    const kr = t[0]!;
    expect(kr.dau).toBe(300);
    expect(kr.share).toBeCloseTo(600 / 802);
    expect(kr.d1).toBe(0.25);
    expect(kr.appD1).toBe(0.4);
    expect(kr.d7).toBe(0.1);
    expect(kr.iapKrw).toBe(5500);
    expect(kr.iapCount).toBe(2);
    const tw = t[1]!;
    expect(tw.dau).toBe(100);
    expect(tw.newUsers).toBe(30);
    expect(tw.earned).toBe(90);
    expect(tw.d1).toBeNull();
    expect(tw.iapCount).toBeNull();
    expect(t[2]!.iapKrw).toBe(1100);
    expect(overseasShare(v)).toBe(0.25);
  });

  it('언어 표는 나눔 그대로 읽는다', () => {
    const v = view([
      r(days[1]!, 'dau_lang', 'ko', 60),
      r(days[1]!, 'dau_lang', 'ja', 40),
      r(days[1]!, 'retention_cohort_lang', 'ja', 20),
      r(days[1]!, 'd1_retained_lang', 'ja', 5),
    ]);
    const t = langTable(v);
    expect(t.map((x) => [x.label, x.dau, x.share])).toEqual([
      ['한국어', 60, 0.6],
      ['일본어', 40, 0.4],
    ]);
    expect(t[1]!.d1).toBe(0.25);
    expect(t[1]!.iapKrw).toBeNull();
  });
});
