import { ga4Ready } from './ga4.ts';
import { serviceAccountToken } from './google.ts';
import type { Env } from './env.ts';

const kinds = 'player|numbers|daily|team|recap|guild|friend|lounge';
const events =
  'career_share_(click|preview|native_success|copy_success|cancel|failure)|os_share_(' +
  kinds +
  ')_(click|made|make_fail|sheet|returned|cancel|save|copy|fail|posted|story)|os_share_career_fail_(native|copy|link)';
const campaigns = '(career|player|numbers|daily|team|recap|friend)_share';
type Report = {
  rowCount?: number;
  rows?: { dimensionValues?: { value: string }[]; metricValues: { value: string }[] }[];
  metadata?: {
    samplingMetadatas?: unknown[];
    subjectToThresholding?: boolean;
    dataLossFromOtherRow?: boolean;
  };
};
export function shareQueries(startDate: string, endDate: string) {
  const match = (fieldName: string, value: string) => ({
    filter: { fieldName, stringFilter: { value, matchType: 'FULL_REGEXP' } },
  });
  function query(dim: string[], metrics: string[], dimensionFilter: object) {
    return {
      dateRanges: [{ startDate, endDate }],
      dimensions: dim.map((name) => ({ name })),
      metrics: metrics.map((name) => ({ name })),
      dimensionFilter,
      limit: 500,
    };
  }
  const counts = ['eventCount', 'totalUsers'];
  const traffic = match('sessionCampaignName', campaigns);
  return [
    query(['eventName', 'platform'], counts, match('eventName', events)),
    query(['eventName'], counts, match('eventName', events)),
    query([], counts, match('eventName', 'career_share_click|os_share_(' + kinds + ')_click')),
    query(['sessionCampaignName'], ['sessions', 'totalUsers', 'newUsers'], traffic),
    query(['sessionCampaignName', 'eventName'], counts, {
      andGroup: {
        expressions: [traffic, match('eventName', 'career_start|app_store_click|career_retire')],
      },
    }),
  ];
}
export function parseShares(reports: Report[]) {
  if (reports.length !== 5) throw Error('Incomplete batch');
  const rows = reports.map((report) => {
    if (
      (report.rowCount ?? 0) !== (report.rows ?? []).length ||
      report.metadata?.samplingMetadatas?.length ||
      report.metadata?.dataLossFromOtherRow
    )
      throw Error('Incomplete report');
    return (report.rows ?? []).map((row) => ({
      d: (row.dimensionValues ?? []).map((v) => v.value.toLowerCase()),
      m: row.metricValues.map((v) => Number(v.value)),
    }));
  });
  const [platform, overall, total, traffic, goals] = rows;
  const actions = [...platform!, ...overall!].map(({ d, m }) => {
    const [kind, step] = d[0]!.startsWith('career_share_')
      ? ['career', d[0]!.slice(13)]
      : d[0]!.slice(9).split(/_(.*)/);
    return { kind, step, platform: d[1] ?? 'all', count: m[0], users: m[1] };
  });
  return {
    actions,
    clicks: total![0]?.m[0] ?? 0,
    users: total![0]?.m[1] ?? 0,
    limited: reports.some((r) => r.metadata?.subjectToThresholding === true),
    traffic: traffic!.map(({ d, m }) => {
      const users = (name: string) =>
        goals!.find((g) => g.d[0] === d[0] && g.d[1] === name)?.m[1] ?? 0;
      return {
        kind: d[0]!.replace(/_share$/, ''),
        sessions: m[0],
        users: m[1],
        fresh: m[2],
        starts: users('career_start'),
        retired: users('career_retire'),
        store: users('app_store_click'),
      };
    }),
  };
}
export async function shareReport(env: Env, days: number, now = Date.now()) {
  if (!ga4Ready(env)) throw Error('GA4 not configured');
  const day = (n: number) => new Date(now + 9 * 3600000 - n * 86400000).toISOString().slice(0, 10);
  const start = day(days),
    end = day(1);
  const token = await serviceAccountToken(
    { email: env.GA4_SA_EMAIL!, key: env.GA4_SA_KEY!, keyId: env.GA4_KEY_ID },
    'https://www.googleapis.com/auth/analytics.readonly',
    fetch,
    'GA4',
  );
  const r = await fetch(
    'https://analyticsdata.googleapis.com/v1beta/properties/' +
      env.GA4_PROPERTY_ID +
      ':batchRunReports',
    {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ requests: shareQueries(start, end) }),
    },
  );
  if (!r.ok) throw Error('GA4 ' + r.status);
  const { reports } = await r.json<{ reports: Report[] }>();
  return { start, end, ...parseShares(reports) };
}
