// One read of the operations database. No account data or gameplay requests.
// Run from the workspace root with the last complete KST date as YYYY-MM-DD.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const DAY = 86400000;
const dayAt = (ms) => new Date(ms).toISOString().slice(0, 10);
const items = ['boost', 'reroll', 'scout'];

export function periods(end) {
  const time = Date.parse(end);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end) || !Number.isFinite(time) || dayAt(time) !== end)
    throw Error('Expected a valid YYYY-MM-DD');
  return [28, 14].map((back) =>
    Array.from({ length: 15 }, (_, i) => dayAt(time - (back - i) * DAY)),
  );
}

export function economy(rows, end) {
  const map = new Map(rows.map((row) => [[row.day, row.metric, row.dim].join('/'), row.value]));
  if (map.size !== rows.length) throw Error('Duplicate daily metric');
  if (rows.some((r) => !Number.isSafeInteger(r.value))) throw Error('Invalid count');
  const get = (day, metric, item) => map.get([day, metric, item].join('/'));
  return periods(end).flatMap(([base, ...days]) =>
    items.map((item) => {
      // An absent sales row can mean no sales. Check the complete daily ingest first.
      for (const day of days) {
        if (get(day, 'signups', 'all') === undefined || get(day, 'items_used', item) === undefined)
          throw Error('Incomplete usage or daily ingest: ' + day + ' ' + item);
      }
      const stock = (day) => get(day, 'items_held', item);
      const sum = (metric) => days.reduce((n, d) => n + (get(d, metric, item) ?? 0), 0);
      const opening = stock(base),
        closing = stock(days.at(-1));
      if (opening === undefined || closing === undefined)
        throw Error('Missing stock snapshot: ' + base + ' ' + item);
      const used = sum('items_used'),
        paid = sum('items_bought');
      // Bundles, rewards, account deletion, refunds and timing differences are all in this residual.
      return {
        from: days[0],
        to: days.at(-1),
        item,
        opening,
        closing,
        used,
        paid,
        otherNet: closing - opening + used - paid,
      };
    }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const end = process.argv[2] ?? dayAt(Date.now() + 9 * 3600000 - DAY);
  const [[start]] = periods(end);
  const sql = `SELECT day,metric,dim,value FROM kpi_daily WHERE source='d1' AND day BETWEEN '${start}' AND '${end}' AND metric IN ('signups','items_held','items_used','items_bought')`;
  const json = execFileSync(
    'pnpm',
    [
      'exec',
      'wrangler',
      'd1',
      'execute',
      'offside-ops-production',
      '--env',
      'production',
      '--remote',
      '--json',
      '--command',
      sql,
    ],
    {
      cwd: new URL('../../apps/api/', import.meta.url),
      encoding: 'utf8',
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    },
  );
  const [response] = JSON.parse(json);
  if (!response.success) throw Error('D1 query failed');
  console.table(economy(response.results, end));
}
