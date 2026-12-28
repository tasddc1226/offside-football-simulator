/* global vi, beforeEach, afterEach, describe, it, expect */
const f = vi.hoisted(() => ({
  platform: 'ios',
  owned: false,
  consent: vi.fn(),
  consentErrored: false,
  create: vi.fn(),
  listeners: new Map(),
  countReward: vi.fn(),
  funnel: vi.fn(),
  poolCreate: vi.fn(),
  appState: null,
}));
/** SDK 풀 흉내. available을 바꾸고 emit으로 풀 이벤트를 보낸다. */
const fakePool = (poll, state = { available: false }) => {
  const fns = [];
  return {
    poll,
    getAvailability: vi.fn(async () => ({
      available: state.available,
      observedCount: Number(state.available),
    })),
    addListener: (fn) => fns.push(fn),
    emit: (type) => fns.forEach((fn) => fn({ type })),
    state,
  };
};
vi.mock('react-native', () => ({
  Platform: { select: (units) => units[f.platform] },
  AppState: { addEventListener: (_, fn) => (f.appState = fn) },
}));
vi.mock('react-native-google-mobile-ads', () => ({
  AdEventType: { OPENED: 'opened', CLOSED: 'closed', ERROR: 'error' },
  RewardedAdEventType: { LOADED: 'loaded', EARNED_REWARD: 'earned' },
  TestIds: { REWARDED: 'test-rewarded' },
  RewardedAd: { createForAdRequest: f.create },
  AdFormat: { REWARDED: 'rewarded' },
  AdPoolPresets: {
    fullscreen: (format, adUnitId, options) => ({
      poolId: `${format}-${adUnitId}`,
      adUnitId,
      ...options,
    }),
  },
  AdPools: { create: f.poolCreate },
}));
vi.mock('./adConsent', () => ({
  askConsent: f.consent,
  consentErrored: () => f.consentErrored,
  adRequestOptions: () => ({ requestNonPersonalizedAdsOnly: true }),
}));
vi.mock('./adFree', () => ({
  adFree: {
    get owned() {
      return f.owned;
    },
    member: false,
  },
  adsOff: (s) => s.owned || s.member,
}));
vi.mock('./adUsage', () => ({ countReward: f.countReward }));
vi.mock('./adFunnel', () => ({ rewardFunnel: f.funnel }));
vi.mock('@offside/app-core/i18n/ko/ad', () => ({
  adText: { rewardedUnavailable: 'unavailable', rewardedPaused: 'paused' },
}));
let show;
beforeEach(() => {
  vi.stubGlobal('__DEV__', false);
  vi.resetModules();
  vi.clearAllMocks();
  f.listeners.clear();
  f.platform = 'ios';
  f.owned = false;
  f.consentErrored = false;
  f.consent.mockResolvedValue(true);
  // 기본은 미리 불러오기를 못 쓰는 기기(바로 불러오기). 미리 불러오기 사례는 아래에서 따로 준다.
  f.poolCreate.mockRejectedValue(new Error('no preloader'));
  show = vi.fn().mockResolvedValue(undefined);
  f.create.mockImplementation(() => ({
    loaded: true,
    show,
    load: vi.fn(),
    addAdEventListener: (event, fn) => {
      f.listeners.set(event, fn);
      return () => f.listeners.delete(event);
    },
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
async function begin(placement = 'candidates') {
  const { claimReward } = await import('./rewarded');
  const grant = vi.fn();
  const result = claimReward(placement, grant, 'skipped');
  await flush();
  return { grant, result };
}
describe('candidate report rewarded placement', () => {
  it.each([
    ['ios', 'ca-app-pub-3797087216173591/3708867561'],
    ['android', 'ca-app-pub-3797087216173591/3204550669'],
  ])(
    'uses its separate %s unit and grants once after earning and closing',
    async (platform, unit) => {
      f.platform = platform;
      const { grant, result } = await begin();
      expect(f.create).toHaveBeenCalledWith(unit, { requestNonPersonalizedAdsOnly: true });
      f.listeners.get('loaded')();
      expect(show).toHaveBeenCalledOnce();
      f.listeners.get('opened')();
      f.listeners.get('earned')();
      expect(grant).not.toHaveBeenCalled();
      f.listeners.get('closed')();
      expect(await result).toBe('');
      expect(grant).toHaveBeenCalledOnce();
      expect(f.countReward).toHaveBeenCalledExactlyOnceWith('candidates', false);
      expect(f.funnel.mock.calls).toEqual([
        ['press', 'candidates'],
        ['earned', 'candidates', undefined, expect.any(Number)],
      ]);
      expect(f.listeners.size).toBe(0);
    },
  );
  it('grants once when the reward signal arrives just after the close signal (T-11-877b)', async () => {
    vi.useFakeTimers();
    const { claimReward } = await import('./rewarded');
    const grant = vi.fn();
    const result = claimReward('boost', grant, 'skipped');
    await vi.advanceTimersByTimeAsync(0);
    f.listeners.get('loaded')();
    f.listeners.get('opened')();
    f.listeners.get('closed')();
    // 닫힘만으로는 아직 판정하지 않는다.
    await vi.advanceTimersByTimeAsync(300);
    expect(grant).not.toHaveBeenCalled();
    const earned = f.listeners.get('earned');
    const closed = f.listeners.get('closed');
    earned();
    expect(await result).toBe('');
    // 판정 뒤에는 리스너가 없고, 붙들고 있던 신호가 다시 와도 보상은 한 번뿐이다.
    expect(f.listeners.size).toBe(0);
    earned();
    closed();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(grant).toHaveBeenCalledOnce();
    expect(f.countReward).toHaveBeenCalledExactlyOnceWith('boost', false);
    expect(f.funnel.mock.calls).toEqual([
      ['press', 'boost'],
      ['earned', 'boost', undefined, 0],
    ]);
    vi.useRealTimers();
  });
  it('does not grant twice when close and reward signals repeat', async () => {
    const { grant, result } = await begin();
    f.listeners.get('loaded')();
    f.listeners.get('opened')();
    const earned = f.listeners.get('earned');
    const closed = f.listeners.get('closed');
    earned();
    earned();
    closed();
    closed();
    earned();
    expect(await result).toBe('');
    await flush();
    expect(grant).toHaveBeenCalledOnce();
    expect(f.funnel.mock.calls.filter(([e]) => e === 'earned')).toHaveLength(1);
  });
  it('tells the viewer they skipped when the ad opened but closed before reward', async () => {
    vi.useFakeTimers();
    const { EARN_GRACE_MS, claimReward } = await import('./rewarded');
    const grant = vi.fn();
    const result = claimReward('candidates', grant, 'skipped');
    await vi.advanceTimersByTimeAsync(0);
    f.listeners.get('loaded')();
    f.listeners.get('opened')();
    f.listeners.get('closed')();
    f.listeners.get('closed')?.();
    // 보상 신호를 잠깐 기다린 뒤 '끝까지 보지 않음'으로 끝낸다.
    await vi.advanceTimersByTimeAsync(EARN_GRACE_MS);
    vi.useRealTimers();
    expect(await result).toBe('skipped');
    expect(grant).not.toHaveBeenCalled();
    expect(f.countReward).not.toHaveBeenCalled();
    expect(f.funnel).toHaveBeenLastCalledWith('closed', 'candidates', undefined, 0);
  });
  it.each(['closed', 'error'])('reports unavailable on %s before the ad opens', async (event) => {
    const { grant, result } = await begin();
    f.listeners.get(event)();
    expect(await result).toBe('unavailable');
    expect(grant).not.toHaveBeenCalled();
  });
  it('does not request an ad when consent is unavailable', async () => {
    f.consent.mockResolvedValue(false);
    const { grant, result } = await begin();
    expect(await result).toBe('unavailable');
    expect(f.create).not.toHaveBeenCalled();
    expect(grant).not.toHaveBeenCalled();
    expect(f.funnel.mock.calls).toEqual([
      ['press', 'candidates'],
      ['failed', 'candidates', 'consent'],
    ]);
  });
  it('grants without an ad for an ad-free purchaser', async () => {
    f.owned = true;
    const { grant, result } = await begin();
    expect(await result).toBe('');
    expect(grant).toHaveBeenCalledOnce();
    expect(f.create).not.toHaveBeenCalled();
    expect(f.countReward).toHaveBeenCalledExactlyOnceWith('candidates', true);
    expect(f.funnel).not.toHaveBeenCalled();
  });
  it('uses Google test ads in development', async () => {
    vi.stubGlobal('__DEV__', true);
    const { result } = await begin();
    expect(f.create.mock.calls[0][0]).toBe('test-rewarded');
    f.listeners.get('closed')();
    await result;
  });
});
describe('boost', () => {
  it('has no daily limit', async () => {
    for (let i = 0; i < 25; i++) {
      const { grant, result } = await begin('boost');
      f.listeners.get('loaded')();
      f.listeners.get('opened')();
      f.listeners.get('earned')();
      f.listeners.get('closed')();
      expect(await result).toBe('');
      expect(grant).toHaveBeenCalledOnce();
    }
  });
});
describe('T-11-558 preloaded rewarded ads', () => {
  function pooledAd() {
    const events = new Map();
    return {
      events,
      format: 'rewarded',
      isStaleByPolicy: () => false,
      destroy: vi.fn(),
      show: vi.fn().mockResolvedValue(undefined),
      addAdEventListener: (event, fn) => {
        events.set(event, fn);
        return () => events.delete(event);
      },
    };
  }
  it('prepares one non-personalized pool per unit and skips ad-free purchasers', async () => {
    f.poolCreate.mockResolvedValue(fakePool(vi.fn()));
    const { prepareReward } = await import('./rewarded');
    prepareReward('boost');
    prepareReward('boost');
    await flush();
    expect(f.poolCreate).toHaveBeenCalledExactlyOnceWith({
      poolId: 'rewarded-ca-app-pub-3797087216173591/9962450572',
      adUnitId: 'ca-app-pub-3797087216173591/9962450572',
      requestOptions: { requestNonPersonalizedAdsOnly: true },
    });
    f.owned = true;
    prepareReward('peek');
    await flush();
    expect(f.poolCreate).toHaveBeenCalledOnce();
  });
  it('shows a preloaded ad right away and grants after earning', async () => {
    const ad = pooledAd();
    f.poolCreate.mockResolvedValue(fakePool(vi.fn().mockResolvedValue({ status: 'filled', ad })));
    const { prepareReward } = await import('./rewarded');
    prepareReward('candidates');
    const { grant, result } = await begin();
    expect(ad.show).toHaveBeenCalledOnce();
    expect(f.create).not.toHaveBeenCalled();
    ad.events.get('opened')();
    ad.events.get('earned')();
    ad.events.get('closed')();
    expect(await result).toBe('');
    expect(grant).toHaveBeenCalledOnce();
    expect(ad.destroy).toHaveBeenCalledOnce();
    expect(ad.events.size).toBe(0);
  });
  it.each([
    ['empty', { status: 'empty' }],
    ['no-fill', { status: 'no-fill', error: {} }],
  ])('loads on demand when the pool is %s', async (_, polled) => {
    f.poolCreate.mockResolvedValue(fakePool(vi.fn().mockResolvedValue(polled)));
    const { grant, result } = await begin();
    expect(f.create).toHaveBeenCalledOnce();
    f.listeners.get('loaded')();
    f.listeners.get('opened')();
    f.listeners.get('earned')();
    f.listeners.get('closed')();
    expect(await result).toBe('');
    expect(grant).toHaveBeenCalledOnce();
  });
  it('drops a stale preloaded ad and loads on demand', async () => {
    const ad = { ...pooledAd(), isStaleByPolicy: () => true };
    f.poolCreate.mockResolvedValue(fakePool(vi.fn().mockResolvedValue({ status: 'filled', ad })));
    const { result } = await begin();
    expect(ad.destroy).toHaveBeenCalledOnce();
    expect(ad.show).not.toHaveBeenCalled();
    expect(f.create).toHaveBeenCalledOnce();
    f.listeners.get('closed')();
    await result;
  });
  it('falls back to loading on demand when the preloaded ad cannot be shown', async () => {
    const ad = pooledAd();
    ad.show.mockRejectedValue(new Error('declined'));
    f.poolCreate.mockResolvedValue(fakePool(vi.fn().mockResolvedValue({ status: 'filled', ad })));
    const { result } = await begin();
    await flush();
    expect(ad.destroy).toHaveBeenCalledOnce();
    expect(f.create).toHaveBeenCalledOnce();
    f.listeners.get('closed')();
    expect(await result).toBe('unavailable');
  });
});

describe('T-11-811 failure reasons and pause after repeated failures', () => {
  it.each([
    [{ reason: 'no-fill', phase: 'load' }, 'no_fill'],
    [{ reason: 'mediation-no-fill', phase: 'load' }, 'no_fill'],
    [{ reason: 'network-error', phase: 'load' }, 'network'],
    [{ reason: 'timeout', phase: 'load' }, 'timeout'],
    [{ reason: 'no-fill', phase: 'show' }, 'show'],
    [{ reason: 'internal-error', phase: 'load' }, 'internal'],
    [{ reason: 'server-error', phase: 'load' }, 'internal'],
    [{ reason: 'invalid-request', phase: 'load' }, 'invalid'],
    [{ reason: 'mediation-adapter-error', phase: 'load' }, 'adapter'],
    [{ reason: 'ad-already-used', phase: 'load' }, 'other'],
    [undefined, 'other'],
  ])('maps SDK error %o to %s', async (error, reason) => {
    const { failReason } = await import('./rewarded');
    expect(failReason(error)).toBe(reason);
  });
  it('sends the SDK failure reason with the failed funnel event', async () => {
    const { result } = await begin('boost');
    f.listeners.get('error')({ reason: 'no-fill', phase: 'load' });
    expect(await result).toBe('unavailable');
    expect(f.funnel).toHaveBeenLastCalledWith('failed', 'boost', 'no_fill');
  });
  it('reports show when a loaded ad cannot be shown', async () => {
    show.mockRejectedValue(new Error('cannot present'));
    const { result } = await begin('boost');
    f.listeners.get('loaded')();
    expect(await result).toBe('unavailable');
    expect(f.funnel).toHaveBeenLastCalledWith('failed', 'boost', 'show');
  });
  it('reports timeout when the ad never loads within 20 seconds', async () => {
    vi.useFakeTimers();
    try {
      f.create.mockImplementation(() => ({
        loaded: false,
        show,
        load: vi.fn(),
        addAdEventListener: (event, fn) => {
          f.listeners.set(event, fn);
          return () => f.listeners.delete(event);
        },
      }));
      const { claimReward } = await import('./rewarded');
      const result = claimReward('boost', vi.fn(), 'skipped');
      await vi.advanceTimersByTimeAsync(20_000);
      expect(await result).toBe('unavailable');
      expect(f.funnel).toHaveBeenLastCalledWith('failed', 'boost', 'timeout');
    } finally {
      vi.useRealTimers();
    }
  });
  async function fail(placement = 'boost') {
    const { result } = await begin(placement);
    f.listeners.get('error')({ reason: 'no-fill', phase: 'load' });
    return result;
  }
  it('pauses for two minutes after three failures in a row, then tries again', async () => {
    let clock = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const { FAIL_STREAK } = await import('./rewarded');
    const { PAUSE_MS } = await import('./rewardPause');
    expect(FAIL_STREAK).toBe(3);
    expect(await fail()).toBe('unavailable');
    expect(await fail('attendance')).toBe('unavailable');
    expect(await fail()).toBe('paused');
    expect(f.create).toHaveBeenCalledTimes(3);

    // 쉬는 동안은 광고를 만들지 않고 바로 안내한다.
    const { claimReward } = await import('./rewarded');
    clock += PAUSE_MS - 1;
    const asked = f.consent.mock.calls.length;
    expect(await claimReward('boost', vi.fn(), 'skipped')).toBe('paused');
    expect(f.create).toHaveBeenCalledTimes(3);
    expect(f.consent).toHaveBeenCalledTimes(asked);
    expect(f.funnel).toHaveBeenLastCalledWith('failed', 'boost', 'paused');

    clock += 1;
    const { grant, result } = await begin('boost');
    expect(f.create).toHaveBeenCalledTimes(4);
    f.listeners.get('loaded')();
    f.listeners.get('opened')();
    f.listeners.get('earned')();
    f.listeners.get('closed')();
    expect(await result).toBe('');
    expect(grant).toHaveBeenCalledOnce();
  });
  it('shows an already preloaded ad during the pause without a new request (T-11-975)', async () => {
    let clock = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const events = new Map();
    const ad = {
      format: 'rewarded',
      isStaleByPolicy: () => false,
      show: vi.fn().mockResolvedValue(undefined),
      destroy: vi.fn(),
      addAdEventListener: (event, fn) => {
        events.set(event, fn);
        return () => events.delete(event);
      },
    };
    const poll = vi.fn().mockResolvedValue({ status: 'empty' });
    f.poolCreate.mockResolvedValue(fakePool(poll));
    expect(await fail()).toBe('unavailable');
    expect(await fail()).toBe('unavailable');
    expect(await fail()).toBe('paused');
    expect(f.create).toHaveBeenCalledTimes(3);
    // 준비된 광고가 없으면 그대로 쉰다. 풀을 만든 적 없는 곳도 쉰다(새로 만들지 않는다).
    const { claimReward } = await import('./rewarded');
    const { PAUSE_MS } = await import('./rewardPause');
    expect(await claimReward('boost', vi.fn(), 'skipped')).toBe('paused');
    expect(await claimReward('season', vi.fn(), 'skipped')).toBe('paused');
    expect(f.poolCreate).toHaveBeenCalledOnce();
    // 그사이 SDK가 채워 두었으면 띄우고, 쉼도 끝난다.
    poll.mockResolvedValueOnce({ status: 'filled', ad });
    clock += 1_000;
    const { grant, result } = await begin('boost');
    expect(ad.show).toHaveBeenCalledOnce();
    expect(f.create).toHaveBeenCalledTimes(3);
    events.get('opened')();
    events.get('earned')();
    events.get('closed')();
    expect(await result).toBe('');
    expect(grant).toHaveBeenCalledOnce();
    expect(clock).toBeLessThan(1_000_000 + PAUSE_MS);
    await fail();
    expect(f.create).toHaveBeenCalledTimes(4);
  });
  async function pauseWith(pool) {
    f.poolCreate.mockResolvedValue(pool);
    expect(await fail()).toBe('unavailable');
    expect(await fail()).toBe('unavailable');
    expect(await fail()).toBe('paused');
    f.funnel.mockClear();
  }
  it('keeps the pause and the real reason when a ready ad fails during it (T-11-975)', async () => {
    let clock = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const ad = {
      format: 'rewarded',
      isStaleByPolicy: () => false,
      show: vi.fn().mockRejectedValue(new Error('cannot present')),
      destroy: vi.fn(),
      addAdEventListener: () => () => {},
    };
    const poll = vi.fn().mockResolvedValue({ status: 'empty' });
    await pauseWith(fakePool(poll));
    const { claimReward } = await import('./rewarded');
    const { PAUSE_MS } = await import('./rewardPause');
    poll.mockResolvedValue({ status: 'filled', ad });
    // 세 번 연달아 못 띄워도 쉬는 중 안내 그대로이고, 쉬는 시간이 늘지 않는다.
    for (let i = 0; i < 3; i++) {
      clock += 1_000;
      expect(await claimReward('boost', vi.fn(), 'skipped')).toBe('paused');
      expect(f.funnel).toHaveBeenLastCalledWith('failed', 'boost', 'show');
    }
    expect(ad.destroy).toHaveBeenCalledTimes(3);
    expect(f.create).toHaveBeenCalledTimes(3);
    poll.mockResolvedValue({ status: 'empty' });
    clock = 1_000_000 + PAUSE_MS;
    // 원래 쉬는 시간이 끝나면 바로 다시 부르고, 연속 실패도 처음부터 센다.
    expect(await fail()).toBe('unavailable');
    expect(f.create).toHaveBeenCalledTimes(4);
  });
  it('answers at once during the pause when no pool is ready, and within half a second when the poll hangs (T-11-975)', async () => {
    vi.useFakeTimers();
    try {
      const poll = vi.fn().mockResolvedValue({ status: 'empty' });
      f.poolCreate.mockResolvedValue(fakePool(poll));
      const { claimReward, PAUSED_POLL_MS } = await import('./rewarded');
      const failOnce = async () => {
        const result = claimReward('boost', vi.fn(), 'skipped');
        await vi.advanceTimersByTimeAsync(0);
        f.listeners.get('error')({ reason: 'no-fill', phase: 'load' });
        return result;
      };
      await failOnce();
      await failOnce();
      expect(await failOnce()).toBe('paused');
      // 풀을 만든 적 없는 곳: 타이머 없이 바로 끝난다(풀도 만들지 않는다).
      const made = f.poolCreate.mock.calls.length;
      expect(await claimReward('season', vi.fn(), 'skipped')).toBe('paused');
      expect(f.poolCreate).toHaveBeenCalledTimes(made);
      // 꺼내기가 끝나지 않으면 PAUSED_POLL_MS에서 끊고, 늦게 온 광고는 버린다.
      const late = { destroy: vi.fn() };
      let fill;
      poll.mockReturnValue(new Promise((resolve) => (fill = resolve)));
      let settled = '';
      void claimReward('boost', vi.fn(), 'skipped').then((m) => (settled = m));
      await vi.advanceTimersByTimeAsync(PAUSED_POLL_MS - 1);
      expect(settled).toBe('');
      await vi.advanceTimersByTimeAsync(1);
      expect(settled).toBe('paused');
      expect(f.funnel).toHaveBeenLastCalledWith('failed', 'boost', 'paused');
      fill({ status: 'filled', ad: late });
      await vi.advanceTimersByTimeAsync(0);
      expect(late.destroy).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
  it('tells a failed consent check apart and builds the pool again next time (T-11-975)', async () => {
    f.consent.mockResolvedValue(false);
    f.consentErrored = true;
    const { prepareReward } = await import('./rewarded');
    prepareReward('boost');
    const { result } = await begin('boost');
    expect(await result).toBe('unavailable');
    expect(f.funnel).toHaveBeenLastCalledWith('failed', 'boost', 'consent_error');
    expect(f.poolCreate).not.toHaveBeenCalled();
    f.consent.mockResolvedValue(true);
    f.consentErrored = false;
    f.poolCreate.mockResolvedValue(fakePool(vi.fn().mockResolvedValue({ status: 'empty' })));
    // 화면이 다시 떠도 동의 확인 · 풀 만들기를 되풀이하지 않고, 누를 때 다시 만든다.
    const before = f.consent.mock.calls.length;
    prepareReward('boost');
    prepareReward('boost');
    await flush();
    expect(f.consent).toHaveBeenCalledTimes(before);
    expect(f.poolCreate).not.toHaveBeenCalled();
    const again = await begin('boost');
    await flush();
    expect(f.poolCreate).toHaveBeenCalledOnce();
    f.listeners.get('closed')();
    await again.result;
    // 동의하지 않아 못 만든 풀은 다시 만들지 않는다.
    f.consent.mockResolvedValue(false);
    prepareReward('peek');
    await flush();
    prepareReward('peek');
    const asked = f.consent.mock.calls.length;
    await flush();
    expect(f.consent).toHaveBeenCalledTimes(asked);
    const peek = await begin('peek');
    await peek.result;
    expect(f.funnel).toHaveBeenLastCalledWith('failed', 'peek', 'consent');
  });
  it('starts counting again after an ad opens', async () => {
    expect(await fail()).toBe('unavailable');
    expect(await fail()).toBe('unavailable');
    const { result } = await begin('boost');
    f.listeners.get('loaded')();
    f.listeners.get('opened')();
    f.listeners.get('closed')();
    expect(await result).toBe('skipped');
    expect(await fail()).toBe('unavailable');
    expect(await fail()).toBe('unavailable');
    expect(await fail()).toBe('paused');
  });
});

it('ignores repeated load notifications and prevents overlapping requests', async () => {
  const { result, grant } = await begin();
  const { claimReward } = await import('./rewarded');
  const second = vi.fn();
  expect(await claimReward('boost', second, 'skipped')).toBe('unavailable');
  f.listeners.get('loaded')();
  f.listeners.get('loaded')();
  expect(show).toHaveBeenCalledOnce();
  f.listeners.get('opened')();
  f.listeners.get('earned')();
  f.listeners.get('closed')();
  expect(await result).toBe('');
  expect(grant).toHaveBeenCalledOnce();
  expect(second).not.toHaveBeenCalled();
});
it('falls back to a direct request if the preloader rejects', async () => {
  f.poolCreate.mockResolvedValue(fakePool(vi.fn().mockRejectedValue(new Error('pool failed'))));
  const { result } = await begin();
  expect(f.create).toHaveBeenCalledOnce();
  f.listeners.get('error')({ reason: 'network' });
  expect(await result).toBe('unavailable');
});

it('unlocks after a missing open callback and ignores delayed load signals', async () => {
  vi.useFakeTimers();
  try {
    const { claimReward } = await import('./rewarded');
    const result = claimReward('boost', vi.fn(), 'skipped');
    await vi.advanceTimersByTimeAsync(0);
    const loaded = f.listeners.get('loaded');
    loaded();
    await vi.advanceTimersByTimeAsync(20000);
    expect(await result).toBe('unavailable');
    loaded();
    expect(show).toHaveBeenCalledOnce();
    expect(f.listeners.size).toBe(0);
    f.owned = true;
    expect(await claimReward('boost', vi.fn(), 'skipped')).toBe('');
  } finally {
    vi.useRealTimers();
  }
});

it('cleans up if loading fails synchronously', async () => {
  const make = f.create.getMockImplementation();
  f.create.mockImplementationOnce(() => ({
    ...make(),
    load() {
      throw new Error('load failed');
    },
  }));
  const { result, grant } = await begin();
  expect(await result).toBe('unavailable');
  expect(f.listeners.size).toBe(0);
  expect(grant).not.toHaveBeenCalled();
});

describe('T-11-998 the pause every ad button reads', () => {
  const BOOST = 'ca-app-pub-3797087216173591/9962450572';
  let mod, pause;
  beforeEach(async () => {
    vi.useFakeTimers();
    mod = await import('./rewarded');
    pause = await import('./rewardPause');
  });
  afterEach(() => vi.useRealTimers());
  async function failTimes(n) {
    for (let i = 0; i < n; i++) {
      const result = mod.claimReward('boost', vi.fn(), 'skipped');
      await vi.advanceTimersByTimeAsync(0);
      f.listeners.get('error')({ reason: 'no-fill', phase: 'load' });
      await result;
    }
  }
  const left = () => pause.rewardPause.left;
  const ready = () => pause.rewardPause.ready;

  it('counts down from two minutes after the third failure and then opens by itself', async () => {
    await failTimes(2);
    expect(left()).toBe(0);
    await failTimes(1);
    expect(left()).toBe(120);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(left()).toBe(119);
    await vi.advanceTimersByTimeAsync(118_000);
    expect(left()).toBe(1);
    expect(pause.rewardPaused()).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(left()).toBe(0);
    expect(pause.rewardPaused()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('shows the right time when the app returns from the background', async () => {
    await failTimes(3);
    const start = Date.now();
    // 뒤에 있는 동안 타이머는 멈추고 시각만 흐른다.
    vi.setSystemTime(start + 75_400);
    f.appState('background');
    expect(left()).toBe(120);
    f.appState('active');
    expect(left()).toBe(45);
    vi.setSystemTime(start + 300_000);
    f.appState('active');
    expect(left()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('follows the ready ad without taking it: at the start, by event and on return', async () => {
    const pool = fakePool(vi.fn().mockResolvedValue({ status: 'empty' }), { available: true });
    f.poolCreate.mockResolvedValue(pool);
    await failTimes(3);
    pool.poll.mockClear();
    await vi.advanceTimersByTimeAsync(0);
    expect(ready()[BOOST]).toBe(true);
    pool.emit('exhausted');
    expect(ready()[BOOST]).toBe(false);
    pool.emit('available');
    expect(ready()[BOOST]).toBe(true);
    pool.state.available = false;
    f.appState('active');
    await vi.advanceTimersByTimeAsync(0);
    expect(ready()[BOOST]).toBe(false);
    expect(pool.poll).not.toHaveBeenCalled();
    expect(f.poolCreate).toHaveBeenCalledOnce();
  });
  it('drops a late answer when an event arrived while asking', async () => {
    const pool = fakePool(vi.fn().mockResolvedValue({ status: 'empty' }), { available: true });
    f.poolCreate.mockResolvedValue(pool);
    await failTimes(3);
    pool.emit('exhausted');
    await vi.advanceTimersByTimeAsync(0);
    expect(ready()[BOOST]).toBe(false);
  });
  it('locks the button when the ad that looked ready is gone, and keeps the paused reason', async () => {
    const pool = fakePool(vi.fn().mockResolvedValue({ status: 'empty' }), { available: true });
    f.poolCreate.mockResolvedValue(pool);
    await failTimes(3);
    await vi.advanceTimersByTimeAsync(0);
    f.funnel.mockClear();
    pool.getAvailability.mockResolvedValue({ available: false });
    expect(await mod.claimReward('boost', vi.fn(), 'skipped')).toBe('paused');
    expect(f.funnel.mock.calls).toEqual([
      ['press', 'boost'],
      ['failed', 'boost', 'paused'],
    ]);
    expect(ready()[BOOST]).toBe(false);
  });
  it('opens again when a slow pool still holds an ad', async () => {
    const pool = fakePool(vi.fn().mockResolvedValue({ status: 'empty' }), { available: true });
    f.poolCreate.mockResolvedValue(pool);
    await failTimes(3);
    pool.poll.mockReturnValue(new Promise(() => {}));
    const pressed = mod.claimReward('boost', vi.fn(), 'skipped');
    await vi.advanceTimersByTimeAsync(mod.PAUSED_POLL_MS);
    expect(await pressed).toBe('paused');
    await vi.advanceTimersByTimeAsync(0);
    expect(ready()[BOOST]).toBe(true);
  });
  it('already knows about a ready ad when the pause starts', async () => {
    f.poolCreate.mockResolvedValue(
      fakePool(vi.fn().mockResolvedValue({ status: 'empty' }), { available: true }),
    );
    mod.prepareReward('boost');
    await vi.advanceTimersByTimeAsync(0);
    expect(left()).toBe(0);
    expect(ready()[BOOST]).toBe(true);
    pause.beginPause();
    expect(left()).toBe(120);
    expect(ready()[BOOST]).toBe(true);
  });
  it('counts a locked button once per place per pause', async () => {
    await failTimes(3);
    f.funnel.mockClear();
    pause.noteLocked('boost');
    pause.noteLocked('boost');
    pause.noteLocked('peek');
    expect(f.funnel.mock.calls).toEqual([
      ['locked', 'boost'],
      ['locked', 'peek'],
    ]);
    await vi.advanceTimersByTimeAsync(pause.PAUSE_MS);
    await failTimes(3);
    f.funnel.mockClear();
    pause.noteLocked('boost');
    expect(f.funnel.mock.calls).toEqual([['locked', 'boost']]);
  });
});
