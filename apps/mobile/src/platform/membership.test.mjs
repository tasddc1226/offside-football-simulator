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
    setAccount({ id: 'p', memberUntil: LATER });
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
    setAccount({ id: 'p', memberUntil: LATER });
    setAccount({ id: 'p' });
    expect(f.adFree.member).toBe(true);
    setAccount({ id: 'p', memberUntil: PAST });
    expect(f.adFree.member).toBe(false);
    setAccount({ id: 'p', memberUntil: null });
    expect(f.store.has('offside_member_until')).toBe(false);
    setAccount('error');
    expect(f.adFree.member).toBe(false);
  });
});
