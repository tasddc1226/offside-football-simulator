import { describe, expect, it } from 'vitest';
import type { Env } from './env.ts';
import { metaRows } from './kpi.ts';
import { metaCountryRows, metaFunnelRows } from './kpiSources.ts';
import { marketingTools } from './marketing.ts';
import { isExcludedCampaign, metaInsights } from './metaAds.ts';

const env = { META_ADS_ACCESS_TOKEN: 't', META_AD_ACCOUNT_ID: '9' } as unknown as Env;
const lpv = (n: number) => [
  { action_type: 'landing_page_view', value: String(n) },
  { action_type: 'mobile_app_install', value: String(n) },
];
/** 오프사이드 둘(하나는 이름 없음), 비슷하지만 남겨야 하는 이름 둘, 뺄 캠페인 둘. */
const KEPT = ['KR traffic', undefined, 'Monolabs', 'X MONOLABS'];
const OTHER = ['MONOLABS', 'MONOLABS_launch'];

/** 캠페인마다 한 행씩, 두 행마다 다음 쪽으로 넘긴다. */
function graph(campaigns: (string | undefined)[]) {
  const asked: URL[] = [];
  const fetcher = (async (url: string) => {
    const u = new URL(url);
    asked.push(u);
    if (u.pathname.endsWith('/ads'))
      return Response.json({
        data: (JSON.parse(u.searchParams.get('filtering')!)[0].value as string[]).map((id) => ({
          id,
          creative: {
            url_tags: 'utm_source=meta&utm_content=same',
            object_story_spec: { link_data: { link: 'https://offside-lab.com/' } },
          },
        })),
      });
    // 계정 수준은 캠페인 이름 없이 전부 더한 한 행이다.
    const account = u.searchParams.get('level') === 'account';
    if (!account) expect(u.searchParams.get('fields')).toContain('campaign_name');
    const all = campaigns.map((campaign_name, i) => ({
      campaign_name,
      campaign_id: String(i + 1),
      adset_id: String(i + 1),
      adset_name: 'same',
      ad_id: String(i + 1),
      ad_name: 'ad',
      country: 'KR',
      publisher_platform: 'instagram',
      spend: '100',
      impressions: '10',
      reach: '5',
      clicks: '2',
      actions: lpv(1),
    }));
    const n = campaigns.length;
    if (account)
      return Response.json({
        data: n
          ? [
              {
                country: 'KR',
                publisher_platform: 'instagram',
                spend: `${100 * n}`,
                clicks: `${2 * n}`,
                actions: lpv(n),
              },
            ]
          : [],
      });
    const from = Number(u.searchParams.get('after') ?? 0);
    const more = from + 2 < all.length;
    return Response.json({
      data: all.slice(from, from + 2),
      ...(more
        ? { paging: { next: 'https://evil.test/', cursors: { after: `${from + 2}` } } }
        : {}),
    });
  }) as unknown as typeof fetch;
  return { fetcher, asked };
}

describe('MONOLABS 캠페인 빼기 (T-11-999)', () => {
  it('앞부분이 대소문자까지 같은 이름만 뺀다', () => {
    for (const name of OTHER) expect(isExcludedCampaign(name)).toBe(true);
    for (const name of [...KEPT, '', null, 3]) expect(isExcludedCampaign(name)).toBe(false);
  });

  it.each([
    ['metaRows', metaRows],
    ['metaCountryRows', metaCountryRows],
    ['metaFunnelRows', metaFunnelRows],
  ])('%s: 섞여 있어도 오프사이드만 있을 때와 같다', async (_name, rows) => {
    const only = await rows(env, '2026-12-27', graph(KEPT).fetcher);
    const mixed = graph([OTHER[0], ...KEPT, OTHER[1]]);
    expect(await rows(env, '2026-12-27', mixed.fetcher)).toEqual(only);
    expect(only.length).toBeGreaterThan(0);
    for (const u of mixed.asked) expect(u.origin).toBe('https://graph.facebook.com');
  });

  it('나라 · 플랫폼 값은 캠페인을 더한 값이다', async () => {
    const mixed = [...KEPT, ...OTHER];
    expect(await metaCountryRows(env, '2026-12-27', graph(mixed).fetcher)).toEqual([
      { metric: 'ad_spend_country_krw', dim: 'kr', value: 400 },
      { metric: 'ad_clicks_country', dim: 'kr', value: 8 },
      { metric: 'ad_installs_country', dim: 'kr', value: 4 },
    ]);
    const funnel = await metaFunnelRows(env, '2026-12-27', graph(mixed).fetcher);
    expect(funnel).toContainEqual({ metric: 'ad_spend_platform_krw', dim: 'meta:ig', value: 400 });
    expect(funnel).toContainEqual({ metric: 'ad_lpv_platform', dim: 'meta:ig', value: 4 });
  });

  it('뺄 캠페인만 있던 날은 나라 행이 없고, 계정 합계에서 뺄 때 보관된 것까지 읽는다', async () => {
    const x = graph(OTHER);
    expect(await metaCountryRows(env, '2026-12-27', x.fetcher)).toEqual([]);
    const sub = x.asked.find((u) => u.searchParams.get('level') === 'campaign')!;
    expect(sub.searchParams.get('filtering')).toContain('ARCHIVED');
  });

  it('meta_ads 도구도 뺀다', async () => {
    const run = (campaigns: (string | undefined)[]) =>
      marketingTools(env, 'report', graph(campaigns).fetcher)[0]!.run({ level: 'adset' });
    const only = await run(KEPT);
    expect(await run([...OTHER, ...KEPT])).toBe(only);
    expect(String(only).split('\n')).toHaveLength(1 + KEPT.length);
    expect(await run(OTHER)).toBe('기간 안 광고 성과 없음');
  });

  it('다음 쪽 표시가 이상하면 일부만 돌려주지 않고 실패한다', async () => {
    const stuck = (async () =>
      Response.json({ data: [], paging: { next: 'x' } })) as unknown as typeof fetch;
    await expect(
      metaInsights(new URL('https://graph.facebook.com/x'), 't', stuck, 'Meta'),
    ).rejects.toThrow('끝까지');
  });
});
