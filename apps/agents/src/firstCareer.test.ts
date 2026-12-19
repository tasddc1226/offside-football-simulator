import { expect, it } from 'vitest';
import { firstCareerRows, firstCareerQuery } from './firstCareer.ts';

const query = firstCareerQuery('2026-12-18', 'first_run');
const sample = () => ({
  metricHeaders: [{ name: 'activeUsers' }],
  rows: query.funnel.steps.flatMap((s, i) =>
    ['RESERVED_TOTAL', 'web', 'Android'].map((p, j) => ({
      dimensionValues: [{ value: `${i + 1}. ${s.name}` }, { value: p }],
      metricValues: [{ value: String([12 - i, 8 - i, 4][j]) }],
    })),
  ),
});
it('keeps a closed new-user path with a 30-minute limit between steps', () => {
  expect(query.funnel.isOpenFunnel).toBe(false);
  expect(query.funnel.steps[0]?.filterExpression).toHaveProperty(
    'orGroup.expressions.1.funnelEventFilter.eventName',
    'first_visit',
  );
  expect(query.funnel.steps.slice(1).map((s) => s.withinDurationFromPriorStep)).toEqual([
    '1800s',
    '1800s',
    '1800s',
  ]);
  expect(firstCareerQuery('2026-12-18', 'first_build').funnel.steps.map((s) => s.name)).toEqual([
    'first_open',
    'impact_create_pos',
    'impact_create_candidates',
    'impact_create_start',
    'first_action_complete',
    'first_season_complete',
  ]);
});
it('never double counts totals and only fills reconciled zeroes', () => {
  const rows = firstCareerRows('first_run', sample());
  expect(rows).toHaveLength(12);
  expect(rows).toContainEqual({ metric: 'first_run_3', dim: 'web', value: 5 });
  expect(rows).toContainEqual({ metric: 'first_run_1', dim: 'ios', value: 0 });
  const t = sample();
  t.rows.pop();
  expect(() => firstCareerRows('first_run', t)).toThrow();
  expect(() =>
    firstCareerRows('first_run', { ...sample(), metadata: { subjectToThresholding: true } }),
  ).toThrow();
  expect(() =>
    firstCareerRows('first_run', { ...sample(), rows: sample().rows.slice(0, 9) }),
  ).toThrow();
});
