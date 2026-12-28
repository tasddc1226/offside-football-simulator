// T-11-1000 Google Ads 성과 읽기(읽기 전용). 광고 보고(tooling/scripts/google-ads-report.mjs)가 `/internal/run?job=google-ads`로 부른다.
// 1순위는 Google Ads API다. 2026-09-09부터 개발자 토큰 없이 서비스 계정이 속한 GCP 프로젝트의 접근 등급으로 읽는다.
// API를 못 읽으면 GA4에 연결된 Google Ads 값으로 지출 · 노출 · 클릭만 채우고 설치는 null로 둔다(GA4 first_open은 분석에
// 동의한 사람만 세어 콘솔 설치와 다르다). 둘 다 못 읽으면 던진다. 못 읽은 값을 0으로 돌려주지 않는다.
import type { Env } from './env.ts';
import { ga4Ready } from './ga4.ts';
import { serviceAccountToken } from './google.ts';

/** v26은 2027-11 종료 예정(https://developers.google.com/google-ads/api/docs/sunset-dates). */
const ADS_API = 'https://googleads.googleapis.com/v26';
const ADS_SCOPE = 'https://www.googleapis.com/auth/adwords';
const GA4_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 31;
const CURRENCY = 'KRW';
const TIME_ZONE = 'Asia/Seoul';

type Fetch = typeof fetch;
export type AdsCampaign = {
  name: string;
  cost: number;
  impressions: number;
  clicks: number;
  /** 콘솔의 '설치' 열. 못 읽었으면 null. */
  installs: number | null;
};
export type AdsReport = {
  source: 'ads' | 'ga4';
  since: string;
  until: string;
  currency: string;
  campaigns: AdsCampaign[];
  /** GA4로 대신 읽은 까닭(Google Ads API 오류 코드). */
  adsError?: string;
};

export const adsRange = (since: string, until: string) => {
  const days = (Date.parse(until) - Date.parse(since)) / 86_400_000 + 1;
  return DAY.test(since) && DAY.test(until) && days >= 1 && days <= MAX_DAYS;
};

const num = (v: unknown) => {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n < 0) throw new Error('잘못된 광고 지표');
  return n;
};

const token = (env: Env, scope: string, label: string, fetcher: Fetch) =>
  serviceAccountToken(
    { email: env.GA4_SA_EMAIL!, key: env.GA4_SA_KEY!, keyId: env.GA4_KEY_ID },
    scope,
    fetcher,
    label,
  );

/** 집행이 없는 캠페인은 빼고, 이름이 같은 캠페인(지운 뒤 다시 만든 것)은 합친다. */
function tidy(rows: AdsCampaign[]) {
  const by = new Map<string, AdsCampaign>();
  for (const r of rows) {
    if (!r.cost && !r.impressions && !r.clicks && !r.installs) continue;
    const o = by.get(r.name);
    if (!o) by.set(r.name, { ...r });
    else {
      o.cost += r.cost;
      o.impressions += r.impressions;
      o.clicks += r.clicks;
      o.installs = o.installs === null || r.installs === null ? null : o.installs + r.installs;
    }
  }
  return [...by.values()].sort((a, b) => b.cost - a.cost);
}

type AdsError = {
  status?: string;
  details?: { reason?: string; errors?: { errorCode?: Record<string, string> }[] }[];
};
/** 오류 응답에서 코드만 꺼낸다(메시지 · 주소는 옮기지 않는다). */
export function adsErrorCode(body: unknown, status: number): string {
  const e = ((Array.isArray(body) ? body[0] : body) as { error?: AdsError } | null)?.error;
  const codes = (e?.details ?? []).flatMap((d) => [
    ...(d.errors ?? []).flatMap((x) => Object.values(x.errorCode ?? {})),
    d.reason,
  ]);
  const code = [...codes, e?.status].find((c) => typeof c === 'string' && /^[A-Z_]{3,60}$/.test(c));
  return code ?? `HTTP_${status}`;
}

class AdsApiError extends Error {}

type AdsRow = {
  campaign?: { name?: string };
  customer?: { currencyCode?: string; timeZone?: string };
  metrics?: {
    costMicros?: string;
    impressions?: string;
    clicks?: string;
    biddableAppInstallConversions?: number;
  };
};

async function fromAds(env: Env, since: string, until: string, fetcher: Fetch) {
  const id = env.GOOGLE_ADS_CUSTOMER_ID ?? '';
  if (!/^\d{10}$/.test(id)) throw new AdsApiError('NO_CUSTOMER_ID');
  const r = await fetcher(`${ADS_API}/customers/${id}/googleAds:searchStream`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await token(env, ADS_SCOPE, 'Google Ads', fetcher)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: `SELECT campaign.id, campaign.name, customer.currency_code, customer.time_zone,
        metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.biddable_app_install_conversions
        FROM campaign WHERE segments.date BETWEEN '${since}' AND '${until}'`,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await r.json().catch(() => null)) as { results?: AdsRow[] }[] | null;
  if (!r.ok || !Array.isArray(body)) throw new AdsApiError(adsErrorCode(body, r.status));
  const rows = body.flatMap((b) => b.results ?? []);
  // 날짜로 나누지 않은 조회는 집행이 없던 캠페인도 0으로 돌려준다. 한 줄도 없으면 0원이 아니라 잘못 읽은 것이다.
  if (!rows.length) throw new AdsApiError('NO_CAMPAIGNS');
  return tidy(
    rows.map((x) => {
      if (x.customer?.currencyCode !== CURRENCY || x.customer.timeZone !== TIME_ZONE)
        throw new AdsApiError('UNEXPECTED_ACCOUNT_SETTINGS');
      if (!x.campaign?.name || !x.metrics) throw new AdsApiError('MALFORMED_ROW');
      return {
        name: x.campaign.name,
        cost: num(x.metrics.costMicros) / 1e6,
        impressions: num(x.metrics.impressions),
        clicks: num(x.metrics.clicks),
        installs: num(x.metrics.biddableAppInstallConversions),
      };
    }),
  );
}

async function fromGa4(env: Env, since: string, until: string, fetcher: Fetch) {
  const r = await fetcher(
    `https://analyticsdata.googleapis.com/v1beta/properties/${env.GA4_PROPERTY_ID}:runReport`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await token(env, GA4_SCOPE, 'GA4', fetcher)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        dateRanges: [{ startDate: since, endDate: until }],
        dimensions: [{ name: 'sessionGoogleAdsCampaignName' }],
        metrics: [
          { name: 'advertiserAdCost' },
          { name: 'advertiserAdImpressions' },
          { name: 'advertiserAdClicks' },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
    },
  );
  const data = (await r.json().catch(() => ({}))) as {
    rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[];
    metadata?: { currencyCode?: string; timeZone?: string };
    error?: { status?: string };
  };
  if (!r.ok || data.error) throw new Error(`GA4 ${r.status} ${data.error?.status ?? ''}`.trim());
  if (data.metadata?.currencyCode !== CURRENCY || data.metadata.timeZone !== TIME_ZONE)
    throw new Error('GA4 통화 · 시간대가 다릅니다');
  const campaigns = tidy(
    (data.rows ?? []).map((x) => ({
      // 캠페인 이름이 안 붙은 비용도 합계에서 빠지지 않게 남긴다(값이 없는 줄은 tidy가 뺀다).
      name:
        x.dimensionValues[0]!.value === '(not set)' ? '캠페인 미확인' : x.dimensionValues[0]!.value,
      cost: num(x.metricValues[0]?.value),
      impressions: num(x.metricValues[1]?.value),
      clicks: num(x.metricValues[2]?.value),
      installs: null,
    })),
  );
  // 집행이 없던 것과 GA4에 아직 안 들어온 것을 가릴 수 없어 0원으로 보지 않는다.
  if (!campaigns.length) throw new Error('GA4에 Google Ads 값이 없습니다');
  return campaigns;
}

/** since~until(계정 시간대 KST, 양끝 포함) 캠페인별 합계. */
export async function googleAdsReport(
  env: Env,
  since: string,
  until: string,
  fetcher: Fetch = fetch,
): Promise<AdsReport> {
  if (!adsRange(since, until)) throw new Error('기간은 YYYY-MM-DD, 최대 31일');
  if (!ga4Ready(env)) throw new Error('서비스 계정이 없습니다');
  const base = { since, until, currency: CURRENCY };
  let adsError: string;
  try {
    return { source: 'ads', ...base, campaigns: await fromAds(env, since, until, fetcher) };
  } catch (e) {
    adsError = e instanceof AdsApiError ? e.message : 'REQUEST_FAILED';
    console.error('google ads api failed', adsError);
  }
  return {
    source: 'ga4',
    ...base,
    campaigns: await fromGa4(env, since, until, fetcher),
    adsError,
  };
}
