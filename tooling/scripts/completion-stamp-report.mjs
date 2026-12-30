// T-11-1004 완주 도장 두 쪽 비교(읽기 전용, 합계만 출력). 쓰는 법과 읽는 법: docs/operations/completion-stamps.md.
//   node tooling/scripts/completion-stamp-report.mjs 2027-01-18 2027-02-01 [--db <백업에서 푼 sqlite 파일>]
// 하루치씩 인덱스로 읽어 문장 하나가 오래 걸리지 않게 하고, 쪽은 계정 ID로 여기서 나눈다(contracts stampGroup).
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { COMPLETION_STAMP, stampGroup } from '../../packages/contracts/src/completion-stamp.ts';

const DAY = 86_400_000;
const { minAge, fromSeason } = COMPLETION_STAMP;
const LINKED = '(p.google_sub IS NOT NULL OR p.apple_sub IS NOT NULL) AND p.deleted_at IS NULL';

/** KST 날짜 [from, to)를 하루씩 자른 UTC 구간. */
export function days(from, to, now = Date.now()) {
  const at = (d) => {
    const t = Date.parse(`${d}T00:00:00+09:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(t)) throw Error('Expected YYYY-MM-DD');
    return t;
  };
  const [a, b] = [at(from), at(to)];
  if (b <= a || b - a > 31 * DAY) throw Error('Expected 1 to 31 days');
  if (b > now) throw Error('Incomplete observation window');
  return Array.from({ length: Math.round((b - a) / DAY) }, (_, i) => [
    new Date(a + i * DAY).toISOString(),
    new Date(a + (i + 1) * DAY).toISOString(),
  ]);
}

export const SQL = {
  /** 그날 만든 커리어(careers_created_idx). 시즌 수는 4까지만 센다. */
  created: ([a, b]) => `SELECT c.profile_id AS pid, c.created_at AS at, c.retire_age AS age,
    (SELECT count(*) FROM (SELECT 1 FROM career_seasons s WHERE s.career_id = c.id LIMIT 4)) AS seasons
    FROM careers c INDEXED BY careers_created_idx JOIN profiles p ON p.id = c.profile_id
    WHERE c.created_at >= '${a}' AND c.created_at < '${b}' AND c.service_season >= ${fromSeason} AND ${LINKED}`,
  /** 그날 은퇴한 커리어(careers_status_retired_idx). */
  retired: ([a, b]) => `SELECT c.profile_id AS pid, c.retire_age AS age, c.peak AS peak
    FROM careers c INDEXED BY careers_status_retired_idx JOIN profiles p ON p.id = c.profile_id
    WHERE c.status = 'retired' AND c.retired_at >= '${a}' AND c.retired_at < '${b}'
      AND c.service_season >= ${fromSeason} AND ${LINKED}`,
  /** 그날의 도장 기록(completion_stamp_log_created_idx). */
  log: ([
    a,
    b,
  ]) => `SELECT grp, kind, count(*) AS n, sum(qty) AS qty, count(DISTINCT profile_id) AS owners
    FROM completion_stamp_log WHERE created_at >= '${a}' AND created_at < '${b}' GROUP BY grp, kind`,
  /** 지운 커리어(pruned_careers_profile_idx). 버린 커리어는 지워져 careers에 남지 않는다. */
  pruned: (ids, from, to) => `SELECT profile_id AS pid, count(*) AS n FROM pruned_careers
    WHERE profile_id IN (${ids.map((id) => `'${id}'`).join(',')})
      AND pruned_at >= '${from}' AND pruned_at < '${to}' AND service_season >= ${fromSeason} GROUP BY profile_id`,
  /** 스카우트권 구매(iap_purchases_created_idx). 상품별 장수로만 내고 금액은 정가표로 환산한다. */
  sales: (
    from,
    to,
  ) => `SELECT profile_id AS pid, product_id AS product, count(*) AS n, sum(qty) AS qty
    FROM iap_purchases WHERE created_at >= '${from}' AND created_at < '${to}'
      AND item = 'scout' AND test = 0 AND refunded_at IS NULL GROUP BY profile_id, product_id`,
};

const ratio = (a, b, digits = 3) => (b ? Number((a / b).toFixed(digits)) : null);

/** 줄들을 쪽별 지표로. 리세 = 3시즌 이하에서 멈추고 24시간 안에 다음 커리어를 만든 것 + 지운 커리어. */
export function summarize({ created, retired, pruned, from, to }) {
  const people = new Map();
  const of = (pid) => {
    let p = people.get(pid);
    if (!p) people.set(pid, (p = { runs: [], done: 0, top: 0, pruned: 0 }));
    return p;
  };
  for (const r of created) of(r.pid).runs.push({ at: Date.parse(r.at), age: r.age, n: r.seasons });
  for (const r of retired) {
    const p = of(r.pid);
    if (r.age >= minAge) p.done++;
    if (r.peak >= 99) p.top++;
  }
  for (const r of pruned) if (people.has(r.pid)) people.get(r.pid).pruned += r.n;
  const mid = Date.parse(from) + 7 * DAY;
  const twoWeeks = Date.parse(to) >= mid + 7 * DAY;
  const out = {};
  for (const [pid, p] of people) {
    const g = (out[stampGroup(pid)] ??= {
      owners: 0,
      five: 0,
      runs: 0,
      runsDone: 0,
      week1: 0,
      back: 0,
      rerollers: 0,
      rerolls: 0,
      top: 0,
    });
    p.runs.sort((a, b) => a.at - b.at);
    const rerolls =
      p.pruned +
      p.runs.filter((r, i) => r.n <= 3 && p.runs[i + 1] && p.runs[i + 1].at - r.at < DAY).length;
    g.owners++;
    g.five += p.done >= 5;
    g.runs += p.runs.length + p.pruned;
    g.runsDone += p.runs.filter((r) => r.age >= minAge).length;
    if (p.runs.some((r) => r.at < mid)) {
      g.week1++;
      g.back += p.runs.some((r) => r.at >= mid && r.at < mid + 7 * DAY);
    }
    if (rerolls >= 1 && rerolls <= 19) {
      g.rerollers++;
      g.rerolls += rerolls;
    }
    g.top += p.top;
  }
  return Object.fromEntries(
    Object.entries(out).map(([k, g]) => [
      k,
      {
        owners: g.owners,
        five_completions: ratio(g.five, g.owners),
        completion_share: ratio(g.runsDone, g.runs),
        next_week_return: twoWeeks ? ratio(g.back, g.week1) : null,
        rerolls_per_light_reroller: ratio(g.rerolls, g.rerollers, 2),
        ovr99_per_owner: ratio(g.top, g.owners, 4),
      },
    ]),
  );
}

/** 상품별 장수: 전체와 많이 산 10명을 뺀 것(절반 비교로 판단하지 않는다). */
export function salesOf(rows) {
  const byOwner = new Map();
  for (const r of rows) byOwner.set(r.pid, (byOwner.get(r.pid) ?? 0) + r.qty);
  const top = new Set(
    [...byOwner]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([pid]) => pid),
  );
  const out = {};
  for (const r of rows) {
    const p = (out[r.product] ??= { purchases: 0, tickets: 0, tickets_without_top10: 0 });
    p.purchases += r.n;
    p.tickets += r.qty;
    if (!top.has(r.pid)) p.tickets_without_top10 += r.qty;
  }
  return out;
}

export function logOf(rows) {
  const out = {};
  for (const r of rows) {
    const k = (out[`${r.grp} ${r.kind}`] ??= { rows: 0, tickets: 0 });
    k.rows += r.n;
    k.tickets += r.qty;
  }
  return out;
}

export function report(query, from, to, now) {
  const slices = days(from, to, now);
  const [start, end] = [slices[0][0], slices.at(-1)[1]];
  const all = (f) => slices.flatMap((d) => query(f(d)));
  const created = all(SQL.created);
  const retired = all(SQL.retired);
  const ids = [...new Set([...created, ...retired].map((r) => r.pid))];
  const pruned = [];
  for (let i = 0; i < ids.length; i += 400)
    pruned.push(...query(SQL.pruned(ids.slice(i, i + 400), start, end)));
  return {
    groups: summarize({ created, retired, pruned, from: start, to: end }),
    log: logOf(all(SQL.log)),
    sales: salesOf(query(SQL.sales(start, end))),
  };
}

function remote(sql) {
  const args = ['exec', 'wrangler', 'd1', 'execute', 'offside-production', '--env', 'production'];
  const [res] = JSON.parse(
    execFileSync('pnpm', [...args, '--remote', '--json', '--command', sql], {
      cwd: new URL('../../apps/api/', import.meta.url),
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    }),
  );
  if (!res.success) throw Error('D1 query failed');
  if (res.meta?.duration > 3000)
    throw Error(`Stopped: one query took ${Math.round(res.meta.duration)}ms. Use --db.`);
  return res.results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [from, to, flag, file] = process.argv.slice(2);
  const kstHour = new Date(Date.now() + 9 * 3_600_000).getUTCHours();
  if (flag !== '--db' && kstHour >= 19)
    throw Error('Do not query production from 19:00 to 24:00 KST');
  const db = flag === '--db' ? new DatabaseSync(file, { readOnly: true }) : null;
  const out = report(db ? (sql) => db.prepare(sql).all() : remote, from, to);
  console.table(out.groups);
  console.table(out.log);
  console.table(out.sales);
}
