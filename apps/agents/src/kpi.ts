// T-11-572 운영 지표 대시보드 2단계: 매일 08:50 KST 보고 cron에서 외부 지표(GA4 · Meta 광고 · 스토어 · AdMob, T-11-577 kpiSources.ts) 하루치를 받아
// 운영 API `/v1/internal/kpi`(비밀값 KPI_INGEST_TOKEN)로 넣는다. 원천 하나가 실패해도 나머지는 넣는다.
// GA4는 하루 넘게 값이 바뀌므로 어제와 그제를 함께 다시 보낸다(서버는 그 날 · 원천 · 지표를 통째로 바꾼다).
import type { Env } from './env.ts';
import { logCounts } from './tools/digest.ts';
import { collectFirstCareer } from './firstCareer.ts';
import { ga4Ready } from './ga4.ts';
import { serviceAccountToken } from './google.ts';
import {
  admobReady,
  admobRows,
  ascInstallRows,
  ascSalesReady,
  ga4RetentionBatches,
  dimName,
  metaCountryRows,
  metaFunnelRows,
  playInstallRows,
  playInstallsReady,
  reviewRows,
  type Batch,
  type Row,
} from './kpiSources.ts';
import {
  easBatches,
  ga4ImpactRows,
  ga4OptinRows,
  searchBatches,
  socialBatch,
  socialReady,
  supportReady,
  supportRows,
  voiceBatch,
  voiceReady,
} from './kpiExtra.ts';
import { ga4RegionRetentionBatches, ga4RegionRows } from './kpiRegion.ts';
import { reviewsReady, storeApi } from './reviews.ts';

type Fetch = typeof fetch;

const KST_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;
const META_GRAPH = 'https://graph.facebook.com/v21.0';

/** Play 설치 보고서가 늦게 채워지는 만큼 거슬러 다시 받는 날 수. */
export const INSTALL_DAYS = 7;

export const kpiReady = (env: Env) => !!(env.API_BASE && env.KPI_INGEST_TOKEN);

/** at 기준 n일 전 KST 날짜. */
export const kstDayAgo = (at: number, n: number) =>
  new Date(Math.floor((at + KST_MS) / DAY_MS) * DAY_MS - n * DAY_MS).toISOString().slice(0, 10);

export { dimName } from './kpiSources.ts';

const PLATFORM: Record<string, string> = { web: 'web', ios: 'ios', android: 'android' };

export async function ga4Rows(env: Env, day: string, fetcher: Fetch = fetch): Promise<Row[]> {
  const token = await serviceAccountToken(
    { email: env.GA4_SA_EMAIL!, key: env.GA4_SA_KEY!, keyId: env.GA4_KEY_ID },
    'https://www.googleapis.com/auth/analytics.readonly',
    fetcher,
    'GA4',
  );
  const r = await fetcher(
    `https://analyticsdata.googleapis.com/v1beta/properties/${env.GA4_PROPERTY_ID}:runReport`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dateRanges: [{ startDate: day, endDate: day }],
        dimensions: [{ name: 'platform' }],
        metrics: [{ name: 'activeUsers' }, { name: 'newUsers' }, { name: 'sessions' }],
      }),
    },
  );
  const data = (await r.json().catch(() => ({}))) as {
    rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[];
    error?: { message?: string };
  };
  if (!r.ok || data.error) throw new Error(`GA4 ${r.status} ${data.error?.message ?? ''}`.trim());
  const rows: Row[] = [];
  for (const x of data.rows ?? []) {
    const dim = PLATFORM[(x.dimensionValues[0]?.value ?? '').toLowerCase()];
    if (!dim) continue;
    const [dau, fresh, sessions] = x.metricValues.map((v) => Number(v.value) || 0);
    rows.push(
      { metric: 'dau', dim, value: dau ?? 0 },
      { metric: 'new_users', dim, value: fresh ?? 0 },
      { metric: 'sessions', dim, value: sessions ?? 0 },
    );
  }
  return rows;
}

export async function metaRows(env: Env, day: string, fetcher: Fetch = fetch): Promise<Row[]> {
  const u = new URL(`${META_GRAPH}/act_${env.META_AD_ACCOUNT_ID}/insights`);
  u.searchParams.set('level', 'adset');
  u.searchParams.set('fields', 'adset_id,adset_name,spend,impressions,clicks,actions');
  u.searchParams.set('time_range', JSON.stringify({ since: day, until: day }));
  u.searchParams.set('limit', '100');
  const r = await fetcher(u.toString(), {
    headers: { Authorization: `Bearer ${env.META_ADS_ACCESS_TOKEN}` },
  });
  const data = (await r.json().catch(() => ({}))) as {
    data?: {
      adset_id: string;
      adset_name?: string;
      spend?: string;
      impressions?: string;
      clicks?: string;
      actions?: { action_type: string; value: string }[];
    }[];
    error?: { message?: string };
  };
  if (!r.ok || data.error) throw new Error(`Meta ${r.status} ${data.error?.message ?? ''}`.trim());
  const rows: Row[] = [];
  for (const a of data.data ?? []) {
    const dim = dimName(a.adset_name ?? '', a.adset_id);
    const installs = (a.actions ?? [])
      .filter((x) => x.action_type === 'mobile_app_install')
      .reduce((n, x) => n + Number(x.value), 0);
    rows.push(
      { metric: 'ad_spend_krw', dim, value: Number(a.spend) || 0 },
      { metric: 'ad_impressions_paid', dim, value: Number(a.impressions) || 0 },
      { metric: 'ad_clicks', dim, value: Number(a.clicks) || 0 },
      { metric: 'ad_installs', dim, value: installs },
    );
  }
  return rows;
}

async function ingest(env: Env, day: string, source: string, rows: Row[], fetcher: Fetch) {
  const r = await fetcher(`${env.API_BASE}/v1/internal/kpi`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.KPI_INGEST_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ day, source, rows }),
  });
  if (!r.ok) throw new Error(`kpi ingest ${source} ${day} ${r.status}`);
}

/**
 * 원천마다 어제 · 그제를 넣는다. 결과는 원천 · 날짜별 성공 행 수 또는 오류.
 * 서버는 보낸 지표를 그 날 통째로 바꾸므로(나눔 포함) 한 지표의 나눔은 한 번에 보낸다(예: 설치 iOS · 안드로이드).
 */
export async function runKpiIngest(
  env: Env,
  at: number,
  fetcher: Fetch = fetch,
  firstOnly = false,
) {
  if (!kpiReady(env)) return [];
  const yesterday = kstDayAgo(at, 1);
  const tasks: [string, (day: string) => Promise<Batch[]>][] = [];
  const one = (f: (day: string) => Promise<Row[]>) => async (day: string) => [
    { day, rows: await f(day) },
  ];
  if (env.CF_MCP_TOKEN) {
    tasks.push([
      'workers',
      one(async (day) => {
        const from = Date.parse(day + 'T00:00:00+09:00');
        const counts = await logCounts(
          {
            repo: '',
            workers: [],
            accountId: env.CF_ACCOUNT_ID,
            cfToken: env.CF_MCP_TOKEN,
            fetcher,
          },
          'offside-api',
          from,
          from + 86400000,
          ['route'],
          [{ key: 'latencyBand', value: 'slow' }],
          20,
        );
        if ('error' in counts) throw new Error(counts.error);
        // Only router templates. Never ingest paths, query strings or profile IDs.
        const totals = new Map<string, number>();
        for (const x of counts) {
          const route = String(x.route).toLowerCase();
          if (!/^\/v1[/a-z0-9:_-]{1,61}$/.test(route)) continue;
          const dim = route.slice(1).replaceAll('/', '.');
          totals.set(dim, (totals.get(dim) ?? 0) + x.count);
        }
        return [...totals].map(([dim, value]) => ({ metric: 'slow_route', dim, value }));
      }),
    ]);
  }
  if (ga4Ready(env)) {
    tasks.push(['ga4', one((d) => ga4Rows(env, d, fetcher))]);
    tasks.push(['ga4', (d) => ga4RetentionBatches(env, d, fetcher)]);
    tasks.push(['ga4', one((d) => ga4ImpactRows(env, d, fetcher))]);
    tasks.push(['ga4', one((d) => ga4OptinRows(env, d, fetcher))]);
    // T-11-976 국가 묶음 · 언어별. 따로 넣어 실패해도(예: 운영 API가 아직 새 지표를 모를 때) 위 지표는 그대로다.
    tasks.push(['ga4', one((d) => ga4RegionRows(env, d, fetcher))]);
    tasks.push(['ga4', (d) => ga4RegionRetentionBatches(env, d, fetcher)]);
    // T-11-693 검색 성과는 늦게 확정돼, 어제 차례에 최근 며칠을 한 번에 다시 쓴다.
    tasks.push(['search', async (d) => (d === yesterday ? searchBatches(env, d, fetcher) : [])]);
  }
  if (env.META_ADS_ACCESS_TOKEN && env.META_AD_ACCOUNT_ID) {
    tasks.push(['meta', one((d) => metaRows(env, d, fetcher))]);
    tasks.push(['meta', one((d) => metaCountryRows(env, d, fetcher))]);
    // T-11-761 세트별 랜딩 조회 · utm 소재별 지출(유입 퍼널). 따로 넣어 실패해도 위 지표는 그대로다.
    tasks.push(['meta', one((d) => metaFunnelRows(env, d, fetcher))]);
  }
  if (reviewsReady(env))
    tasks.push(['store', one((d) => reviewRows(env, d, storeApi(env, fetcher)))]);
  // T-11-693 App Store 전체 평점(iTunes 공개 조회)은 Workers에서 403으로 막혀 한 번도 들어오지 않았다. 매일 실패만 남겨 수집을 뺐다.
  if (ascSalesReady(env) || playInstallsReady(env))
    tasks.push([
      'store',
      // Play 설치 보고서는 며칠 늦게 채워진다. 그래서 어제 차례에 최근 INSTALL_DAYS일을 날마다 다시 받는다.
      // 서버가 그날 설치 지표를 통째로 바꾸므로 두 스토어를 한 묶음으로 보낸다. 한쪽이 실패한 날은 최근 이틀만 넣고
      // (다른 쪽 값이라도 빨리 보이게), 더 지난 날은 이미 넣은 값을 지우지 않게 건너뛴다.
      async (d) => {
        if (d !== yesterday) return [];
        const out: Batch[] = [];
        const errors: string[] = [];
        for (let n = 1; n <= INSTALL_DAYS; n += 1) {
          const day = kstDayAgo(at, n);
          const got = await Promise.allSettled([
            ascSalesReady(env) ? ascInstallRows(env, day, fetcher) : null,
            playInstallsReady(env) ? playInstallRows(env, day, fetcher) : null,
          ]);
          const rows = got.flatMap((x) => (x.status === 'fulfilled' ? (x.value ?? []) : []));
          const error = got
            .flatMap((x) => (x.status === 'rejected' ? [String(x.reason)] : []))
            .join(' · ');
          if (error) errors.push(`${day} ${error}`);
          if (rows.length && (!error || n <= 2))
            out.push({ day, rows, ...(error ? { error } : {}) });
        }
        if (!out.length && errors.length) throw new Error(errors[0]);
        return out;
      },
    ]);
  if (admobReady(env)) tasks.push(['admob', one((d) => admobRows(env, d, fetcher))]);
  if (socialReady(env))
    tasks.push(['social', async (d) => (d === yesterday ? socialBatch(env, d, fetcher) : [])]);
  if (voiceReady(env))
    tasks.push(['voice', async (d) => (d === yesterday ? voiceBatch(env, d, fetcher) : [])]);
  if (supportReady(env) && env.SUPPORT_QUERY)
    tasks.push(['support', one((d) => supportRows(env, d, fetcher))]);
  if (env.EXPO_TOKEN)
    tasks.push(['eas', async (d) => (d === yesterday ? easBatches(env, [d], fetcher) : [])]);
  if (firstOnly) tasks.length = 0;
  if (ga4Ready(env)) {
    for (const path of ['first_run', 'first_build'] as const)
      tasks.push(['ga4', one((day) => collectFirstCareer(env, day, path, fetcher))]);
  }
  const out: { source: string; day: string; rows?: number; error?: string }[] = [];
  for (const day of [yesterday, kstDayAgo(at, 2)])
    for (const [source, collect] of tasks) {
      try {
        for (const b of await collect(day)) {
          await ingest(env, b.day, source, b.rows, fetcher);
          out.push({
            source,
            day: b.day,
            rows: b.rows.length,
            ...(b.error ? { error: b.error.slice(0, 200) } : {}),
          });
        }
      } catch (e) {
        out.push({ source, day, error: String(e).slice(0, 200) });
      }
    }
  return out;
}

/** T-11-744 AdMob 거꾸로 채우기 한 번에 받을 수 있는 최대 날 수(요청 1번에 날마다 3번 부른다). */
export const ADMOB_BACKFILL_MAX_DAYS = 60;

/**
 * T-11-744 AdMob을 그끄제부터 days일 거꾸로 다시 넣는다(어제 · 그제는 정기 수집이 넣는다). 단위 · 형식별 수익처럼 나중에 더한
 * 나눔을 지난날에도 채우려고 쓴다. 서버는 그날 AdMob 지표를 통째로 바꾸므로 여러 번 돌려도 같다.
 */
export async function runAdmobBackfill(env: Env, at: number, days: number, fetcher: Fetch = fetch) {
  if (!kpiReady(env) || !admobReady(env)) return [];
  const n = Math.min(Math.max(Math.trunc(days), 0), ADMOB_BACKFILL_MAX_DAYS);
  const out: { source: string; day: string; rows?: number; error?: string }[] = [];
  for (let i = 3; i < 3 + n; i += 1) {
    const day = kstDayAgo(at, i);
    try {
      const rows = await admobRows(env, day, fetcher);
      await ingest(env, day, 'admob', rows, fetcher);
      out.push({ source: 'admob', day, rows: rows.length });
    } catch (e) {
      out.push({ source: 'admob', day, error: String(e).slice(0, 200) });
    }
  }
  return out;
}

/** T-11-761 Meta 유입 퍼널 지표(세트별 랜딩 조회 · utm 소재별)를 거꾸로 채울 최대 날 수. */
export const META_FUNNEL_BACKFILL_MAX_DAYS = 60;

/** T-11-761 Meta 유입 퍼널 지표를 그끄제부터 days일 거꾸로 넣는다(새로 더한 지표를 지난날에도 채운다). 여러 번 돌려도 같다. */
export async function runMetaFunnelBackfill(
  env: Env,
  at: number,
  days: number,
  fetcher: Fetch = fetch,
) {
  if (!kpiReady(env) || !env.META_ADS_ACCESS_TOKEN || !env.META_AD_ACCOUNT_ID) return [];
  const n = Math.min(Math.max(Math.trunc(days) || 0, 0), META_FUNNEL_BACKFILL_MAX_DAYS);
  const out: { source: string; day: string; rows?: number; error?: string }[] = [];
  for (let i = 3; i < 3 + n; i += 1) {
    const day = kstDayAgo(at, i);
    try {
      const rows = await metaFunnelRows(env, day, fetcher);
      if (rows.length) await ingest(env, day, 'meta', rows, fetcher);
      out.push({ source: 'meta', day, rows: rows.length });
    } catch (e) {
      out.push({ source: 'meta', day, error: String(e).slice(0, 200) });
    }
  }
  return out;
}

/**
 * T-11-976 국가 묶음 · 언어 지표를 요청 한 번에 거꾸로 채울 최대 날 수. 하루에 GA4 2번 · 넣기 최대 3번이고 접근 토큰은 격리 안에서
 * 다시 써서(google.ts) 요청 한 번이 서브요청 76개 · 1분 안팎이다. 더 긴 기간은 skip을 옮겨 가며 여러 번 부른다(kpi-ingest.yml이 나눠 부른다).
 */
export const REGION_BACKFILL_MAX_DAYS = 15;
/** 건너뛸 수 있는 최대 날 수(대시보드 최대 기간). */
export const REGION_BACKFILL_MAX_SKIP = 90;

/**
 * T-11-976 GA4 국가 묶음 · 언어 지표를 그끄제에서 skip일 더 앞선 날부터 days일 거꾸로 넣는다(어제 · 그제는 정기 수집이 넣는다).
 * 재방문은 그날에 끝난 두 코호트(전날 · 7일 전 첫 방문)를 넣어 정기 수집과 끊기지 않는다. 여러 번 돌려도 같다.
 */
export async function runRegionBackfill(
  env: Env,
  at: number,
  days: number,
  skip = 0,
  fetcher: Fetch = fetch,
) {
  if (!kpiReady(env) || !ga4Ready(env)) return [];
  const n = Math.min(Math.max(Math.trunc(days) || 0, 0), REGION_BACKFILL_MAX_DAYS);
  const first = 3 + Math.min(Math.max(Math.trunc(skip) || 0, 0), REGION_BACKFILL_MAX_SKIP);
  const out: { source: string; day: string; rows?: number; error?: string }[] = [];
  for (let i = first; i < first + n; i += 1) {
    const day = kstDayAgo(at, i);
    try {
      const batches = [
        { day, rows: await ga4RegionRows(env, day, fetcher) },
        ...(await ga4RegionRetentionBatches(env, day, fetcher)),
      ];
      for (const b of batches) {
        if (b.rows.length) await ingest(env, b.day, 'ga4', b.rows, fetcher);
        out.push({ source: 'ga4', day: b.day, rows: b.rows.length });
      }
    } catch (e) {
      out.push({ source: 'ga4', day, error: String(e).slice(0, 200) });
    }
  }
  return out;
}
