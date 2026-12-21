import { expect, it } from 'vitest';
import { shareQueries, parseShares } from './shareReport.ts';
const row = (dim: string[], ...metrics: number[]) => ({
  dimensionValues: dim.map((value) => ({ value })),
  metricValues: metrics.map((v) => ({ value: String(v) })),
});
const table = (...rows: ReturnType<typeof row>[]) => ({ rowCount: rows.length, rows });
it('uses one fixed GA batch and distinct total users, not the sum of platform or event users', () => {
  const requests = shareQueries('2026-11-23', '2026-12-20');
  expect(requests).toHaveLength(5);
  const data = parseShares([
    table(row(['career_share_click', 'iOS'], 9, 6)),
    table(row(['os_share_numbers_make_fail'], 1, 1), row(['os_share_career_fail_link'], 3, 2)),
    table(row([], 11, 7)),
    table(row(['numbers_share'], 14, 12, 8)),
    table(row(['numbers_share', 'career_start'], 8, 4)),
  ]);
  expect(data.users).toBe(7);
  expect(data.actions.map((a) => [a.kind, a.step, a.platform])).toEqual([
    ['career', 'click', 'ios'],
    ['numbers', 'make_fail', 'all'],
    ['career', 'fail_link', 'all'],
  ]);
  expect(data.traffic[0]).toMatchObject({
    kind: 'numbers',
    sessions: 14,
    users: 12,
    starts: 4,
    store: 0,
  });
});
it('does not silently substitute zeros for missing or truncated reports', () => {
  expect(() => parseShares([])).toThrow();
  expect(() => parseShares([{ rowCount: 1 }, table(), table(), table(), table()])).toThrow();
});
