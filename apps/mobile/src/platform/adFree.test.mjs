/* global vi, beforeEach, describe, it, expect */
// T-11-849 광고 제거를 구단주 계정에 묶고(거래 · 구단주마다 한 번), 계정 응답의 adFree로 다른 스토어 기기에서도 광고를 끈다.
const f = vi.hoisted(() => ({
  store: new Map(),
  subs: [],
  session: [],
  accountCache: { value: undefined, fetchedAt: 0 },
  claim: vi.fn(),
  getAvailablePurchases: vi.fn(),
  finishTransaction: vi.fn(),
  restorePurchases: vi.fn(),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('valtio', () => ({
  proxy: (o) => o,
  subscribe: (_o, fn) => {
    f.subs.push(fn);
    return () => {};
  },
}));
vi.mock('expo-iap', () => ({
  ErrorCode: { UserCancelled: 'user-cancelled' },
  fetchProducts: vi.fn(async () => []),
  finishTransaction: f.finishTransaction,
  getAvailablePurchases: f.getAvailablePurchases,
  requestPurchase: vi.fn(),
  restorePurchases: f.restorePurchases,
}));
vi.mock('./adFreeRecording', () => ({
  adFreeAccount: vi.fn(async () => undefined),
  recordAdFree: vi.fn(async () => {}),
  flushAdFreeRecords: vi.fn(async () => {}),
}));
vi.mock('@offside/app-core/api/adFree', () => ({ claimAdFreeIap: f.claim }));
vi.mock('@offside/app-core/i18n/ko/ad', () => ({
  adText: {
    restored: 'restored',
    linked: 'linked',
    noPurchase: 'noPurchase',
    ownedAccount: 'ownedAccount',
    done: 'done',
  },
}));
vi.mock('../store', () => ({ accountCache: f.accountCache }));
vi.mock('./session', () => ({ onSessionChanged: (fn) => f.session.push(fn) }));
// T-11-966 GA4 purchase 연결은 purchaseEvent.test.mjs가 본다.
vi.mock('./purchaseEvent', () => ({
  purchaseEvent: { begin() {}, end() {}, take: () => null, confirmed() {}, reset() {} },
}));
vi.mock('./setup', () => ({
  kv: {
    getBoolean: (k) => f.store.get(k),
    getString: (k) => f.store.get(k),
    set: (k, v) => f.store.set(k, v),
    remove: (k) => f.store.delete(k),
  },
}));
vi.mock('./store', () => ({
  STORE_SUPPORTED: true,
  connectStore: vi.fn(async () => true),
  onStoreError: () => {},
  onStorePurchase: () => {},
}));

const OWNER = { id: 'prf_a', linked: { google: true, apple: false, toss: false } };
const GUEST = { id: 'prf_g', linked: { google: false, apple: false, toss: false } };
const PURCHASE = {
  productId: 'com.offsidelab.app.remove_ads',
  purchaseState: 'purchased',
  purchaseToken: 'gtoken',
};
const setAccount = (value) => {
  f.accountCache.value = value;
  for (const fn of f.subs) fn();
};
const flush = () => new Promise((r) => setTimeout(r, 0));
let m;
beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  f.store.clear();
  f.subs.length = 0;
  f.session.length = 0;
  f.accountCache.value = undefined;
  f.getAvailablePurchases.mockResolvedValue([]);
  f.claim.mockResolvedValue({ ok: true, data: { adFree: true } });
  f.finishTransaction.mockResolvedValue(undefined);
  m = await import('./adFree');
});

describe('ad-free account entitlement (T-11-849)', () => {
  it('turns ads off from the account response without a store purchase', () => {
    setAccount({ ...OWNER, adFree: true });
    expect(m.adFree.account).toBe(true);
    expect(m.adsOff(m.adFree)).toBe(true);
    expect(f.claim).not.toHaveBeenCalled();
    setAccount({ ...OWNER, adFree: false });
    expect(m.adsOff(m.adFree)).toBe(false);
  });

  it('binds the store purchase once per owner', async () => {
    setAccount({ ...OWNER, adFree: false });
    f.getAvailablePurchases.mockResolvedValue([PURCHASE]);
    await m.syncAdFree();
    await flush();
    expect(f.claim).toHaveBeenCalledTimes(1);
    expect(f.claim).toHaveBeenCalledWith({ store: 'google', token: 'gtoken' });
    expect(m.adFree.account).toBe(true);
    setAccount({ ...OWNER, adFree: true });
    await m.syncAdFree();
    await flush();
    expect(f.claim).toHaveBeenCalledTimes(1);
  });

  it('waits for an owner login before binding, and does not retry a final rejection', async () => {
    setAccount({ ...GUEST });
    f.getAvailablePurchases.mockResolvedValue([PURCHASE]);
    await m.syncAdFree();
    await flush();
    expect(f.claim).not.toHaveBeenCalled();
    expect(m.adFree.owned).toBe(true);
    f.claim.mockResolvedValue({
      ok: false,
      error: { retryable: false, reason: 'IAP_OTHER_ACCOUNT' },
    });
    setAccount({ ...OWNER, adFree: false });
    await flush();
    expect(f.claim).toHaveBeenCalledTimes(1);
    setAccount({ ...OWNER, adFree: false });
    await flush();
    expect(f.claim).toHaveBeenCalledTimes(1);
  });

  it('retries a store-check rejection later and the Restore button always resends', async () => {
    f.getAvailablePurchases.mockResolvedValue([PURCHASE]);
    f.claim.mockResolvedValue({ ok: false, error: { retryable: false, reason: 'IAP_INVALID' } });
    setAccount({ ...OWNER, adFree: false });
    await m.syncAdFree();
    await flush();
    expect(f.claim).toHaveBeenCalledTimes(1);
    f.claim.mockResolvedValue({ ok: true, data: { adFree: true } });
    setAccount({ ...OWNER, adFree: false });
    await flush();
    expect(f.claim).toHaveBeenCalledTimes(2);
    expect(m.adFree.account).toBe(true);
    await m.restoreAdFree();
    expect(f.claim).toHaveBeenCalledTimes(3);
    expect(m.adFree.message).toBe('linked');
  });

  it('keeps a fresh bind over an account response computed before it', async () => {
    setAccount({ ...OWNER, adFree: false });
    f.getAvailablePurchases.mockResolvedValue([PURCHASE]);
    await m.syncAdFree();
    await flush();
    expect(m.adFree.account).toBe(true);
    setAccount({ ...OWNER, adFree: false });
    expect(m.adFree.account).toBe(true);
  });

  it('drops the account entitlement when the login is unlinked (session unchanged)', () => {
    setAccount({ ...OWNER, adFree: true });
    expect(m.adFree.account).toBe(true);
    setAccount({ ...GUEST });
    expect(m.adFree.account).toBe(false);
    expect(m.adsOff(m.adFree)).toBe(false);
  });

  it('restore on another store explains account carry-over and logout clears the account flag', async () => {
    setAccount({ ...OWNER, adFree: true });
    await m.restoreAdFree();
    expect(m.adFree.message).toBe('ownedAccount');
    for (const fn of f.session) fn();
    expect(m.adFree.account).toBe(false);
    expect(f.store.has('offside_ad_free_account')).toBe(false);
  });
});
