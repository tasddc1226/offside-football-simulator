/* global vi, beforeEach, describe, it, expect */
const f = vi.hoisted(() => ({
  gather: vi.fn(),
  update: vi.fn(),
  last: vi.fn(),
  inTest: vi.fn(),
  request: vi.fn(),
  order: [],
  os: 'android',
  granted: false,
  status: 'granted',
  app: 'active',
}));
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return f.os;
    },
  },
  AppState: {
    get currentState() {
      return f.app;
    },
    addEventListener: (_e, cb) => {
      setTimeout(() => {
        f.app = 'active';
        cb('active');
      }, 0);
      return { remove() {} };
    },
  },
}));
vi.mock('expo-tracking-transparency', () => ({
  isAvailable: () => true,
  getTrackingPermissionsAsync: () => Promise.resolve({ granted: f.granted, status: f.status }),
  requestTrackingPermissionsAsync: f.request,
}));
vi.mock('react-native-google-mobile-ads', () => ({
  default: () => ({
    setRequestConfiguration: () => Promise.resolve(),
    initialize: () => Promise.resolve(),
  }),
  AdsConsent: { gatherConsent: f.gather, requestInfoUpdate: f.update, getConsentInfo: f.last },
  AdsConsentStatus: { NOT_REQUIRED: 'NOT_REQUIRED', OBTAINED: 'OBTAINED' },
}));
vi.mock('@offside/app-core/i18n/core', () => ({ deviceLocales: () => ['ko-KR'] }));
vi.mock('./adPersonalization', () => ({ allowPersonalizedAds: f.inTest }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  f.os = 'android';
  f.granted = false;
  f.status = 'granted';
  f.app = 'active';
  f.order.length = 0;
  // 기본은 지난 실행의 동의 결과가 없는 기기(첫 실행).
  f.last.mockResolvedValue({ canRequestAds: false, status: 'UNKNOWN' });
});

describe('ad request options', () => {
  it('stays non-personalized before consent and outside the test', async () => {
    f.gather.mockResolvedValue({ canRequestAds: true, status: 'NOT_REQUIRED' });
    f.inTest.mockReturnValue(false);
    const m = await import('./adConsent');
    expect(m.adRequestOptions()).toEqual({ requestNonPersonalizedAdsOnly: true });
    expect(await m.askConsent()).toBe(true);
    expect(m.adRequestOptions()).toEqual({ requestNonPersonalizedAdsOnly: true });
  });

  it('opens only for the test group and passes the consent region', async () => {
    f.gather.mockResolvedValue({ canRequestAds: true, status: 'OBTAINED' });
    f.inTest.mockReturnValue(true);
    const m = await import('./adConsent');
    await m.askConsent();
    expect(f.inTest).toHaveBeenCalledWith({
      os: 'android',
      locales: ['ko-KR'],
      consentRequired: true,
    });
    expect(m.adRequestOptions()).toEqual({ requestNonPersonalizedAdsOnly: false });
  });

  it('does not draw when ads cannot be requested', async () => {
    f.gather.mockResolvedValue({ canRequestAds: false, status: 'REQUIRED' });
    const m = await import('./adConsent');
    expect(await m.askConsent()).toBe(false);
    expect(f.inTest).not.toHaveBeenCalled();
    expect(m.adRequestOptions()).toEqual({ requestNonPersonalizedAdsOnly: true });
  });

  it('does not remember a failed check: the next request asks again (T-11-877b)', async () => {
    f.gather.mockRejectedValueOnce(new Error('network'));
    f.gather.mockResolvedValue({ canRequestAds: true, status: 'NOT_REQUIRED' });
    f.inTest.mockReturnValue(false);
    const m = await import('./adConsent');
    // 진행 중인 확인은 같이 기다린다(한 번만 묻는다).
    const [a, b] = await Promise.all([m.askConsent(), m.askConsent()]);
    expect([a, b]).toEqual([false, false]);
    expect(f.gather).toHaveBeenCalledTimes(1);
    expect(await m.askConsent()).toBe(true);
    expect(f.gather).toHaveBeenCalledTimes(2);
    // 성공은 기억한다.
    expect(await m.askConsent()).toBe(true);
    expect(f.gather).toHaveBeenCalledTimes(2);
  });

  it('falls back to the last stored consent when the check itself fails (T-11-975)', async () => {
    f.gather.mockRejectedValue(new Error('network'));
    f.last.mockResolvedValue({ canRequestAds: true, status: 'OBTAINED' });
    f.inTest.mockReturnValue(true);
    let clock = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const m = await import('./adConsent');
    expect(await m.askConsent()).toBe(true);
    expect(m.consentErrored()).toBe(false);
    // 지난 결과의 동의 지역 여부로 개인화를 정한다.
    expect(f.inTest).toHaveBeenCalledWith(expect.objectContaining({ consentRequired: true }));
    // 이어 간 결과는 잠깐만 쓴다(화면이 뜰 때마다 다시 확인하지 않는다).
    expect(await m.askConsent()).toBe(true);
    expect(f.gather).toHaveBeenCalledTimes(1);
    clock += m.RECHECK_MS - 1;
    await m.askConsent();
    expect(f.gather).toHaveBeenCalledTimes(1);
    // 그 뒤 첫 요청이 실제 확인을 다시 한다. 네트워크가 돌아와 답을 받으면 그 결과를 실행 동안 기억한다.
    clock += 1;
    f.gather.mockResolvedValue({ canRequestAds: true, status: 'NOT_REQUIRED' });
    expect(await m.askConsent()).toBe(true);
    expect(f.gather).toHaveBeenCalledTimes(2);
    expect(f.inTest).toHaveBeenLastCalledWith(expect.objectContaining({ consentRequired: false }));
    clock += m.RECHECK_MS * 10;
    expect(await m.askConsent()).toBe(true);
    expect(f.gather).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it('tells a failed check apart from an answered refusal (T-11-975)', async () => {
    f.gather.mockRejectedValueOnce(new Error('network'));
    f.gather.mockResolvedValue({ canRequestAds: false, status: 'REQUIRED' });
    const m = await import('./adConsent');
    expect(await m.askConsent()).toBe(false);
    expect(m.consentErrored()).toBe(true);
    expect(await m.askConsent()).toBe(false);
    expect(m.consentErrored()).toBe(false);
    // 지난 결과를 읽는 것까지 실패해도 다음 요청이 다시 확인한다.
    vi.resetModules();
    f.gather.mockRejectedValue(new Error('network'));
    f.last.mockRejectedValue(new Error('no activity'));
    const m2 = await import('./adConsent');
    expect(await m2.askConsent()).toBe(false);
    expect(m2.consentErrored()).toBe(true);
  });

  it('remembers an answered "cannot request ads" so the consent form is not shown again', async () => {
    f.gather.mockResolvedValue({ canRequestAds: false, status: 'REQUIRED' });
    const m = await import('./adConsent');
    expect(await m.askConsent()).toBe(false);
    expect(await m.askConsent()).toBe(false);
    expect(f.gather).toHaveBeenCalledTimes(1);
  });

  it('passes the iOS tracking permission (T-11-698)', async () => {
    f.os = 'ios';
    f.granted = true;
    f.gather.mockResolvedValue({ canRequestAds: true, status: 'NOT_REQUIRED' });
    f.inTest.mockReturnValue(true);
    const m = await import('./adConsent');
    await m.askConsent();
    expect(f.inTest).toHaveBeenCalledWith({
      os: 'ios',
      locales: ['ko-KR'],
      consentRequired: false,
      tracking: true,
    });
    expect(m.adRequestOptions()).toEqual({ requestNonPersonalizedAdsOnly: false });
  });

  it('asks ATT itself before AdMob consent when undetermined (T-11-740)', async () => {
    vi.useFakeTimers();
    f.os = 'ios';
    f.status = 'undetermined';
    f.app = 'background';
    f.request.mockImplementation(async () => {
      f.order.push('att');
      return { granted: true, status: 'granted' };
    });
    f.gather.mockImplementation(async () => {
      f.order.push('ump');
      return { canRequestAds: true, status: 'NOT_REQUIRED' };
    });
    f.inTest.mockReturnValue(true);
    const m = await import('./adConsent');
    const done = m.askConsent();
    await vi.runAllTimersAsync();
    expect(await done).toBe(true);
    vi.useRealTimers();
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(f.order).toEqual(['att', 'ump']);
    expect(f.inTest).toHaveBeenCalledWith(expect.objectContaining({ tracking: true }));
  });

  it('never shows the consent message after "Ask App Not to Track" (T-11-988)', async () => {
    f.os = 'ios';
    f.status = 'denied';
    f.inTest.mockReturnValue(false);
    // 동의가 필요한 지역: 창 없이 광고를 요청하지 않는다(전에 동의해 둔 기기도 같다).
    for (const info of [
      { canRequestAds: false, status: 'REQUIRED' },
      { canRequestAds: true, status: 'OBTAINED' },
    ]) {
      vi.resetModules();
      f.update.mockResolvedValue(info);
      const m = await import('./adConsent');
      expect(await m.askConsent()).toBe(false);
    }
    // 그 밖의 지역: 비개인화 광고만 요청한다.
    vi.resetModules();
    f.update.mockResolvedValue({ canRequestAds: true, status: 'NOT_REQUIRED' });
    const m = await import('./adConsent');
    expect(await m.askConsent()).toBe(true);
    expect(m.adRequestOptions()).toEqual({ requestNonPersonalizedAdsOnly: true });
    expect(f.gather).not.toHaveBeenCalled();
  });

  it('does not ask again once answered, and never on Android', async () => {
    f.os = 'ios';
    f.status = 'denied';
    f.gather.mockResolvedValue({ canRequestAds: true, status: 'NOT_REQUIRED' });
    f.inTest.mockReturnValue(false);
    const t = await import('./tracking');
    expect(await t.askTracking()).toBe(false);
    expect(f.request).not.toHaveBeenCalled();
    vi.resetModules();
    f.os = 'android';
    f.status = 'undetermined';
    const t2 = await import('./tracking');
    expect(await t2.askTracking()).toBe(false);
    expect(f.request).not.toHaveBeenCalled();
  });
});
