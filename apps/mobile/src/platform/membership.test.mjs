/* global vi, beforeEach, describe, it, expect */
// T-11-847 멤버십 광고 제거는 서버(계정 응답의 memberUntil)가 정한다. 이 기기 스토어에 구독이 없어도(다른 스토어 · 웹 결제) 지우지 않는다.
const f = vi.hoisted(() => ({
  store: new Map(),
  getAvailablePurchases: vi.fn(),
  claimMembershipIap: vi.fn(),
  finishTransaction: vi.fn(),
  connectStore: vi.fn(),
  subs: [],
  adFree: { owned: false, member: false },
  accountCache: { value: undefined, fetchedAt: 0 },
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
  fetchProducts: vi.fn(),
  isEligibleForIntroOfferIOS: vi.fn(),
  finishTransaction: f.finishTransaction,
  getAvailablePurchases: f.getAvailablePurchases,
  requestPurchase: vi.fn(),
}));
vi.mock('@offside/app-core/memberOffer', () => ({
  pickAndroidOffer: vi.fn(),
  pickIosIntro: vi.fn(),
}));
vi.mock('@offside/app-core/api/membership', () => ({ claimMembershipIap: f.claimMembershipIap }));
vi.mock('@offside/app-core/i18n/ko/iap', () => ({ iapText: {} }));
vi.mock('@offside/app-core/i18n/ko/membership', () => ({ membershipText: {} }));
vi.mock('../game/host', () => ({ toast: vi.fn() }));
vi.mock('./adFree', () => ({ adFree: f.adFree }));
vi.mock('./session', () => ({ onSessionChanged: () => {} }));
// T-11-966 GA4 purchase 연결은 purchaseEvent.test.mjs가 본다.
vi.mock('./purchaseEvent', () => ({
  purchaseEvent: { begin() {}, end() {}, take: () => null, confirmed() {}, reset() {} },
}));
vi.mock('./setup', () => ({
  kv: {
    getString: (k) => f.store.get(k),
    set: (k, v) => f.store.set(k, v),
    remove: (k) => f.store.delete(k),
  },
}));
vi.mock('../store', () => ({ accountCache: f.accountCache }));
vi.mock('./store', () => ({
  STORE_SUPPORTED: true,
  connectStore: f.connectStore,
  onStoreError: () => {},
  onStorePurchase: () => {},
}));

const OWNER = { google: true, apple: false, toss: false };
const LATER = new Date(Date.now() + 20 * 86_400_000).toISOString();
const PAST = new Date(Date.now() - 86_400_000).toISOString();
const setAccount = (value) => {
  f.accountCache.value = value;
  for (const fn of f.subs) fn();
};
let m;
beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  f.store.clear();
  f.subs.length = 0;
  f.adFree.member = false;
  f.accountCache.value = undefined;
  f.connectStore.mockResolvedValue(true);
  f.getAvailablePurchases.mockResolvedValue([]);
  m = await import('./membership');
});

describe('membership ad-free follows the server (T-11-847)', () => {
  it('turns ads off from the account response even without a store subscription', async () => {
    setAccount({ id: 'p', linked: OWNER, memberUntil: LATER });
    expect(f.adFree.member).toBe(true);
    await m.recoverMembership();
    expect(f.adFree.member).toBe(true);
    expect(f.store.get('offside_member_until')).toBe(LATER);
    expect(f.claimMembershipIap).not.toHaveBeenCalled();
  });

  it('keeps the saved end when the store has no subscription (no account yet)', async () => {
    f.store.set('offside_member_until', LATER);
    vi.resetModules();
    m = await import('./membership');
    expect(f.adFree.member).toBe(true);
    await m.recoverMembership();
    expect(f.adFree.member).toBe(true);
  });

  it('follows a server end that moved back (refund) and ignores responses without the field', () => {
    setAccount({ id: 'p', linked: OWNER, memberUntil: LATER });
    setAccount({ id: 'p', linked: OWNER });
    expect(f.adFree.member).toBe(true);
    setAccount({ id: 'p', linked: OWNER, memberUntil: PAST });
    expect(f.adFree.member).toBe(false);
    setAccount({ id: 'p', linked: OWNER, memberUntil: null });
    expect(f.store.has('offside_member_until')).toBe(false);
    setAccount('error');
    expect(f.adFree.member).toBe(false);
  });

  it('does not let a profile computed before a renewal claim pull the end back', async () => {
    const OLD = new Date(Date.now() + 3_600_000).toISOString();
    f.store.set('offside_member_until', OLD);
    f.subs.length = 0;
    vi.resetModules();
    m = await import('./membership');
    f.getAvailablePurchases.mockResolvedValue([
      {
        productId: 'com.offsidelab.app.club_monthly',
        purchaseState: 'purchased',
        purchaseToken: 't',
      },
    ]);
    f.claimMembershipIap.mockResolvedValue({ ok: true, data: { until: LATER } });
    f.finishTransaction.mockResolvedValue(undefined);
    await m.recoverMembership();
    expect(f.store.get('offside_member_until')).toBe(LATER);
    setAccount({ id: 'p', linked: OWNER, memberUntil: OLD });
    expect(f.store.get('offside_member_until')).toBe(LATER);
    expect(f.adFree.member).toBe(true);
  });

  it('drops the benefit when the profile is no longer an owner (unlinked login)', () => {
    setAccount({ id: 'p', linked: OWNER, memberUntil: LATER });
    setAccount({ id: 'p', linked: { google: false, apple: false, toss: false } });
    expect(f.adFree.member).toBe(false);
    expect(f.store.has('offside_member_until')).toBe(false);
  });

  it('re-judges an unchanged end so an expired benefit turns off while the app stays open', () => {
    const SOON = new Date(Date.now() + 1000).toISOString();
    setAccount({ id: 'p', linked: OWNER, memberUntil: SOON });
    expect(f.adFree.member).toBe(true);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(Date.now() + 5000));
    setAccount({ id: 'p', linked: OWNER, memberUntil: SOON });
    vi.useRealTimers();
    expect(f.adFree.member).toBe(false);
  });
});
