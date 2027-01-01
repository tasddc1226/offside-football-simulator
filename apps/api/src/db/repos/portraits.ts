import type { PortraitInput } from '@offside/contracts';

const month = (now: string) => new Date(Date.parse(now) + 9 * 3600000).toISOString().slice(0, 7);
export const memberPortraits = (db: D1Database, now: string, owner?: string) =>
  db
    .prepare(
      `INSERT OR IGNORE INTO portrait_grants(profile_id,period,qty)
    SELECT profile_id,?,2 FROM memberships WHERE until>? ${owner ? 'AND profile_id=?' : ''}
    AND EXISTS(SELECT 1 FROM profiles WHERE id=memberships.profile_id AND deleted_at IS NULL)`,
    )
    .bind(month(now), now, ...(owner ? [owner] : []));

/** 시즌을 하나라도 올린 커리어(c)인가. 은퇴한 지 오래된 선수는 시즌이 묶음에 있다(T-11-1015). */
export const HAS_SEASON = `(EXISTS(SELECT 1 FROM career_seasons s WHERE s.career_id=c.id)
    OR EXISTS(SELECT 1 FROM career_season_packs s WHERE s.career_id=c.id))`;
export const firstPortrait = (db: D1Database, id: string) =>
  db
    .prepare(
      `INSERT OR IGNORE INTO portrait_grants(profile_id,period,qty)
  SELECT ?1,'first',1 WHERE EXISTS(SELECT 1 FROM careers c WHERE c.profile_id=?1
  AND ${HAS_SEASON})`,
    )
    .bind(id);

// A pending reservation counts until completion or timeout. Refunds reduce the paid ledger,
// never the gift balance. DELETE is restricted to jobs with no output.
const balances = `SELECT
  coalesce((SELECT qty FROM owner_items WHERE profile_id=?1 AND item='portrait'),0)
    -(SELECT count(*) FROM portrait_renders WHERE profile_id=?1 AND kind='paid') paid,
  coalesce((SELECT sum(qty) FROM portrait_grants WHERE profile_id=?1),0)
    -(SELECT count(*) FROM portrait_renders WHERE profile_id=?1 AND kind='gift') gift,
  (SELECT count(*) FROM portrait_renders WHERE profile_id=?1) version,
  EXISTS(SELECT 1 FROM portrait_renders WHERE profile_id=?1 AND image IS NULL) busy`;
// Shop counts only. The vault remains the only route that returns a player's renders.
export async function portraitTickets(db: D1Database, id: string) {
  const b = await db.prepare(balances).bind(id).first<{ paid: number; gift: number }>();
  return Math.max(0, b?.paid ?? 0) + Math.max(0, b?.gift ?? 0);
}
export async function library(db: D1Database, id: string, offset: number) {
  const [balance, rows] = await db.batch([
    db.prepare(balances).bind(id),
    db
      .prepare(
        `SELECT id,image,kind='paid' AND NOT EXISTS(SELECT 1 FROM portrait_renders t WHERE t.profile_id=?1 AND t.retry_of=r.id) AS canRetry
      FROM portrait_renders r WHERE profile_id=?1 AND image IS NOT NULL AND image<>'' ORDER BY created DESC,id DESC LIMIT 7 OFFSET ?2`,
      )
      .bind(id, offset),
  ]);
  const b = balance!.results[0] as { paid: number; gift: number; version: number; busy: number };
  const entries = rows!.results as { id: string; image: string; canRetry: number }[];
  return {
    ...b,
    busy: !!b.busy,
    more: entries.length > 6,
    entries: entries.slice(0, 6).map((e) => ({ ...e, canRetry: !!e.canRetry })),
  };
}
export function expirePortraits(db: D1Database, id: string, now: string) {
  return db
    .prepare('DELETE FROM portrait_renders WHERE profile_id=? AND image IS NULL AND created<?')
    .bind(id, new Date(Date.parse(now) - 180000).toISOString());
}
export async function reservePortrait(
  db: D1Database,
  id: string,
  key: string,
  now: string,
  source: string,
  input: PortraitInput,
) {
  const { kind, retryOf, version } = input;
  if ((kind === 'retry') !== Boolean(retryOf)) return false;
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO portrait_renders(profile_id,id,created,kind,source,retry_of)
 SELECT ?1,?2,?3,?4,?5,?6 FROM (${balances}) WHERE NOT busy AND version=?7 AND (
 (?4='gift' AND gift>0) OR (?4='paid' AND paid>0 AND gift<=0) OR
 (?4='retry' AND EXISTS(SELECT 1 FROM portrait_renders WHERE profile_id=?1 AND id=?6 AND source=?5 AND kind='paid' AND image IS NOT NULL AND image<>'')))`,
    )
    .bind(id, key, now, kind, source, retryOf ?? null, version)
    .run();
  return result.meta.changes === 1;
}

// D1 batches are atomic. Leave the ledger row in place so balances and retries never reset.
export async function moveToTrash(db: D1Database, owner: string, id: string, now: string) {
  const expires = new Date(Date.parse(now) + 7 * 86400000).toISOString();
  const [copy] = await db.batch([
    db
      .prepare(
        `INSERT INTO portrait_trash(profile_id,id,expires,image,source,reported)
 SELECT profile_id,id,?,image,source,reported FROM portrait_renders WHERE profile_id=? AND id=? AND image<>''`,
      )
      .bind(expires, owner, id),
    db
      .prepare(
        "UPDATE portrait_renders SET image='',source='',reported=NULL WHERE profile_id=? AND id=? AND image<>''",
      )
      .bind(owner, id),
  ]);
  return copy!.meta.changes === 1;
}
export async function restoreTrash(
  db: D1Database,
  owner: string,
  id: string,
  expires: string,
  now: string,
) {
  const [restored] = await db.batch([
    db
      .prepare(
        `UPDATE portrait_renders SET (image,source,reported)=(SELECT image,source,reported FROM portrait_trash WHERE profile_id=?1 AND id=?2)
 WHERE profile_id=?1 AND id=?2 AND image='' AND EXISTS(SELECT 1 FROM portrait_trash WHERE profile_id=?1 AND id=?2 AND expires=?3 AND expires>?4)`,
      )
      .bind(owner, id, expires, now),
    db
      .prepare(
        "DELETE FROM portrait_trash WHERE profile_id=?1 AND id=?2 AND expires=?3 AND expires>?4 AND EXISTS(SELECT 1 FROM portrait_renders WHERE profile_id=?1 AND id=?2 AND image<>'')",
      )
      .bind(owner, id, expires, now),
  ]);
  return restored!.meta.changes === 1;
}
export function purgeTrash(db: D1Database, now: string) {
  return db
    .prepare(
      'DELETE FROM portrait_trash WHERE rowid IN (SELECT rowid FROM portrait_trash WHERE expires<=? ORDER BY expires LIMIT 100)',
    )
    .bind(now)
    .run();
}
