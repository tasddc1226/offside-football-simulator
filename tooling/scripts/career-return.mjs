// Bounded, aggregate-only read. Compare groups with identical follow-up time.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const day = 86400000;
export function returnQuery(first, now = Date.now()) {
  const start = Date.parse(first);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(first) ||
    !Number.isFinite(start) ||
    new Date(start).toISOString().slice(0, 10) !== first
  )
    throw Error('Expected YYYY-MM-DD');
  const kst = (d) => new Date(start - 9 * 3600000 + d * day).toISOString();
  if (Date.parse(kst(28)) > now) throw Error('Incomplete observation window');
  return `WITH plays AS MATERIALIZED (
    SELECT p.id AS person,p.created_at AS signup,c.id AS run,c.created_at AS started,c.retired_at AS ended
    FROM profiles p JOIN careers c INDEXED BY careers_owner_title_updated_idx ON c.profile_id=p.id
    WHERE p.created_at>='${kst(0)}' AND p.created_at<'${kst(14)}'
      AND p.deleted_at IS NULL AND c.created_at<'${kst(28)}'
  ), ordered AS (
    SELECT *,row_number() OVER(PARTITION BY person ORDER BY ended,run) AS n
    FROM plays WHERE ended IS NOT NULL AND ended<'${kst(28)}'
  ), milestones AS MATERIALIZED (
    SELECT * FROM ordered WHERE n IN(1,10) AND julianday(ended)-julianday(signup) BETWEEN 0 AND 7
  ), flags AS (
    SELECT a.person,a.n,
      max(b.run<>a.run AND b.started>=a.ended AND julianday(b.started)-julianday(a.ended)<1) AS restart,
      max(b.run<>a.run AND b.ended>a.ended AND julianday(b.ended)-julianday(a.ended)<7) AS again,
      max(date(b.started,'+9 hours')=date(a.ended,'+9 hours','+7 days') OR
          date(b.ended,'+9 hours')=date(a.ended,'+9 hours','+7 days')) AS d7,
      (SELECT min(julianday(t.created_at))-julianday(a.ended) FROM owner_teams t WHERE t.profile_id=a.person) AS club
    FROM milestones a JOIN plays b ON b.person=a.person GROUP BY a.person,a.n
  )
  SELECT n AS retirement,count(*) AS profiles,total(restart) AS restart_24h,total(again) AS next_retirement_7d,
    total(d7) AS active_d7,total(club IS NULL OR club>=0) AS no_team,total(club>=0 AND club<1) AS team_24h
  FROM flags GROUP BY n ORDER BY n`;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sql = returnQuery(process.argv[2]);
  const [response] = JSON.parse(
    execFileSync(
      'pnpm',
      [
        'exec',
        'wrangler',
        'd1',
        'execute',
        'offside-production',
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
    ),
  );
  if (!response.success) throw Error('D1 query failed');
  console.table(response.results);
}
