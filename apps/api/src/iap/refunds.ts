import { REMOVE_ADS_PRODUCT_ID } from '@offside/contracts/cup';
import { MEMBERSHIP_PRODUCT_ID, type MembershipOffer } from '@offside/contracts/membership';
import { SEASON_PASS_PRODUCT_ID } from '@offside/contracts/season-pass';
import { STARTER_PACK_PRODUCT_ID } from '@offside/contracts/starter-pack';
import { markPurchaseRefund, reinstatePurchaseRefund } from '../db/repos/adFreePurchases.js';
// ───────── 인앱 상품 환불 회수 (T-11-215) ─────────
// 소모성 상품을 환불받고도 아이템을 계속 쓰지 못하게, 스토어가 알려 준 환불 거래의 아이템을 회수한다(이용약관 1항).
// Apple은 App Store 서버 알림(REFUND)을 바로 받고, Google은 매일 cron이 무효화된 구매 목록을 읽는다. 회수는 거래마다 한 번이고
// 지금 가진 장수 안에서만 뺀다(repos/iap.ts revokeIapPurchase).
// T-11-862 Apple 환불 취소(REFUND_REVERSED)는 모든 상품에서 환불 때 실제로 회수한 것만 한 번 돌려준다(reverseAppleRefund).
// Google 무효화 목록 · 엑솔라 웹훅에는 환불 취소 신호가 없다.
import { recordBillingAlert } from './alerts.js';
import { DEFAULT_BUNDLE_ID } from '../auth/apple-id-token.js';
import type { Db } from '../db/client.js';
import { reinstateIapPurchase, revokeIapPurchase, type IapRevoke } from '../db/repos/iap.js';
import { claimRefundEvent, type RefundGate } from '../db/repos/refundEvents.js';
import { reinstateSeasonPass, revokeSeasonPass } from '../db/repos/seasonPass.js';
import { reinstateStarterPack, revokeStarterPack } from '../db/repos/starterPack.js';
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
      (await handleAppleMembershipNotice(
        env,
        db,
        tx,
        note.data.signedRenewalInfo,
        now,
        appleRoot,
        note.notificationType === 'REFUND_REVERSED',
      ))
    )
      return 'member';
  }
  if (
    (note.notificationType !== 'REFUND' && note.notificationType !== 'REFUND_REVERSED') ||
    !note.data.signedTransactionInfo
  ) {
    log('iap-apple-notify', { type: note.notificationType ?? null, handled: false });
    return 'ignored';
  }
  const reversal = note.notificationType === 'REFUND_REVERSED';
  const tx = await verifyAppleTransaction(note.data.signedTransactionInfo, appleRoot);
  if (!tx?.transactionId) return 'invalid';
  if (
    reversal &&
    (tx.bundleId !== (env.APPLE_BUNDLE_ID ?? DEFAULT_BUNDLE_ID) ||
      (note.data.environment !== undefined && tx.environment !== note.data.environment))
  )
    return 'invalid';
  const id = String(tx.transactionId);
  // 광고 제거(비소모성)는 원래 거래 id로 적는다(앱이 복원 때 보내는 id와 같다). 다른 상품은 거래 id.
  const key =
    tx.productId === REMOVE_ADS_PRODUCT_ID
      ? String(tx.originalTransactionId ?? tx.transactionId)
      : id;
  // 알림 서명 시각. 같은 알림의 재전송은 같은 값이라 환불 · 환불 취소가 늦게 다시 와도 순서를 지킨다.
  // 서명 시각이 없는 알림(Apple은 늘 보낸다)은 0으로 본다. 받은 시각으로 대신하면 재전송마다 새 시각이 돼 더 나중의 취소를 덮는다.
  const eventMs = typeof note.signedDate === 'number' ? note.signedDate : 0;
  // T-11-862 거래마다 마지막으로 받아들인 환불 · 환불 취소 알림보다 옛 알림은 여기서 멈춘다. 상품별 문장은 이 표시가 아직 이
  // 알림일 때만 돌아, 동시에 온 더 새 알림을 덮지 않는다.
  const gate: RefundGate = {
    store: 'apple',
    transactionId: key,
    eventMs,
    kind: reversal ? 'reversal' : 'refund',
  };
  if (!(await claimRefundEvent(db, gate, now))) {
    log('iap-apple-notify', { type: note.notificationType, handled: false, stale: true });
    return 'ignored';
  }
  return reversal
    ? reverseAppleRefund(db, tx.productId, id, key, now, eventMs, gate)
    : revokeAppleRefund(db, id, key, now, eventMs, gate);
}

/** Apple 환불(REFUND): 그 거래로 준 것을 회수한다. */
async function revokeAppleRefund(
  db: Db,
  id: string,
  key: string,
  now: string,
  eventMs: number,
  gate: RefundGate,
): Promise<AppleNotifyResult> {
  await markPurchaseRefund(db.$client, 'apple', key, now, gate);
  // T-11-511 시즌 패스 거래면 패스를 닫고 그 패스로 받은 아이템을 회수한다.
  const pass = await revokeSeasonPass(db, 'apple', id, now, eventMs);
  if (pass) {
    if (pass.fresh) log('pass-refund', { store: 'apple', tx: id.slice(-6) });
    return 'revoked';
  }
  // T-11-770d 첫 구매 묶음 거래면 그 판의 구성을 가진 만큼 회수한다.
  if (await revokeStarterPack(db, 'apple', id, now, gate)) {
    log('starter-refund', { store: 'apple', tx: id.slice(-6) });
    return 'revoked';
  }
  const r = await revokeIapPurchase(db, 'apple', id, now, gate);
  log('iap-refund', { store: 'apple', tx: id.slice(-6), ...summary(r) });
  return 'revoked';
}

/**
 * Apple 환불 취소(REFUND_REVERSED). 환불 때 실제로 회수한 것만 한 번 돌려준다(이미 써서 회수하지 못한 몫은 돌려주지 않는다).
 * - T-11-855 시즌 패스: 다시 열고 revoked_json만큼 반환.
 * - T-11-862 첫 구매 묶음: 다시 열고 revoked_json만큼 반환. 소모성 상품: 다시 열고 revoked_qty만큼 반환.
 * - T-11-862 광고 제거: 분석 원장의 환불 시각 · 계정 권한의 끝을 지운다(기간 없는 권한이라 원래대로).
 * - 멤버십은 위 handleAppleMembershipNotice가 거래의 만료일로 되돌린다.
 * 모든 상품에서 환불 표시(iap_refund_markers)를 지워, 아직 받지 않은 거래를 나중에 받을 때 환불로 넣지 않는다.
 * 결제 알림('reversal')은 상품과 상관없이 위에서 남겼다.
 */
async function reverseAppleRefund(
  db: Db,
  productId: string | undefined,
  id: string,
  key: string,
  now: string,
  eventMs: number,
  gate: RefundGate,
): Promise<AppleNotifyResult> {
  const adFree = await reinstatePurchaseRefund(db.$client, 'apple', key, gate);
  if (productId === REMOVE_ADS_PRODUCT_ID) {
    log('adfree-refund-reversed', { store: 'apple', tx: key.slice(-6), restored: adFree });
    return adFree ? 'reinstated' : 'ignored';
  }
  const pass = await reinstateSeasonPass(db, 'apple', id, now, eventMs);
  if (pass === 'reinstated') {
    log('pass-refund-reversed', { store: 'apple', tx: id.slice(-6) });
    return 'reinstated';
  }
  if (pass !== 'none') {
    log('iap-apple-notify', { type: 'REFUND_REVERSED', handled: false, pass });
    return 'ignored';
  }
  // 환불 뒤 다른 거래로 다시 산 패스의 취소는 두 번 낸 셈이다 — 운영자가 보상하도록 경고로 남긴다.
  if (productId === SEASON_PASS_PRODUCT_ID) {
    console.warn(
      JSON.stringify({ level: 'warn', job: 'pass-refund-reversed-orphan', tx: id.slice(-6) }),
    );
    return 'ignored';
  }
  const starter = await reinstateStarterPack(db, 'apple', id, now, gate);
  if (starter !== 'none') {
    log('starter-refund-reversed', { store: 'apple', tx: id.slice(-6), result: starter });
    return starter === 'reinstated' ? 'reinstated' : 'ignored';
  }
  const r = await reinstateIapPurchase(db, 'apple', id, now, gate);
  log('iap-refund-reversed', { store: 'apple', tx: id.slice(-6), result: r });
  return r === 'reinstated' ? 'reinstated' : 'ignored';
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
