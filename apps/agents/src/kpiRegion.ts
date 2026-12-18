// T-11-976 해외 비중을 보려고 GA4 지표를 국가 묶음 · 기기 언어로 나눠 매일 넣는다.
// 묶음 지표(*_region)의 나눔은 `묶음:플랫폼`이다. 재방문은 플랫폼 차이(iOS > Android > 웹)가 지역 차이보다 커서 같은 플랫폼끼리 견줘야 한다.
// 재방문은 분자 · 분모만 넣는다(비율은 나눔끼리 더할 수 없다). GA4는 분석에 동의한 유저만 잡아 한국 비중이 실제보다 낮게 나온다.
import type { Env } from './env.ts';
import { serviceAccountToken } from './google.ts';
import { dayBefore, type Batch, type Row } from './kpiSources.ts';

type Fetch = typeof fetch;

/** `packages/contracts/src/kpi-rules.ts`의 KPI_REGION_COUNTRIES와 같은 표(ADR-005로 가져다 쓰지 못한다). 고치면 둘 다 고친다. */
export const REGION_COUNTRIES: Record<string, readonly string[]> = {
  kr: ['KR'],
  twhk: ['TW', 'HK', 'MO'],
  jp: ['JP'],
  en_adv: ['US', 'GB', 'CA', 'AU', 'NZ', 'IE'],
  sea: ['PH', 'MY', 'ID', 'SG', 'VN', 'TH', 'MM', 'KH', 'LA', 'BN', 'TL'],
};
const REGION_OF = new Map(
  Object.entries(REGION_COUNTRIES).flatMap(([region, cs]) => cs.map((c) => [c, region] as const)),
);
/** GA4 countryId(두 글자) → 묶음. '(not set)'처럼 코드가 아니면 unknown. */
export const regionOf = (countryId: string) => {
  const c = countryId.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? (REGION_OF.get(c) ?? 'other') : 'unknown';
};
const LANGS = ['ko', 'en', 'ja', 'zh'];
/** GA4 languageCode('ko-kr') → 서비스하는 네 언어 또는 other. */
export const langOf = (languageCode: string) => {
  const l = languageCode.trim().toLowerCase().split('-')[0] ?? '';
  return LANGS.includes(l) ? l : 'other';
};

const PLATFORM: Record<string, string> = { web: 'web', ios: 'ios', android: 'android' };
/**
 * 웹의 아일랜드 · 스웨덴 방문은 Meta 광고 크롤러다(참여 시간 1초 안팎, 11-20~12-17에 39명). 영어권 선진 묶음이 작아
 * 그대로 두면 신규 · 재방문이 눈에 띄게 틀어져 뺀다.
 */
const crawler = (countryId: string, platform: string) =>
  platform === 'web' && ['IE', 'SE'].includes(countryId.toUpperCase());
/** languageCode · countryId · platform 값 → 언어. 크롤러는 null. */
const langDim = (languageCode: string, countryId: string, platform: string) =>
  crawler(countryId, platform.toLowerCase()) ? null : langOf(languageCode);
/** countryId · platform 값 → `묶음:플랫폼`. 모르는 플랫폼 · 크롤러는 null. */
const regionDim = (countryId: string, platform: string) => {
  const p = PLATFORM[platform.toLowerCase()];
  return p && !crawler(countryId, p) ? `${regionOf(countryId)}:${p}` : null;
};

type GaRow = { dimensionValues: { value: string }[]; metricValues: { value: string }[] };
type GaReport = { rows?: GaRow[] };

/** 보고서 여러 개를 한 번에 받는다(요청 하나에 최대 5개). */
async function batchReports(env: Env, requests: unknown[], fetcher: Fetch): Promise<GaReport[]> {
  const token = await serviceAccountToken(
    { email: env.GA4_SA_EMAIL!, key: env.GA4_SA_KEY!, keyId: env.GA4_KEY_ID },
    'https://www.googleapis.com/auth/analytics.readonly',
    fetcher,
    'GA4',
  );
  const r = await fetcher(
    `https://analyticsdata.googleapis.com/v1beta/properties/${env.GA4_PROPERTY_ID}:batchRunReports`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests }),
    },
  );
  const data = (await r.json().catch(() => ({}))) as {
    reports?: GaReport[];
    error?: { message?: string };
  };
  if (!r.ok || data.error || data.reports?.length !== requests.length)
    throw new Error(`GA4 region ${r.status} ${data.error?.message ?? ''}`.trim());
  return data.reports;
}

const BY_REGION = [{ name: 'countryId' }, { name: 'platform' }];
/** 언어 보고서에도 국가 · 플랫폼을 넣어 크롤러 방문을 같은 기준으로 뺀다(나눔은 언어만). */
const BY_LANG = [{ name: 'languageCode' }, { name: 'countryId' }, { name: 'platform' }];
const LIMIT = 10_000;

/** 값이 0인 나눔은 넣지 않고, 같은 나눔으로 모이는 행(나라 · 언어 변형)은 더한다. */
class Sums {
  private m = new Map<string, number>();
  add(metric: string, dim: string | null, value: string | undefined) {
    const v = Number(value) || 0;
    if (!dim || !v) return;
    const k = `${metric}|${dim}`;
    this.m.set(k, (this.m.get(k) ?? 0) + v);
  }
  rows(): Row[] {
    return [...this.m].map(([k, value]) => {
      const [metric, dim] = k.split('|') as [string, string];
      return { metric, dim, value };
    });
  }
}

/** 그날 활성 · 신규 유저와 보상형 광고 시청 횟수를 국가 묶음 · 언어로. */
export async function ga4RegionRows(env: Env, day: string, fetcher: Fetch = fetch): Promise<Row[]> {
  const dateRanges = [{ startDate: day, endDate: day }];
  const users = [{ name: 'activeUsers' }, { name: 'newUsers' }];
  const earned = {
    metrics: [{ name: 'eventCount' }],
    dimensionFilter: {
      filter: { fieldName: 'eventName', stringFilter: { value: 'reward_ad_earned' } },
    },
  };
  const [regionUsers, langUsers, regionEarned, langEarned] = await batchReports(
    env,
    [
      { dateRanges, dimensions: BY_REGION, metrics: users, limit: LIMIT },
      { dateRanges, dimensions: BY_LANG, metrics: users, limit: LIMIT },
      { dateRanges, dimensions: BY_REGION, ...earned, limit: LIMIT },
      { dateRanges, dimensions: BY_LANG, ...earned, limit: LIMIT },
    ],
    fetcher,
  );
  const sums = new Sums();
  const dv = (x: GaRow, i: number) => x.dimensionValues[i]?.value ?? '';
  for (const x of regionUsers!.rows ?? []) {
    const dim = regionDim(dv(x, 0), dv(x, 1));
    sums.add('dau_region', dim, x.metricValues[0]?.value);
    sums.add('new_users_region', dim, x.metricValues[1]?.value);
  }
  for (const x of langUsers!.rows ?? []) {
    const dim = langDim(dv(x, 0), dv(x, 1), dv(x, 2));
    sums.add('dau_lang', dim, x.metricValues[0]?.value);
    sums.add('new_users_lang', dim, x.metricValues[1]?.value);
  }
  for (const x of regionEarned!.rows ?? [])
    sums.add('reward_earned_region', regionDim(dv(x, 0), dv(x, 1)), x.metricValues[0]?.value);
  for (const x of langEarned!.rows ?? [])
    sums.add('reward_earned_lang', langDim(dv(x, 0), dv(x, 1), dv(x, 2)), x.metricValues[0]?.value);
  return sums.rows();
}

/**
 * 재방문 코호트를 국가 묶음 · 언어로. `ga4RetentionBatches`와 같은 두 코호트(D1 = day-1 첫 방문, D7 = day-7 첫 방문)이고
 * 값은 코호트 날짜에 넣는다. 다시 온 사람이 없는 나눔도 0으로 넣어 분모와 짝을 맞춘다. D7 묶음에도 분모를 함께 넣어
 * 수집을 시작하기 전 코호트도 비율을 낼 수 있다.
 */
export async function ga4RegionRetentionBatches(
  env: Env,
  day: string,
  fetcher: Fetch = fetch,
): Promise<Batch[]> {
  const c1 = dayBefore(day, 1);
  const c7 = dayBefore(day, 7);
  const cohort = (dims: { name: string }[]) => ({
    dimensions: [{ name: 'cohort' }, { name: 'cohortNthDay' }, ...dims],
    metrics: [{ name: 'cohortActiveUsers' }],
    limit: LIMIT,
    cohortSpec: {
      cohorts: [
        { name: 'd1', dimension: 'firstSessionDate', dateRange: { startDate: c1, endDate: c1 } },
        { name: 'd7', dimension: 'firstSessionDate', dateRange: { startDate: c7, endDate: c7 } },
      ],
      cohortsRange: { granularity: 'DAILY', startOffset: 0, endOffset: 7 },
    },
  });
  const [byRegion, byLang] = await batchReports(env, [cohort(BY_REGION), cohort(BY_LANG)], fetcher);
  const out: Batch[] = [];
  for (const [name, nth, cohortDay] of [
    ['d1', 1, c1],
    ['d7', 7, c7],
  ] as const) {
    const rows: Row[] = [];
    for (const [suffix, report, dimOf] of [
      [
        'region',
        byRegion!,
        (x: GaRow) =>
          regionDim(x.dimensionValues[2]?.value ?? '', x.dimensionValues[3]?.value ?? ''),
      ],
      [
        'lang',
        byLang!,
        (x: GaRow) =>
          langDim(
            x.dimensionValues[2]?.value ?? '',
            x.dimensionValues[3]?.value ?? '',
            x.dimensionValues[4]?.value ?? '',
          ),
      ],
    ] as const) {
      const base = new Map<string, number>();
      const back = new Map<string, number>();
      for (const x of report.rows ?? []) {
        if (x.dimensionValues[0]?.value !== name) continue;
        const n = Number(x.dimensionValues[1]?.value);
        const dim = dimOf(x);
        const into = n === 0 ? base : n === nth ? back : null;
        if (!dim || !into) continue;
        into.set(dim, (into.get(dim) ?? 0) + (Number(x.metricValues[0]?.value) || 0));
      }
      for (const [dim, value] of base) {
        if (!value) continue;
        rows.push(
          { metric: `retention_cohort_${suffix}`, dim, value },
          { metric: `${name}_retained_${suffix}`, dim, value: back.get(dim) ?? 0 },
        );
      }
    }
    if (rows.length) out.push({ day: cohortDay, rows });
  }
  return out;
}
