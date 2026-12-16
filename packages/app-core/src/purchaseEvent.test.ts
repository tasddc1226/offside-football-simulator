import { describe, expect, it, vi } from 'vitest';
import { REMOVE_ADS_PRODUCT } from '@offside/contracts/admin-items';
import { MEMBERSHIP_PRODUCT_ID } from '@offside/contracts/membership';
import { SEASON_PASS_PRODUCT_ID } from '@offside/contracts/season-pass';
import { STARTER_PACK_PRODUCT_ID } from '@offside/contracts/starter-pack';
import {
  createPurchaseReporter,
  purchaseParams,
  purchasePriceKrw,
  type PurchaseParams,
} from './purchaseEvent.js';

const BOOST = 'com.offsidelab.app.boost_10';

describe('purchaseParams', () => {
  it('builds the GA4 purchase shape with the Korean base price', () => {
    expect(purchaseParams({ transactionId: 'GPA.1', productId: BOOST, store: 'google' })).toEqual({
      transaction_id: 'GPA.1',
      value: 2200,
      currency: 'KRW',
      store: 'google',
      items: [{ item_id: BOOST, price: 2200, quantity: 1 }],
    });
  });
  it('prices every product sold in the app and web', () => {
    expect(purchasePriceKrw(SEASON_PASS_PRODUCT_ID)).toBe(9900);
    expect(purchasePriceKrw(STARTER_PACK_PRODUCT_ID)).toBe(3300);
    expect(purchasePriceKrw(MEMBERSHIP_PRODUCT_ID)).toBe(4900);
    expect(purchasePriceKrw(MEMBERSHIP_PRODUCT_ID, 'intro')).toBe(2900);
    expect(purchasePriceKrw(REMOVE_ADS_PRODUCT)).toBe(6600);
  });
  it('drops unknown products, stores and empty ids; caps long ids', () => {
    expect(purchaseParams({ transactionId: 'x', productId: 'other', store: 'google' })).toBeNull();
    expect(purchaseParams({ transactionId: 'x', productId: BOOST, store: 'steam' })).toBeNull();
    expect(purchaseParams({ transactionId: ' ', productId: BOOST, store: 'google' })).toBeNull();
    expect(purchaseParams({ transactionId: 1, productId: BOOST, store: 'google' })).toBeNull();
    expect(
      purchaseParams({ transactionId: 'a'.repeat(300), productId: BOOST, store: 'xsolla' })!
        .transaction_id,
    ).toHaveLength(100);
  });
});

describe('createPurchaseReporter', () => {
  const T = 1_800_000_000_000;
  function setup() {
    const sent: { params: PurchaseParams; alive: () => boolean }[] = [];
    let t = T;
    const r = createPurchaseReporter(
      'google',
      (params, alive) => sent.push({ params, alive }),
      () => t,
    );
    return { r, sent, tick: (ms: number) => (t += ms) };
  }
  const buy = (over: Record<string, unknown> = {}) => ({
    id: 'GPA.1',
    productId: BOOST,
    transactionDate: T + 1000,
    ...over,
  });

  it('sends once after server confirmation of the attempt the user started', () => {
    const { r, sent } = setup();
    r.begin(BOOST);
    const t = r.take(buy());
    expect(sent).toEqual([]);
    r.confirmed(t);
    r.confirmed(t);
    expect(sent.map((s) => s.params.transaction_id)).toEqual(['GPA.1']);
    expect(sent[0]!.alive()).toBe(true);
  });
  it('prefers transactionId over id', () => {
    const { r, sent } = setup();
    r.begin(BOOST);
    r.confirmed(r.take(buy({ transactionId: 'GPA.9', id: 'token' })));
    expect(sent[0]!.params.transaction_id).toBe('GPA.9');
  });
  it('ignores recovery, restore and repeated callbacks without an attempt', () => {
    const { r, sent } = setup();
    expect(r.take(buy())).toBeNull();
    r.begin(BOOST);
    r.confirmed(r.take(buy()));
    expect(r.take(buy())).toBeNull();
    r.begin(BOOST);
    r.confirmed(r.take(buy())); // the same transaction again
    expect(sent).toHaveLength(1);
  });
  it('ignores another product and transactions older than the attempt', () => {
    const { r } = setup();
    r.begin(BOOST);
    expect(r.take(buy({ productId: SEASON_PASS_PRODUCT_ID }))).toBeNull();
    expect(r.take(buy({ transactionDate: T - 6 * 60_000 }))).toBeNull();
    r.begin(BOOST);
    expect(r.take(buy({ transactionDate: T - 60_000 }))).not.toBeNull(); // clock slack
    r.begin(BOOST);
    expect(r.take(buy({ transactionDate: undefined }))).toBeNull();
  });
  it('end() forgets a failed or cancelled attempt', () => {
    const { r } = setup();
    r.begin(BOOST);
    r.end();
    expect(r.take(buy())).toBeNull();
  });
  it('carries the membership intro price chosen at begin', () => {
    const { r, sent } = setup();
    r.begin(MEMBERSHIP_PRODUCT_ID, 'intro');
    r.confirmed(r.take(buy({ productId: MEMBERSHIP_PRODUCT_ID })));
    expect(sent[0]!.params.value).toBe(2900);
  });
  it('reset() drops attempts, pending tickets and queued sends (account or consent change)', () => {
    const { r, sent } = setup();
    r.begin(BOOST);
    const t = r.take(buy());
    r.reset();
    r.confirmed(t);
    expect(sent).toEqual([]);
    r.begin(BOOST);
    r.confirmed(r.take(buy({ id: 'GPA.2' })));
    const alive = sent[0]!.alive;
    r.reset();
    expect(alive()).toBe(false);
  });
  it('never throws into the purchase flow', () => {
    const r = createPurchaseReporter('google', () => {
      throw new Error('sdk');
    });
    r.begin(BOOST);
    expect(() => r.confirmed(r.take(buy({ transactionDate: Date.now() })))).not.toThrow();
    vi.restoreAllMocks();
  });
});
