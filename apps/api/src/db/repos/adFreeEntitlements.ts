// T-11-849 광고 제거 계정 권한(ad_free_entitlements). 로그인한 구단주가 앱에서 산 · 복원한 광고 제거 거래를 프로필에 묶는다.
import type { IapStore } from '@offside/contracts';
import type { Db } from '../client.js';

/**
 * 거래를 구단주에게 묶는다(처음이면 만들고, 이미 이 구단주 것이면 그대로). 다른 구단주에게 묶인 거래면 false.
 * 이미 환불 표시(iap_refund_markers)가 있는 거래는 끝난 권한으로 남긴다.
 */
export async function bindAdFree(
  db: Db,
  p: { store: IapStore; transactionId: string; profileId: string; test: boolean; now: string },
) {
  const d1 = db.$client;
  const [, owner] = await d1.batch<{ profile_id: string }>([
    d1
      .prepare(
        `INSERT INTO ad_free_entitlements (store, transaction_id, profile_id, test, created_at, revoked_at)
         VALUES (?1, ?2, ?3, ?4, ?5,
           (SELECT refunded_at FROM iap_refund_markers WHERE store = ?1 AND transaction_id = ?2))
         ON CONFLICT (store, transaction_id) DO NOTHING`,
      )
      .bind(p.store, p.transactionId, p.profileId, p.test ? 1 : 0, p.now),
    d1
      .prepare('SELECT profile_id FROM ad_free_entitlements WHERE store = ? AND transaction_id = ?')
      .bind(p.store, p.transactionId),
  ]);
  return owner?.results[0]?.profile_id === p.profileId;
}

/** 이 구단주에게 끝나지 않은 광고 제거 권한이 있나(ad_free_entitlements_profile_idx). batch에 넣을 수 있게 문장으로 돌려준다. */
export const adFreeOfStmt = (db: Db, profileId: string) =>
  db.$client
    .prepare(
      'SELECT 1 AS one FROM ad_free_entitlements WHERE profile_id = ? AND revoked_at IS NULL LIMIT 1',
    )
    .bind(profileId);

export async function hasAdFree(db: Db, profileId: string) {
  return !!(await adFreeOfStmt(db, profileId).first<{ one: number }>());
}
