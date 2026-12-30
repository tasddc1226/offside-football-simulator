import {
  COMPLETION_STAMP,
  stampGroup,
  stampShown,
  type StampResult,
  type StampRules,
} from '@offside/contracts/completion-stamp';
import { sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { kstWeekStart } from '../../time.js';
import type { Db } from '../client.js';
import { rawItem } from './batch.js';

// T-11-1004 완주 도장. 규칙은 contracts completion-stamp.ts, 켜고 끄는 법과 측정 쿼리는 docs/operations/completion-stamps.md.
// 모든 쓰기는 앞 문장이 한 줄을 바꿨을 때만(changes() = 1) 이어진다 — batch 안에서 순서를 바꾸거나 사이에 다른 쓰기를 넣지 않는다.

export type StampRow = {
  kind: string | null;
  shown: number | null;
  have: number | null;
  linked: number;
};

const LINKED = sql.raw('(p.google_sub IS NOT NULL OR p.apple_sub IS NOT NULL)');

/**
 * 첫 은퇴를 저장하는 batch에 넣을 문장. 커리어를 은퇴로 바꾸는 UPDATE보다 앞에 둔다(retired_at이 비어 있어야 첫 은퇴다). 같은 은퇴가
 * 두 번 · 동시에 와도 뒤의 것은 retired_at과 기록의 UNIQUE(ref)에 걸려 아무것도 쓰지 않는다.
 */
export function stampStatements(
  db: Db,
  p: { careerId: string; profileId: string; rules: StampRules; now: string },
): BatchItem<'sqlite'>[] {
  const { careerId, now, rules } = p;
  const week = kstWeekStart(now);
  const shown = stampShown(rules, p.profileId) ? 1 : 0;
  return [
    rawItem(
      db,
      sql`INSERT INTO completion_stamp_log (profile_id, kind, ref, grp, shown, have, qty, created_at)
      SELECT profile_id, kind, id, ${stampGroup(p.profileId)}, ${shown},
             CASE kind WHEN 'grant' THEN 0 WHEN 'stamp' THEN stamps + 1 ELSE stamps END,
             CASE WHEN kind = 'grant' THEN ${shown} ELSE 0 END, ${now}
      FROM (SELECT c.id, c.profile_id, coalesce(s.stamps, 0) AS stamps,
                   CASE WHEN s.week = ${week} AND s.week_grants >= ${rules.weekCap} THEN 'capped'
                        WHEN coalesce(s.stamps, 0) + 1 >= ${rules.need} THEN 'grant'
                        ELSE 'stamp' END AS kind
              FROM careers c JOIN profiles p ON p.id = c.profile_id
              LEFT JOIN completion_stamps s ON s.profile_id = c.profile_id
             WHERE c.id = ${careerId} AND c.retired_at IS NULL AND c.hidden = 0
               AND c.service_season >= ${COMPLETION_STAMP.fromSeason} AND ${LINKED}
               AND NOT EXISTS (SELECT 1 FROM daily_runs d WHERE d.run_id = c.id))
      WHERE true ON CONFLICT DO NOTHING`,
    ),
    rawItem(
      db,
      sql`INSERT INTO completion_stamps
        (profile_id, stamps, total, week, week_grants, sure_left, held, updated_at)
      SELECT profile_id, have, kind <> 'capped', CASE WHEN kind = 'grant' THEN ${week} END, kind = 'grant',
             kind = 'grant' AND shown = 1, kind = 'grant' AND shown = 0, ${now}
        FROM completion_stamp_log WHERE ref = ${careerId} AND changes() = 1
      ON CONFLICT (profile_id) DO UPDATE SET
        stamps = excluded.stamps,
        total = total + excluded.total,
        week_grants = CASE WHEN excluded.week IS NULL THEN week_grants
                           WHEN week = excluded.week THEN week_grants + 1 ELSE 1 END,
        week = coalesce(excluded.week, week),
        sure_left = sure_left + excluded.sure_left,
        held = held + excluded.held,
        updated_at = excluded.updated_at`,
    ),
    rawItem(
      db,
      sql`INSERT INTO owner_items (profile_id, item, qty, updated_at)
      SELECT profile_id, 'scout', qty, ${now} FROM completion_stamp_log
       WHERE ref = ${careerId} AND qty > 0 AND changes() = 1
      ON CONFLICT (profile_id, item) DO UPDATE SET qty = qty + excluded.qty, updated_at = excluded.updated_at`,
    ),
  ];
}

const stampRowSql = (careerId: string) => sql`SELECT l.kind, l.shown, l.have, ${LINKED} AS linked
    FROM careers c JOIN profiles p ON p.id = c.profile_id
    LEFT JOIN completion_stamp_log l ON l.ref = c.id WHERE c.id = ${careerId}`;

/** 이 커리어의 도장 기록과 로그인 여부. 은퇴 batch의 마지막 문장. */
export const stampRowItem = (db: Db, careerId: string) => rawItem(db, stampRowSql(careerId), 'all');

/** 다시 보낸 은퇴에서 그때 센 기록을 읽는다. */
export const stampRowOf = async (db: Db, careerId: string) =>
  (await db.all<StampRow>(stampRowSql(careerId)))[0];

/** 은퇴 응답에 실을 결과. 열리지 않은 계정 · 세지 않은 은퇴면 undefined(화면에 아무것도 없다). */
export function stampResultOf(
  row: StampRow | undefined,
  rules: StampRules,
  profileId: string,
  first: boolean,
): StampResult | undefined {
  if (!row || !stampShown(rules, profileId)) return undefined;
  const { need } = rules;
  if (!row.kind) return first && !row.linked ? { state: 'guest', have: 0, need } : undefined;
  if (!row.shown) return undefined;
  if (row.kind === 'grant') return { state: 'grant', have: need, need };
  return {
    state: row.kind === 'capped' ? 'capped' : 'stamp',
    have: Math.min(row.have ?? 0, need),
    need,
  };
}

/**
 * 나중에 연 절반에게 밀린 확정권을 준다. 계정마다 평생 한 번(기록 ref 'release:<프로필>'이 UNIQUE), releaseMax장까지. 도장은 이어 센다.
 */
export const releaseStatements = (d1: D1Database, profileId: string, now: string) => {
  const ref = `release:${profileId}`;
  return [
    d1
      .prepare(
        `INSERT INTO completion_stamp_log (profile_id, kind, ref, grp, shown, have, qty, created_at)
         SELECT profile_id, 'release', ?1, ?2, 1, stamps, min(held, ${COMPLETION_STAMP.releaseMax}), ?3
           FROM completion_stamps WHERE profile_id = ?4 AND held > 0 AND released_at IS NULL
         ON CONFLICT DO NOTHING`,
      )
      .bind(ref, stampGroup(profileId), now, profileId),
    d1
      .prepare(
        `UPDATE completion_stamps SET sure_left = sure_left + min(held, ${COMPLETION_STAMP.releaseMax}),
           held = 0, released_at = ?1, updated_at = ?1
         WHERE profile_id = ?2 AND changes() = 1`,
      )
      .bind(now, profileId),
    d1
      .prepare(
        `INSERT INTO owner_items (profile_id, item, qty, updated_at)
         SELECT profile_id, 'scout', qty, ?1 FROM completion_stamp_log WHERE ref = ?2 AND changes() = 1
         ON CONFLICT (profile_id, item) DO UPDATE SET qty = qty + excluded.qty, updated_at = excluded.updated_at`,
      )
      .bind(now, ref),
  ];
};

/** 도장 확정 한 장을 쓴 것으로 적는다. scout_pity를 고치는 문장(이번 장의 mode) 바로 뒤에 둔다. */
export const useStampStatements = (d1: D1Database, profileId: string, now: string) => [
  d1
    .prepare(
      `UPDATE completion_stamps SET sure_left = sure_left - 1, sure_used = sure_used + 1, updated_at = ?1
       WHERE profile_id = ?2 AND sure_left > 0 AND changes() = 1
         AND EXISTS (SELECT 1 FROM scout_pity WHERE profile_id = ?2 AND mode = 'stamp' AND updated_at = ?1)`,
    )
    .bind(now, profileId),
  d1
    .prepare(
      `INSERT INTO completion_stamp_log (profile_id, kind, grp, shown, have, qty, created_at)
       SELECT profile_id, 'use', ?1, 1, stamps, 1, ?2 FROM completion_stamps
        WHERE profile_id = ?3 AND changes() = 1`,
    )
    .bind(stampGroup(profileId), now, profileId),
];
