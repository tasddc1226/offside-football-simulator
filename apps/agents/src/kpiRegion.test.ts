import { describe, expect, it, vi } from 'vitest';
import { KPI_REGION_COUNTRIES, kpiRegion } from '../../../packages/contracts/src/kpi-rules.ts';
import type { Env } from './env.ts';
import { REGION_BACKFILL_MAX_DAYS, runRegionBackfill } from './kpi.ts';
import {
  ga4RegionRetentionBatches,
  ga4RegionRows,
  langOf,
  REGION_COUNTRIES,
  regionOf,
} from './kpiRegion.ts';

vi.mock('./google.ts', () => ({ serviceAccountToken: async () => 't' }));

const env = { GA4_PROPERTY_ID: '1' } as unknown as Env;
const row = (dims: string[], ...metrics: number[]) => ({
  dimensionValues: dims.map((value) => ({ value })),
  metricValues: metrics.map((v) => ({ value: String(v) })),
});

describe('국가 묶음 · 언어 지표 (T-11-976)', () => {
  it('묶음 표는 contracts와 같다', () => {
    expect(REGION_COUNTRIES).toEqual(KPI_REGION_COUNTRIES);
    for (const c of ['KR', 'tw', 'HK', 'JP', 'US', 'SG', 'IN', '(not set)', ''])
      expect(regionOf(c)).toBe(kpiRegion(c));
    expect(langOf('ko-kr')).toBe('ko');
    expect(langOf('zh-TW')).toBe('zh');
    expect(langOf('pt-br')).toBe('other');
    expect(langOf('(not set)')).toBe('other');
  });

  it('활성 · 신규 · 광고 보상을 묶음:플랫폼과 언어로 모으고 크롤러 웹 방문은 뺀다', async () => {
    let requests: { dimensions: { name: string }[] }[] = [];
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      requests = JSON.parse(String(init?.body)).requests;
      return Response.json({
        reports: [
          {
            rows: [
              row(['KR', 'iOS'], 200, 30),
              row(['TW', 'Android'], 40, 10),
              row(['HK', 'Android'], 20, 5),
              row(['IN', 'Android'], 100, 60),
              row(['IE', 'web'], 9, 9),
              row(['IE', 'iOS'], 2, 0),
              row(['(not set)', 'web'], 1, 1),
              row(['KR', 'tv'], 5, 5),
            ],
          },
          {
            rows: [
              row(['ko-kr', 'KR', 'iOS'], 190, 28),
              row(['ko', 'KR', 'web'], 10, 2),
              row(['zh-tw', 'TW', 'Android'], 40, 10),
              row(['en-us', 'IE', 'web'], 9, 9),
              row(['en-us', 'IE', 'iOS'], 2, 0),
            ],
          },
          { rows: [row(['TW', 'Android'], 70), row(['HK', 'Android'], 30)] },
          { rows: [row(['zh-tw', 'TW', 'Android'], 100)] },
        ],
      });
    });
    const rows = await ga4RegionRows(env, '2026-12-16', fetcher as unknown as typeof fetch);
    expect(String(fetcher.mock.calls[0]![0])).toContain(':batchRunReports');
    expect(requests.map((r) => r.dimensions.map((d) => d.name).join(','))).toEqual([
      'countryId,platform',
      'languageCode,countryId,platform',
      'countryId,platform',
      'languageCode,countryId,platform',
    ]);
    const at = (metric: string, dim: string) =>
      rows.find((r) => r.metric === metric && r.dim === dim)?.value;
    expect(at('dau_region', 'kr:ios')).toBe(200);
    expect(at('dau_region', 'twhk:android')).toBe(60);
    expect(at('new_users_region', 'twhk:android')).toBe(15);
    expect(at('dau_region', 'other:android')).toBe(100);
    expect(at('dau_region', 'en_adv:web')).toBeUndefined();
    expect(at('dau_region', 'en_adv:ios')).toBe(2);
    // 신규가 0인 나눔은 넣지 않는다.
    expect(at('new_users_region', 'en_adv:ios')).toBeUndefined();
    expect(at('dau_region', 'unknown:web')).toBe(1);
    expect(at('dau_lang', 'ko')).toBe(200);
    // 언어 표도 크롤러 웹 방문을 뺀다.
    expect(at('dau_lang', 'en')).toBe(2);
    expect(at('new_users_lang', 'en')).toBeUndefined();
    expect(at('new_users_lang', 'zh')).toBe(10);
    expect(at('reward_earned_region', 'twhk:android')).toBe(100);
    expect(at('reward_earned_lang', 'zh')).toBe(100);
    expect(rows.every((r) => /^[a-z0-9_:.-]{1,64}$/.test(r.dim))).toBe(true);
  });

  it('재방문은 코호트 날짜에 분모 · 분자로 넣고, 다시 온 사람이 없으면 0을 넣는다', async () => {
    const fetcher = vi.fn(async () =>
      Response.json({
        reports: [
          {
            rows: [
              row(['d1', '0000', 'JP', 'Android'], 50),
              row(['d1', '0001', 'JP', 'Android'], 15),
              row(['d1', '0000', 'IN', 'Android'], 80),
              row(['d7', '0000', 'TW', 'Android'], 20),
              row(['d7', '0000', 'HK', 'Android'], 10),
              row(['d7', '0003', 'TW', 'Android'], 9),
              row(['d7', '0007', 'TW', 'Android'], 3),
            ],
          },
          {
            rows: [
              row(['d1', '0000', 'ja-jp', 'JP', 'Android'], 50),
              row(['d1', '0001', 'ja-jp', 'JP', 'Android'], 15),
              row(['d1', '0000', 'en-us', 'SE', 'web'], 7),
              row(['d7', '0000', 'zh-tw', 'TW', 'Android'], 30),
            ],
          },
        ],
      }),
    );
    const out = await ga4RegionRetentionBatches(
      env,
      '2026-12-17',
      fetcher as unknown as typeof fetch,
    );
    expect(out).toEqual([
      {
        day: '2026-12-16',
        rows: [
          { metric: 'retention_cohort_region', dim: 'jp:android', value: 50 },
          { metric: 'd1_retained_region', dim: 'jp:android', value: 15 },
          { metric: 'retention_cohort_region', dim: 'other:android', value: 80 },
          { metric: 'd1_retained_region', dim: 'other:android', value: 0 },
          { metric: 'retention_cohort_lang', dim: 'ja', value: 50 },
          { metric: 'd1_retained_lang', dim: 'ja', value: 15 },
        ],
      },
      {
        day: '2026-12-10',
        rows: [
          { metric: 'retention_cohort_region', dim: 'twhk:android', value: 30 },
          { metric: 'd7_retained_region', dim: 'twhk:android', value: 3 },
          { metric: 'retention_cohort_lang', dim: 'zh', value: 30 },
          { metric: 'd7_retained_lang', dim: 'zh', value: 0 },
        ],
      },
    ]);
  });

  it('GA4가 보고서 수를 다르게 주면 넣지 않고 오류로 남긴다', async () => {
    const fetcher = vi.fn(async () => Response.json({ reports: [{ rows: [] }] }));
    await expect(
      ga4RegionRows(env, '2026-12-16', fetcher as unknown as typeof fetch),
    ).rejects.toThrow('GA4 region');
  });

  it('거꾸로 채우기는 그끄제부터 날마다 지표와 두 코호트를 넣는다', async () => {
    const posts: { day: string; source: string; rows: { metric: string }[] }[] = [];
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith('https://api.test')) {
        posts.push(JSON.parse(String(init?.body)));
        return Response.json({ ok: true });
      }
      const n = JSON.parse(String(init?.body)).requests.length;
      return Response.json({
        reports:
          n === 4
            ? [{ rows: [row(['KR', 'iOS'], 5, 1)] }, {}, {}, {}]
            : [{ rows: [row(['d1', '0000', 'KR', 'iOS'], 4)] }, {}],
      });
    });
    const full = {
      API_BASE: 'https://api.test',
      KPI_INGEST_TOKEN: 'k',
      GA4_SA_KEY: 'k',
      GA4_SA_EMAIL: 'e',
      GA4_KEY_ID: 'i',
      GA4_PROPERTY_ID: '1',
    } as unknown as Env;
    // 2026-12-18 09:00 KST
    const out = await runRegionBackfill(
      full,
      Date.parse('2026-12-18T00:00:00Z'),
      2,
      0,
      fetcher as unknown as typeof fetch,
    );
    expect(
      posts.map((p) => `${p.source} ${p.day} ${p.rows.map((r) => r.metric).join(',')}`),
    ).toEqual([
      'ga4 2026-12-15 dau_region,new_users_region',
      'ga4 2026-12-14 retention_cohort_region,d1_retained_region',
      'ga4 2026-12-14 dau_region,new_users_region',
      'ga4 2026-12-13 retention_cohort_region,d1_retained_region',
    ]);
    expect(out.every((x) => !x.error)).toBe(true);
    expect(await runRegionBackfill(full, 0, 0, 0, fetcher as unknown as typeof fetch)).toEqual([]);
    // 한 번에 15일까지만, skip으로 더 앞선 구간을 잇는다(서브요청 한도).
    posts.length = 0;
    const next = await runRegionBackfill(
      full,
      Date.parse('2026-12-18T00:00:00Z'),
      99,
      15,
      fetcher as unknown as typeof fetch,
    );
    expect(REGION_BACKFILL_MAX_DAYS).toBe(15);
    expect(
      new Set(posts.filter((p) => p.rows[0]!.metric === 'dau_region').map((p) => p.day)).size,
    ).toBe(15);
    expect(next[0]!.day).toBe('2026-11-30');
  });
});
