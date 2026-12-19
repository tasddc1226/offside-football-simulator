// GA4 closed funnels. The detailed create events arrived later than career_start.
// Keep the paths independent so older clients don't look like early churn.
import type { Env } from './env.ts';
import { serviceAccountToken } from './google.ts';
import type { Row } from './kpiSources.ts';

const entry = 'first_open|first_visit';
const finish = ['first_action_complete', 'first_season_complete'];
const paths = {
  first_run: [entry, 'career_start', ...finish],
  first_build: [
    entry,
    'impact_create_pos',
    'impact_create_candidates',
    'impact_create_start',
    ...finish,
  ],
};
type Path = keyof typeof paths;
type Table = {
  rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[];
  metricHeaders?: { name: string }[];
  metadata?: { samplingMetadatas?: unknown[]; subjectToThresholding?: boolean };
};
export function firstCareerQuery(day: string, path: Path) {
  return {
    dateRanges: [{ startDate: day, endDate: day }],
    funnelBreakdown: { breakdownDimension: { name: 'platform' }, limit: '5' },
    funnel: {
      isOpenFunnel: false,
      steps: paths[path].map((name, i) => {
        const expressions = name
          .split('|')
          .map((eventName) => ({ funnelEventFilter: { eventName } }));
        return {
          name: name.split('|')[0],
          filterExpression: i ? expressions[0] : { orGroup: { expressions } },
          ...(i ? { withinDurationFromPriorStep: '1800s' } : {}),
        };
      }),
    },
  };
}
export function firstCareerRows(path: Path, table?: Table): Row[] {
  const fail = () => {
    throw new Error('GA4 incomplete ' + path);
  };
  if (
    !table?.rows?.length ||
    table.metricHeaders?.[0]?.name !== 'activeUsers' ||
    table.metadata?.samplingMetadatas?.length ||
    table.metadata?.subjectToThresholding
  )
    return fail();
  const steps = paths[path].map((name, i) => ({
    label: `${i + 1}. ${name.split('|')[0]}`,
    counts: new Map<string, number>(),
  }));
  for (const row of table.rows) {
    const [label, platform] = row.dimensionValues;
    const key = platform?.value.toLowerCase();
    const step = steps.find((s) => s.label === label?.value);
    const raw = row.metricValues[0]?.value;
    if (!key || !step || !raw || !/^\d+$/.test(raw) || step.counts.has(key)) return fail();
    step.counts.set(key, Number(raw));
  }
  const platforms = ['web', 'android', 'ios'];
  const rows: Row[] = [];
  for (const [i, { counts }] of steps.entries()) {
    // Only infer absent zero rows when the returned platform breakdown exactly reconciles.
    const sum = platforms.reduce((a, p) => a + (counts.get(p) ?? 0), 0);
    if (counts.get('reserved_total') !== sum) return fail();
    for (const dim of platforms) {
      const value = counts.get(dim) ?? 0;
      if (i && value > (steps[i - 1]!.counts.get(dim) ?? 0)) return fail();
      rows.push({ metric: path + '_' + i, dim, value });
    }
  }
  return rows;
}
export async function collectFirstCareer(env: Env, day: string, path: Path, fetcher: typeof fetch) {
  const token = await serviceAccountToken(
    { email: env.GA4_SA_EMAIL!, key: env.GA4_SA_KEY!, keyId: env.GA4_KEY_ID },
    'https://www.googleapis.com/auth/analytics.readonly',
    fetcher,
    'GA4',
  );
  const response = await fetcher(
    `https://analyticsdata.googleapis.com/v1alpha/properties/${env.GA4_PROPERTY_ID}:runFunnelReport`,
    {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(firstCareerQuery(day, path)),
    },
  );
  if (!response.ok) throw new Error('GA4 ' + path + ' ' + response.status);
  return firstCareerRows(path, ((await response.json()) as { funnelTable?: Table }).funnelTable);
}
