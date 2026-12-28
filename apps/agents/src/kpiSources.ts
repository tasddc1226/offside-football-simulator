import { themes } from './themes.ts';
// T-11-577 운영 지표 추가 수집: GA4 재방문(코호트) · Meta 국가별 · 스토어(리뷰 · 평점 · 설치) · AdMob 수익.
// 원천마다 필요한 비밀값이 없으면 건너뛴다(kpi.ts runKpiIngest가 고른다). 결과는 (KST 날짜, 행)의 묶음이고,
// 서버는 그 날 · 원천의 보낸 지표만 바꾼다(같은 날 다른 지표는 그대로).
import type { Env } from './env.ts';
import { serviceAccountToken } from './google.ts';
import { isExcludedCampaign, metaInsights } from './metaAds.ts';
import { ascReady, ascToken, playAccount, playReady, storeApi, type StoreApi } from './reviews.ts';

export type Row = { metric: string; dim: string; value: number };
/** error: 묶음 일부가 실패했을 때(넣은 행은 그대로 넣는다). */
export type Batch = { day: string; rows: Row[]; error?: string };
type Fetch = typeof fetch;

const DAY_MS = 86_400_000;
const KST_MS = 9 * 3_600_000;
const META_GRAPH = 'https://graph.facebook.com/v21.0';

/** 'YYYY-MM-DD'에서 n일 전. */
export const dayBefore = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY_MS).toISOString().slice(0, 10);
/** 시각(ms)의 KST 날짜. */
const kstDay = (ms: number) => new Date(ms + KST_MS).toISOString().slice(0, 10);

async function ga4Token(env: Env, fetcher: Fetch) {
  return serviceAccountToken(
    { email: env.GA4_SA_EMAIL!, key: env.GA4_SA_KEY!, keyId: env.GA4_KEY_ID },
    'https://www.googleapis.com/auth/analytics.readonly',
    fetcher,
    'GA4',
  );
}

/**
 * 재방문: day에 끝난 정보로 셀 수 있는 두 코호트. D1 = 전날(day-1) 첫 방문자 중 day에 다시 온 비율, D7 = day-7 첫 방문자 중
 * day에 다시 온 비율. 값은 코호트 날짜(가입한 날)에 넣는다. GA4 코호트는 firstSessionDate 기준이라 운영 DB 가입과 조금 다르다.
 */
export async function ga4RetentionBatches(
  env: Env,
  day: string,
  fetcher: Fetch = fetch,
): Promise<Batch[]> {
  const c1 = dayBefore(day, 1);
  const c7 = dayBefore(day, 7);
  const token = await ga4Token(env, fetcher);
  const r = await fetcher(
    `https://analyticsdata.googleapis.com/v1beta/properties/${env.GA4_PROPERTY_ID}:runReport`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dimensions: [{ name: 'cohort' }, { name: 'cohortNthDay' }],
        metrics: [{ name: 'cohortActiveUsers' }],
        cohortSpec: {
          cohorts: [
            {
              name: 'd1',
              dimension: 'firstSessionDate',
              dateRange: { startDate: c1, endDate: c1 },
            },
            {
              name: 'd7',
              dimension: 'firstSessionDate',
              dateRange: { startDate: c7, endDate: c7 },
            },
          ],
          cohortsRange: { granularity: 'DAILY', startOffset: 0, endOffset: 7 },
        },
      }),
    },
  );
  const data = (await r.json().catch(() => ({}))) as {
    rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[];
    error?: { message?: string };
  };
  if (!r.ok || data.error)
    throw new Error(`GA4 cohort ${r.status} ${data.error?.message ?? ''}`.trim());
  const users = (cohort: string, nth: number) =>
    Number(
      data.rows?.find(
        (x) =>
          x.dimensionValues[0]?.value === cohort && Number(x.dimensionValues[1]?.value) === nth,
      )?.metricValues[0]?.value ?? 0,
    );
  const out: Batch[] = [];
  const base1 = users('d1', 0);
  if (base1 > 0) {
    const back = users('d1', 1);
    out.push({
      day: c1,
      rows: [
        { metric: 'retention_cohort', dim: 'all', value: base1 },
        { metric: 'd1_retained', dim: 'all', value: back },
        { metric: 'd1_retention', dim: 'all', value: back / base1 },
      ],
    });
  }
  const base7 = users('d7', 0);
  if (base7 > 0) {
    const back = users('d7', 7);
    out.push({
      day: c7,
      rows: [
        { metric: 'd7_retained', dim: 'all', value: back },
        { metric: 'd7_retention', dim: 'all', value: back / base7 },
      ],
    });
  }
  return out;
}

/**
 * Meta 국가별 지출 · 설치 · 클릭(계정 전체를 국가로 나눔). 나눔 = 국가 코드 소문자(kr · jp · tw · hk …).
 */
export async function metaCountryRows(
  env: Env,
  day: string,
  fetcher: Fetch = fetch,
): Promise<Row[]> {
  const u = new URL(`${META_GRAPH}/act_${env.META_AD_ACCOUNT_ID}/insights`);
  u.searchParams.set('level', 'account');
  u.searchParams.set('breakdowns', 'country');
  u.searchParams.set('fields', 'spend,clicks,actions');
  u.searchParams.set('time_range', JSON.stringify({ since: day, until: day }));
  u.searchParams.set('limit', '200');
  return accountMinusExcluded<{
    country?: string;
    spend?: string;
    clicks?: string;
    actions?: MetaAction[];
  }>(u, env.META_ADS_ACCESS_TOKEN, fetcher, 'Meta country', (data) => {
    const rows: Row[] = [];
    for (const a of data) {
      const dim = (a.country ?? '').toLowerCase().replace(/[^a-z]/g, '') || 'unknown';
      const installs = (a.actions ?? [])
        .filter((x) => x.action_type === 'mobile_app_install')
        .reduce((n, x) => n + Number(x.value), 0);
      addRow(rows, 'ad_spend_country_krw', dim, Number(a.spend) || 0);
      addRow(rows, 'ad_clicks_country', dim, Number(a.clicks) || 0);
      addRow(rows, 'ad_installs_country', dim, installs);
    }
    return rows;
  });
}

const CAMPAIGN_STATUSES = ['ACTIVE', 'PAUSED', 'DELETED', 'ARCHIVED', 'IN_PROCESS', 'WITH_ISSUES'];

/**
 * 계정 합계에서 뺄 캠페인의 값을 뺀다. 캠페인 목록을 더하지 않는 것은 insights의 level=campaign 목록이 보관 · 삭제된
 * 캠페인을 빠뜨리고 계정 합계에는 들어 있기 때문이다. 그래서 뺄 캠페인이 없으면 계정 합계 그대로다.
 * 뺀 뒤 값이 모두 0인 나눔은 뺄 캠페인만 있던 곳이라 행을 남기지 않는다. 삭제한 뺄 캠페인은 목록에 안 나와 못 뺀다.
 */
async function accountMinusExcluded<T>(
  url: URL,
  token: string | undefined,
  fetcher: Fetch,
  label: string,
  toRows: (data: T[]) => Row[],
): Promise<Row[]> {
  const rows = toRows(await metaInsights<T>(url, token, fetcher, label));
  if (!rows.length) return rows;
  const u = new URL(url);
  u.searchParams.delete('after');
  u.searchParams.set('level', 'campaign');
  u.searchParams.set('fields', `campaign_name,${url.searchParams.get('fields')}`);
  u.searchParams.set(
    'filtering',
    JSON.stringify([
      { field: 'campaign.effective_status', operator: 'IN', value: CAMPAIGN_STATUSES },
    ]),
  );
  const excluded = toRows(
    await metaInsights<T>(u, token, fetcher, label, (name) => isExcludedCampaign(name)),
  );
  const touched = new Set<string>();
  for (const x of excluded) {
    const hit = rows.find((r) => r.metric === x.metric && r.dim === x.dim);
    if (!hit) continue;
    // 소수 통화의 뺄셈 찌꺼기를 없앤다.
    hit.value = Math.max(0, Math.round((hit.value - x.value) * 1e6) / 1e6);
    touched.add(x.dim);
  }
  return rows.filter(
    (r) => !touched.has(r.dim) || rows.some((o) => o.dim === r.dim && o.value > 0),
  );
}

/** 같은 지표 · 나눔은 더한다. */
function addRow(rows: Row[], metric: string, dim: string, value: number) {
  const hit = rows.find((x) => x.metric === metric && x.dim === dim);
  if (hit) hit.value += value;
  else rows.push({ metric, dim, value });
}

/** 지표 나눔 이름(서버 규칙 [a-z0-9_:.-]{1,64}). 한글만 있는 이름은 fallback(id)을 쓴다. */
export function dimName(name: string, fallback: string) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9_:.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return slug || fallback.replace(/[^a-z0-9_:.-]/gi, '').slice(0, 64) || 'unknown';
}

type MetaAction = { action_type: string; value: string };
const lpvOf = (actions?: MetaAction[]) =>
  (actions ?? [])
    .filter((x) => x.action_type === 'landing_page_view')
    .reduce((n, x) => n + Number(x.value), 0);

/** 광고 링크의 utm 출처 · 캠페인 · 소재를 서버 유입 나눔(campaignDim, 'meta:global_test:jp_reels')과 같은 모양으로. utm이 없으면 null. */
export function utmDim(url: string, tags = ''): string | null {
  let q: URLSearchParams;
  try {
    q = new URL(url).searchParams;
  } catch {
    q = new URLSearchParams();
  }
  for (const [k, v] of new URLSearchParams(tags.replace(/^\?/, ''))) if (!q.has(k)) q.set(k, v);
  const parts = ['utm_source', 'utm_campaign', 'utm_content'].map((k) => q.get(k) ?? '');
  if (!parts.some(Boolean)) return null;
  return (
    parts
      .map((x) => x || '-')
      .join(':')
      .toLowerCase()
      .replace(/[^a-z0-9_:.-]/g, '_')
      .slice(0, 64) || null
  );
}

type MetaCreative = {
  url_tags?: string;
  asset_feed_spec?: { link_urls?: { website_url?: string }[] };
  object_story_spec?: {
    link_data?: { link?: string };
    video_data?: { call_to_action?: { value?: { link?: string } } };
  };
};
/** ads 목록은 기본으로 보관 · 삭제된 광고를 빼므로 지난날 지출이 있던 광고를 찾으려면 상태를 모두 건다. */
const AD_STATUSES = [
  'ACTIVE',
  'PAUSED',
  'DELETED',
  'PENDING_REVIEW',
  'DISAPPROVED',
  'PREAPPROVED',
  'PENDING_BILLING_INFO',
  'CAMPAIGN_PAUSED',
  'ARCHIVED',
  'ADSET_PAUSED',
  'IN_PROCESS',
  'WITH_ISSUES',
];
const creativeUrl = (c?: MetaCreative) =>
  c?.asset_feed_spec?.link_urls?.[0]?.website_url ??
  c?.object_story_spec?.link_data?.link ??
  c?.object_story_spec?.video_data?.call_to_action?.value?.link ??
  '';

/**
 * T-11-761 광고 유입 퍼널: 세트별 랜딩 페이지 조회(ad_lpv)와, 광고 링크의 utm 소재별 지출 · 노출 · 클릭 · 랜딩 조회.
 * 소재 나눔은 서버 유입 단계(acq_*)와 같은 이름이라 운영 대시보드가 지출과 커리어 시작을 소재마다 잇는다.
 * 같은 utm을 쓰는 광고는 합친다. utm이 없는 광고(앱 설치 광고 등)는 소재 지표에서 빠진다.
 */
export async function metaFunnelRows(
  env: Env,
  day: string,
  fetcher: Fetch = fetch,
): Promise<Row[]> {
  const auth = { headers: { Authorization: `Bearer ${env.META_ADS_ACCESS_TOKEN}` } };
  const u = new URL(`${META_GRAPH}/act_${env.META_AD_ACCOUNT_ID}/insights`);
  u.searchParams.set('level', 'ad');
  u.searchParams.set(
    'fields',
    'campaign_name,ad_id,adset_id,adset_name,spend,impressions,clicks,actions',
  );
  u.searchParams.set('time_range', JSON.stringify({ since: day, until: day }));
  u.searchParams.set('limit', '200');
  const found = await metaInsights<{
    ad_id: string;
    adset_id: string;
    adset_name?: string;
    spend?: string;
    impressions?: string;
    clicks?: string;
    actions?: MetaAction[];
  }>(u, env.META_ADS_ACCESS_TOKEN, fetcher, 'Meta funnel');
  const ads = found.filter((a) => /^\d+$/.test(a.ad_id ?? ''));
  if (!ads.length) return [];
  const creatives = new Map<string, MetaCreative | undefined>();
  for (let i = 0; i < ads.length; i += 50) {
    const ids = ads.slice(i, i + 50).map((a) => a.ad_id);
    // `?ids=` 묶음 조회는 Graph v26부터 막혔다. 광고 계정의 ads 목록을 id로 걸러 읽는다(보관 · 삭제된 광고도 포함).
    const c = new URL(`${META_GRAPH}/act_${env.META_AD_ACCOUNT_ID}/ads`);
    c.searchParams.set(
      'fields',
      'id,creative{url_tags,asset_feed_spec{link_urls},object_story_spec{link_data{link},video_data{call_to_action}}}',
    );
    c.searchParams.set(
      'filtering',
      JSON.stringify([
        { field: 'id', operator: 'IN', value: ids },
        { field: 'effective_status', operator: 'IN', value: AD_STATUSES },
      ]),
    );
    c.searchParams.set('limit', String(ids.length));
    const cr = await fetcher(c.toString(), auth);
    const got = (await cr.json().catch(() => ({}))) as {
      data?: { id: string; creative?: MetaCreative }[];
      error?: { message?: string };
    };
    if (!cr.ok || got.error)
      throw new Error(`Meta creatives ${cr.status} ${got.error?.message ?? ''}`.trim());
    for (const ad of got.data ?? []) creatives.set(ad.id, ad.creative);
  }
  const rows: Row[] = [];
  for (const a of ads) {
    const lpv = lpvOf(a.actions);
    addRow(rows, 'ad_lpv', dimName(a.adset_name ?? '', a.adset_id), lpv);
    const c = creatives.get(a.ad_id);
    const dim = utmDim(creativeUrl(c), c?.url_tags);
    if (!dim) continue;
    addRow(rows, 'ad_spend_content_krw', dim, Number(a.spend) || 0);
    addRow(rows, 'ad_impr_content', dim, Number(a.impressions) || 0);
    addRow(rows, 'ad_clicks_content', dim, Number(a.clicks) || 0);
    addRow(rows, 'ad_lpv_content', dim, lpv);
  }
  // T-11-769 게재 플랫폼별 지출 · 랜딩 조회. 나눔은 광고 링크 utm_term의 앞부분({{site_source_name}})과 같게 'meta:ig' 꼴로 맞춘다.
  const p = new URL(`${META_GRAPH}/act_${env.META_AD_ACCOUNT_ID}/insights`);
  p.searchParams.set('level', 'account');
  p.searchParams.set('fields', 'spend,actions');
  p.searchParams.set('breakdowns', 'publisher_platform');
  p.searchParams.set('time_range', JSON.stringify({ since: day, until: day }));
  p.searchParams.set('limit', '200');
  const platforms = await accountMinusExcluded<{
    publisher_platform?: string;
    spend?: string;
    actions?: MetaAction[];
  }>(p, env.META_ADS_ACCESS_TOKEN, fetcher, 'Meta platforms', (data) => {
    const out: Row[] = [];
    for (const r of data) {
      const short =
        PLATFORM_SOURCE[r.publisher_platform ?? ''] ?? dimName(r.publisher_platform ?? '', 'etc');
      addRow(out, 'ad_spend_platform_krw', `meta:${short}`, Number(r.spend) || 0);
      addRow(out, 'ad_lpv_platform', `meta:${short}`, lpvOf(r.actions));
    }
    return out;
  });
  rows.push(...platforms);
  return rows;
}
/** 인사이트의 publisher_platform → 광고 링크 동적 값 {{site_source_name}}. */
const PLATFORM_SOURCE: Record<string, string> = {
  facebook: 'fb',
  instagram: 'ig',
  audience_network: 'an',
  messenger: 'msg',
  threads: 'th',
  whatsapp: 'wa',
};

/** 그날(KST) 새 리뷰 수와 평균 별점(스토어별). 최근 100개(Play는 최근 7일)만 보므로 하루 100개를 넘으면 모자란다. */
export async function reviewRows(
  env: Env,
  day: string,
  api: StoreApi = storeApi(env),
): Promise<Row[]> {
  const rows: Row[] = [];
  const texts: string[] = [];
  for (const store of ['ios', 'android'] as const) {
    if (store === 'ios' ? !ascReady(env) : !playReady(env)) continue;
    const list = (await api.list(store, 100)).filter((r) => kstDay(r.at) === day);
    texts.push(...list.map((x) => [x.title, x.body].join(' ')));
    rows.push({ metric: 'store_reviews_new', dim: store, value: list.length });
    if (list.length)
      rows.push({
        metric: 'store_review_stars',
        dim: store,
        value: list.reduce((s, r) => s + r.rating, 0) / list.length,
      });
  }
  rows.push(...themes('review_theme', texts));
  return rows;
}

export const ascSalesReady = (env: Env) =>
  Boolean(
    env.ASC_SALES_KEY_ID && env.ASC_SALES_PRIVATE_KEY && env.ASC_ISSUER_ID && env.ASC_VENDOR_NUMBER,
  );

/** 첫 다운로드로 세는 제품 유형(앱 · 유니버설 · iPad · Mac). 업데이트(7) · 재다운로드(3)는 뺀다. */
const FIRST_DOWNLOAD_TYPES = new Set(['1', '1F', '1T', 'F1']);

/**
 * App Store 판매 보고서(일간 요약, gzip TSV)에서 그날 첫 다운로드 수. 보고서는 다음 날 오후(미국 시간)에 나와 어제치는 없을 수 있다
 * (404면 0이 아니라 건너뛴다). 보고서 날짜는 태평양 시간 기준이다.
 */
export async function ascInstallRows(
  env: Env,
  day: string,
  fetcher: Fetch = fetch,
): Promise<Row[] | null> {
  const q = new URLSearchParams({
    'filter[frequency]': 'DAILY',
    'filter[reportType]': 'SALES',
    'filter[reportSubType]': 'SUMMARY',
    'filter[vendorNumber]': env.ASC_VENDOR_NUMBER!,
    'filter[reportDate]': day,
    'filter[version]': '1_1',
  });
  const token = await ascToken(env, Date.now(), {
    keyId: env.ASC_SALES_KEY_ID!,
    pem: env.ASC_SALES_PRIVATE_KEY!,
  });
  const r = await fetcher(`https://api.appstoreconnect.apple.com/v1/salesReports?${q}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/a-gzip' },
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`App Store sales ${r.status}`);
  const text = await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).text();
  return [{ metric: 'store_installs', dim: 'ios', value: firstDownloads(text) }];
}

/** 판매 보고서 TSV에서 첫 다운로드 Units 합. */
export function firstDownloads(tsv: string) {
  const [head = '', ...lines] = tsv.trim().split('\n');
  const cols = head.split('\t');
  const type = cols.indexOf('Product Type Identifier');
  const units = cols.indexOf('Units');
  if (type < 0 || units < 0) throw new Error('App Store sales: 열을 찾지 못했어요');
  return lines
    .map((l) => l.split('\t'))
    .filter((c) => FIRST_DOWNLOAD_TYPES.has(c[type] ?? ''))
    .reduce((n, c) => n + (Number(c[units]) || 0), 0);
}

export const playInstallsReady = (env: Env) =>
  Boolean(env.PLAY_REPORTS_BUCKET && env.PLAY_PACKAGE && playAccount(env));

/**
 * Play 통계 보고서(월별 overview CSV, UTF-16)에서 그날 "Daily User Installs". 보고서는 하루 이틀 늦게 채워져 그날 줄이 없으면 건너뛴다.
 */
export async function playInstallRows(
  env: Env,
  day: string,
  fetcher: Fetch = fetch,
): Promise<Row[] | null> {
  const token = await serviceAccountToken(
    playAccount(env)!,
    'https://www.googleapis.com/auth/devstorage.read_only',
    fetcher,
    'Google Play 보고서',
  );
  const object = `stats/installs/installs_${env.PLAY_PACKAGE}_${day.slice(0, 7).replace('-', '')}_overview.csv`;
  const r = await fetcher(
    `https://storage.googleapis.com/storage/v1/b/${env.PLAY_REPORTS_BUCKET}/o/${encodeURIComponent(object)}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Google Play 보고서 ${r.status}`);
  const value = dailyInstalls(decodeCsv(await r.arrayBuffer()), day);
  return value === null ? null : [{ metric: 'store_installs', dim: 'android', value }];
}

/** Play 보고서는 UTF-16LE(BOM)로 온다. BOM이 없으면 UTF-8로 읽는다. */
export function decodeCsv(buf: ArrayBuffer) {
  const b = new Uint8Array(buf);
  return b[0] === 0xff && b[1] === 0xfe
    ? new TextDecoder('utf-16le').decode(b.subarray(2))
    : new TextDecoder().decode(b);
}

/** overview CSV에서 그날 Daily User Installs(없으면 null). */
export function dailyInstalls(csv: string, day: string) {
  const [head = '', ...lines] = csv.trim().split(/\r?\n/);
  const cols = head.split(',').map((c) => c.trim());
  const date = cols.indexOf('Date');
  const installs = cols.indexOf('Daily User Installs');
  if (date < 0 || installs < 0) throw new Error('Google Play 보고서: 열을 찾지 못했어요');
  const line = lines.map((l) => l.split(',')).find((c) => c[date]?.trim() === day);
  return line ? Number(line[installs]) || 0 : null;
}

export const admobReady = (env: Env) =>
  Boolean(
    env.ADMOB_CLIENT_ID &&
    env.ADMOB_CLIENT_SECRET &&
    env.ADMOB_REFRESH_TOKEN &&
    env.ADMOB_PUBLISHER_ID,
  );

/** 보고서 PLATFORM 값은 'iOS' · 'Android'(대소문자를 보지 않는다). */
const ADMOB_PLATFORM: Record<string, string> = { ios: 'ios', android: 'android' };

/** 광고 단위 이름 → 지표 나눔(소문자 · 영숫자 _ : . - 만, 64자). */
const admobDim = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9_:.-]/g, '_')
    .slice(0, 64);

/**
 * AdMob 미디에이션 보고서(모든 광고 소스 합, Meta 입찰 포함)를 플랫폼별로. 수익은 원화(추정 수익, 마이크로 단위).
 * 보고서 날짜는 AdMob 계정 시간대(한국으로 설정) 기준이다. T-11-739 광고 단위 · 형식으로도 나눠 받아
 * 단위별(`ad_revenue_unit_krw` · `ad_impressions_unit`, 나눔 = 단위 이름) · 형식별(`ad_revenue_format_krw`, 나눔 = 플랫폼:형식)도 남긴다.
 */
export async function admobRows(env: Env, day: string, fetcher: Fetch = fetch): Promise<Row[]> {
  const t = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.ADMOB_CLIENT_ID!,
      client_secret: env.ADMOB_CLIENT_SECRET!,
      refresh_token: env.ADMOB_REFRESH_TOKEN!,
      grant_type: 'refresh_token',
    }),
  });
  const tok = (await t.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!tok.access_token) throw new Error(`AdMob 토큰 ${t.status} ${tok.error ?? ''}`.trim());
  const [y, m, d] = day.split('-').map(Number);
  const date = { year: y, month: m, day: d };
  const r = await fetcher(
    `https://admob.googleapis.com/v1/accounts/${env.ADMOB_PUBLISHER_ID}/mediationReport:generate`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reportSpec: {
          dateRange: { startDate: date, endDate: date },
          dimensions: ['PLATFORM', 'AD_UNIT', 'FORMAT'],
          metrics: ['ESTIMATED_EARNINGS', 'IMPRESSIONS', 'AD_REQUESTS', 'MATCHED_REQUESTS'],
          localizationSettings: { currencyCode: 'KRW' },
        },
      }),
    },
  );
  const data = (await r.json().catch(() => null)) as
    | {
        row?: {
          dimensionValues?: Record<string, { value?: string; displayLabel?: string }>;
          metricValues?: Record<string, { microsValue?: string; integerValue?: string }>;
        };
        error?: { message?: string };
      }[]
    | { error?: { message?: string } }
    | null;
  if (!r.ok || !Array.isArray(data))
    throw new Error(
      `AdMob ${r.status} ${(data as { error?: { message?: string } } | null)?.error?.message ?? ''}`.trim(),
    );
  type Sum = { krw: number; imp: number; req: number; matched: number };
  const add = (m: Map<string, Sum>, k: string, x: Sum) => {
    const a = m.get(k) ?? { krw: 0, imp: 0, req: 0, matched: 0 };
    m.set(k, {
      krw: a.krw + x.krw,
      imp: a.imp + x.imp,
      req: a.req + x.req,
      matched: a.matched + x.matched,
    });
  };
  const platforms = new Map<string, Sum>();
  const units = new Map<string, Sum>();
  const formats = new Map<string, Sum>();
  for (const x of data) {
    if (!x.row) continue;
    const dv = x.row.dimensionValues ?? {};
    const dim = ADMOB_PLATFORM[(dv.PLATFORM?.value ?? '').toLowerCase()];
    if (!dim) continue;
    const mv = x.row.metricValues ?? {};
    const int = (k: string) => Number(mv[k]?.integerValue ?? 0);
    const sum = {
      krw: Number(mv.ESTIMATED_EARNINGS?.microsValue ?? 0) / 1e6,
      imp: int('IMPRESSIONS'),
      req: int('AD_REQUESTS'),
      matched: int('MATCHED_REQUESTS'),
    };
    add(platforms, dim, sum);
    const unit = admobDim(dv.AD_UNIT?.displayLabel || dv.AD_UNIT?.value || '');
    if (unit) add(units, unit, sum);
    const format = admobDim(dv.FORMAT?.value ?? '');
    if (format) add(formats, `${dim}:${format}`, sum);
  }
  const rows: Row[] = [];
  for (const [dim, x] of platforms)
    rows.push(
      { metric: 'ad_revenue_krw', dim, value: x.krw },
      { metric: 'ad_impressions', dim, value: x.imp },
      { metric: 'ad_requests', dim, value: x.req },
      { metric: 'ad_matched', dim, value: x.matched },
    );
  for (const [dim, x] of units)
    rows.push(
      { metric: 'ad_revenue_unit_krw', dim, value: x.krw },
      { metric: 'ad_impressions_unit', dim, value: x.imp },
    );
  for (const [dim, x] of formats) rows.push({ metric: 'ad_revenue_format_krw', dim, value: x.krw });
  return rows;
}
