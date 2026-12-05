import type { IapStore } from '@offside/contracts';
import { ACQUISITION_WINDOW_MS, ACQUISITION_CONSENT_VERSION } from '@offside/contracts/acquisition';
import { REMOVE_ADS_PRODUCT_ID } from '@offside/contracts/cup';
import type { VerifiedPurchaseMetadata } from '../../iap/metadata.js';
import { refundGate, type RefundGate } from './refundEvents.js';
/** No entitlement mutation, item quantity, client display price or retroactive account assignment. */
export async function recordAdFreePurchase(
  db: D1Database,
  p: {
    store: IapStore;
    transactionId: string;
    profileId: string | null;
    consentProfileId: string;
    test: boolean;
    now: string;
    metadata: VerifiedPurchaseMetadata;
  },
) {
  const at = p.metadata.purchasedAt;
  await db
    .prepare(
      `INSERT INTO iap_ad_free_purchases
    (store,transaction_id,profile_id,product_id,test,created_at,purchased_at,price_milliunits,currency,storefront,first_touch_id,last_touch_id,refunded_at)
    SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,
      (SELECT s.id FROM acquisition_sessions s JOIN acquisition_consents c ON c.profile_id=s.profile_id
       WHERE s.profile_id=?3 AND c.version=?12 AND s.linked_at<=?7 AND s.received_at>=?11 AND s.received_at<=?7 ORDER BY s.received_at,s.id LIMIT 1),
      (SELECT s.id FROM acquisition_sessions s JOIN acquisition_consents c ON c.profile_id=s.profile_id
       WHERE s.profile_id=?3 AND c.version=?12 AND s.linked_at<=?7 AND s.received_at>=?11 AND s.received_at<=?7 ORDER BY s.received_at DESC,s.id DESC LIMIT 1),
      (SELECT refunded_at FROM iap_refund_markers WHERE store=?1 AND transaction_id=?2)
    WHERE EXISTS(SELECT 1 FROM acquisition_consents c JOIN profiles p ON p.id=c.profile_id
      WHERE c.profile_id=?13 AND c.version=?12 AND p.deleted_at IS NULL)
    ON CONFLICT(store,transaction_id) DO NOTHING`,
    )
    .bind(
      p.store,
      p.transactionId,
      p.profileId,
      REMOVE_ADS_PRODUCT_ID,
      p.test ? 1 : 0,
      p.now,
      at,
      p.metadata.priceMilliunits,
      p.metadata.currency,
      p.metadata.storefront,
      at ? new Date(Date.parse(at) - ACQUISITION_WINDOW_MS).toISOString() : null,
      ACQUISITION_CONSENT_VERSION,
      p.consentProfileId,
    )
    .run();
}

/**
 * 스토어 환불 표시. 아직 원장 줄이 없는 거래는 표시(iap_refund_markers)를 남겨 나중에 줄을 만들 때 환불로 넣고, 광고 제거 분석
 * 원장 · 계정 권한(T-11-849)은 끝낸다. T-11-862 gate(Apple 알림 순서 표시)를 주면 그사이 더 새 알림(환불 취소)을 받았을 때
 * 아무것도 바꾸지 않는다.
 */
export async function markPurchaseRefund(
  db: D1Database,
  store: IapStore,
  transactionId: string,
  now: string,
  gate?: RefundGate,
) {
  const g = refundGate(gate);
  await db.batch([
    db
      .prepare(
        `INSERT INTO iap_refund_markers (store,transaction_id,refunded_at) SELECT ?,?,? WHERE ${g.sql}
         ON CONFLICT DO NOTHING`,
      )
      .bind(store, transactionId, now, ...g.params),
    db
      .prepare(
        `UPDATE iap_ad_free_purchases SET refunded_at=coalesce(refunded_at,?) WHERE store=? AND transaction_id=? AND ${g.sql}`,
      )
      .bind(now, store, transactionId, ...g.params),
    // T-11-849 계정에 묶은 광고 제거 권한도 끝낸다.
    db
      .prepare(
        `UPDATE ad_free_entitlements SET revoked_at=coalesce(revoked_at,?) WHERE store=? AND transaction_id=? AND ${g.sql}`,
      )
      .bind(now, store, transactionId, ...g.params),
  ]);
}

/**
 * T-11-862 Apple 환불 취소(REFUND_REVERSED). 환불 표시를 지우고(나중에 만드는 원장 줄 · 권한이 환불로 들어가지 않게), 광고 제거 분석
 * 원장의 환불 시각과 계정 권한의 끝을 되돌린다. 광고 제거는 기간이 없는 권한이라 끝을 지우면 원래대로다. 값만 지우는 문장이라 같은
 * 알림을 다시 받아도 같고, 순서 표시가 이 알림일 때만 돈다. 되돌린 광고 제거 권한 · 원장 줄이 있으면 true.
 */
export async function reinstatePurchaseRefund(
  db: D1Database,
  store: IapStore,
  transactionId: string,
  gate: RefundGate,
) {
  const g = refundGate(gate);
  const [, ledger, entitlement] = await db.batch([
    db
      .prepare(`DELETE FROM iap_refund_markers WHERE store=? AND transaction_id=? AND ${g.sql}`)
      .bind(store, transactionId, ...g.params),
    db
      .prepare(
        `UPDATE iap_ad_free_purchases SET refunded_at=NULL
         WHERE store=? AND transaction_id=? AND refunded_at IS NOT NULL AND ${g.sql}`,
      )
      .bind(store, transactionId, ...g.params),
    db
      .prepare(
        `UPDATE ad_free_entitlements SET revoked_at=NULL
         WHERE store=? AND transaction_id=? AND revoked_at IS NOT NULL AND ${g.sql}`,
      )
      .bind(store, transactionId, ...g.params),
  ]);
  return !!(ledger?.meta.changes || entitlement?.meta.changes);
}
