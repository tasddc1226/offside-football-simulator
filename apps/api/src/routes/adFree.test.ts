import { AdFreeIapResponseSchema, ProfileSchema, successEnvelope } from '@offside/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDb } from '../db/client.js';
import { handleAppleNotification, syncGoogleVoided } from '../iap/refunds.js';
import { executeProfileDeletion, issueDeleteConfirmToken } from '../profile/delete-profile.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { callJson, issueCookie, issueGoogleCookie } from '../test/http.js';

// T-11-849 광고 제거 계정 권한. Apple 서명 확인 · Google Developer API는 각자의 테스트가 본다. 여기서는 확인 결과를 정해 둔다.
const apple = vi.hoisted(() => ({
  tx: null as Record<string, unknown> | null,
  note: null as Record<string, unknown> | null,
}));
vi.mock('../iap/apple.js', async (orig) => ({
  ...(await orig<typeof import('../iap/apple.js')>()),
  verifyAppleTransaction: async () => apple.tx,
  verifyAppleNotification: async () => apple.note,
}));
const google = vi.hoisted(() => ({
  purchase: null as Record<string, unknown> | null,
  voided: [] as { purchaseToken: string }[],
}));
vi.mock('../iap/google.js', async (orig) => ({
  ...(await orig<typeof import('../iap/google.js')>()),
  getGooglePurchase: async () => google.purchase,
  listVoidedPurchases: async () => google.voided,
}));

const Res = successEnvelope(AdFreeIapResponseSchema);
const ProfileRes = successEnvelope(ProfileSchema);
const PRODUCT = 'com.offsidelab.app.remove_ads';
const appleTx = (over: Record<string, unknown> = {}) => ({
  transactionId: '7000000002',
  originalTransactionId: '7000000001',
  bundleId: 'com.offsidelab.app',
  productId: PRODUCT,
  type: 'Non-Consumable',
  environment: 'Sandbox',
  purchaseDate: Date.parse('2026-11-01T00:00:00.000Z'),
  ...over,
});

describe('T-11-849 광고 제거 계정 권한', () => {
  let ctx: TestD1;
  beforeEach(async () => {
    ctx = await createTestD1();
    apple.tx = apple.note = null;
    google.purchase = null;
    google.voided = [];
  });
  afterEach(async () => {
    await ctx.dispose();
  });
  const claim = (cookie: string, store: 'apple' | 'google' = 'apple', token = 'jws') =>
    callJson(ctx.env, 'POST', '/v1/iap/ad-free', { cookie, body: { store, token } });
  const profile = async (cookie: string) =>
    ProfileRes.parse(await (await callJson(ctx.env, 'GET', '/v1/profile', { cookie })).json()).data;

  it('게스트 때 산(구단주 표시 없는) 거래도 로그인한 구단주에게 묶이고 계정 응답에 실린다', async () => {
    const me = await issueGoogleCookie(ctx);
    expect((await profile(me.cookie)).adFree).toBe(false);
    apple.tx = appleTx();
    const res = await claim(me.cookie);
    expect(res.status).toBe(200);
    expect(Res.parse(await res.json()).data).toEqual({ adFree: true });
    // 다시 보내도 같은 결과.
    expect(Res.parse(await (await claim(me.cookie)).json()).data).toEqual({ adFree: true });
    expect((await profile(me.cookie)).adFree).toBe(true);
  });

  it('다른 구단주에게 묶인 거래는 409, 게스트는 403', async () => {
    const a = await issueGoogleCookie(ctx);
    const b = await issueGoogleCookie(ctx);
    apple.tx = appleTx({ appAccountToken: a.profileId.replace(/^prf_/, '') });
    expect((await claim(a.cookie)).status).toBe(200);
    const other = await claim(b.cookie);
    expect(other.status).toBe(409);
    expect(
      ((await other.json()) as { error: { details: { reason: string } } }).error.details.reason,
    ).toBe('IAP_OTHER_ACCOUNT');
    expect((await profile(b.cookie)).adFree).toBe(false);
    const guest = await issueCookie(ctx);
    expect((await claim(guest.cookie)).status).toBe(403);
  });

  it('가족 공유 · 다른 상품은 묶지 않는다', async () => {
    const me = await issueGoogleCookie(ctx);
    apple.tx = appleTx({ inAppOwnershipType: 'FAMILY_SHARED' });
    expect(Res.parse(await (await claim(me.cookie)).json()).data).toEqual({ adFree: false });
    apple.tx = appleTx({ productId: 'com.offsidelab.app.boost_3', type: 'Consumable' });
    expect((await claim(me.cookie)).status).toBe(409);
    expect((await profile(me.cookie)).adFree).toBe(false);
  });

  it('Apple 환불 알림 · Google 무효화 목록이 권한을 끝낸다', async () => {
    ctx.env.GOOGLE_PLAY_SA_JSON = '{}';
    const me = await issueGoogleCookie(ctx);
    apple.tx = appleTx();
    await claim(me.cookie);
    google.purchase = { purchaseState: 0, purchaseType: 0, acknowledgementState: 1 };
    await claim(me.cookie, 'google', 'gtoken');
    const db = createDb(ctx.env.DB);
    apple.note = {
      notificationType: 'REFUND',
      data: {
        bundleId: 'com.offsidelab.app',
        environment: 'Sandbox',
        signedTransactionInfo: 'jws',
      },
    };
    apple.tx = appleTx({ revocationDate: Date.parse('2026-11-02T00:00:00.000Z') });
    await handleAppleNotification(ctx.env, db, 'payload', '2026-11-02T00:00:00.000Z');
    expect((await profile(me.cookie)).adFree).toBe(true);
    google.voided = [{ purchaseToken: 'gtoken' }];
    await syncGoogleVoided(ctx.env, db, Date.parse('2026-11-02T00:00:00.000Z'));
    expect((await profile(me.cookie)).adFree).toBe(false);
  });

  it('먼저 환불된 거래는 묶여도 권한이 없다', async () => {
    const me = await issueGoogleCookie(ctx);
    await ctx.env.DB.prepare(
      "INSERT INTO iap_refund_markers (store, transaction_id, refunded_at) VALUES ('apple', '7000000001', '2026-11-01T00:00:00.000Z')",
    ).run();
    apple.tx = appleTx();
    expect(Res.parse(await (await claim(me.cookie)).json()).data).toEqual({ adFree: false });
  });

  it('다른 구단주 표시가 붙은 거래는 먼저 보내도 묶이지 않고, 그 구단주는 그대로 묶는다', async () => {
    const a = await issueGoogleCookie(ctx);
    const b = await issueGoogleCookie(ctx);
    apple.tx = appleTx({ appAccountToken: a.profileId.replace(/^prf_/, '').toUpperCase() });
    const first = await claim(b.cookie);
    expect(first.status).toBe(409);
    expect((await profile(b.cookie)).adFree).toBe(false);
    expect(Res.parse(await (await claim(a.cookie)).json()).data).toEqual({ adFree: true });
  });

  it('게스트 프로필 표시가 붙은 거래(로그인 전에 산 것)는 로그인한 구단주가 묶는다', async () => {
    const guest = await issueCookie(ctx);
    const me = await issueGoogleCookie(ctx);
    apple.tx = appleTx({ appAccountToken: guest.profileId.replace(/^prf_/, '') });
    expect(Res.parse(await (await claim(me.cookie)).json()).data).toEqual({ adFree: true });
  });

  it('계정을 지우면 묶음이 풀려 새 구단주가 다시 묶을 수 있다', async () => {
    const a = await issueGoogleCookie(ctx);
    apple.tx = appleTx();
    expect((await claim(a.cookie)).status).toBe(200);
    const input = { sessionId: 's-del', sessionTokenHash: 'h', now: '2026-11-29T00:00:00.000Z' };
    const { confirmToken } = await issueDeleteConfirmToken(input);
    await executeProfileDeletion(createDb(ctx.env.DB), {
      ...input,
      profileId: a.profileId,
      confirmToken,
    });
    const b = await issueGoogleCookie(ctx);
    expect(Res.parse(await (await claim(b.cookie)).json()).data).toEqual({ adFree: true });
  });
});
