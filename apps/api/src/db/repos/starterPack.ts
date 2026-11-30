import { OWNER_ITEMS, type OwnerItem } from '@offside/contracts';
import { starterPackItems } from '@offside/contracts/starter-pack';
import type { VerifiedPurchaseMetadata } from '../../iap/metadata.js';
import type { Db } from '../client.js';
import { grantItemStatement } from './itemShop.js';
import { refundGate, type RefundGate } from './refundEvents.js';

// T-11-770d 스타터팩(T-11-806 전 이름 첫 구매 묶음): 자격 · 지급 · 환불. 지급은 스토어 거래마다 원장 한 줄(starter_packs)이고, 그 줄을 넣은 요청만 세 가지
// 아이템을 같은 batch에서 준다(원장과 아이템이 따로 놀지 않는다). 자격은 프로필 인덱스로만 읽는다(원장을 훑지 않는다).

export type StarterEligibility = 'owned' | 'eligible';

/**
 * 이 구단주가 스타터팩을 살 수 있나. T-11-806부터 로그인한 구단주는 모두 한 번 산다(결제 이력 · 끝까지 뛴 은퇴 선수 · 대조군 조건을
 * 뺐다). 이미 산 구단주(환불한 거래 포함)만 owned다.
 */
export async function starterEligibilityOf(db: Db, profileId: string): Promise<StarterEligibility> {
  const row = await db.$client
    .prepare(`SELECT 1 AS owned FROM starter_packs WHERE profile_id = ? LIMIT 1`)
    .bind(profileId)
    .first<{ owned: number }>();
  return row ? 'owned' : 'eligible';
}

/** 이 거래를 받은 구단주(없으면 undefined). */
export const starterOfTransaction = (db: Db, store: string, transactionId: string) =>
  db.$client
    .prepare(
      `SELECT profile_id AS profileId FROM starter_packs WHERE store = ? AND transaction_id = ?`,
    )
    .bind(store, transactionId)
    .first<{ profileId: string }>();

const HAVE_SQL = `SELECT item, qty FROM owner_items WHERE profile_id = ?`;
const fold = (rows: readonly { item: string; qty: number }[]) => {
  const out = Object.fromEntries(OWNER_ITEMS.map((k) => [k, 0])) as Record<OwnerItem, number>;
  for (const r of rows) if (r.item in out) out[r.item as OwnerItem] = r.qty;
  return out;
};

/**
 * 확인한 스토어 거래로 묶음을 준다. 거래(store, transactionId)마다 원장 한 줄이라 같은 거래를 다시 보내면 원장도 아이템도
 * 그대로다. 다른 구단주가 받은 거래면 null, 아니면 지금 장수. 자격은 여기서 보지 않는다: 스토어가 승인한 유료 거래는 자격이
 * 그사이 바뀌었어도(다른 기기에서 먼저 샀어도) 약속한 묶음을 한 번 준다. 환불 알림이 먼저 온 거래(iap_refund_markers)는 줄만
 * 남기고 주지 않는다.
 */
export async function grantStarterPack(
  db: Db,
  p: {
    store: string;
    transactionId: string;
    profileId: string;
    version: string;
    test: boolean;
    now: string;
    grantId: string;
    metadata?: VerifiedPurchaseMetadata;
  },
): Promise<Record<OwnerItem, number> | null> {
  const d1 = db.$client;
  const reward = starterPackItems(p.version);
  const items = OWNER_ITEMS.filter((k) => (reward[k] ?? 0) > 0);
  // 이 요청이 넣은 줄일 때만(grant_id) 준다. 같은 거래의 다시 보내기 · 동시 요청은 줄을 넣지 못해 주지 않는다.
  const mine = {
    sql: `EXISTS (SELECT 1 FROM starter_packs
            WHERE store = ? AND transaction_id = ? AND grant_id = ? AND refunded_at IS NULL)`,
    params: [p.store, p.transactionId, p.grantId],
  };
  // T-11-862 환불 표시가 먼저 와 주지 않은 묶음은 revoked_json에 통째로 회수한 것으로 적는다(환불 취소 때 다 준다).
  const results = await d1.batch<{ profileId?: string; item: string; qty: number }>([
    d1
      .prepare(
        `INSERT INTO starter_packs (store, transaction_id, profile_id, version, test, grant_id, created_at,
           purchased_at, price_milliunits, currency, storefront, refunded_at, revoked_json)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11,
           (SELECT refunded_at FROM iap_refund_markers WHERE store = ?1 AND transaction_id = ?2),
           (SELECT ?12 FROM iap_refund_markers WHERE store = ?1 AND transaction_id = ?2))
         ON CONFLICT DO NOTHING`,
      )
      .bind(
        p.store,
        p.transactionId,
        p.profileId,
        p.version,
        p.test ? 1 : 0,
        p.grantId,
        p.now,
        p.metadata?.purchasedAt ?? null,
        p.metadata?.priceMilliunits ?? null,
        p.metadata?.currency ?? null,
        p.metadata?.storefront ?? null,
        JSON.stringify(Object.fromEntries(items.map((k) => [k, reward[k]]))),
      ),
    ...items.map((k) => grantItemStatement(d1, p.profileId, k, reward[k]!, p.now, mine)),
    d1
      .prepare(
        `SELECT profile_id AS profileId FROM starter_packs WHERE store = ? AND transaction_id = ?`,
      )
      .bind(p.store, p.transactionId),
    d1.prepare(HAVE_SQL).bind(p.profileId),
  ]);
  const owner = results.at(-2)?.results[0]?.profileId;
  if (owner !== p.profileId) return null;
  return fold(results.at(-1)?.results ?? []);
}

type RefundRow = {
  profileId: string;
  version: string;
  refundedAt: string | null;
  revoked: string | null;
};
const refundRow = (db: Db, store: string, transactionId: string) =>
  db.$client
    .prepare(
      `SELECT profile_id AS profileId, version, refunded_at AS refundedAt, revoked_json AS revoked
       FROM starter_packs WHERE store = ? AND transaction_id = ?`,
    )
    .bind(store, transactionId)
    .first<RefundRow>();

/**
 * 스토어가 환불한 묶음 거래를 닫는다. 거래마다 한 번만 처리하고, 그 판의 구성을 지금 가진 장수 안에서 아이템별로 회수한다
 * (이미 쓴 만큼은 남는다). 실제 회수한 장수를 revoked_json에 적는다. 묶음 거래가 아니면 false.
 * T-11-862 닫기 · 회수 장수 기록 · 회수가 한 batch다. 회수 문장은 닫기 UPDATE가 남긴 refund_op가 있을 때만 돌아, 중간에 실패하면
 * 아무것도 바뀌지 않고 다음 알림 · 다음 날 cron이 다시 처리한다. gate(Apple 알림 순서 표시)를 주면 그사이 더 새 알림(환불 취소)을
 * 받았을 때 닫지 않는다.
 */
export async function revokeStarterPack(
  db: Db,
  store: string,
  transactionId: string,
  now: string,
  gate?: RefundGate,
): Promise<boolean> {
  const d1 = db.$client;
  const row = await refundRow(db, store, transactionId);
  if (!row) return false;
  if (row.refundedAt) return true;
  const reward = starterPackItems(row.version);
  const take = OWNER_ITEMS.filter((k) => (reward[k] ?? 0) > 0);
  // 회수할 장수 = min(받은 장수, 지금 가진 장수). 같은 batch에서 먼저 그 장수를 원장에 적고, 이어서 아이템에서 뺀다.
  const have = (k: OwnerItem) =>
    `MIN(${Math.trunc(reward[k]!)}, COALESCE((SELECT qty FROM owner_items WHERE profile_id = ?1 AND item = '${k}'), 0))`;
  const op = crypto.randomUUID();
  const g = refundGate(gate);
  await d1.batch([
    d1
      .prepare(
        `UPDATE starter_packs SET refunded_at = ?2, refund_op = ?3,
           revoked_json = ${take.length ? `json_object(${take.map((k) => `'${k}', ${have(k)}`).join(', ')})` : 'NULL'}
         WHERE store = ?4 AND transaction_id = ?5 AND refunded_at IS NULL AND ${g.sql}`,
      )
      .bind(row.profileId, now, op, store, transactionId, ...g.params),
    ...take.map((k) =>
      d1
        .prepare(
          `UPDATE owner_items SET qty = qty - MIN(qty, ?), updated_at = ?
           WHERE profile_id = ? AND item = ?
             AND EXISTS (SELECT 1 FROM starter_packs WHERE store = ? AND transaction_id = ? AND refund_op = ?)`,
        )
        .bind(reward[k]!, now, row.profileId, k, store, transactionId, op),
    ),
  ]);
  return true;
}

export type StarterReinstate = 'reinstated' | 'open' | 'stale' | 'none';

/**
 * T-11-862 Apple 환불 취소(REFUND_REVERSED). 환불로 닫힌 묶음 거래를 다시 열고, 환불 때 실제로 회수한 장수(revoked_json)만
 * 돌려준다(환불 전에 써서 회수하지 못한 몫은 이미 구단주 손에 있다). 다시 여는 UPDATE와 반환이 한 batch이고 반환은 그 UPDATE가
 * 남긴 refund_op가 있을 때만 일어나, 같은 알림을 다시 받거나 동시에 받아도 한 번만 돌려준다. 열려 있으면 open, 묶음 거래가 아니면 none.
 * 환불한 거래도 owned라 보통 다시 살 수 없지만, 스토어가 다른 거래를 승인했으면 그 거래는 따로 받았다. 그래도 반환은 이 거래가
 * 회수당한 몫뿐이라 두 거래 값을 모두 낸 만큼만 남는다.
 */
export async function reinstateStarterPack(
  db: Db,
  store: string,
  transactionId: string,
  now: string,
  gate: RefundGate,
): Promise<StarterReinstate> {
  const d1 = db.$client;
  const row = await refundRow(db, store, transactionId);
  if (!row) return 'none';
  if (!row.refundedAt) return 'open';
  let back: Partial<Record<OwnerItem, number>> = {};
  try {
    back = row.revoked ? (JSON.parse(row.revoked) as Partial<Record<OwnerItem, number>>) : {};
  } catch {
    back = {};
  }
  const give = OWNER_ITEMS.filter((k) => Math.trunc(Number(back[k])) > 0);
  const op = crypto.randomUUID();
  const g = refundGate(gate);
  const guard = {
    sql: 'EXISTS (SELECT 1 FROM starter_packs WHERE store = ? AND transaction_id = ? AND refund_op = ?)',
    params: [store, transactionId, op],
  };
  const [moved] = await d1.batch([
    d1
      .prepare(
        `UPDATE starter_packs SET refunded_at = NULL, revoked_json = NULL, refund_op = ?
         WHERE store = ? AND transaction_id = ? AND refunded_at = ? AND ${g.sql}`,
      )
      .bind(op, store, transactionId, row.refundedAt, ...g.params),
    ...give.map((k) =>
      grantItemStatement(d1, row.profileId, k, Math.trunc(Number(back[k])), now, guard),
    ),
  ]);
  return moved?.meta.changes ? 'reinstated' : 'stale';
}
