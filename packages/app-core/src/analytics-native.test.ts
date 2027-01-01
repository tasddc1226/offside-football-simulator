import { describe, it, expect, vi } from 'vitest';
import {
  createNativeAnalytics,
  type NativeAnalyticsSDK,
  type TrackingGate,
} from './analytics-native.js';
import { emptyLedger, type Consent, type Params } from './analytics-model.js';
const career = (cid = 'PRIVATE-ID') => ({
  cid,
  pos: 'FW',
  trait: 'late',
  career: [] as unknown[],
  retired: false,
});
function setup(
  options: {
    missing?: boolean;
    disabled?: boolean;
    initial?: Consent;
    tracking?: TrackingGate;
  } = {},
) {
  let consent: Consent = options.initial ?? 'unknown';
  let ledger = emptyLedger();
  const events: { name: string; params: Params }[] = [];
  const sdk: NativeAnalyticsSDK = {
    consent: vi.fn(async () => {}),
    collect: vi.fn(async () => {}),
    reset: vi.fn(async () => {}),
    event: vi.fn(async (name, params) => {
      events.push({ name, params });
    }),
  };
  const io = {
    enabled: () => !options.disabled,
    ...(options.tracking ? { tracking: options.tracking } : {}),
    load: vi.fn(async () => (options.missing ? null : sdk)),
    readConsent: () => consent,
    writeConsent: (v: Consent) => {
      consent = v;
    },
    readLedger: () => structuredClone(ledger),
    writeLedger: (v: typeof ledger) => {
      ledger = structuredClone(v);
    },
    now: () => 1700000000000,
    appVersion: '1.0.0',
  };
  const a = createNativeAnalytics(io);
  a.initialize('home', 'restored');
  return { a, sdk, events, io };
}
describe('iOS 앱 추적 허용(ATT)과 이용 분석 (T-11-988)', () => {
  it('답을 기다리는 동안 묻지 않고, 추적 안 함이면 끝까지 묻지 않는다', async () => {
    const h = setup({ tracking: 'pending' });
    expect(h.a.asking()).toBe('wait');
    h.a.setTracking('blocked');
    await h.a.settled();
    expect(h.a.asking()).toBe('none');
    expect(h.a.choosable()).toBe(false);
    h.a.setConsent('granted');
    h.a.trackPage('game');
    await h.a.settled();
    expect(h.a.getConsent()).toBe('denied');
    expect(h.io.readConsent()).toBe('unknown');
    expect(h.sdk.collect).not.toHaveBeenCalledWith(true);
    expect(h.events).toEqual([]);
  });
  it('전에 동의했어도 추적 안 함이면 수집을 끄고, 저장된 동의는 지우지 않는다', async () => {
    const h = setup({ initial: 'granted', tracking: 'pending' });
    await h.a.settled();
    expect(h.sdk.collect).not.toHaveBeenCalled();
    h.a.setTracking('blocked');
    await h.a.settled();
    expect(h.sdk.collect).toHaveBeenLastCalledWith(false);
    expect(h.sdk.consent).toHaveBeenLastCalledWith(false);
    expect(h.a.getConsent()).toBe('denied');
    expect(h.io.readConsent()).toBe('granted');
    expect(h.events).toEqual([]);
  });
  it('추적을 허용하면 전처럼 묻고, 동의한 기기는 기록을 비우지 않고 이어 보낸다', async () => {
    const ask = setup({ tracking: 'pending' });
    ask.a.setTracking('allowed');
    expect(ask.a.asking()).toBe('ask');
    const h = setup({ initial: 'granted', tracking: 'pending' });
    h.a.setTracking('allowed');
    await h.a.settled();
    expect(h.sdk.reset).not.toHaveBeenCalled();
    expect(h.events.map((e) => e.name)).toEqual(['screen_view']);
    expect(h.a.asking()).toBe('none');
  });
});
describe('native consent and transport', () => {
  it.each(['unknown', 'denied'] as const)(
    'sends nothing before explicit grant (%s)',
    async (initial) => {
      const h = setup({ initial });
      await h.a.settled();
      h.a.analytics.start(career(), null);
      h.a.analytics.play(career(), true);
      h.a.trackPage('game');
      await h.a.settled();
      expect(h.events).toEqual([]);
      expect(h.sdk.collect).not.toHaveBeenCalledWith(true);
      h.a.setConsent('granted');
      await h.a.settled();
      expect(h.events.map((e) => e.name)).toEqual(['screen_view']);
    },
  );
  it('dedupes all shared events over relaunch; never forwards IDs or arbitrary screens', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    const s = career();
    h.a.analytics.start(s, null);
    h.a.analytics.play(s, true);
    s.career = [{}];
    h.a.analytics.firstSeason(s);
    s.career = [{}, {}, {}];
    h.a.analytics.firstSeason(s);
    s.retired = true;
    h.a.analytics.retire(s);
    await h.a.settled();
    const next = createNativeAnalytics(h.io);
    next.initialize('PRIVATE-SCREEN?email=PRIVATE', s.cid);
    await next.settled();
    next.analytics.start(s, null);
    next.analytics.play(s, true);
    next.analytics.firstSeason(s);
    next.analytics.retire(s);
    await next.settled();
    expect(h.events.map((e) => e.name)).toEqual([
      'screen_view',
      'career_start',
      'first_action_complete',
      'first_season_complete',
      'career_progress_milestone',
      'career_retire',
      'screen_view',
    ]);
    expect(JSON.stringify(h.events)).not.toContain('PRIVATE');
    expect(h.events.at(-1)?.params.screen_name).toBe('other');
  });
  it('drops queued sends immediately on withdrawal, disables SDK, and clears analytics only', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    h.events.length = 0;
    h.a.analytics.start(career(), null);
    h.a.setConsent('denied');
    h.a.analytics.play(career(), true);
    h.a.trackPage('game');
    await h.a.settled();
    expect(h.events).toEqual([]);
    expect(h.sdk.collect).toHaveBeenLastCalledWith(false);
    expect(h.sdk.consent).toHaveBeenLastCalledWith(false);
    expect(h.sdk.reset).toHaveBeenCalled();
    expect(h.io.readConsent()).toBe('denied');
    expect(h.io.readLedger()).toEqual(emptyLedger());
  });
  it('withdrawal during SDK initialization cannot enable collection', async () => {
    const h = setup();
    await h.a.settled();
    let release!: () => void;
    h.sdk.consent = vi.fn(async (value) => {
      if (value)
        await new Promise<void>((resolve) => {
          release = resolve;
        });
    });
    h.a.setConsent('granted');
    await vi.waitFor(() => expect(release).toBeDefined());
    h.a.setConsent('denied');
    release();
    await h.a.settled();
    expect(h.sdk.collect).not.toHaveBeenCalledWith(true);
    expect(h.events).toEqual([]);
  });
  it('rapid consent changes end in the latest state without replay', async () => {
    const h = setup();
    h.a.setConsent('granted');
    h.a.setConsent('denied');
    h.a.setConsent('granted');
    await h.a.settled();
    expect(h.sdk.collect).toHaveBeenLastCalledWith(true);
    expect(h.events.map((e) => e.name)).toEqual(['screen_view']);
  });
  it.each([{ missing: true }, { disabled: true }])(
    'handles absent SDK/configuration safely %j',
    async (options) => {
      const h = setup({ ...options, initial: 'granted' });
      await h.a.settled();
      expect(() => h.a.analytics.start(career(), null)).not.toThrow();
      await h.a.settled();
      expect(h.events).toEqual([]);
      expect(h.io.readLedger()).toEqual(emptyLedger());
    },
  );
  it('does not grant when consent persistence fails', async () => {
    const h = setup();
    await h.a.settled();
    h.io.writeConsent = () => {
      throw new Error('storage');
    };
    h.a.setConsent('granted');
    await h.a.settled();
    expect(h.a.getConsent()).toBe('unknown');
    expect(h.sdk.collect).not.toHaveBeenCalledWith(true);
  });
  it('SDK errors never break gameplay or retry failed events', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    h.sdk.event = vi.fn(async () => {
      throw new Error('native failure');
    });
    expect(() => h.a.analytics.start(career(), null)).not.toThrow();
    await h.a.settled();
    h.a.analytics.start(career(), null);
    await h.a.settled();
    expect(h.sdk.event).toHaveBeenCalledTimes(1);
  });
  it('screens dedupe, exclude admin, and restored gameplay counts only after acting', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    h.a.trackPage('home');
    h.a.trackPage('admin');
    h.a.trackPage('home');
    h.a.restored('backup');
    await h.a.settled();
    expect(h.events.map((e) => e.name)).toEqual(['screen_view', 'screen_view']);
    h.a.analytics.play(career('backup'));
    await h.a.settled();
    expect(h.events.at(-1)?.name).toBe('career_resume');
  });
});

it('still denies SDK consent when collection shutdown rejects', async () => {
  const h = setup({ initial: 'granted' });
  await h.a.settled();
  h.sdk.collect = vi.fn(async () => {
    throw new Error('native shutdown');
  });
  h.a.setConsent('denied');
  await h.a.settled();
  expect(h.sdk.consent).toHaveBeenLastCalledWith(false);
  expect(h.sdk.reset).toHaveBeenCalled();
  h.a.analytics.start(career(), null);
  await h.a.settled();
  expect(h.events.map((e) => e.name)).toEqual(['screen_view']);
});

describe('push open analytics', () => {
  it('requires consent, deduplicates responses and never sends arbitrary values or identifiers', async () => {
    const h = setup();
    await h.a.settled();
    expect(await h.a.pushOpen('PRIVATE-ID', 'return', 'career_reminder', 1)).toBe(false);
    h.a.setConsent('granted');
    await h.a.settled();
    expect(await h.a.pushOpen('PRIVATE-ID', 'return', 'career_reminder', 1)).toBe(true);
    expect(await h.a.pushOpen('PRIVATE-ID', 'return', 'career_reminder', 1)).toBe(false);
    await h.a.pushOpen('PRIVATE-2', 'PRIVATE-kind', 'PRIVATE-campaign', 'PRIVATE-stage');
    await h.a.pushOpen('lapsed', 'return', 'retention_lapsed', 14);
    await h.a.pushOpen('onboarding', 'return', 'retention_onboarding', 4);
    await h.a.pushOpen('bad-stage', 'return', 'retention_lapsed', 5);
    await h.a.pushOpen('proto', 'return', 'constructor', 1);
    await h.a.settled();
    const events = h.events.filter((e) => e.name === 'offside_push_open');
    expect(events).toHaveLength(6);
    expect(events[0]!.params).toMatchObject({
      push_category: 'return',
      push_campaign: 'career_reminder',
      reminder_stage: 1,
    });
    expect(events[1]!.params.push_category).toBe('other');
    expect(events[1]!.params).not.toHaveProperty('push_campaign');
    expect(events[2]!.params).toMatchObject({
      push_campaign: 'retention_lapsed',
      reminder_stage: 14,
    });
    expect(events[3]!.params).toMatchObject({
      push_campaign: 'retention_onboarding',
      reminder_stage: 4,
    });
    expect(events[4]!.params).not.toHaveProperty('push_campaign');
    expect(events[5]!.params).not.toHaveProperty('push_campaign');
    expect(JSON.stringify(events)).not.toContain('PRIVATE');
    h.a.setConsent('denied');
    await h.a.settled();
    expect(await h.a.pushOpen('new', 'return', 'career_reminder', 2)).toBe(false);
  });
});

it('captures a consented cold-start push after SDK initialization and cancels on withdrawal', async () => {
  const h = setup({ initial: 'granted' });
  expect(await h.a.pushOpen('cold', 'return', 'career_reminder', 2)).toBe(true);
  await h.a.settled();
  expect(h.events.filter((e) => e.name === 'offside_push_open')).toHaveLength(1);
  const next = setup({ initial: 'granted' });
  const open = next.a.pushOpen('withdrawn', 'return', 'career_reminder', 2);
  next.a.setConsent('denied');
  expect(await open).toBe(false);
  await next.a.settled();
  expect(next.events.filter((e) => e.name === 'offside_push_open')).toHaveLength(0);
});

describe('push opt-in analytics', () => {
  it('sends allowlisted places, one view per place and the OS result', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    h.a.pushAsk('view', 'home');
    h.a.pushAsk('view', 'home');
    h.a.pushAsk('view', 'sell');
    h.a.pushAsk('accept', 'sell');
    h.a.pushAsk('result', 'sell', 'denied');
    h.a.pushAsk('later', 'PRIVATE' as never);
    await h.a.settled();
    const events = h.events.filter((e) => e.name.startsWith('push_optin_'));
    expect(events.map((e) => [e.name, e.params.place, e.params.result])).toEqual([
      ['push_optin_view', 'home', undefined],
      ['push_optin_view', 'sell', undefined],
      ['push_optin_accept', 'sell', undefined],
      ['push_optin_result', 'sell', 'denied'],
    ]);
    expect(JSON.stringify(h.events)).not.toContain('PRIVATE');
  });
});

describe('T-11-811 rewarded failure reason', () => {
  it('buckets only completed SDK intervals without sending durations', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    for (const ms of [29999, 30000, 60000, 120000, -1, NaN])
      h.a.rewarded('closed', 'boost', undefined, ms);
    h.a.rewarded('press', 'boost', undefined, 60000);
    await h.a.settled();
    expect(
      h.events.filter((e) => e.name.startsWith('reward_ad_')).map((e) => e.params.open_bucket),
    ).toEqual(['lt30', '30_59', '60_119', '120plus', undefined, undefined, undefined]);
    expect(h.events.filter((e) => e.name === 'adslot_long_boost')).toHaveLength(2);
    expect(h.events.filter((e) => e.name === 'adslot_short_boost')).toHaveLength(2);
    expect(h.events.filter((e) => e.name === 'adslot_closed_boost')).toHaveLength(6);
    expect(JSON.stringify(h.events)).not.toContain('29999');
  });
  it('adds an allowlisted reason only to failed events', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    h.a.rewarded('failed', 'boost', 'no_fill');
    h.a.rewarded('failed', 'boost', 'SECRET' as never);
    h.a.rewarded('failed', 'boost');
    h.a.rewarded('press', 'boost', 'no_fill');
    await h.a.settled();
    const events = h.events.filter((e) => e.name.startsWith('reward_ad_'));
    expect(events.map((e) => [e.name, e.params.place, e.params.reason])).toEqual([
      ['reward_ad_failed', 'boost', 'no_fill'],
      ['reward_ad_failed', 'boost', undefined],
      ['reward_ad_failed', 'boost', undefined],
      ['reward_ad_press', 'boost', undefined],
    ]);
    expect(JSON.stringify(h.events)).not.toContain('SECRET');
  });
  it('keeps the finer reason on the event and folds the fixed-name count (T-11-975)', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    for (const reason of ['consent_error', 'internal', 'invalid', 'adapter', 'paused'] as const)
      h.a.rewarded('failed', 'boost', reason);
    await h.a.settled();
    expect(
      h.events.filter((e) => e.name === 'reward_ad_failed').map((e) => e.params.reason),
    ).toEqual(['consent_error', 'internal', 'invalid', 'adapter', 'paused']);
    expect(h.events.filter((e) => e.name.startsWith('reward_reason_')).map((e) => e.name)).toEqual([
      'reward_reason_consent',
      'reward_reason_other',
      'reward_reason_other',
      'reward_reason_other',
      'reward_reason_paused',
    ]);
  });
});

describe('T-11-676 career share (native)', () => {
  it('sends the web share contract only after consent', async () => {
    const h = setup({ initial: 'unknown' });
    await h.a.settled();
    h.a.share({ kind: 'click' });
    await h.a.settled();
    expect(h.events).toEqual([]);
    h.a.setConsent('granted');
    await h.a.settled();
    h.a.share({ kind: 'click' });
    h.a.share({ kind: 'preview' });
    h.a.share({ kind: 'cancel' });
    h.a.share({ kind: 'failure', method: 'native_share', stage: 'native', error: 'unknown' });
    h.a.share({ kind: 'copy_success' });
    await h.a.settled();
    const share = h.events.filter((e) => e.name.startsWith('career_share_'));
    expect(share.map((e) => [e.name, e.params.share_method, e.params.share_contract])).toEqual([
      ['career_share_click', 'pending', '2'],
      ['career_share_preview', 'native_share', '2'],
      ['career_share_cancel', 'native_share', '2'],
      ['career_share_failure', 'native_share', '2'],
      ['career_share_copy_success', 'copy_link', '2'],
    ]);
    expect(share[3]!.params).toMatchObject({ failure_stage: 'native', error_kind: 'unknown' });
  });
});

describe('T-11-669 retire experiment (native)', () => {
  function withStore(initial: Consent, initialAccount: string | null | undefined = 'k') {
    let raw: string | null = null;
    let account: string | null | undefined = initialAccount;
    const h = setup({ initial });
    const io = {
      ...h.io,
      readRetireExp: () => raw,
      writeRetireExp: (v: string | null) => {
        raw = v;
      },
      retireAccountKey: () => account,
    };
    const a = createNativeAnalytics(io);
    a.initialize('retired', null);
    return {
      a,
      events: h.events,
      raw: () => raw,
      setAccount: (v: string | null | undefined) => {
        account = v;
      },
    };
  }
  const exposure = {
    arm: 'treatment' as const,
    cid: 'PRIVATE-ID',
    order: 'first' as const,
    upload: 'done',
    account: 'member',
    scenes: 2,
    readyMs: 40,
    pk: 'k',
  };
  it('records nothing without consent (no storage created)', async () => {
    const h = withStore('denied');
    await h.a.settled();
    h.a.retireExp.view(exposure);
    h.a.retireExp.cta('treatment', 'team');
    h.a.analytics.complete({ cid: 'other', year: 2030, phase: 1, matches: 2 });
    await h.a.settled();
    expect(h.events).toEqual([]);
    expect(h.raw()).toBeNull();
  });
  it('sends the pending exposure once the SDK becomes ready after a late grant; earlier clicks are not replayed', async () => {
    const h = withStore('unknown');
    await h.a.settled();
    h.a.retireExp.view(exposure);
    h.a.retireExp.scene('treatment', 'first_apps');
    await h.a.settled();
    expect(h.events.filter((e) => e.name.startsWith('retire_exp_'))).toEqual([]);
    h.a.setConsent('granted');
    await h.a.settled();
    h.a.retireExp.cta('treatment', 'team');
    await h.a.settled();
    expect(h.events.map((e) => e.name).filter((n) => n.startsWith('retire_exp_'))).toEqual([
      'retire_exp_exposure',
      'retire_exp_cta_click',
    ]);
  });
  it('attributes the next league half and clears the record when consent is withdrawn', async () => {
    const h = withStore('granted');
    await h.a.settled();
    h.a.retireExp.view(exposure);
    h.a.analytics.complete({ cid: 'other', year: 2030, phase: 1, matches: 2 });
    await h.a.settled();
    const names = h.events.map((e) => e.name);
    expect(names).toContain('retire_exp_exposure');
    expect(names).toContain('retire_exp_outcome');
    expect(JSON.stringify(h.events)).not.toContain('PRIVATE');
    expect(h.raw()).not.toBeNull();
    h.a.setConsent('denied');
    await h.a.settled();
    expect(h.raw()).toBeNull();
  });
  it('drops a pending view when the account changes before the async SDK becomes ready', async () => {
    const h = withStore('unknown');
    await h.a.settled();
    h.a.retireExp.view(exposure);
    h.setAccount('other');
    h.a.retireExp.account('other');
    h.a.setConsent('granted'); // SDK 준비는 비동기 큐에서 끝난다
    await h.a.settled();
    h.a.retireExp.cta('treatment', 'team');
    await h.a.settled();
    expect(h.events.filter((e) => e.name.startsWith('retire_exp_'))).toEqual([]);
    expect(h.raw()).toBeNull();
  });
});

describe('T-11-731 rewarded ad funnel', () => {
  it('sends allowlisted places with one view per place per run', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    h.a.rewarded('view', 'season');
    h.a.rewarded('view', 'season');
    h.a.rewarded('press', 'season');
    h.a.rewarded('earned', 'season');
    h.a.rewarded('failed', 'attendance');
    h.a.rewarded('locked', 'boost');
    h.a.rewarded('view', 'PRIVATE' as never);
    await h.a.settled();
    const events = h.events.filter((e) => e.name.startsWith('reward_ad_'));
    expect(events.map((e) => [e.name, e.params.place])).toEqual([
      ['reward_ad_view', 'season'],
      ['reward_ad_press', 'season'],
      ['reward_ad_earned', 'season'],
      ['reward_ad_failed', 'attendance'],
      ['reward_ad_locked', 'boost'],
    ]);
    // 잠금은 누름 · 실패 집계(adslot_* · reward_reason_*)에 들어가지 않는다.
    expect(h.events.filter((e) => e.name.endsWith('_boost'))).toEqual([]);
    expect(JSON.stringify(h.events)).not.toContain('PRIVATE');
  });
});

describe('T-11-779 offer hint events', () => {
  it('sends one view per place per run and nothing without consent', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    h.a.offerHint('view', 'pass_retired');
    h.a.offerHint('view', 'pass_retired');
    h.a.offerHint('click', 'pass_retired', 'go');
    h.a.offerHint('view', 'member_attendance');
    h.a.offerHint('click', 'member_attendance', 'open');
    h.a.offerHint('close', 'member_attendance');
    h.a.offerHint('view', 'PRIVATE' as never);
    await h.a.settled();
    const events = h.events.filter((e) => e.name.startsWith('offer_hint_'));
    expect(events.map((e) => [e.name, e.params.place, e.params.step])).toEqual([
      ['offer_hint_view', 'pass_retired', undefined],
      ['offer_hint_click', 'pass_retired', 'go'],
      ['offer_hint_view', 'member_attendance', undefined],
      ['offer_hint_click', 'member_attendance', 'open'],
      ['offer_hint_close', 'member_attendance', undefined],
    ]);
    expect(JSON.stringify(h.events)).not.toContain('PRIVATE');

    const denied = setup({ initial: 'denied' });
    await denied.a.settled();
    denied.a.offerHint('view', 'member_boost');
    denied.a.offerHint('click', 'member_boost', 'go');
    await denied.a.settled();
    expect(denied.events.filter((e) => e.name.startsWith('offer_hint_'))).toEqual([]);
  });
});

describe('T-11-792 login, season team and tutorial funnel', () => {
  it('sends nothing without consent', async () => {
    const h = setup({ initial: 'denied' });
    await h.a.settled();
    h.a.funnel({ kind: 'login', outcome: 'start', place: 'owner', provider: 'google' });
    h.a.funnel({ kind: 'team_view', players: 3 });
    h.a.funnel({ kind: 'team_done', starters: 11 });
    h.a.funnel({ kind: 'team_fail', reason: 'BLOCKED_WORD', created: true });
    h.a.funnel({ kind: 'tutorial', action: 'step', step: 'new' });
    await h.a.settled();
    expect(h.events).toEqual([]);
  });
  it('T-11-987 sends season recap views with auto and picked in the name, only with consent', async () => {
    for (const [initial, names] of [
      ['granted', ['recap_view_auto_s2', 'recap_end_pick_s2']],
      ['denied', []],
    ] as const) {
      const h = setup({ initial });
      await h.a.settled();
      h.a.funnel({ kind: 'recap', action: 'view', via: 'auto', season: 2 });
      h.a.funnel({ kind: 'recap', action: 'end', via: 'pick', season: 2 });
      await h.a.settled();
      expect(h.events.map((e) => e.name).filter((n) => n.startsWith('recap_'))).toEqual(names);
    }
  });
  it('sends allowlisted values only and folds unknown reasons', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    h.a.funnel({ kind: 'login', outcome: 'start', place: 'retire', provider: 'apple' });
    h.a.funnel({ kind: 'login', outcome: 'cancel', place: 'retire', provider: 'apple' });
    h.a.funnel({
      kind: 'login',
      outcome: 'fail',
      place: 'home',
      provider: 'google',
      reason: 'PRIVATE server text',
    });
    h.a.funnel({
      kind: 'login',
      outcome: 'fail',
      place: 'home',
      provider: 'google',
      reason: 'rate_limited',
    });
    // 성공에는 reason을 싣지 않는다.
    h.a.funnel({
      kind: 'login',
      outcome: 'linked',
      place: 'settings',
      provider: 'google',
      reason: 'session',
    });
    h.a.funnel({ kind: 'login', outcome: 'start', place: 'PRIVATE' as never, provider: 'google' });
    h.a.funnel({ kind: 'login', outcome: 'start', place: 'owner', provider: 'PRIVATE' as never });
    h.a.funnel({ kind: 'team_fail', reason: 'CUP_LOCKED', created: false });
    h.a.funnel({ kind: 'team_fail', reason: 'PRIVATE team name', created: true });
    // T-11-796 서버 답을 받지 못한 실패(연결 끊김 · 읽지 못한 응답)는 서버 거절과 따로 센다.
    h.a.funnel({ kind: 'team_fail', reason: 'NETWORK_ERROR', created: true });
    h.a.funnel({ kind: 'team_fail', reason: 'INVALID_RESPONSE', created: false });
    // 팀 저장이 실제로 내는 사유는 그대로 남고, 조회에서만 나오는 사유는 목록 밖이다.
    h.a.funnel({ kind: 'team_fail', reason: 'SEASON_CLOSED', created: true });
    h.a.funnel({ kind: 'team_fail', reason: 'LEAGUE_LINEUP_LOCKED', created: false });
    h.a.funnel({ kind: 'team_fail', reason: 'COACH_NOT_ELIGIBLE', created: false });
    h.a.funnel({ kind: 'team_fail', reason: 'SEASON_NOT_OPEN', created: false });
    h.a.funnel({ kind: 'team_done', starters: 7 });
    h.a.funnel({ kind: 'tutorial', action: 'skip', step: 'pos' });
    h.a.funnel({ kind: 'tutorial', action: 'done', step: 'PRIVATE' as never });
    await h.a.settled();
    const events = h.events.filter((e) => e.name !== 'screen_view');
    const strip = ({ measurement_version: _m, app_version: _a, ...rest }: Params) => rest;
    expect(events.map((e) => [e.name, strip(e.params)])).toEqual([
      ['login_attempt', { place: 'retire', provider: 'apple', outcome: 'start' }],
      ['login_attempt', { place: 'retire', provider: 'apple', outcome: 'cancel' }],
      ['login_attempt', { place: 'home', provider: 'google', outcome: 'fail', reason: 'other' }],
      [
        'login_attempt',
        { place: 'home', provider: 'google', outcome: 'fail', reason: 'rate_limited' },
      ],
      ['login_attempt', { place: 'settings', provider: 'google', outcome: 'linked' }],
      ['team_save_fail', { reason: 'CUP', mode: 'edit' }],
      ['team_save_fail', { reason: 'other', mode: 'create' }],
      ['team_save_fail', { reason: 'network', mode: 'create' }],
      ['team_save_fail', { reason: 'network', mode: 'edit' }],
      ['team_save_fail', { reason: 'SEASON_CLOSED', mode: 'create' }],
      ['team_save_fail', { reason: 'LEAGUE_LINEUP_LOCKED', mode: 'edit' }],
      ['team_save_fail', { reason: 'COACH_NOT_ELIGIBLE', mode: 'edit' }],
      ['team_save_fail', { reason: 'other', mode: 'edit' }],
      ['team_create_done', { starters: '6_10' }],
      ['tutorial_skip', { step: 'pos' }],
    ]);
    expect(JSON.stringify(h.events)).not.toContain('PRIVATE');
  });
  it('sends the team view and each tutorial step once per run', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    h.a.funnel({ kind: 'team_view', players: 0 });
    h.a.funnel({ kind: 'team_view', players: 12 });
    h.a.funnel({ kind: 'tutorial', action: 'step', step: 'new' });
    h.a.funnel({ kind: 'tutorial', action: 'step', step: 'new' });
    h.a.funnel({ kind: 'tutorial', action: 'step', step: 'pos' });
    await h.a.settled();
    const events = h.events.filter((e) => e.name !== 'screen_view');
    expect(events.map((e) => [e.name, e.params.players ?? e.params.step])).toEqual([
      ['team_create_view', '0'],
      ['tutorial_step', 'new'],
      ['tutorial_step', 'pos'],
    ]);
  });
  it('keeps a step that was shown before consent for the first send after consent', async () => {
    const h = setup({ initial: 'unknown' });
    await h.a.settled();
    h.a.funnel({ kind: 'tutorial', action: 'step', step: 'new' });
    h.a.setConsent('granted');
    await h.a.settled();
    h.a.funnel({ kind: 'tutorial', action: 'step', step: 'new' });
    await h.a.settled();
    expect(h.events.filter((e) => e.name === 'tutorial_step')).toHaveLength(1);
  });
});
describe('purchase (T-11-966)', () => {
  const params = {
    transaction_id: 'GPA.1',
    value: 2200,
    currency: 'KRW' as const,
    store: 'google' as const,
    items: [{ item_id: 'com.offsidelab.app.boost_10', price: 2200, quantity: 1 }],
  };
  it('sends the GA4 purchase event only with analytics consent', async () => {
    const h = setup({ initial: 'denied' });
    await h.a.settled();
    h.a.purchase(params);
    await h.a.settled();
    expect(h.events).toEqual([]);
    h.a.setConsent('granted');
    await h.a.settled();
    h.a.purchase(params);
    await h.a.settled();
    const e = h.events.find((x) => x.name === 'purchase');
    expect(e?.params).toMatchObject({ ...params, app_version: '1.0.0' });
  });
  it('drops a queued purchase when alive turns false', async () => {
    const h = setup({ initial: 'granted' });
    await h.a.settled();
    h.a.purchase(params, () => false);
    await h.a.settled();
    expect(h.events.some((x) => x.name === 'purchase')).toBe(false);
  });
});

it('measures only opted-in content events and never forwards the original share error', async () => {
  const h = setup({ initial: 'denied' });
  await h.a.settled();
  h.a.contentShare('numbers', 'made');
  await h.a.settled();
  expect(h.events).toEqual([]);
  h.a.setConsent('granted');
  await h.a.settled();
  h.a.contentShare('team', 'story');
  h.a.share({ kind: 'failure', method: 'native_share', stage: 'link', error: 'unknown' });
  await h.a.settled();
  expect(h.events.map((e) => e.name)).toEqual(
    expect.arrayContaining([
      'os_share_team_story',
      'career_share_failure',
      'os_share_career_fail_link',
    ]),
  );
});

// 앱 SDK는 숫자를 실수로 넘기고 GA4는 그 값을 맞춤 측정기준에 (not set)으로 남긴다.
it('T-11-990 측정기준으로 보는 숫자는 글자로 보낸다', async () => {
  const h = setup({ initial: 'granted' });
  await h.a.settled();
  h.a.analytics.firstSeason({ ...career(), bal: { v: 21 }, career: [{}, {}, {}] });
  await h.a.settled();
  expect(h.events.find((e) => e.name === 'career_progress_milestone')?.params).toMatchObject({
    milestone_seasons: '3',
    balance_version: '21',
  });
});
