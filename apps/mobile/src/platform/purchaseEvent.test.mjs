/* global vi, beforeEach, describe, it, expect */
// T-11-966 앱 결제 GA4 purchase 연결. Android에서만 nativeAnalytics.purchase로 보내고, 이용 분석 동의 · 계정이 바뀌면 진행 중
// 시도를 버린다(값 · 중복 · 시도 판정은 packages/app-core purchaseEvent.test.ts).
const f = vi.hoisted(() => ({
  os: 'android',
  purchase: vi.fn(),
  consent: null,
  session: null,
}));
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return f.os;
    },
  },
}));
vi.mock('../analytics', () => ({
  nativeAnalytics: { purchase: f.purchase },
  onAnalyticsConsent: (fn) => {
    f.consent = fn;
    return () => {};
  },
}));
vi.mock('./session', () => ({ onSessionChanged: (fn) => (f.session = fn) }));

const BOOST = 'com.offsidelab.app.boost_10';
const buy = () => ({ id: 'GPA.1', productId: BOOST, transactionDate: Date.now() + 1000 });

describe('app purchase → GA4 purchase (T-11-966)', () => {
  beforeEach(() => {
    vi.resetModules();
    f.os = 'android';
    f.purchase.mockReset();
  });

  it('sends one purchase on Android after the server confirmed the tapped purchase', async () => {
    const { purchaseEvent } = await import('./purchaseEvent');
    purchaseEvent.begin(BOOST);
    const t = purchaseEvent.take(buy());
    expect(f.purchase).not.toHaveBeenCalled();
    purchaseEvent.confirmed(t);
    purchaseEvent.confirmed(t);
    expect(f.purchase).toHaveBeenCalledTimes(1);
    const [params, alive] = f.purchase.mock.calls[0];
    expect(params).toEqual({
      transaction_id: 'GPA.1',
      value: 2200,
      currency: 'KRW',
      store: 'google',
      items: [{ item_id: BOOST, price: 2200, quantity: 1 }],
    });
    expect(alive()).toBe(true);
    f.consent();
    expect(alive()).toBe(false);
  });

  it('does not send on iOS (Firebase auto in_app_purchase would double count)', async () => {
    f.os = 'ios';
    const { purchaseEvent } = await import('./purchaseEvent');
    purchaseEvent.begin(BOOST);
    purchaseEvent.confirmed(purchaseEvent.take(buy()));
    expect(f.purchase).not.toHaveBeenCalled();
  });

  it.each(['consent', 'session'])('drops an attempt in flight when %s changes', async (k) => {
    const { purchaseEvent } = await import('./purchaseEvent');
    purchaseEvent.begin(BOOST);
    const t = purchaseEvent.take(buy());
    f[k]();
    purchaseEvent.confirmed(t);
    expect(f.purchase).not.toHaveBeenCalled();
  });
});
