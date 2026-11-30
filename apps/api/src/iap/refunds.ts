import { REMOVE_ADS_PRODUCT_ID } from '@offside/contracts/cup';
import { MEMBERSHIP_PRODUCT_ID, type MembershipOffer } from '@offside/contracts/membership';
import { SEASON_PASS_PRODUCT_ID } from '@offside/contracts/season-pass';
import { STARTER_PACK_PRODUCT_ID } from '@offside/contracts/starter-pack';
import { markPurchaseRefund } from '../db/repos/adFreePurchases.js';
// ───────── 인앱 상품 환불 회수 (T-11-215) ─────────
// 소모성 상품을 환불받고도 아이템을 계속 쓰지 못하게, 스토어가 알려 준 환불 거래의 아이템을 회수한다(이용약관 1항).
// Apple은 App Store 서버 알림(REFUND)을 바로 받고, Google은 매일 cron이 무효화된 구매 목록을 읽는다. 회수는 거래마다 한 번이고
// 지금 가진 장수 안에서만 뺀다(repos/iap.ts revokeIapPurchase).
import { recordBillingAlert } from './alerts.js';
import { DEFAULT_BUNDLE_ID } from '../auth/apple-id-token.js';
import type { Db } from '../db/client.js';
import { revokeIapPurchase, type IapRevoke } from '../db/repos/iap.js';
import { reinstateSeasonPass, revokeSeasonPass } from '../db/repos/seasonPass.js';
import { revokeStarterPack } from '../db/repos/starterPack.js';
import type { Bindings } from '../env.js';
import { APPLE_ROOT_G3_SHA256, verifyAppleNotification, verifyAppleTransaction } from './apple.js';
import { listVoidedPurchases } from './google.js';
import { handleAppleMembershipNotice } from './membership.js';

const log = (job: string, fields: Record<string, unknown>) =>
  console.log(JSON.stringify({ level: 'info', job, ...fields }));

/** 회수 결과 로그(선수명·토큰 원문 없이 거래 id 끝자리만). */
const summary = (r: IapRevoke) =>
  r.found ? { already: r.already, item: r.item, qty: r.qty, revoked: r.revoked } : { found: false };

/** Apple 거래의 offerType을 매출 집계의 할인 종류로. 신규 구독자 할인(1) · 윈백(4)만 할인가로 센다. */
export const appleOffer = (offerType: number | undefined): MembershipOffer | null =>
  offerType === 1 ? 'intro' : offerType === 4 ? 'winback' : null;

export type AppleNotifyResult = 'invalid' | 'ignored' | 'revoked' | 'reinstated' | 'member';

/**
 * App Store 서버 알림 한 건. 서명이 맞지 않으면 invalid(400), 다른 앱이거나 환불이 아니면 ignored, 환불이면 회수.
 * appleRoot는 테스트만 바꾼다.
 */
export async function handleAppleNotification(
  env: Bindings,
  db: Db,
  signedPayload: string,
  now: string,
  appleRoot = APPLE_ROOT_G3_SHA256,
): Promise<AppleNotifyResult> {
  const note = await verifyAppleNotification(signedPayload, appleRoot);
  if (!note) return 'invalid';
  if (note.data?.bundleId !== (env.APPLE_BUNDLE_ID ?? DEFAULT_BUNDLE_ID)) return 'ignored';
  if (env.BILLING_ALERTS_ENABLED === '1') {
    if (note.notificationType === 'TEST' && note.notificationUUID) {
      await recordBillingAlert(
        env,
        {
          store: 'apple',
          transactionId: note.notificationUUID,
          kind: 'test',
          productId: 'Store notification test',
          test: true,
        },
        now,
      );
    } else if (
      ['ONE_TIME_CHARGE', 'SUBSCRIBED', 'DID_RENEW', 'REFUND', 'REFUND_REVERSED'].includes(
        note.notificationType ?? '',
      ) &&
      note.data?.signedTransactionInfo
    ) {
      const tx = await verifyAppleTransaction(note.data.signedTransactionInfo, appleRoot);
      if (
        !tx ||
        tx.bundleId !== (env.APPLE_BUNDLE_ID ?? DEFAULT_BUNDLE_ID) ||
        !tx.transactionId ||
        !tx.productId ||
        !['Production', 'Sandbox'].includes(tx.environment ?? '') ||
        tx.environment !== note.data.environment
      )
        return 'invalid';
      await recordBillingAlert(
        env,
        {
          store: 'apple',
          transactionId: String(tx.transactionId),
          kind:
            note.notificationType === 'REFUND'
              ? 'refund'
              : note.notificationType === 'REFUND_REVERSED'
                ? 'reversal'
                : note.notificationType === 'DID_RENEW'
                  ? 'renewal'
                  : 'purchase',
          productId: tx.productId,
          test: tx.environment === 'Sandbox',
          offer: tx.productId === MEMBERSHIP_PRODUCT_ID ? appleOffer(tx.offerType) : null,
        },
        now,
      );
    }
  }
  // T-11-512 멤버십 구독 알림(가입 · 갱신 · 유예 · 만료 · 환불 · 자동 갱신 끄기)은 구독 기간을 고친다.
  if (note.data.signedTransactionInfo) {
    const tx = await verifyAppleTransaction(note.data.signedTransactionInfo, appleRoot);
    if (
      tx?.bundleId === (env.APPLE_BUNDLE_ID ?? DEFAULT_BUNDLE_ID) &&
      (await handleAppleMembershipNotice(env, db, tx, note.data.signedRenewalInfo, now, appleRoot))
    )
      return 'member';
  }
  // 알림 서명 시각. 같은 알림의 재전송은 같은 값이라 환불 · 환불 취소가 늦게 다시 와도 순서를 지킨다.
  const eventMs = typeof note.signedDate === 'number' ? note.signedDate : Date.parse(now);
  // T-11-855 환불 취소: 그 거래로 닫힌 시즌 패스를 다시 열고 회수했던 장수만 돌려준다(같은 알림을 다시 받아도 한 번).
  // 결제 알림(위, 'reversal')은 상품과 상관없이 남아 운영자가 소모성 · 다시 산 패스의 취소도 본다.
  if (note.notificationType === 'REFUND_REVERSED' && note.data.signedTransactionInfo) {
    const tx = await verifyAppleTransaction(note.data.signedTransactionInfo, appleRoot);
    if (
      !tx?.transactionId ||
      tx.bundleId !== (env.APPLE_BUNDLE_ID ?? DEFAULT_BUNDLE_ID) ||
      (note.data.environment !== undefined && tx.environment !== note.data.environment)
    )
      return 'invalid';
    const id = String(tx.transactionId);
    const r = await reinstateSeasonPass(db, 'apple', id, now, eventMs);
    if (r === 'reinstated') {
      await db.$client
        .prepare('DELETE FROM iap_refund_markers WHERE store = ? AND transaction_id = ?')
        .bind('apple', id)
        .run();
      log('pass-refund-reversed', { store: 'apple', tx: id.slice(-6) });
      return 'reinstated';
    }
    // 환불 뒤 다른 거래로 다시 산 패스의 취소는 두 번 낸 셈이다 — 운영자가 보상하도록 경고로 남긴다.
    if (r === 'none' && tx.productId === SEASON_PASS_PRODUCT_ID)
      console.warn(
        JSON.stringify({ level: 'warn', job: 'pass-refund-reversed-orphan', tx: id.slice(-6) }),
      );
    log('iap-apple-notify', { type: note.notificationType, handled: false, pass: r });
    return 'ignored';
  }
  if (note.notificationType !== 'REFUND' || !note.data.signedTransactionInfo) {
    log('iap-apple-notify', { type: note.notificationType ?? null, handled: false });
    return 'ignored';
  }
  const tx = await verifyAppleTransaction(note.data.signedTransactionInfo, appleRoot);
  if (!tx?.transactionId) return 'invalid';
  await markPurchaseRefund(
    db.$client,
    'apple',
    String(
      tx.productId === REMOVE_ADS_PRODUCT_ID
        ? (tx.originalTransactionId ?? tx.transactionId)
        : tx.transactionId,
    ),
    now,
  );
  // T-11-511 시즌 패스 거래면 패스를 닫고 그 패스로 받은 아이템을 회수한다.
  const pass = await revokeSeasonPass(db, 'apple', String(tx.transactionId), now, eventMs);
  if (pass) {
    if (pass.fresh) log('pass-refund', { store: 'apple', tx: String(tx.transactionId).slice(-6) });
    return 'revoked';
  }
  // T-11-770d 첫 구매 묶음 거래면 그 판의 구성을 가진 만큼 회수한다.
  if (await revokeStarterPack(db, 'apple', String(tx.transactionId), now)) {
    log('starter-refund', { store: 'apple', tx: String(tx.transactionId).slice(-6) });
    return 'revoked';
  }
  const r = await revokeIapPurchase(db, 'apple', String(tx.transactionId), now);
  log('iap-refund', { store: 'apple', tx: String(tx.transactionId).slice(-6), ...summary(r) });
  return 'revoked';
}

/** Google이 무효화 목록을 보관하는 기간 안에서, 매일 cron이 겹쳐 읽는 범위(하루 실패해도 다음 날 다시 본다). */
export const GOOGLE_VOIDED_WINDOW_MS = 7 * 24 * 3600 * 1000;

/** 최근 무효화된 Google 구매를 회수한다. 서비스 계정 키가 없으면 건너뛴다. */
export async function syncGoogleVoided(
  env: Bindings,
  db: Db,
  nowMs: number,
  fetcher?: typeof fetch,
): Promise<{ seen: number; revoked: number; unknown: number } | 'skipped'> {
  const sa = env.GOOGLE_PLAY_SA_JSON;
  if (!sa) return 'skipped';
  const list = await listVoidedPurchases(sa, nowMs - GOOGLE_VOIDED_WINDOW_MS, {
    // A recovered daily job can carry an old business date; OAuth must be issued now.
    nowS: Math.floor(Date.now() / 1000),
    ...(fetcher ? { fetcher } : {}),
  });
  const now = new Date(nowMs).toISOString();
  let revoked = 0;
  let unknown = 0;
  for (const v of list) {
    await markPurchaseRefund(env.DB, 'google', v.purchaseToken, now);
    // T-11-511 시즌 패스 거래(무효화 목록에 매일 겹쳐 나온다 — 닫는 건 한 번뿐이다).
    // T-11-855 패스 · 첫 구매 묶음 환불도 다른 상품처럼 결제 알림에 남긴다(알림 id가 거래마다 하나라 매일 겹쳐도 한 번).
    const pass = await revokeSeasonPass(db, 'google', v.purchaseToken, now);
    if (pass) {
      if (env.BILLING_ALERTS_ENABLED === '1')
        await recordBillingAlert(
          env,
          {
            store: 'google',
            transactionId: v.purchaseToken,
            kind: 'refund',
            productId: SEASON_PASS_PRODUCT_ID,
            test: pass.test,
          },
          now,
        );
      if (pass.fresh) {
        revoked++;
        log('pass-refund', { store: 'google' });
      }
      continue;
    }
    if (await revokeStarterPack(db, 'google', v.purchaseToken, now)) {
      if (env.BILLING_ALERTS_ENABLED === '1') {
        const sp = await env.DB.prepare(
          'SELECT test FROM starter_packs WHERE store = ? AND transaction_id = ?',
        )
          .bind('google', v.purchaseToken)
          .first<{ test: number }>();
        await recordBillingAlert(
          env,
          {
            store: 'google',
            transactionId: v.purchaseToken,
            kind: 'refund',
            productId: STARTER_PACK_PRODUCT_ID,
            test: !!sp?.test,
          },
          now,
        );
      }
      continue;
    }
    const r = await revokeIapPurchase(db, 'google', v.purchaseToken, now);
    if (env.BILLING_ALERTS_ENABLED === '1' && r.found) {
      const row = await env.DB.prepare(
        'SELECT product_id, test FROM iap_purchases WHERE store = ? AND transaction_id = ?',
      )
        .bind('google', v.purchaseToken)
        .first<{ product_id: string; test: number }>();
      if (row)
        await recordBillingAlert(
          env,
          {
            store: 'google',
            transactionId: v.purchaseToken,
            kind: 'refund',
            productId: row.product_id,
            test: !!row.test,
          },
          now,
        );
    }
    if (!r.found) unknown++;
    else if (!r.already) {
      revoked++;
      log('iap-refund', { store: 'google', ...summary(r) });
    }
  }
  return { seen: list.length, revoked, unknown };
}
