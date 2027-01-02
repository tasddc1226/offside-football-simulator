import type { SeasonPassSeason } from '@offside/contracts';
import { OWNER_ITEMS, type OwnerItem } from '@offside/contracts/cup';
import { SEASON_GAUGE } from '@offside/contracts/season-gauge';
import {
  passRewardBetween,
  passSaleSeason,
  passSeasonFor,
  passTierOf,
} from '@offside/contracts/season-pass';
import type { Db } from '../client.js';
import { grantItemStatement } from './itemShop.js';

// T-11-511 시즌 패스. 규칙 · 단계표는 contracts season-pass-rules.ts. 패스 화면을 열 때와 사거나 받을 때만 부른다.

type PassRow = { season: number; claimed: number };

/**
 * 시즌별 진행도: 그 시즌 선수가 fullAge 이상에 은퇴한 커리어를 KST 날짜마다 dailyCap까지 센다(시즌 게이지와 같은 기준).
 * careers_profile_status_season_idx로 그 구단주의 은퇴 커리어만 읽는다.
 */
async function progressOf(db: Db, profileId: string, seasons: readonly number[]) {
  const out = new Map<number, number>(seasons.map((s) => [s, 0]));
  if (!seasons.length) return out;
  const { results } = await db.$client
    .prepare(
      `SELECT season, SUM(MIN(n, ?)) AS progress FROM (
         SELECT service_season AS season, date(retired_at, '+9 hours') AS d, COUNT(*) AS n
         FROM careers
         WHERE profile_id = ? AND status = 'retired' AND retire_age >= ?
           AND service_season IN (${seasons.map(() => '?').join(', ')})
         GROUP BY service_season, d
       ) GROUP BY season`,
    )
    .bind(SEASON_GAUGE.dailyCap, profileId, SEASON_GAUGE.fullAge, ...seasons)
    .all<{ season: number; progress: number }>();
  for (const r of results) out.set(r.season, r.progress);
  return out;
}

const ownedRows = async (db: Db, profileId: string) =>
  (
    await db.$client
      .prepare(
        `SELECT season, claimed FROM season_passes
         WHERE profile_id = ? AND refunded_at IS NULL ORDER BY season`,
      )
      .bind(profileId)
      .all<PassRow>()
  ).results;

/**
 * 패스 화면: 지금 시즌(사지 않았어도 진행도는 보인다) + 산 패스 가운데 아직 받을 단계가 남은 지난 시즌 · 미리 산 다음 시즌.
 */
export async function seasonPassesOf(
  db: Db,
  profileId: string,
  now: string,
): Promise<SeasonPassSeason[]> {
  const current = passSaleSeason(now);
  const rows = await ownedRows(db, profileId);
  const progress = await progressOf(db, profileId, [
    ...new Set([current, ...rows.filter((r) => r.season < current).map((r) => r.season)]),
  ]);
  const view = (season: number, row?: PassRow): SeasonPassSeason => {
    const p = progress.get(season) ?? 0;
    return {
      season,
      owned: !!row,
      progress: p,
      tier: passTierOf(p, season),
      claimed: row?.claimed ?? 0,
    };
  };
  const mine = new Map(rows.map((r) => [r.season, r]));
  return [
    view(current, mine.get(current)),
    ...rows
      .filter((r) => r.season !== current)
      .map((r) => view(r.season, r))
      .filter((v) => v.season > current || v.tier > v.claimed),
  ];
}

/** 이 거래로 연 패스의 구단주 · 시즌(없으면 undefined). */
export const passOfTransaction = (db: Db, store: string, transactionId: string) =>
  db.$client
    .prepare(
      `SELECT profile_id AS profileId, season FROM season_passes WHERE store = ? AND transaction_id = ?`,
    )
    .bind(store, transactionId)
    .first<{ profileId: string; season: number }>();

/**
 * 확인한 스토어 거래로 패스를 연다. 같은 거래를 다시 보내면 그 시즌을 그대로 돌려준다. 다른 구단주가 연 거래면 null.
 * 파는 시즌을 이미 가졌으면 다음 시즌 패스가 된다. 환불로 닫힌 시즌을 다시 사면 그 줄을 새 거래로 다시 연다(받은 단계는
 * 그대로라 같은 보상을 두 번 받지 않는다). 그때 받은 단계를 base_claimed에 남겨, 새 거래를 환불하면 그 뒤 단계만 회수한다(T-11-855).
 */
export async function openSeasonPass(
  db: Db,
  p: {
    profileId: string;
    store: string;
    transactionId: string;
    test: boolean;
    purchasedAt: string | null;
    now: string;
  },
): Promise<{ season: number } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const seen = await passOfTransaction(db, p.store, p.transactionId);
    if (seen) return seen.profileId === p.profileId ? { season: seen.season } : null;
    const owned = (await ownedRows(db, p.profileId)).map((r) => r.season);
    const season = passSeasonFor(p.now, owned);
    const r = await db.$client
      .prepare(
        `INSERT INTO season_passes (profile_id, season, store, transaction_id, test, claimed, purchased_at, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)
         ON CONFLICT (profile_id, season) DO UPDATE SET
           store = excluded.store, transaction_id = excluded.transaction_id, test = excluded.test,
           purchased_at = excluded.purchased_at, created_at = excluded.created_at, refunded_at = NULL,
           base_claimed = season_passes.claimed, revoked_json = NULL, refund_op = NULL, refund_event_ms = NULL
         WHERE season_passes.refunded_at IS NOT NULL
         ON CONFLICT DO NOTHING`,
      )
      .bind(p.profileId, season, p.store, p.transactionId, p.test ? 1 : 0, p.purchasedAt, p.now)
      .run();
    if (r.meta.changes) return { season };
    // 같은 시즌을 동시에 연 다른 거래가 먼저 들어갔거나 같은 거래가 동시에 왔다 — 다시 읽고 다음 시즌을 본다.
  }
  return null;
}

const NONE = (): Record<OwnerItem, number> =>
  Object.fromEntries(OWNER_ITEMS.map((k) => [k, 0])) as Record<OwnerItem, number>;

/**
 * 그 시즌 패스의 열린 단계 보상을 한꺼번에 받는다. 패스가 없거나 환불됐으면 null. 받을 게 없으면 모두 0. 받은 단계(claimed)를
 * 읽은 값 그대로일 때만 올리고, 이 batch가 올렸을 때만(claim_id) 아이템을 준다 — 동시에 두 번 눌러도 한 번만 받는다.
 */
export async function claimSeasonPass(
  db: Db,
  profileId: string,
  season: number,
  now: string,
): Promise<Record<OwnerItem, number> | null> {
  const d1 = db.$client;
  for (let attempt = 0; attempt < 2; attempt++) {
    const row = await d1
      .prepare(
        `SELECT claimed FROM season_passes WHERE profile_id = ? AND season = ? AND refunded_at IS NULL`,
      )
      .bind(profileId, season)
      .first<{ claimed: number }>();
    if (!row) return null;
    const tier = passTierOf((await progressOf(db, profileId, [season])).get(season) ?? 0, season);
    if (tier <= row.claimed) return NONE();
    const reward = passRewardBetween(row.claimed, tier, season);
    const claimId = crypto.randomUUID();
    const guard = {
      sql: 'EXISTS (SELECT 1 FROM season_passes WHERE profile_id = ? AND season = ? AND claim_id = ?)',
      params: [profileId, season, claimId],
    };
    const [moved] = await d1.batch([
      d1
        .prepare(
          `UPDATE season_passes SET claimed = ?, claim_id = ?
           WHERE profile_id = ? AND season = ? AND claimed = ? AND refunded_at IS NULL`,
        )
        .bind(tier, claimId, profileId, season, row.claimed),
      ...OWNER_ITEMS.filter((k) => reward[k]).map((k) =>
        grantItemStatement(d1, profileId, k, reward[k]!, now, guard),
      ),
    ]);
    if (!moved?.meta.changes) continue;
    return { ...NONE(), ...reward };
  }
  return NONE();
}

/**
 * T-11-1018 패스를 연 바로 뒤 열린 단계 보상을 넣는다. 전엔 '받기'를 눌러야 해서 산 뒤에도 강화권이 없다는 문의가 왔다.
 * 미리 산 다음 시즌 패스는 그 시즌이 열린 뒤 화면에서 받는다. 실패해도 구매는 그대로고, 화면의 '받기'가 남아 있다.
 */
export async function claimOnOpen(db: Db, profileId: string, season: number, now: string) {
  if (season !== passSaleSeason(now)) return;
  await claimSeasonPass(db, profileId, season, now).catch((e: unknown) => {
    console.error(JSON.stringify({ job: 'pass-auto-claim', error: String(e).slice(0, 200) }));
  });
}

/** 환불 회수 결과. fresh = 이번 호출이 닫았다(같은 거래를 다시 받으면 false). 패스 거래가 아니면 null. */
export type PassRevoke = { fresh: boolean; profileId: string; test: boolean } | null;

type RefundRow = {
  profileId: string;
  season: number;
  claimed: number;
  base: number;
  test: number;
  refundedAt: string | null;
  revoked: string | null;
  eventMs: number | null;
};
const refundRow = (db: Db, store: string, transactionId: string) =>
  db.$client
    .prepare(
      `SELECT profile_id AS profileId, season, claimed, base_claimed AS base, test, refunded_at AS refundedAt,
         revoked_json AS revoked, refund_event_ms AS eventMs
       FROM season_passes WHERE store = ? AND transaction_id = ?`,
    )
    .bind(store, transactionId)
    .first<RefundRow>();

/** 이 줄에 이미 같은 때거나 더 나중의 Apple 알림을 적용했다(다시 온 옛 알림). */
const stale = (row: RefundRow, eventMs: number | undefined) =>
  eventMs !== undefined && row.eventMs !== null && eventMs <= row.eventMs;

/**
 * 스토어가 환불한 패스 거래를 닫는다. 거래마다 한 번만 처리하고, 이 거래로 받은 아이템(base_claimed 다음 단계부터 claimed까지)을
 * 지금 가진 장수 안에서 회수한다(이미 쓴 만큼은 남는다 — 소모성 환불과 같다). 닫기 · 실제로 뺀 장수 기록(revoked_json) · 회수가
 * 한 batch라 중간에 실패하면 아무것도 바뀌지 않고 다음 알림 · 다음 날 cron이 다시 처리한다.
 * T-11-855: 환불 → 재구매 → 재환불에서 첫 거래 몫(이미 회수함)을 다시 빼지 않는다. eventMs(Apple 알림 서명 시각)를 주면 이미
 * 적용한 환불 취소보다 옛 환불 알림(재전송)은 건너뛴다.
 */
export async function revokeSeasonPass(
  db: Db,
  store: string,
  transactionId: string,
  now: string,
  eventMs?: number,
): Promise<PassRevoke> {
  const d1 = db.$client;
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await refundRow(db, store, transactionId);
    if (!row) return null;
    const seen = { fresh: false, profileId: row.profileId, test: !!row.test };
    if (row.refundedAt || stale(row, eventMs)) return seen;
    const got = passRewardBetween(Math.min(row.base, row.claimed), row.claimed, row.season);
    const take = OWNER_ITEMS.filter((k) => (got[k] ?? 0) > 0);
    // 회수할 장수 = min(받은 장수, 지금 가진 장수). 같은 batch에서 먼저 그 장수를 적고, 이어서 아이템에서 뺀다(revokeStarterPack과 같다).
    const have = (k: OwnerItem) =>
      `MIN(${Math.trunc(got[k]!)}, COALESCE((SELECT qty FROM owner_items WHERE profile_id = ?1 AND item = '${k}'), 0))`;
    const op = crypto.randomUUID();
    const [closed] = await d1.batch([
      d1
        .prepare(
          `UPDATE season_passes SET refunded_at = ?2, refund_op = ?3, refund_event_ms = COALESCE(?4, refund_event_ms),
             revoked_json = ${take.length ? `json_object(${take.map((k) => `'${k}', ${have(k)}`).join(', ')})` : 'NULL'}
           WHERE store = ?5 AND transaction_id = ?6 AND refunded_at IS NULL AND claimed = ?7 AND base_claimed = ?8
             AND (?4 IS NULL OR refund_event_ms IS NULL OR refund_event_ms < ?4)`,
        )
        .bind(row.profileId, now, op, eventMs ?? null, store, transactionId, row.claimed, row.base),
      ...take.map((k) =>
        d1
          .prepare(
            `UPDATE owner_items SET qty = qty - MIN(qty, ?), updated_at = ?
             WHERE profile_id = ? AND item = ?
               AND EXISTS (SELECT 1 FROM season_passes WHERE store = ? AND transaction_id = ? AND refund_op = ?)`,
          )
          .bind(got[k]!, now, row.profileId, k, store, transactionId, op),
      ),
    ]);
    if (closed?.meta.changes) return { ...seen, fresh: true };
    // 그사이 단계를 받았거나 같은 알림이 동시에 왔다 — 다시 읽는다.
  }
  const last = await refundRow(db, store, transactionId);
  return last ? { fresh: false, profileId: last.profileId, test: !!last.test } : null;
}

export type PassReinstate = 'reinstated' | 'open' | 'stale' | 'none';

/**
 * T-11-855 Apple 환불 취소(REFUND_REVERSED). 그 거래로 닫힌 패스를 다시 열고, 환불 때 실제로 회수한 장수(revoked_json)만 돌려준다.
 * 받은 단계(claimed)는 그대로라 다시 받게 하지 않는다 — 이미 쓴 아이템까지 새로 주지 않기 위해서다. 다시 여는 UPDATE와 반환이 한
 * batch이고 반환은 그 UPDATE가 남긴 refund_op가 있을 때만 일어나, 같은 알림을 다시 받거나 동시에 받아도 한 번만 돌려준다.
 * eventMs(알림 서명 시각)를 적어 두어, 그보다 옛 환불 알림이 늦게 다시 와도 다시 닫지 않는다. 패스가 열려 있으면(환불보다 취소가
 * 먼저 왔으면) 시각만 적는다(open). 환불 뒤 다른 거래로 다시 산 줄은 거래 id가 바뀌어 none이다.
 */
export async function reinstateSeasonPass(
  db: Db,
  store: string,
  transactionId: string,
  now: string,
  eventMs: number,
): Promise<PassReinstate> {
  const d1 = db.$client;
  for (let attempt = 0; attempt < 2; attempt++) {
    const row = await refundRow(db, store, transactionId);
    if (!row) return 'none';
    if (stale(row, eventMs)) return 'stale';
    if (!row.refundedAt) {
      await d1
        .prepare(
          `UPDATE season_passes SET refund_event_ms = ?
           WHERE store = ? AND transaction_id = ? AND refunded_at IS NULL
             AND (refund_event_ms IS NULL OR refund_event_ms < ?)`,
        )
        .bind(eventMs, store, transactionId, eventMs)
        .run();
      return 'open';
    }
    let back: Partial<Record<OwnerItem, number>> = {};
    try {
      back = row.revoked ? (JSON.parse(row.revoked) as Partial<Record<OwnerItem, number>>) : {};
    } catch {
      back = {};
    }
    const give = OWNER_ITEMS.filter((k) => Math.trunc(Number(back[k])) > 0);
    const op = crypto.randomUUID();
    const guard = {
      sql: 'EXISTS (SELECT 1 FROM season_passes WHERE store = ? AND transaction_id = ? AND refund_op = ?)',
      params: [store, transactionId, op],
    };
    const [moved] = await d1.batch([
      d1
        .prepare(
          `UPDATE season_passes SET refunded_at = NULL, revoked_json = NULL, refund_op = ?, refund_event_ms = ?
           WHERE store = ? AND transaction_id = ? AND refunded_at = ?
             AND (refund_event_ms IS NULL OR refund_event_ms < ?)`,
        )
        .bind(op, eventMs, store, transactionId, row.refundedAt, eventMs),
      ...give.map((k) =>
        grantItemStatement(d1, row.profileId, k, Math.trunc(Number(back[k])), now, guard),
      ),
    ]);
    if (moved?.meta.changes) return 'reinstated';
  }
  return 'stale';
}
