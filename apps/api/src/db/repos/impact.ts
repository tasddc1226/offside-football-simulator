import type { ImpactReport } from '@offside/contracts';

// Fixed eight indexed windows, never a round trip per player. Only the first retirement
// per profile in each window qualifies, and it must have a full 30 minutes of follow-up.
const game = `WITH cohort AS MATERIALIZED (
 SELECT profile_id, min(retired_at) t FROM careers INDEXED BY careers_status_retired_idx
 WHERE status='retired' AND retired_at>=?1 AND retired_at<?3 GROUP BY profile_id
), flags AS MATERIALIZED (
 SELECT EXISTS(SELECT 1 FROM careers c INDEXED BY careers_owner_title_updated_idx
   WHERE c.profile_id=r.profile_id AND c.created_at>r.t AND c.created_at<strftime('%Y-%m-%dT%H:%M:%fZ',t,'+30 minutes')) again,
   (SELECT min(created_at) FROM owner_teams WHERE profile_id=r.profile_id) club,t
 FROM cohort r
)
SELECT count(*) eligible,total(again) restarted,total(club IS NULL OR club>=t) noClub,
 total(club>=t AND club<strftime('%Y-%m-%dT%H:%M:%fZ',t,'+30 minutes')) joined,
 (SELECT count(*) FROM profiles WHERE created_at>=?1 AND created_at<?2 AND deleted_at IS NULL) signups,
 (SELECT count(*) FROM careers WHERE created_at>=?1 AND created_at<?2) starts,
 (SELECT count(*) FROM careers WHERE status='retired' AND retired_at>=?1 AND retired_at<?2) retired,
 (SELECT count(*) FROM user_voices WHERE created_at>=?1 AND created_at<?2) feedback,
 (SELECT count(*) FROM board_comments WHERE created_at>=?1 AND created_at<?2 AND deleted_at IS NULL AND admin=0) +
 (SELECT count(*) FROM team_comments WHERE created_at>=?1 AND created_at<?2 AND deleted_at IS NULL AND admin=0) comments
FROM flags`;
const health = `SELECT total(requests) requests,total(slow) slow,total(errors) errors,total(total_ms) ms
 FROM api_status_buckets WHERE bucket>=?1 AND bucket<?2`;
const topics = `SELECT CASE
 WHEN body LIKE '%광고%' OR lower(body) LIKE '%reward%' OR body LIKE '%広告%' OR body LIKE '%廣告%' THEN 'ads' -- i18n-ignore: keyword match
 WHEN body LIKE '%결제%' OR body LIKE '%환불%' OR lower(body) LIKE '%purchase%' OR body LIKE '%課金%' THEN 'pay' -- i18n-ignore: keyword match
 WHEN body LIKE '%부상%' OR lower(body) LIKE '%injur%' OR body LIKE '%怪我%' OR body LIKE '%受傷%' THEN 'injury' -- i18n-ignore: keyword match
 WHEN body LIKE '%성장%' OR lower(body) LIKE '%ovr%' OR body LIKE '%成長%' THEN 'growth' -- i18n-ignore: keyword match
 WHEN body LIKE '%오류%' OR lower(body) LIKE '%bug%' OR body LIKE '%버그%' OR body LIKE '%エラー%' THEN 'bug' -- i18n-ignore: keyword match
 ELSE 'other' END topic,count(*) n FROM user_voices WHERE created_at>=?1 AND created_at<?2 GROUP BY 1 ORDER BY 2 DESC`;
const iso = (ms: number) => new Date(ms).toISOString();
export async function impact(
  db: D1Database,
  ops: D1Database,
  at: number,
  now: number,
): Promise<ImpactReport> {
  const minutes = Math.min(240, Math.max(0, Math.floor((now - at) / 300000) * 5));
  if (!minutes) return { minutes, windows: [], topics: [] };
  const spans = Array.from({ length: 8 }, (_, i) => {
    const t = at - i * 86400000;
    return [iso(t), iso(t + minutes * 60000), iso(t + Math.max(0, minutes - 30) * 60000)] as const;
  });
  type Row = ImpactReport['windows'][number];
  const [counts, api] = await Promise.all([
    db.batch<Record<string, unknown>>([
      ...spans.map((s) => db.prepare(game).bind(...s)),
      db.prepare(topics).bind(spans[0]![0], spans[0]![1]),
    ]),
    ops.batch<Record<string, unknown>>(spans.map(([a, b]) => ops.prepare(health).bind(a, b))),
  ]);
  return {
    minutes,
    windows: spans.map(
      ([start], i) => ({ start, ...counts[i]!.results[0], ...api[i]!.results[0] }) as Row,
    ),
    topics: counts[8]!.results as ImpactReport['topics'],
  };
}
