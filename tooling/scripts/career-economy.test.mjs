import { test } from 'vitest';
import assert from 'node:assert/strict';
import { economy, periods } from './career-economy.mjs';

const end = '2026-12-15';
const days = [...new Set(periods(end).flat())];
const rows = days.flatMap((day, i) => [
  { day, metric: 'signups', dim: 'all', value: 0 },
  ...['boost', 'reroll', 'scout'].flatMap((dim) => [
    { day, metric: 'items_used', dim, value: 2 },
    { day, metric: 'items_held', dim, value: 100 + i },
  ]),
]);
test('two adjacent windows share only the stock boundary', () => {
  const result = economy(
    [...rows, { day: end, metric: 'items_bought', dim: 'boost', value: 7 }],
    end,
  );
  assert.equal(result.length, 6);
  assert.equal(result[0].closing, result[3].opening);
  assert.deepEqual(result[3], {
    from: '2026-12-02',
    to: end,
    item: 'boost',
    opening: 114,
    closing: 128,
    used: 28,
    paid: 7,
    otherNet: 35,
  });
  assert.equal(result[0].paid, 0);
  assert.equal(result[4].paid, 0);
});
test('reject invalid dates, duplicates and partial snapshots', () => {
  assert.throws(() => periods('2026-02-29'));
  assert.throws(() => economy([...rows, rows[0]], end), /Duplicate/);
  assert.throws(() => economy(rows.slice(0, -1), end), /stock/);
  assert.throws(
    () =>
      economy(
        rows.filter((r) => r.day !== days[2]),
        end,
      ),
    /Incomplete/,
  );
});
