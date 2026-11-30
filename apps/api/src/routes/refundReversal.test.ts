import {
  AdFreeIapResponseSchema,
  MembershipResponseSchema,
  OwnerItemsResponseSchema,
  ProfileSchema,
  successEnvelope,
} from '@offside/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDb } from '../db/client.js';
import { handleAppleNotification } from '../iap/refunds.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { callJson, issueGoogleCookie } from '../test/http.js';

// T-11-862 Apple 환불 취소(REFUND_REVERSED)를 시즌 패스 밖 상품(첫 구매 묶음 · 소모성 · 광고 제거 · 멤버십)으로 넓힌다.
// 시즌 패스는 seasonPass.test.ts가 본다. Apple 서명 확인은 iap/apple.test.ts가 보고, 여기서는 확인 결과를 정해 둔다.
const apple = vi.hoisted(() => ({
  tx: null as Record<string, unknown> | null,
  note: null as Record<string, unknown> | null,
  renewal: null as Record<string, unknown> | null,
}));
vi.mock('../iap/apple.js', async (orig) => ({
  ...(await orig<typeof import('../iap/apple.js')>()),
  verifyAppleTransaction: async () => apple.tx,
  verifyAppleNotification: async () => apple.note,
  verifyAppleRenewal: async () => apple.renewal,
}));

const ItemsRes = successEnvelope(OwnerItemsResponseSchema);
const ProfileRes = successEnvelope(ProfileSchema);
const AdFreeRes = successEnvelope(AdFreeIapResponseSchema);
const MemberRes = successEnvelope(MembershipResponseSchema);
const NOW = '2026-11-20T00:00:00.000Z';
const REROLL_5 = 'com.offsidelab.app.reroll_5';
const STARTER = 'com.offsidelab.app.starter_v1';
const REMOVE_ADS = 'com.offsidelab.app.remove_ads';
const MEMBER = 'com.offsidelab.app.club_monthly';
const ms = (iso: string) => Date.parse(iso);

describe('T-11-862 Apple 환불 취소', () => {
  let ctx: TestD1;
  let signed = ms(NOW);
  beforeEach(async () => {
    ctx = await createTestD1();
    apple.tx = apple.note = apple.renewal = null;
    ctx.env.STARTER_PACK_ENABLED = '1';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
  });
  afterEach(async () => {
    vi.useRealTimers();
    await ctx.dispose();
  });

  const call = (method: string, path: string, opts?: Parameters<typeof callJson>[3]) =>
    callJson(ctx.env, method, path, opts);
  const items = async (cookie: string) =>
    ItemsRes.parse(await (await call('GET', '/v1/items', { cookie })).json()).data;
  const consumable = (profileId: string, id: string, productId = REROLL_5) => ({
    transactionId: id,
    bundleId: 'com.offsidelab.app',
    productId,
    type: 'Consumable',
    environment: 'Sandbox',
    appAccountToken: profileId.replace(/^prf_/, ''),
  });
  const buyItem = (cookie: string) =>
    call('POST', '/v1/items/iap', {
      cookie,
      body: { store: 'apple', productId: REROLL_5, token: 'jws' },
    });
  const buyStarter = (cookie: string) =>
    call('POST', '/v1/starter-pack/iap', { cookie, body: { store: 'apple', token: 'jws' } });
  /** 지금 apple.tx 거래에 대한 알림 한 건. signedDate를 주지 않으면 매번 더 나중 시각이다. */
  const notify = (type: string, signedDate = (signed += 1000)) => {
    apple.note = {
      notificationType: type,
      signedDate,
      data: {
        bundleId: 'com.offsidelab.app',
        environment: 'Sandbox',
        signedTransactionInfo: 'jws',
        signedRenewalInfo: 'renewal',
      },
    };
    return handleAppleNotification(ctx.env, createDb(ctx.env.DB), 'payload', NOW);
  };
  const setQty = (profileId: string, item: string, qty: number) =>
    ctx.env.DB.prepare(`UPDATE owner_items SET qty = ? WHERE profile_id = ? AND item = ?`)
      .bind(qty, profileId, item)
      .run();
  const giveReroll = (profileId: string, qty: number) =>
    ctx.env.DB.prepare(
      `INSERT INTO owner_items (profile_id, item, qty, updated_at) VALUES (?, 'reroll', ?, ?)
       ON CONFLICT (profile_id, item) DO UPDATE SET qty = qty + excluded.qty`,
    )
      .bind(profileId, qty, NOW)
      .run();
  const purchaseRow = (id: string) =>
    ctx.env.DB.prepare(
      `SELECT refunded_at AS refundedAt, revoked_qty AS revoked FROM iap_purchases WHERE transaction_id = ?`,
    )
      .bind(id)
      .first<{ refundedAt: string | null; revoked: number }>();

  it('소모성: 실제로 회수한 장수만 한 번 돌려주고, 다시 받은 알림은 아무것도 하지 않는다', async () => {
    const me = await issueGoogleCookie(ctx);
    apple.tx = consumable(me.profileId, 'c1');
    await buyItem(me.cookie);
    // 리롤권 5장 가운데 2장은 환불 전에 썼다 → 환불은 3장만 회수한다.
    await setQty(me.profileId, 'reroll', 3);
    const refundAt = (signed += 1000);
    expect(await notify('REFUND', refundAt)).toBe('revoked');
    expect((await items(me.cookie)).reroll).toBe(0);
    expect(await purchaseRow('c1')).toMatchObject({ refundedAt: NOW, revoked: 3 });
    // 환불 취소 전에 다른 길로 받은 것은 그대로 둔다.
    await giveReroll(me.profileId, 10);

    const reversedAt = (signed += 1000);
    expect(await notify('REFUND_REVERSED', reversedAt)).toBe('reinstated');
    expect((await items(me.cookie)).reroll).toBe(13);
    // 매출에 다시 잡힌다(환불 표시가 지워진다).
    expect(await purchaseRow('c1')).toMatchObject({ refundedAt: null, revoked: 0 });
    // 같은 알림 재전송 · 응답을 잃어 다시 온 옛 환불 알림은 아무것도 하지 않는다.
    expect(await notify('REFUND_REVERSED', reversedAt)).toBe('ignored');
    expect(await notify('REFUND', refundAt)).toBe('ignored');
    expect((await items(me.cookie)).reroll).toBe(13);
    expect(await purchaseRow('c1')).toMatchObject({ refundedAt: null });
    // 그 뒤의 새 환불은 다시 회수한다(이번에는 5장 다 가지고 있다).
    expect(await notify('REFUND')).toBe('revoked');
    expect((await items(me.cookie)).reroll).toBe(8);
  });

  it('소모성: 취소가 환불보다 먼저 와도, 늦게 온 옛 환불은 회수하지 않는다', async () => {
    const me = await issueGoogleCookie(ctx);
    apple.tx = consumable(me.profileId, 'c2');
    await buyItem(me.cookie);
    const t = (signed += 10_000);
    expect(await notify('REFUND_REVERSED', t)).toBe('ignored');
    expect(await notify('REFUND', t - 1000)).toBe('ignored');
    expect((await items(me.cookie)).reroll).toBe(5);
    expect(await purchaseRow('c2')).toMatchObject({ refundedAt: null });
    expect(await notify('REFUND', t + 1000)).toBe('revoked');
    expect((await items(me.cookie)).reroll).toBe(0);
  });

  it('소모성: 환불 뒤 다시 산 거래는 따로 남고, 첫 거래 취소는 그 거래가 회수당한 몫만 돌려준다', async () => {
    const me = await issueGoogleCookie(ctx);
    apple.tx = consumable(me.profileId, 'c3');
    await buyItem(me.cookie);
    expect(await notify('REFUND')).toBe('revoked');
    apple.tx = consumable(me.profileId, 'c4');
    await buyItem(me.cookie);
    expect((await items(me.cookie)).reroll).toBe(5);
    apple.tx = consumable(me.profileId, 'c3');
    expect(await notify('REFUND_REVERSED')).toBe('reinstated');
    // 두 거래 값을 다 냈으니 10장이다. 같은 취소를 다시 받아도 더 주지 않는다.
    expect((await items(me.cookie)).reroll).toBe(10);
    expect(await notify('REFUND_REVERSED')).toBe('ignored');
    expect((await items(me.cookie)).reroll).toBe(10);
    // 다시 산 거래는 환불 표시 없이 그대로다.
    expect(await purchaseRow('c4')).toMatchObject({ refundedAt: null });
  });

  it('받기 전에 환불 · 환불 취소가 모두 왔으면 나중에 받을 때 다 준다', async () => {
    const me = await issueGoogleCookie(ctx);
    apple.tx = consumable(me.profileId, 'c5');
    expect(await notify('REFUND')).toBe('revoked');
    expect(await notify('REFUND_REVERSED')).toBe('ignored');
    const marker = await ctx.env.DB.prepare(
      `SELECT 1 FROM iap_refund_markers WHERE transaction_id = 'c5'`,
    ).first();
    expect(marker).toBeNull();
    await buyItem(me.cookie);
    expect((await items(me.cookie)).reroll).toBe(5);
  });

  it('환불 알림이 먼저 와 받지 못한 거래는 환불 취소 때 다 준다(소모성 · 첫 구매 묶음)', async () => {
    const me = await issueGoogleCookie(ctx);
    apple.tx = consumable(me.profileId, 'c6');
    expect(await notify('REFUND')).toBe('revoked');
    await buyItem(me.cookie);
    expect((await items(me.cookie)).reroll).toBe(0);
    expect(await purchaseRow('c6')).toMatchObject({ refundedAt: NOW, revoked: 5 });
    expect(await notify('REFUND_REVERSED')).toBe('reinstated');
    expect((await items(me.cookie)).reroll).toBe(5);
    expect(await notify('REFUND_REVERSED')).toBe('ignored');
    expect((await items(me.cookie)).reroll).toBe(5);

    const you = await issueGoogleCookie(ctx);
    apple.tx = consumable(you.profileId, 's2', STARTER);
    expect(await notify('REFUND')).toBe('revoked');
    expect((await buyStarter(you.cookie)).status).toBe(200);
    expect(await items(you.cookie)).toMatchObject({ reroll: 0, boost: 0, scout: 0 });
    expect(await notify('REFUND_REVERSED')).toBe('reinstated');
    expect(await items(you.cookie)).toMatchObject({ reroll: 10, boost: 10, scout: 1 });
  });

  it('첫 구매 묶음: 회수한 장수(revoked_json)만 한 번 돌려주고, 옛 환불이 다시 와도 닫지 않는다', async () => {
    const me = await issueGoogleCookie(ctx);
    apple.tx = consumable(me.profileId, 's1', STARTER);
    expect((await buyStarter(me.cookie)).status).toBe(200);
    // 강화권 8장을 쓴 뒤라 2장만 남았다.
    await setQty(me.profileId, 'boost', 2);
    const refundAt = (signed += 1000);
    expect(await notify('REFUND', refundAt)).toBe('revoked');
    expect(await items(me.cookie)).toMatchObject({ reroll: 0, boost: 0, scout: 0 });
    await giveReroll(me.profileId, 4);

    const reversedAt = (signed += 1000);
    expect(await notify('REFUND_REVERSED', reversedAt)).toBe('reinstated');
    expect(await items(me.cookie)).toMatchObject({ reroll: 14, boost: 2, scout: 1 });
    const row = await ctx.env.DB.prepare(
      `SELECT refunded_at AS at, revoked_json AS revoked FROM starter_packs WHERE transaction_id = 's1'`,
    ).first<{ at: string | null; revoked: string | null }>();
    expect(row).toEqual({ at: null, revoked: null });
    expect(await notify('REFUND_REVERSED', reversedAt)).toBe('ignored');
    expect(await notify('REFUND', refundAt)).toBe('ignored');
    expect(await items(me.cookie)).toMatchObject({ reroll: 14, boost: 2, scout: 1 });
    // 그 뒤의 새 환불은 다시 회수한다(가진 만큼).
    expect(await notify('REFUND')).toBe('revoked');
    expect(await items(me.cookie)).toMatchObject({ reroll: 4, boost: 0, scout: 0 });
  });

  it('광고 제거: 환불로 끝낸 계정 권한을 되돌리고, 옛 환불이 다시 와도 끄지 않는다', async () => {
    const me = await issueGoogleCookie(ctx);
    const adTx = (over: Record<string, unknown> = {}) => ({
      transactionId: '7000000002',
      originalTransactionId: '7000000001',
      bundleId: 'com.offsidelab.app',
      productId: REMOVE_ADS,
      type: 'Non-Consumable',
      environment: 'Sandbox',
      purchaseDate: ms('2026-11-01T00:00:00.000Z'),
      ...over,
    });
    const adFree = async () =>
      ProfileRes.parse(await (await call('GET', '/v1/profile', { cookie: me.cookie })).json()).data
        .adFree;
    apple.tx = adTx();
    expect(
      AdFreeRes.parse(
        await (
          await call('POST', '/v1/iap/ad-free', {
            cookie: me.cookie,
            body: { store: 'apple', token: 'jws' },
          })
        ).json(),
      ).data,
    ).toEqual({ adFree: true });
    apple.tx = adTx({ revocationDate: ms(NOW) });
    const refundAt = (signed += 1000);
    expect(await notify('REFUND', refundAt)).toBe('revoked');
    expect(await adFree()).toBe(false);

    apple.tx = adTx();
    const reversedAt = (signed += 1000);
    expect(await notify('REFUND_REVERSED', reversedAt)).toBe('reinstated');
    expect(await adFree()).toBe(true);
    expect(
      await ctx.env.DB.prepare(`SELECT 1 FROM iap_refund_markers WHERE store = 'apple'`).first(),
    ).toBeNull();
    expect(await notify('REFUND_REVERSED', reversedAt)).toBe('ignored');
    apple.tx = adTx({ revocationDate: ms(NOW) });
    expect(await notify('REFUND', refundAt)).toBe('ignored');
    expect(await adFree()).toBe(true);
    expect(await notify('REFUND')).toBe('revoked');
    expect(await adFree()).toBe(false);
  });

  it('멤버십: 환불로 당긴 혜택 끝을 거래의 만료일로 되돌리고, 다시 구독한 더 늦은 끝은 당기지 않는다', async () => {
    const me = await issueGoogleCookie(ctx);
    const memberTx = (over: Record<string, unknown> = {}) => ({
      transactionId: '5000000002',
      originalTransactionId: '5000000001',
      bundleId: 'com.offsidelab.app',
      productId: MEMBER,
      type: 'Auto-Renewable Subscription',
      environment: 'Sandbox',
      appAccountToken: me.profileId.replace(/^prf_/, ''),
      expiresDate: ms('2026-12-01T00:00:00.000Z'),
      signedDate: ms('2026-11-01T00:00:00.000Z'),
      ...over,
    });
    const state = async () =>
      MemberRes.parse(await (await call('GET', '/v1/membership', { cookie: me.cookie })).json())
        .data;
    apple.renewal = { originalTransactionId: '5000000001', autoRenewStatus: 1 };
    apple.tx = memberTx();
    expect(await notify('SUBSCRIBED')).toBe('member');
    const refund = memberTx({
      revocationDate: ms('2026-11-10T00:00:00.000Z'),
      signedDate: ms('2026-11-10T00:00:00.000Z'),
    });
    apple.tx = refund;
    expect(await notify('REFUND')).toBe('member');
    expect(await state()).toMatchObject({ active: false, until: '2026-11-10T00:00:00.000Z' });

    apple.tx = memberTx({ signedDate: ms('2026-11-15T00:00:00.000Z') });
    expect(await notify('REFUND_REVERSED')).toBe('member');
    expect(await state()).toMatchObject({ active: true, until: '2026-12-01T00:00:00.000Z' });
    // 응답을 잃어 다시 온 옛 환불 알림(옛 거래 서명 시각)은 되돌린 기간을 끊지 않는다.
    apple.tx = refund;
    expect(await notify('REFUND')).toBe('member');
    expect(await state()).toMatchObject({ active: true, until: '2026-12-01T00:00:00.000Z' });

    // 다른 구단주: 환불 뒤 다시 구독해 더 늦게 끝나는데, 옛 거래의 환불 취소가 나중에 왔다.
    const you = await issueGoogleCookie(ctx);
    const youTx = (over: Record<string, unknown>) =>
      memberTx({
        originalTransactionId: '6000000001',
        appAccountToken: you.profileId.replace(/^prf_/, ''),
        ...over,
      });
    apple.renewal = { originalTransactionId: '6000000001', autoRenewStatus: 1 };
    apple.tx = youTx({ transactionId: '6000000002' });
    expect(await notify('SUBSCRIBED')).toBe('member');
    apple.tx = youTx({
      transactionId: '6000000002',
      revocationDate: ms('2026-11-05T00:00:00.000Z'),
      signedDate: ms('2026-11-05T00:00:00.000Z'),
    });
    expect(await notify('REFUND')).toBe('member');
    apple.tx = youTx({
      transactionId: '6000000003',
      expiresDate: ms('2026-12-20T00:00:00.000Z'),
      signedDate: ms('2026-11-20T00:00:00.000Z'),
    });
    expect(await notify('SUBSCRIBED')).toBe('member');
    apple.tx = youTx({
      transactionId: '6000000002',
      signedDate: ms('2026-11-25T00:00:00.000Z'),
    });
    expect(await notify('REFUND_REVERSED')).toBe('member');
    const yours = MemberRes.parse(
      await (await call('GET', '/v1/membership', { cookie: you.cookie })).json(),
    ).data;
    expect(yours).toMatchObject({ active: true, until: '2026-12-20T00:00:00.000Z' });
  });
});
