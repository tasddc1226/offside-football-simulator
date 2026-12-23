import type { PushPerformanceQuery, PushPerformance } from '@offside/contracts';
import { kstDay } from '@offside/contracts/kst';

/** 문장을 차례로 하나씩 실행한다(batch처럼 한 트랜잭션으로 묶지 않는다). */
const runEach = async (statements: D1PreparedStatement[]) => {
  const out: D1Result[] = [];
  for (const st of statements) out.push(await st.all());
  return out;
};

/** The app reports OS responses only. Inbox read/detail never records a push click. */
export async function recordPushInteraction(
  db: D1Database,
  profileId: string,
  id: string,
  event: 'click' | 'target_open',
  now: string,
) {
  if (event === 'click') {
    await db
      .prepare(
        `INSERT OR IGNORE INTO push_interactions (notification_id, clicked_at)
      SELECT n.id, ? FROM notifications n WHERE n.id = ? AND n.profile_id = ? AND n.expires_at > ?
      AND EXISTS (SELECT 1 FROM push_results r WHERE r.notification_id = n.id
        AND (r.accepted_at IS NOT NULL OR r.state IN ('sending','unknown')))`,
      )
      .bind(now, id, profileId, now)
      .run();
  } else {
    await db
      .prepare(
        `UPDATE push_interactions SET target_opened_at = ?
      WHERE notification_id = ? AND target_opened_at IS NULL AND clicked_at >= ? AND clicked_at <= ?
      AND EXISTS (SELECT 1 FROM notifications n WHERE n.id = notification_id AND n.profile_id = ? AND n.expires_at > ?)`,
      )
      .bind(now, id, new Date(Date.parse(now) - 86400_000).toISOString(), now, profileId, now)
      .run();
  }
}

// One row per notification/recipient, then aggregate delivery counts separately from unique clicks.
// T-11-882 기간 안 알림(INDEXED BY notifications_created_idx)에서 출발해 push_results를 알림마다 인덱스로 찾게 CROSS JOIN으로
// 순서를 고정한다. 그냥 JOIN이면 플래너가 지우지 않는 push_results 전체(12-04 운영 30만 행 안팎)를 문장마다 훑었고, CROSS JOIN만
// 두면 GROUP BY n.id 정렬을 아끼려고 알림 표 전체를 id 순으로 훑는다.
const CTE = `WITH candidates AS (
  SELECT n.*,
    CASE WHEN n.kind = 'news' THEN json_extract(n.target_json, '$.board')
      WHEN n.source_key LIKE 'friend-request:%' THEN 'friend-request'
      WHEN n.source_key LIKE 'friend-accepted:%' THEN 'friend-accepted'
      WHEN n.source_key LIKE 'friendly:%' THEN 'friendly' ELSE n.kind END AS category,
    CASE WHEN n.kind = 'news' OR n.source_key LIKE 'cup-complete:%' THEN n.source_key ELSE n.id END AS campaign
  FROM notifications n INDEXED BY notifications_created_idx
  WHERE n.created_at >= ? AND n.created_at <= ? AND (? = 1 OR n.kind <> 'test')
), cohort AS (
  SELECT * FROM candidates WHERE (? IS NULL OR category = ?)
), facts AS (
  SELECT n.id, n.category, n.campaign, n.title, n.created_at, o.stage,
    MAX(CASE WHEN r.accepted_at IS NOT NULL AND o.returned_at IS NOT NULL THEN 1 ELSE 0 END) AS returned,
    MAX(CASE WHEN r.accepted_at IS NOT NULL AND o.retired_at IS NOT NULL THEN 1 ELSE 0 END) AS retired,
    COUNT(r.id) AS queued,
    SUM(CASE WHEN r.state IN ('pending','sending','accepted','checking') THEN 1 ELSE 0 END) AS pending,
    SUM(CASE WHEN r.state = 'pending' THEN 1 ELSE 0 END) AS waiting,
    SUM(CASE WHEN r.state = 'sending' THEN 1 ELSE 0 END) AS sending,
    SUM(CASE WHEN r.state IN ('accepted','checking') THEN 1 ELSE 0 END) AS checking,
    SUM(CASE WHEN r.accepted_at IS NOT NULL THEN 1 ELSE 0 END) AS accepted,
    SUM(CASE WHEN r.confirmed_at IS NOT NULL THEN 1 ELSE 0 END) AS confirmed,
    SUM(CASE WHEN r.state = 'failed' THEN 1 ELSE 0 END) AS failed,
    SUM(CASE WHEN r.state = 'unknown' THEN 1 ELSE 0 END) AS unknown,
    SUM(CASE WHEN r.state = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
    1 AS recipients,
    MAX(CASE WHEN r.accepted_at IS NOT NULL THEN 1 ELSE 0 END) AS acceptedRecipients,
    MAX(CASE WHEN r.accepted_at IS NOT NULL AND i.clicked_at IS NOT NULL THEN 1 ELSE 0 END) AS clicked,
    MAX(CASE WHEN r.accepted_at IS NOT NULL AND i.target_opened_at IS NOT NULL THEN 1 ELSE 0 END) AS targetOpened
  FROM cohort n CROSS JOIN push_results r ON r.notification_id = n.id
  LEFT JOIN push_interactions i ON i.notification_id = n.id
  LEFT JOIN career_reminder_outcomes o ON o.notification_id = n.id GROUP BY n.id
)`;
const KEYS = [
  'queued',
  'pending',
  'waiting',
  'sending',
  'checking',
  'accepted',
  'confirmed',
  'failed',
  'unknown',
  'cancelled',
  'recipients',
  'acceptedRecipients',
  'clicked',
  'targetOpened',
] as const;
const COUNTS = KEYS.map((key) => `COALESCE(SUM(${key}), 0) AS ${key}`).join(', ');

/** Date range uses notifications_created_idx; joins use push_results_notification_idx.
 * Category/issues are post-range aggregate filters, no new full-table scan or N+1.
 * Issues filters campaign history only; summary/analysis retain the selected cohort for context. */
export async function getPushPerformance(
  db: Pick<D1Database, 'prepare'>,
  query: PushPerformanceQuery,
  at = new Date(),
): Promise<PushPerformance> {
  const now = at.toISOString();
  const anchor = query.through && query.through < now ? query.through : now;
  const previousEnd = new Date(Date.parse(`${kstDay(anchor)}T00:00:00+09:00`) - 1).toISOString();
  // Pagination already carries the selected day's upper bound; never shift it a second time.
  const through = query.previous === '1' && !query.through ? previousEnd : anchor;
  const today = `${kstDay(through)}T00:00:00+09:00`;
  const from = new Date(Date.parse(today) - (Number(query.days) - 1) * 86400_000).toISOString();
  const statement = (sql: string) =>
    db
      .prepare(`${CTE} ${sql}`)
      .bind(
        from,
        through,
        query.tests === '1' ? 1 : 0,
        query.category ?? null,
        query.category ?? null,
      );
  // T-11-693 전체 · 종류별 · 날짜별 · 복귀 단계 합계는 같은 알림 묶음을 네 번 훑지 않고 가장 잘게 나눈 한 번의 결과를 더해 만든다.
  // T-11-715 batch는 한 트랜잭션이라 다섯 집계가 끝날 때까지(운영 8초) 다른 요청이 모두 줄을 서다 D1 과부하 503이 났다.
  // 하나씩 보내 사이사이에 일반 요청이 끼어들게 한다(같은 순서 · 같은 결과).
  const [cells, campaigns, start, cups, nudges] = await runEach([
    statement(
      `SELECT substr(datetime(created_at, '+9 hours'), 1, 10) AS day, category, stage, ${COUNTS},
        COALESCE(SUM(returned), 0) AS returned, COALESCE(SUM(retired), 0) AS retired
        FROM facts GROUP BY 1, 2, 3`,
    ),
    statement(`SELECT campaign AS id, category, MIN(title) AS title, MAX(created_at) AS createdAt, ${COUNTS}
      FROM facts GROUP BY campaign, category ${query.issues === '1' ? 'HAVING SUM(failed + unknown) > 0' : ''} ORDER BY createdAt DESC, id DESC LIMIT 21 OFFSET ${query.page * 20}`),
    db.prepare("SELECT value FROM app_meta WHERE key = 'push_tracking_started_at'"),
    statement(`, cup_people AS (
      SELECT n.id, substr(n.source_key,14) AS cupId, n.title, n.created_at,
        c.season, c.edition,
        EXISTS(SELECT 1 FROM cup_entries e WHERE e.cup_id=substr(n.source_key,14)
          AND e.profile_id=n.profile_id AND e.status IN ('active','out','champion')) AS participant,
        (SELECT COUNT(*) FROM cup_predictions p WHERE p.profile_id=n.profile_id
          AND p.cup_id=substr(n.source_key,14)) AS predictionCount
      FROM cohort n LEFT JOIN cups c ON c.id=substr(n.source_key,14)
      WHERE n.source_key LIKE 'cup-complete:%' AND n.kind='team'
    ) SELECT p.cupId, MIN(p.title) AS title, MAX(p.created_at) AS createdAt,
      MAX(p.season) AS season, MAX(p.edition) AS edition,
      COUNT(*) AS recipients, SUM(p.participant) AS participants,
      SUM(p.predictionCount>0) AS predictors,
      SUM(p.participant=1 AND p.predictionCount>0) AS overlap,
      SUM(p.participant=0 AND p.predictionCount>0) AS predictionOnly,
      SUM(p.predictionCount) AS predictionEntries,
      SUM(MAX(0,p.participant+p.predictionCount-1)) AS duplicatesRemoved,
      SUM(f.id IS NULL) AS notQueued,
      ${KEYS.filter((k) => k !== 'recipients')
        .map((k) => `COALESCE(SUM(f.${k}),0) AS ${k}`)
        .join(', ')}
      FROM cup_people p LEFT JOIN facts f ON f.id=p.id GROUP BY p.cupId
      ORDER BY createdAt DESC, p.cupId DESC LIMIT 21 OFFSET ${query.page * 20}`),
    // 시즌 개막 푸시(season_open)는 운영 문서의 조회문으로 잰다(이 응답을 읽는 옛 관리자 화면은 두 캠페인만 안다).
    // T-11-501 원장은 작고 created_at 인덱스로 기간만 읽는다. 비교군은 알림이 없어 facts를 거치지 않는다.
    db
      .prepare(
        `SELECT campaign, stage,
          SUM(variant = 'send') AS sent, SUM(variant = 'holdout') AS held,
          SUM(EXISTS (SELECT 1 FROM push_results pr WHERE pr.notification_id = r.notification_id
            AND pr.accepted_at IS NOT NULL)) AS delivered,
          SUM(EXISTS (SELECT 1 FROM push_interactions i WHERE i.notification_id = r.notification_id
            AND i.clicked_at IS NOT NULL)) AS clicked,
          SUM(variant = 'send' AND returned_at IS NOT NULL) AS sentReturned,
          SUM(variant = 'holdout' AND returned_at IS NOT NULL) AS heldReturned,
          SUM(variant = 'send' AND progressed_at IS NOT NULL) AS sentProgressed,
          SUM(variant = 'holdout' AND progressed_at IS NOT NULL) AS heldProgressed
        FROM retention_pushes r WHERE created_at >= ? AND created_at <= ? AND campaign IN ('lapsed', 'onboarding')
        GROUP BY campaign, stage ORDER BY campaign, stage LIMIT 20`,
      )
      .bind(from, through),
  ]);
  type Cell = Record<(typeof KEYS)[number] | 'returned' | 'retired', number> & {
    day: string;
    category: string;
    stage: number | null;
  };
  const sumBy = <K extends string | number>(rows: Cell[], keyOf: (c: Cell) => K | null) => {
    const out = new Map<K, Record<string, number>>();
    for (const c of rows) {
      const k = keyOf(c);
      if (k === null) continue;
      let t = out.get(k);
      if (!t) out.set(k, (t = Object.fromEntries(KEYS.map((x) => [x, 0]))));
      for (const x of KEYS) t[x]! += Number(c[x] ?? 0);
      t.returned = (t.returned ?? 0) + Number(c.returned ?? 0);
      t.retired = (t.retired ?? 0) + Number(c.retired ?? 0);
    }
    return [...out].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  };
  const all = cells!.results as Cell[];
  const counts = (t: Record<string, number>) =>
    Object.fromEntries(KEYS.map((x) => [x, t[x] ?? 0])) as Record<(typeof KEYS)[number], number>;
  const zero = Object.fromEntries(KEYS.map((x) => [x, 0]));
  return {
    generatedAt: now,
    trackingStartedAt: String((start!.results[0] as { value?: string } | undefined)?.value ?? now),
    from,
    cohortThrough: through,
    totals: counts(sumBy(all, () => 'all')[0]?.[1] ?? zero) as PushPerformance['totals'],
    categories: sumBy(all, (c) => c.category).map(([category, t]) => ({
      category,
      ...counts(t),
    })) as PushPerformance['categories'],
    daily: sumBy(all, (c) => c.day).map(([day, t]) => ({
      day,
      ...counts(t),
    })) as PushPerformance['daily'],
    campaigns: campaigns!.results.slice(0, 20) as PushPerformance['campaigns'],
    retention: sumBy(all, (c) => c.stage).map(([stage, t]) => ({
      stage,
      ...counts(t),
      returned: t.returned ?? 0,
      retired: t.retired ?? 0,
    })) as PushPerformance['retention'],
    cups: cups!.results.slice(0, 20) as PushPerformance['cups'],
    nudges: nudges!.results as PushPerformance['nudges'],
    hasMore: campaigns!.results.length > 20 || (query.issues !== '1' && cups!.results.length > 20),
  };
}
