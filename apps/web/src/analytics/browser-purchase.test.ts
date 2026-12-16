import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONSENT_KEY } from '@offside/app-core/analytics-model';

// T-11-966 웹 결제(엑솔라)의 GA4 purchase. 실제 browser.ts를 쓰고 gtag 큐 · 스크립트 삽입 · fetch는 스텁으로 막는다.
vi.mock('./acquisition.js', () => ({
  recordAcquisition: vi.fn(),
  setAcquisitionConsent: vi.fn(async () => {}),
  acquisitionEnabled: () => false,
}));
vi.mock('../consent-region.js', () => ({ consentByDefault: () => false }));
vi.mock('../ui/adLanding.js', () => ({ landingClickId: () => null }));

const HOST = 'qa.offside.invalid';
type Win = Record<string, unknown> & { dataLayer?: ArrayLike<unknown>[]; fbq: unknown };
let win: Win;
let storage: Map<string, string>;

function stubBrowser() {
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, String(v)),
    removeItem: (k: string) => void storage.delete(k),
  });
  const location = { hostname: HOST, origin: `https://${HOST}`, href: `https://${HOST}/` };
  win = { location, addEventListener: vi.fn(), fbq: vi.fn() };
  vi.stubGlobal('window', win);
  vi.stubGlobal('location', location);
  vi.stubGlobal('document', {
    referrer: '',
    cookie: '',
    head: { append: () => {} },
    createElement: () => ({ dataset: {} }),
  });
  vi.stubGlobal('navigator', {
    locks: { request: (_k: string, fn: () => unknown) => Promise.resolve().then(fn) },
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('network is not allowed in this test');
    }),
  );
}
const purchases = () =>
  (win.dataLayer ?? [])
    .map((a) => Array.from(a))
    .filter((a) => a[0] === 'event' && a[1] === 'purchase')
    .map((a) => a[2] as Record<string, unknown>);
const ORDER = 'wp_0123456789abcdef0123456789abcdef';
const params = {
  transactionId: ORDER,
  productId: 'com.offsidelab.app.scout_5',
  store: 'xsolla',
} as const;

async function boot(consent: 'granted' | 'denied' | null) {
  if (consent) storage.set(CONSENT_KEY, consent);
  const mod = await import('./browser.js');
  mod.initializeAnalytics('shop');
  if (consent === 'granted')
    await vi.waitFor(() => {
      expect((win.dataLayer ?? []).length).toBeGreaterThan(0);
    });
  return mod;
}

describe('web purchase adapter', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_GA4_MEASUREMENT_ID', 'G-TEST123');
    vi.stubEnv('VITE_GA4_HOSTNAME', HOST);
    stubBrowser();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('sends one GA4 purchase per order with value, currency and items', async () => {
    const { trackPurchase } = await boot('granted');
    trackPurchase(params);
    trackPurchase(params);
    const sent = purchases();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      transaction_id: ORDER,
      value: 4400,
      currency: 'KRW',
      store: 'xsolla',
      items: [{ item_id: 'com.offsidelab.app.scout_5', price: 4400, quantity: 1 }],
      send_to: 'G-TEST123',
    });
    expect(win.fbq).not.toHaveBeenCalled();
  });

  it.each(['denied', null] as const)('sends nothing without analytics consent (%s)', async (c) => {
    const { trackPurchase } = await boot(c);
    trackPurchase(params);
    expect(purchases()).toEqual([]);
  });
});
