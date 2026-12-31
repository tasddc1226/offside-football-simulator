import type { ShareKind, ShareStep } from '@offside/app-core/shareActions';
import { observeGoals, forgetGoals } from './goalRetention.js';
/** Native consent boundary. No action replay, retries or game-save writes. */
import {
  emptyLedger,
  PAGES,
  type Career,
  type Consent,
  type Ledger,
  type Params,
} from './analytics-model.js';
import { createTracker } from './analytics-tracker.js';
import { COMMERCE_EVENT, commerceParams, type CommerceObservation } from './commerceStage.js';
import { PURCHASE_EVENT, type PurchaseParams } from './purchaseEvent.js';
import { createOfferHint } from './offerHint.js';
import { createEnhanceTry } from './enhanceMetrics.js';
import { funnelParams, type FunnelEvent } from './funnelEvents.js';
import { createRetireExpMetrics } from './retireExpMetrics.js';
import { createRetireNextMetrics } from './retireNext.js';
import { shareEventParams, type ShareOutcome } from './shareMeasurement.js';
import type { Progress } from './player-metrics.js';

/** 푸시 열기에 붙이는 캠페인과 단계 허용 목록. 서버 push data의 campaign · reminderStage와 같다. */
const PUSH_CAMPAIGNS = new Map<unknown, readonly number[]>([
  ['career_reminder', [1, 2, 3]],
  ['retention_lapsed', [3, 7, 14, 30]], // 쉰 날 수(T-11-501)
  ['retention_onboarding', [1, 2, 3, 4, 5]], // 다음 할 일 순서
  ['daily_resume', [1]], // 오늘의 커리어 저녁 이어 하기(T-11-970)
]);

/**
 * T-11-509 알림 권유를 띄운 곳. 홈 카드 · 친구 화면 · 은퇴 리포트 · 판매 등록 뒤 · 구단 만든 뒤.
 * T-11-586 리그 신청 뒤 · 컵 접수 뒤, quiet는 창 없이 받은 iOS 조용한 알림(결과만 보낸다).
 */
export const PUSH_ASK_PLACES = [
  'home',
  'friends',
  'retire',
  'sell',
  'club',
  'league',
  'cup',
  'quiet',
] as const;
export type PushAskPlace = (typeof PUSH_ASK_PLACES)[number];
/**
 * T-11-731 앱 보상형 광고 깔때기. view(버튼이 보임, 실행마다 곳별 한 번) → press(광고를 보려고 누름) → earned(끝까지 봄) ·
 * closed(보다가 닫음) · failed(동의 · 불러오기 · 보여 주기 실패). locked(T-11-998)는 연속 실패로 쉬는 동안 잠긴 버튼이 보인 것으로,
 * 쉼 한 번에 곳마다 한 번이다(앱 rewardPause). press · failed와 겹치지 않는다. 광고 제거 · 멤버십은 광고가 없어 보내지 않는다.
 */
export const REWARD_PLACES = [
  'candidates',
  'peek',
  'boost',
  'repick',
  'season',
  'attendance',
  'prime',
  'auction',
  'income',
] as const;
export type RewardPlace = (typeof REWARD_PLACES)[number];
export type RewardAction = 'view' | 'press' | 'earned' | 'closed' | 'failed' | 'locked';
/**
 * T-11-811 보상형 광고 실패 까닭(reward_ad_failed의 reason). 광고 없음(no_fill) · 네트워크 · 시간 초과(SDK 또는 앱의 20초) ·
 * 보여 주기 실패(show) · 동의 없음 · 단위 없음 · 연속 실패로 잠시 쉼(paused) · 그 밖(other).
 * T-11-975 동의 확인 오류(consent_error)와 SDK 내부 오류(internal) · 잘못된 요청(invalid) · 미디에이션 어댑터 오류(adapter)를
 * 나눠 남긴다. 이름이 고정된 집계 이벤트(reward_reason_*)는 예전 갈래(REWARD_REASON_FOLD)로 접어 보낸다.
 */
export const REWARD_FAIL_REASONS = [
  'no_fill',
  'network',
  'timeout',
  'show',
  'consent',
  'no_unit',
  'paused',
  'other',
  'consent_error',
  'internal',
  'invalid',
  'adapter',
] as const;
export type RewardFailReason = (typeof REWARD_FAIL_REASONS)[number];
const REWARD_REASON_FOLD: Partial<Record<RewardFailReason, RewardFailReason>> = {
  consent_error: 'consent',
  internal: 'other',
  invalid: 'other',
  adapter: 'other',
};
/** OS 권한 요청 결과. failed는 권한은 받았지만 기기 등록이 실패한 경우다. */
export type PushAskResult = 'granted' | 'denied' | 'blocked' | 'failed';

/**
 * T-11-990 GA4 맞춤 측정기준으로 보는 값. 앱 SDK는 JS 숫자를 모두 실수(double)로 넘기고 GA4는 실수 매개변수를 측정기준에
 * '(not set)'으로 남겨, 앱의 도달 시즌 · 밸런스 버전이 비어 있었다. 글자로 바꿔 보낸다(웹은 숫자 그대로도 값이 남는다).
 */
const TEXT_DIMENSIONS = ['milestone_seasons', 'balance_version'] as const;

/** SDK에 넘기는 매개변수. purchase의 items(상품 목록)만 배열이다. */
export type EventParams = Record<string, Params[string] | PurchaseParams['items']>;
export type NativeAnalyticsSDK = {
  consent(granted: boolean): Promise<void>;
  collect(enabled: boolean): Promise<void>;
  reset(): Promise<void>;
  event(name: string, params: EventParams): Promise<void>;
};
/**
 * T-11-988 iOS 앱 추적 허용(ATT) 답. 답을 알기 전(pending)과 허용하지 않은 기기(blocked)에서는 이용 분석을 묻지도 켜지도 않는다
 * (심사 5.1.1(iv)). 저장된 동의 값은 지우지 않는다. iOS가 아니면 늘 allowed다.
 */
export type TrackingGate = 'pending' | 'allowed' | 'blocked';
type IO = {
  enabled: () => boolean;
  /** 처음 값. 없으면 allowed(ATT가 없는 기기). */
  tracking?: TrackingGate;
  load: () => Promise<NativeAnalyticsSDK | null>;
  readConsent: () => Consent;
  writeConsent: (v: Consent) => void;
  readLedger: () => Ledger;
  writeLedger: (v: Ledger) => void;
  now: () => number;
  appVersion: string;
  /** T-11-669 은퇴 화면 실험 결과 귀속 기록(기기 저장). null이면 지운다. 없으면 실험 계측을 하지 않는다. */
  readRetireExp?: () => string | null;
  writeRetireExp?: (raw: string | null) => void;
  /** 지금 계정 키(retireExperiment profileKey, null = 계정 없음, undefined = 모름). */
  retireAccountKey?: () => string | null | undefined;
  /** 귀속 기록이 있는데 계정을 아직 모를 때(메모된 계정 확인을 한 번 시작한다). */
  retireNeedAccount?: () => void;
};
export function createNativeAnalytics(io: IO) {
  let consent: Consent = 'unknown';
  let tracking: TrackingGate = io.tracking ?? 'allowed';
  let initialized = false;
  let ready = false;
  let generation = 0;
  let screen = 'home';
  let lastPage = '';
  let sdk: NativeAnalyticsSDK | null = null;
  let tracker: ReturnType<typeof createTracker> | undefined;
  let pending = Promise.resolve();
  const pushSeen = new Set<string>();
  const askSeen = new Set<PushAskPlace>();
  const rewardSeen = new Set<RewardPlace>();
  const funnelSeen = new Set<string>();
  const listeners = new Set<() => void>();
  const agreed = () => consent === 'granted' && tracking === 'allowed';
  const allowed = () => io.enabled() && agreed() && ready;
  // Serialized SDK access; stale sends are dropped when the user withdraws consent.
  function enqueue(fn: () => Promise<void>) {
    pending = pending.then(fn).catch(async () => {
      ready = false;
      // Independent shutdown attempts: a failing collection call must not skip denial.
      await sdk?.collect(false).catch(() => {});
      await sdk?.consent(false).catch(() => {});
      await sdk?.reset().catch(() => {});
    });
  }
  // alive: 보내는 쪽이 따로 보는 조건(구매 퍼널의 계정 · 동의 epoch). 줄에 올린 뒤 실제 SDK 호출 직전에 다시 본다.
  function send(name: string, params: EventParams = {}, alive?: () => boolean) {
    if (!allowed() || screen === 'admin' || (alive && !alive())) return;
    const epoch = generation;
    const data: EventParams = { measurement_version: '2', app_version: io.appVersion, ...params };
    for (const k of TEXT_DIMENSIONS) if (typeof data[k] === 'number') data[k] = String(data[k]);
    enqueue(async () => {
      if (epoch === generation && allowed() && (!alive || alive())) await sdk?.event(name, data);
    });
  }
  function pageView() {
    if (!allowed() || screen === 'admin' || lastPage === screen) return;
    lastPage = screen;
    observeGoals(send);
    send('screen_view', { screen_name: PAGES[screen] ?? 'other', screen_class: 'OFFSIDE' });
  }
  function syncConsent() {
    const epoch = generation;
    enqueue(async () => {
      sdk ??= await io.load();
      if (!sdk) return;
      const s = sdk;
      const stale = () => epoch !== generation || !agreed();
      const deny = async () => {
        await s.consent(false);
        await s.reset();
      };
      // Always close collection before changing SDK consent or clearing queued data.
      await s.collect(false);
      if (stale()) return deny();
      await s.consent(true);
      if (stale()) return deny();
      await s.collect(true);
      if (stale()) {
        await s.collect(false);
        return deny();
      }
      ready = true;
      pageView();
      retireExp.ready();
      retireNext.ready();
    });
  }
  // T-11-669 동의했고 SDK가 준비됐을 때만 기록 · 전송한다. 동의를 거두면 기록을 지운다(setConsent).
  const retireExp = createRetireExpMetrics({
    allowed: () => allowed() && screen !== 'admin' && !!io.readRetireExp && !!io.writeRetireExp,
    read: () => io.readRetireExp?.() ?? null,
    write: (raw) => io.writeRetireExp?.(raw),
    send,
    now: io.now,
    account: () => io.retireAccountKey?.(),
    needAccount: () => io.retireNeedAccount?.(),
  });
  const offerHint = createOfferHint({ allowed: () => allowed() && screen !== 'admin', send });
  const enhanceTry = createEnhanceTry({ allowed: () => allowed() && screen !== 'admin', send });
  // T-11-856 은퇴 화면 '다음 판' 실험. 노출은 SDK가 준비될 때까지 들고 있다가 보낸다.
  const retireNext = createRetireNextMetrics({
    allowed: () => allowed() && screen !== 'admin',
    send,
  });
  const makeTracker = (id: string | null) =>
    createTracker({ allowed, read: io.readLedger, write: io.writeLedger, now: io.now, send }, id);
  return {
    initialize(initialScreen: string, restoredId: string | null) {
      if (initialized) return;
      initialized = true;
      screen = initialScreen;
      tracker = makeTracker(restoredId);
      try {
        consent = io.readConsent();
      } catch {
        consent = 'unknown';
      }
      // ATT 답을 아직 모르면 setTracking이 맞춘다.
      if (io.enabled() && tracking !== 'pending') syncConsent();
    },
    // Backup restoration does not emit events; only subsequent gameplay may resume.
    restored(id: string | null) {
      tracker = makeTracker(id);
    },
    enabled: io.enabled,
    /** 지금 실제로 적용되는 동의. ATT를 허용하지 않은 iOS에서는 저장된 값과 상관없이 denied다. */
    getConsent: (): Consent => (tracking === 'allowed' ? consent : 'denied'),
    /** 동의 창: ask 띄움, wait ATT 답을 기다리는 중(곧 뜰 수 있음), none 띄우지 않음. */
    asking: (): 'ask' | 'wait' | 'none' =>
      !io.enabled() || consent !== 'unknown' || tracking === 'blocked'
        ? 'none'
        : tracking === 'allowed'
          ? 'ask'
          : 'wait',
    /** 설정에 동의 스위치를 둘 수 있는지. */
    choosable: () => io.enabled() && tracking === 'allowed',
    /** ATT 답을 받았을 때 부른다. 허용하지 않았으면 전에 켜 둔 수집도 끈다. */
    setTracking(next: 'allowed' | 'blocked') {
      if (next === tracking) return;
      tracking = next;
      generation++;
      ready = false;
      lastPage = '';
      if (initialized && io.enabled()) syncConsent();
      for (const fn of listeners) fn();
    },
    onConsent(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    setConsent(value: 'granted' | 'denied') {
      if (!io.enabled() || tracking !== 'allowed' || value === consent) return;
      generation++;
      ready = false;
      lastPage = '';
      consent = value;
      if (value !== 'granted') forgetGoals();
      try {
        io.writeConsent(value);
      } catch {
        // Never persist SDK opt-in if the corresponding app choice cannot be saved.
        if (value === 'granted') consent = 'unknown';
      }
      if (consent !== 'granted') {
        tracker?.reset();
        try {
          io.writeLedger(emptyLedger());
        } catch {
          /* optional storage */
        }
        try {
          io.writeRetireExp?.(null);
        } catch {
          /* optional storage */
        }
      }
      syncConsent();
      for (const fn of listeners) fn();
    },
    trackPage(next: string) {
      if (next === screen) return;
      screen = next;
      if (screen === 'admin') lastPage = '';
      pageView();
    },
    /** OS response only; IDs are local dedupe keys and never enter SDK parameters. */
    async pushOpen(id: string, kind: unknown, campaign: unknown, stage: unknown) {
      if (!io.enabled() || consent !== 'granted' || screen === 'admin') return false;
      const epoch = generation;
      await pending; // A consented cold start may still be initializing the native SDK.
      if (epoch !== generation || !allowed() || screen === 'admin' || pushSeen.has(id))
        return false;
      pushSeen.add(id);
      if (pushSeen.size > 50) pushSeen.delete(pushSeen.values().next().value!);
      const category =
        typeof kind === 'string' &&
        ['news', 'team', 'market', 'social', 'community', 'return', 'test'].includes(kind)
          ? kind
          : 'other';
      const tagged =
        typeof stage === 'number' && PUSH_CAMPAIGNS.get(campaign)?.includes(stage) === true;
      send('offside_push_open', {
        push_category: category,
        ...(tagged ? { push_campaign: campaign as string, reminder_stage: stage } : {}),
      });
      return true;
    },
    /** T-11-423 제휴 홈 팝업(웹 partner_popup_*과 같은 이름). 소재 a·b만 보낸다. */
    partnerPopup(action: 'view' | 'click' | 'close' | 'hide_today', variant: 'a' | 'b') {
      send('partner_popup_' + action, { partner: 'amachuggu', variant });
    },
    /** T-11-509 알림 권유 단계(보임 · 받기 · 나중에 · OS 결과). 보임은 실행마다 곳별로 한 번만 보낸다. */
    pushAsk(
      action: 'view' | 'accept' | 'pick' | 'later' | 'result',
      place: PushAskPlace,
      result?: PushAskResult,
      /** pick(받고 싶은 알림을 고름)에 싣는 고른 묶음 목록(예: "game,market"). */
      groups?: string,
    ) {
      if (!PUSH_ASK_PLACES.includes(place)) return;
      if (action === 'view') {
        if (!allowed() || askSeen.has(place)) return;
        askSeen.add(place);
      }
      send('push_optin_' + action, {
        place,
        ...(action === 'result' && result ? { result } : {}),
        ...(action === 'pick' && groups !== undefined ? { groups } : {}),
      });
    },
    /** T-11-731 보상형 광고 깔때기(REWARD_PLACES). view는 실행마다 곳별로 한 번만 보낸다. failed는 까닭(T-11-811)을 같이 보낸다. */
    rewarded(action: RewardAction, place: RewardPlace, reason?: RewardFailReason, openMs?: number) {
      if (!REWARD_PLACES.includes(place)) return;
      if (action === 'view') {
        if (!allowed() || rewardSeen.has(place)) return;
        rewardSeen.add(place);
      }
      // T-11-811 실패만 까닭을 붙인다(목록 밖 값은 버린다).
      const params: Params = { place };
      if (action === 'failed' && reason && REWARD_FAIL_REASONS.includes(reason))
        params.reason = reason;
      // Elapsed SDK open-to-close time, not video playback time. No timestamp or ad ID.
      if (
        (action === 'earned' || action === 'closed') &&
        openMs !== undefined &&
        Number.isFinite(openMs) &&
        openMs >= 0
      ) {
        params.open_bucket =
          openMs < 30000
            ? 'lt30'
            : openMs < 60000
              ? '30_59'
              : openMs < 120000
                ? '60_119'
                : '120plus';
      }
      // One outcome per attempt, plus a timed sample for every valid SDK interval.
      if (action === 'press' || action === 'earned' || action === 'closed' || action === 'failed')
        send('adslot_' + action + '_' + place);
      if (params.open_bucket) send('adslot_' + (openMs! >= 60000 ? 'long' : 'short') + '_' + place);
      // Fixed names allow GA4 eventCount reporting without custom dimensions.
      if (reason && params.reason) send('reward_reason_' + (REWARD_REASON_FOLD[reason] ?? reason));
      if (params.open_bucket) send('reward_open_' + params.open_bucket);
      send('reward_ad_' + action, params);
    },
    /** T-11-779 상품 안내 보임 · 누름 · 닫음(offerHint, 웹 trackOfferHint와 같은 이벤트). view는 실행마다 곳별로 한 번만 보낸다. */
    offerHint,
    /** T-11-939 강화 게이지 실험: 강화 시도(게이지가 켜졌을 때만, 웹 trackEnhanceTry와 같은 이벤트). */
    enhanceTry,
    /** 강화권 · 스카우트권 구매 퍼널(commerceStage). 보내는 순간의 이용 분석 동의만 본다. 쌓아 두거나 다시 보내지 않는다. */
    commerce(o: CommerceObservation, alive?: () => boolean) {
      try {
        const params = commerceParams(o);
        if (params) send(COMMERCE_EVENT, params, alive);
      } catch {
        /* 계측은 결제 · 지급 · 화면에 영향을 주지 않는다. */
      }
    },
    /**
     * T-11-966 서버가 확인한 결제의 GA4 purchase(purchaseEvent). 보내는 순간의 이용 분석 동의만 본다. 쌓아 두거나 다시 보내지
     * 않는다. alive: 계정 · 동의가 바뀌었으면 SDK 줄에 올라간 전송도 버린다.
     */
    purchase(params: PurchaseParams, alive?: () => boolean) {
      try {
        send(PURCHASE_EVENT, { ...params, items: params.items.map((i) => ({ ...i })) }, alive);
      } catch {
        /* 계측은 결제 · 지급 · 화면에 영향을 주지 않는다. */
      }
    },
    /** T-11-676 은퇴 커리어 공유 시도와 결과(웹 trackShare와 같은 이벤트 · 매개변수, 의미는 shareMeasurement). */
    contentShare(kind: ShareKind, step: ShareStep) {
      send(`os_share_${kind}_${step}`);
    },
    share(o: ShareOutcome) {
      try {
        const { name, params } = shareEventParams(o);
        send(name, params);
        if (o.kind === 'failure') send(`os_share_career_fail_${o.stage}`);
      } catch {
        /* 계측은 공유 동작에 영향을 주지 않는다. */
      }
    },
    /**
     * T-11-792 로그인 시도 · 이번 시즌 팀 저장 · 따라가기 안내 단계(웹 trackFunnel과 같은 이벤트, 값은 funnelEvents의 허용 목록).
     * once가 붙은 이벤트(팀 화면 보임 · 안내 단계 보임)는 실행마다 한 번만 보낸다.
     */
    funnel(e: FunnelEvent) {
      try {
        const x = funnelParams(e);
        if (!x) return;
        if (x.once) {
          if (!allowed() || funnelSeen.has(x.once)) return;
          funnelSeen.add(x.once);
        }
        if (x.name.startsWith('impact_goal_enroll_')) {
          if (allowed() && screen !== 'admin') observeGoals(send, x.name);
          return;
        }
        send(x.name, x.params);
      } catch {
        /* 계측은 로그인 · 팀 저장 · 안내에 영향을 주지 않는다. */
      }
    },
    retireExp,
    retireNext,
    analytics: {
      /** 리그 반기 구간 완료. 앱은 은퇴 화면 실험의 '다음 유효 플레이'에만 쓴다(웹 play_complete는 따로). */
      complete: (p: Progress) => retireExp.complete(p),
      replace: () => tracker?.replace(),
      start: (s: Career, previous: Career | null, via?: string) => tracker?.start(s, previous, via),
      play: (s: Career, firstAction = false) => tracker?.play(s, firstAction),
      firstSeason: (s: Career) => tracker?.firstSeason(s),
      retire: (s: Career, ending?: string) => tracker?.retire(s, ending),
    },
    // Tests await SDK shutdown through this.
    async settled() {
      await pending;
      await pending;
    },
  };
}
