import { describe, expect, it, vi } from 'vitest';
import type { Env } from './env.ts';
import { adsErrorCode, adsRange, googleAdsReport } from './googleAds.ts';
import worker from './index.ts';

vi.mock('./google.ts', () => ({ serviceAccountToken: async (_: unknown, s: string) => s }));
vi.mock('cloudflare:workers', () => ({ DurableObject: class {}, WorkerEntrypoint: class {} }));

const env = {
  GA4_SA_KEY: 'k',
  GA4_SA_EMAIL: 'e',
  GA4_KEY_ID: 'i',
  GA4_PROPERTY_ID: '1',
  GOOGLE_ADS_CUSTOMER_ID: '1234567890',
  AGENTS_READ_TOKEN: 'read',
} as unknown as Env;
const customer = { currencyCode: 'KRW', timeZone: 'Asia/Seoul' };
const ads = (name: string, won: number, installs?: number, c = customer) => ({
  campaign: { name },
  customer: c,
  metrics: {
    costMicros: String(won * 1e6),
    impressions: won ? '100' : '0',
    clicks: won ? '10' : '0',
    ...(installs === undefined ? {} : { biddableAppInstallConversions: installs }),
  },
});
const ga4 = (rows: [string, number, number, number][], meta = customer) =>
  Response.json({
    rows: rows.map(([n, ...m]) => ({
      dimensionValues: [{ value: n }],
      metricValues: m.map((v) => ({ value: String(v) })),
    })),
    metadata: meta,
  });
const denied = (code: string) =>
  Response.json(
    [
      {
        error: {
          status: 'PERMISSION_DENIED',
          message: 'secret detail',
          details: [{ errors: [{ errorCode: { authorizationError: code } }] }],
        },
      },
    ],
    { status: 403 },
  );
const both = (a: () => Response, g: () => Response) =>
  vi.fn(async (url: string, _init?: RequestInit) => (url.includes('googleads') ? a() : g()));
const run = (f: ReturnType<typeof both>) =>
  googleAdsReport(env, '2026-12-21', '2026-12-27', f as unknown as typeof fetch);
const fallback = () =>
  ga4([
    ['KR', 1500.5, 10, 2],
    ['(not set)', 0, 0, 0],
  ]);

describe('Google Ads 읽기 (T-11-1000)', () => {
  it('API 값을 원으로 바꾸고 집행 없는 캠페인은 빼며 같은 이름은 합친다', async () => {
    const f = both(
      () =>
        Response.json([
          { results: [ads('JP', 1000, 3), ads('KR', 5000, 20)] },
          { results: [ads('KR', 500, 1), ads('OLD', 0)] },
        ]),
      fallback,
    );
    const r = await run(f);
    expect(r.source).toBe('ads');
    expect(r.campaigns).toEqual([
      { name: 'KR', cost: 5500, impressions: 200, clicks: 20, installs: 21 },
      { name: 'JP', cost: 1000, impressions: 100, clicks: 10, installs: 3 },
    ]);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toContain('/customers/1234567890/googleAds:searchStream');
    expect(String(init?.body)).toContain("BETWEEN '2026-12-21' AND '2026-12-27'");
  });

  it('집행이 전혀 없던 기간은 진짜 0으로 돌려준다', async () => {
    const r = await run(both(() => Response.json([{ results: [ads('KR', 0, 0)] }]), fallback));
    expect(r).toMatchObject({ source: 'ads', campaigns: [] });
  });

  it('API가 막히면 GA4로 지출만 채우고 설치는 null, 까닭은 코드만 남긴다', async () => {
    const r = await run(both(() => denied('USER_PERMISSION_DENIED'), fallback));
    expect(r).toMatchObject({ source: 'ga4', adsError: 'USER_PERMISSION_DENIED' });
    expect(r.campaigns).toEqual([
      { name: 'KR', cost: 1500.5, impressions: 10, clicks: 2, installs: null },
    ]);
    expect(JSON.stringify(r)).not.toContain('secret');
  });

  it('빈 응답 · 다른 통화 · 네트워크 오류도 GA4로 넘긴다', async () => {
    const usd = { currencyCode: 'USD', timeZone: 'Asia/Seoul' };
    expect((await run(both(() => Response.json([]), fallback))).adsError).toBe('NO_CAMPAIGNS');
    expect(
      (await run(both(() => Response.json([{ results: [ads('KR', 1, 1, usd)] }]), fallback)))
        .adsError,
    ).toBe('UNEXPECTED_ACCOUNT_SETTINGS');
    const boom = () => {
      throw new Error('network');
    };
    expect((await run(both(boom, fallback))).adsError).toBe('REQUEST_FAILED');
  });

  it('GA4에서 캠페인 이름이 없는 비용도 합계에 남긴다', async () => {
    const r = await run(
      both(
        () => denied('X_Y'),
        () =>
          ga4([
            ['KR', 15000, 10, 2],
            ['(not set)', 5000, 0, 0],
          ]),
      ),
    );
    expect(r.campaigns.map((c) => [c.name, c.cost])).toEqual([
      ['KR', 15000],
      ['캠페인 미확인', 5000],
    ]);
  });

  it('GA4도 비었거나 실패하면 0이 아니라 오류다', async () => {
    const no = () => denied('X_Y');
    await expect(run(both(no, () => ga4([])))).rejects.toThrow();
    await expect(run(both(no, () => new Response('', { status: 500 })))).rejects.toThrow();
    const usd = { currencyCode: 'USD', timeZone: 'Asia/Seoul' };
    await expect(run(both(no, () => ga4([['KR', 1, 1, 1]], usd)))).rejects.toThrow();
  });

  it('오류 코드와 기간을 좁힌다', () => {
    expect(adsErrorCode({ error: { details: [{ reason: 'SERVICE_DISABLED' }] } }, 403)).toBe(
      'SERVICE_DISABLED',
    );
    expect(adsErrorCode(null, 500)).toBe('HTTP_500');
    expect(adsRange('2026-12-21', '2026-12-27')).toBe(true);
    expect(adsRange('2026-12-27', '2026-12-21')).toBe(false);
    expect(adsRange('2026-10-01', '2026-12-27')).toBe(false);
    expect(adsRange("2026-12-21' OR", '2026-12-27')).toBe(false);
  });

  it('내부 경로는 토큰과 기간을 확인한다', async () => {
    const call = (q: string, auth = 'Bearer read') =>
      worker.fetch(
        new Request(`https://x/internal/run?job=google-ads${q}`, {
          method: 'POST',
          headers: { authorization: auth },
        }),
        env,
        {} as ExecutionContext,
      );
    expect((await call('&since=2026-12-27&until=2026-12-27', 'Bearer nope')).status).toBe(404);
    expect((await call('&since=2026-12-27')).status).toBe(400);
  });
});
