import { expect, it } from 'vitest';
import type { ImpactReport, KpiReport } from '@offside/contracts';
import { engagement, compare, releases, daily } from './impact.ts';
it('aligns KST deploy windows and ignores invalid tags', () => {
  const at = Date.parse('2026-12-16T11:00Z');
  expect(releases('[["v2026.12.16.3","2026-12-16T10:59:57Z"],["draft","bad"]]', at)).toEqual([
    { version: 'v2026.12.16.3', at },
  ]);
});
it('pools denominators without treating empty windows as zero percent', () => {
  const rows = [
    { eligible: 0, restarted: 0 },
    { eligible: 1, restarted: 1 },
    { eligible: 9, restarted: 1 },
  ] as ImpactReport['windows'];
  expect(compare(rows, 'restarted', 'x', 'eligible')).toMatchObject({ before: 20, after: null });
});
it('excludes release day and unmatched observations', () => {
  const days = [14, 15, 16, 17, 18].map((d) => '2026-12-' + d);
  const rep: KpiReport = {
    generatedAt: '',
    days,
    sources: [],
    rows: days.slice(1).map((day, i) => ({ day, metric: 'chat', dim: 'ko', value: i + 1 })),
  };
  expect(daily(rep, Date.parse('2026-12-15T16:00Z'))('chat', 'x')).toMatchObject({
    before: 1,
    after: 3,
  });
});
it('matches return days exactly and excludes missing or unfinished followup', () => {
  const days = ['2026-12-10', '2026-12-11', '2026-12-13', '2026-12-17'];
  const rows = [
    { day: days[0]!, metric: 'impact_goal_enroll_pick', dim: 'all', value: 10 },
    { day: days[1]!, metric: 'impact_goal_d1_pick', dim: 'all', value: 3 },
    { day: days[2]!, metric: 'impact_goal_enroll_pick', dim: 'all', value: 11 },
    { day: days[3]!, metric: 'impact_goal_d7_pick', dim: 'all', value: 1 },
  ];
  const result = engagement({ days, rows, sources: [], generatedAt: '' }, Date.parse('2026-12-17'));
  expect(result.groups[0]).toMatchObject({ d1: { total: 10, pct: 30 }, d7: null });
  expect(result.groups[1]?.d1).toBeNull();
});
it('keeps placement denominators separate from clicks and excludes the current day', () => {
  const days = ['2026-12-18', '2026-12-19'];
  const rows = [
    { day: days[0]!, metric: 'impact_daily_tile_view', dim: 'all', value: 10 },
    ...['press', 'long', 'short', 'closed'].map((key, i) => ({
      day: days[0]!,
      metric: 'impact_adslot_' + key,
      dim: 'prime',
      value: [9, 2, 3, 1][i]!,
    })),
    { day: days[1]!, metric: 'impact_adslot_long', dim: 'prime', value: 20 },
  ];
  const result = engagement({ days, rows, sources: [], generatedAt: '' }, Date.parse('2026-12-19'));
  expect(result.slots).toMatchObject([{ press: 9, timed: 5, long: 2, closed: 1 }]);
});
