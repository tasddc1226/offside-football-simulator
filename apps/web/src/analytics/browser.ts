import type { ShareKind, ShareStep } from '@offside/app-core/shareActions';
import { observeGoals, forgetGoals } from '@offside/app-core/goalRetention';
import { recordAcquisition, setAcquisitionConsent, acquisitionEnabled } from './acquisition.js';
import {
  createPlayerMetrics,
  PLAYER_METRICS_KEY,
  type Progress,
} from '@offside/app-core/player-metrics';
import type { OperationResult } from '@offside/app-core/measurement';
import {
  createRetireExpMetrics,
  RETIRE_EXP_STORE,
  type AccountKey,
} from '@offside/app-core/retireExpMetrics';
import type { AppStoreOs } from '@offside/app-core/appPromo';
import { shareEventParams, type ShareOutcome } from '@offside/app-core/shareMeasurement';
import {
  COMMERCE_EVENT,
  commerceParams,
  type CommerceObservation,
} from '@offside/app-core/commerceStage';
import { createOfferHint } from '@offside/app-core/offerHint';
import { createEnhanceTry } from '@offside/app-core/enhanceMetrics';
import { createRetireNextMetrics } from '@offside/app-core/retireNext';
import { funnelParams, type FunnelEvent } from '@offside/app-core/funnelEvents';
import {
  PURCHASE_EVENT,
  purchaseParams,
  type PurchaseInput,
} from '@offside/app-core/purchaseEvent';
import type { AppStorePlace } from './index.js';
import {
  AD_CONSENT_KEY,
  getAdConsent,
  loadPixel,
  metaEnabled,
  setAdConsent,
  trackMeta,
  trackMetaStart,
} from './meta.js';
import { consentByDefault } from '../consent-region.js';
import {
  campaignQuery,
  CONSENT_KEY,
  LEDGER_KEY,
  PAGES,
  parseConsent,
  parseLedger,
  safeReferrer,
  type Career,
  type Consent,
  type Ledger,
  type Params,
} from '@offside/app-core/analytics-model';
import type { createTracker } from '@offside/app-core/analytics-tracker';
let metricEpoch = 0;
const playerMetrics = createPlayerMetrics({
  allowed: () => allowed() && loaded && screen !== 'admin',
  read: () => localStorage.getItem(PLAYER_METRICS_KEY),
  write: (raw) => localStorage.setItem(PLAYER_METRICS_KEY, raw),
  send: (name, params) => send(name, { ...params, identity_scope: 'device' }),
});
// T-11-669 은퇴 화면 실험. 동의한 사람만 기기에 결과 귀속 기록을 남기고 보낸다(동의를 거두면 stop()이 지운다).
export const retireExp = createRetireExpMetrics({
  allowed: () => allowed() && loaded && screen !== 'admin',
  read: () => localStorage.getItem(RETIRE_EXP_STORE),
  write: (raw) => localStorage.setItem(RETIRE_EXP_STORE, raw),
  send: (name, params) => send(name, params),
  now: Date.now,
  account: () => accountKey(),
  needAccount: () => needAccount(),
});
// T-11-856 은퇴 화면 '다음 판' 실험. 노출은 태그가 준비될 때까지 들고 있다가 보낸다.
export const retireNext = createRetireNextMetrics({
  allowed: () => allowed() && loaded && screen !== 'admin',
  send: (name, params) => send(name, params),
});
let accountKey: () => AccountKey = () => undefined;
let needAccount: () => void = () => {};
/** index.ts가 지금 계정 키를 읽는 함수와, 계정을 모를 때 확인을 부탁하는 함수를 건다(화면 상태를 직접 import하지 않게). */
export function setRetireAccountKey(fn: () => AccountKey, need: () => void) {
  accountKey = fn;
  needAccount = need;
}
let metricQueue = Promise.resolve();
function metric(fn: () => void) {
  if (!allowed() || !loaded || screen === 'admin') return;
  const epoch = metricEpoch;
  // No cross-tab read/write race: unavailable locks fail closed for new player milestones.
  if (!navigator.locks) return;
  metricQueue = metricQueue
    .then(() =>
      navigator.locks.request(PLAYER_METRICS_KEY, () => {
        if (epoch === metricEpoch && allowed()) fn();
      }),
    )
    .catch(() => {});
}
const initialOperations: OperationResult[] = [];
export function trackOperation(result: OperationResult) {
  if (!loaded && allowed()) {
    if (initialOperations.length < 20) initialOperations.push(result);
    return;
  }
  send('game_operation', { ...result, data_loss_status: 'unconfirmed' });
}
let tracker: ReturnType<typeof createTracker> | undefined;

declare const __APP_VERSION__: string | undefined;
type TagWindow = Window &
  typeof globalThis & {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  };
const env = import.meta.env;
export { enabled } from './config.js';
import { enabled, id, hostname, prodId } from './config.js';
let consent: Consent = 'unknown';
let initialized = false;
let loaded = false;
let screen = 'home';
let restoredId: string | null = null;
let lastPage = '';
let campaign = '';
let referrer = '';
const listeners = new Set<() => void>();
const w = () => window as TagWindow;
function readConsent(): Consent {
  try {
    return parseConsent(localStorage.getItem(CONSENT_KEY));
  } catch {
    return consent;
  }
}
export function getConsent(): Consent {
  return initialized ? consent : 'unknown';
}
export function onConsent(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function tag(...args: unknown[]): unknown {
  try {
    return w().gtag?.(...args);
  } catch {
    /* browser blockers */
  }
}
function allowed(): boolean {
  return enabled() && consent === 'granted' && readConsent() === 'granted';
}
function pageParams(): Params {
  const page = PAGES[screen] ?? 'other';
  return {
    page_location: `${location.origin}/${page === 'home' ? '' : page}${campaign}`,
    page_title: `OFFSIDE | ${page}`,
    page_referrer: referrer,
  };
}
function send(event: string, params: Params = {}): unknown {
  if (!allowed() || !loaded || screen === 'admin') return;
  return tag('event', event, {
    ...pageParams(),
    measurement_version: '3',
    test_marker: env.VITE_GA4_TEST_MARKER === 'qa' || id !== prodId ? 'qa' : 'live',
    client_platform: 'web',
    app_version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev',
    ...params,
    send_to: id,
  });
}
function pageView() {
  if (!allowed() || !loaded || screen === 'admin' || lastPage === screen) return;
  lastPage = screen;
  observeGoals(send);
  tag('set', pageParams()); // Also sanitize automatic engagement/session events.
  send('page_view');
}
async function loadTag() {
  if (!allowed()) return;
  // Tracking logic is unnecessary before consent; keep it out of the game's initial payload.
  tracker ??= (await import('@offside/app-core/analytics-tracker')).createTracker(
    {
      allowed,
      read: readLedger,
      write: (l) => localStorage.setItem(LEDGER_KEY, JSON.stringify(l)),
      now: Date.now,
      send,
    },
    restoredId,
  );
  if (!allowed()) return;
  Reflect.set(window, `ga-disable-${id}`, false);
  if (loaded) {
    pageView();
    // T-11-669 태그를 이미 한 번 불러온 뒤 철회 → 재동의한 경우에도 보류한 은퇴 화면 노출을 보낸다.
    retireExp.ready();
    retireNext.ready();
    return;
  }
  loaded = true;
  w().dataLayer ??= [];
  // gtag requires an arguments object rather than an Array for its command queue.
  w().gtag = function () {
    // eslint-disable-next-line prefer-rest-params -- gtag consumes the documented Arguments queue format.
    w().dataLayer!.push(arguments);
  };
  tag('consent', 'default', {
    analytics_storage: 'granted',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
  tag('set', {
    ...pageParams(),
    measurement_version: '3',
    test_marker: env.VITE_GA4_TEST_MARKER === 'qa' || id !== prodId ? 'qa' : 'live',
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    url_passthrough: false,
  });
  tag('js', new Date());
  tag('config', id, {
    ...pageParams(),
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_domain: hostname,
    cookie_expires: 60 * 86400,
    cookie_update: false,
    ...(env.VITE_GA4_DEBUG === 'true' && id !== prodId ? { debug_mode: true } : {}),
  });
  const script = document.createElement('script');
  script.async = true;
  script.referrerPolicy = 'no-referrer';
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  script.dataset.offsideAnalytics = 'true';
  script.onerror = () => {
    // Drop this tab's queue on a blocked tag; never persist it or retry a failed load.
    Reflect.set(window, `ga-disable-${id}`, true);
    if (w().dataLayer) w().dataLayer!.length = 0;
    w().gtag = () => {};
  };
  // Consent withdrawal disables an in-flight load too.
  document.head.append(script);
  pageView();
  retireExp.ready();
  retireNext.ready();
  for (const result of initialOperations.splice(0)) trackOperation(result);
  for (const e of funnelEarly.splice(0)) trackFunnel(e);
  for (const x of purchaseEarly.splice(0)) trackPurchase(x);
}
function stop() {
  if (!enabled()) return;
  Reflect.set(window, `ga-disable-${id}`, true);
  lastPage = '';
  analytics.reset();
  metricEpoch++;
  initialOperations.length = 0;
  funnelEarly.length = 0;
  purchaseEarly.length = 0;
  playerMetrics.reset();
  if (w().dataLayer) w().dataLayer!.length = 0;
  try {
    localStorage.removeItem(LEDGER_KEY);
    localStorage.removeItem(PLAYER_METRICS_KEY);
    localStorage.removeItem(RETIRE_EXP_STORE);
  } catch {
    /* denied storage */
  }
  // Only analytics cookies, never saves, session/recovery keys or other origin storage.
  for (const item of document.cookie.split(';')) {
    const name = item.trim().split('=')[0] ?? '';
    if (name !== '_ga' && !name.startsWith('_ga_')) continue;
    for (const domain of ['', `; domain=${hostname}`, `; domain=.${hostname}`]) {
      document.cookie = `${name}=; Max-Age=0; path=/${domain}; SameSite=Lax`;
    }
  }
}
export function setConsent(value: 'granted' | 'denied') {
  if (!enabled()) return;
  const previous = consent;
  consent = value;
  if (value !== 'granted') forgetGoals();
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {
    /* choice remains for this tab */
  }
  // T-11-195 같은 카드에서 고른 값을 광고 측정(메타 픽셀)에도 적용한다. 픽셀이 없는 빌드면 아무것도 하지 않는다.
  setAdConsent(value);
  if (value === 'granted') {
    if (previous !== 'granted') lastPage = '';
    try {
      void loadTag().catch(() => {});
    } catch {
      /* analytics is optional */
    }
  } else {
    stop();
    if (acquisitionEnabled()) void setAcquisitionConsent('denied');
  }
  for (const fn of listeners) fn();
}
// T-11-597 알린 뒤 기본으로 켜는 지역(유럽 · 영국 · 스위스 밖)에서 아직 고르지 않았으면 이용 분석 · 광고 측정을 켠 것으로 둔다.
// 한 번이라도 고른 값(거절 포함)은 그대로 두고, 환경설정에서 언제든 끌 수 있다.
function applyDefaultConsent() {
  if (!consentByDefault()) return;
  try {
    if (parseConsent(localStorage.getItem(CONSENT_KEY)) === 'unknown')
      localStorage.setItem(CONSENT_KEY, 'granted');
    if (
      metaEnabled() &&
      localStorage.getItem(CONSENT_KEY) === 'granted' &&
      getAdConsent() === 'unknown'
    )
      localStorage.setItem(AD_CONSENT_KEY, 'granted');
  } catch {
    /* 저장이 막히면 묻지도 켜지도 않는다. */
  }
}
export function initializeAnalytics(initialScreen: string, restoredCareerId: string | null = null) {
  if (initialized || !enabled()) return;
  initialized = true;
  restoredId = restoredCareerId;
  screen = initialScreen;
  campaign = campaignQuery(location.href);
  referrer = safeReferrer(document.referrer);
  applyDefaultConsent();
  consent = readConsent();
  loadPixel();
  for (const fn of listeners) fn();
  window.addEventListener('storage', (e) => {
    if (e.key !== CONSENT_KEY && e.key !== null) return;
    consent = readConsent();
    loadPixel();
    if (consent === 'granted') {
      try {
        void loadTag().catch(() => {});
      } catch {
        /* optional */
      }
    } else stop();
    for (const fn of listeners) fn();
  });
  if (consent === 'granted') {
    try {
      void loadTag().catch(() => {});
    } catch {
      /* optional */
    }
  }
}
export function trackPage(next: string) {
  if (screen === next) return;
  screen = next;
  // Returning from an excluded screen is still a new navigation.
  if (next === 'admin') lastPage = '';
  pageView();
}
function readLedger(): Ledger {
  return parseLedger(localStorage.getItem(LEDGER_KEY));
}
export const analytics = {
  reset: () => tracker?.reset(),
  replace: () => tracker?.replace(),
  start: (s: Career, previous: Career | null, via?: string) => {
    let eligible = false;
    try {
      const prior = readLedger();
      eligible = !previous && !prior.seenStart && prior.entries.length === 0;
    } catch {
      /* cohort origin stays unknown */
    }
    tracker?.start(s, previous, via);
    recordAcquisition('start', trackMetaStart());
    trackMeta('CareerStart');
    const { cid } = s;
    const year = s.year;
    if (typeof year !== 'number') return;
    metric(() => playerMetrics.start(cid, year, eligible));
  },
  complete: (p: Progress) => {
    const snapshot = { ...p };
    metric(() => playerMetrics.complete(snapshot));
    retireExp.complete(snapshot);
  },
  play: (s: Career, firstAction = false) => tracker?.play(s, firstAction),
  firstSeason: (s: Career) => {
    tracker?.firstSeason(s);
    // game-actions는 시즌이 끝날 때마다 부른다. Meta 첫 시즌 전환은 첫 시즌을 마친 그때만 보낸다.
    if (s.career.length === 1) trackMeta('FirstSeason');
    metric(() => playerMetrics.season());
  },
  retire: (s: Career, ending?: string) => {
    tracker?.retire(s, ending);
    const cid = s.cid;
    metric(() => playerMetrics.retire(cid));
  },
};
/** T-11-092 웹 → 앱 스토어 링크를 누름(어느 안내에서 · T-11-449 어느 스토어로). */
export const trackAppStoreClick = (place: AppStorePlace, store: AppStoreOs) => {
  try {
    recordAcquisition('store_click');
    send('app_store_click', { place, store });
    trackMeta('AppStoreClick');
  } catch {
    /* optional */
  }
};
// T-11-668 공유 시트 · 복사 · 취소 · 실패를 따로 보낸다. 옛 판은 네이티브 성공도 career_share_copy_success(copy_link)로 보냈다.
export function trackContentShare(kind: ShareKind, step: ShareStep) {
  send(`os_share_${kind}_${step}`);
}
export const trackShare = (o: ShareOutcome) => {
  try {
    const { name, params } = shareEventParams(o);
    send(name, params);
    if (o.kind === 'failure') send(`os_share_career_fail_${o.stage}`);
  } catch {
    /* optional */
  }
};

/** 강화권 · 스카우트권 구매 퍼널(commerceStage). 보내는 순간의 이용 분석 동의 · 태그만 본다. 쌓아 두지 않는다. */
export const trackCommerce = (o: CommerceObservation) => {
  try {
    const params = commerceParams(o);
    if (!params) return;
    // 막는 확장 · 대체 gtag가 promise를 돌려주고 거절해도 결제 흐름 · 콘솔에 새지 않게 여기서 삼킨다.
    const r = send(COMMERCE_EVENT, params) as { then?: unknown } | undefined;
    if (r && typeof r.then === 'function') (r as Promise<unknown>).then(undefined, () => {});
  } catch {
    /* optional */
  }
};

/**
 * T-11-966 서버가 확인한 웹 결제의 GA4 purchase(@offside/app-core/purchaseEvent, 앱 nativeAnalytics.purchase와 같은 이벤트).
 * 동의했지만 태그를 아직 불러오는 중이면(결제창에서 돌아온 직후) 들고 있다가 보낸다. 같은 주문 id는 이 탭에서 한 번만 보낸다.
 */
const purchaseEarly: PurchaseInput[] = [];
const purchaseSeen = new Set<string>();
export const trackPurchase = (input: PurchaseInput) => {
  try {
    if (!allowed() || screen === 'admin') return;
    if (!loaded) return void (purchaseEarly.length < 4 && purchaseEarly.push(input));
    const x = purchaseParams(input);
    if (!x) return;
    if (purchaseSeen.has(x.transaction_id)) return;
    purchaseSeen.add(x.transaction_id);
    const r = send(PURCHASE_EVENT, x as unknown as Params) as { then?: unknown } | undefined;
    if (r && typeof r.then === 'function') (r as Promise<unknown>).then(undefined, () => {});
  } catch {
    /* optional */
  }
};

/**
 * T-11-792 로그인 시도 · 이번 시즌 팀 저장 · 따라가기 안내 단계(funnelEvents의 허용 목록 값만). 동의했지만 태그를 아직 불러오는 중이면
 * (로그인에서 돌아온 직후) 몇 개만 들고 있다가 보낸다. once가 붙은 이벤트는 이 탭에서 한 번만 보낸다.
 */
const funnelEarly: FunnelEvent[] = [];
const funnelSeen = new Set<string>();
export const trackFunnel = (e: FunnelEvent) => {
  try {
    if (!allowed() || screen === 'admin') return;
    if (!loaded) return void (funnelEarly.length < 8 && funnelEarly.push(e));
    const x = funnelParams(e);
    if (!x || (x.once && funnelSeen.has(x.once))) return;
    if (x.once) funnelSeen.add(x.once);
    if (x.name.startsWith('impact_goal_enroll_')) return observeGoals(send, x.name);
    send(x.name, x.params);
  } catch {
    /* optional */
  }
};

export const trackAppConversion = (
  action: 'view' | 'click' | 'dismiss',
  place: import('./index.js').AppConversionPlace,
  target: 'ios' | 'android' | 'both',
) => {
  send('app_conversion_' + action, {
    place,
    target,
    destination:
      target === 'android' ? 'closed_test_form' : target === 'ios' ? 'app_store' : 'both',
  });
};

export const trackPartnerPopup = (
  action: import('./index.js').PartnerPopupAction,
  variant: 'a' | 'b',
) => {
  try {
    send('partner_popup_' + action, { partner: 'amachuggu', variant });
  } catch {
    /* optional */
  }
};

/** T-11-779 상품 안내 보임 · 누름 · 닫음(@offside/app-core/offerHint, 앱 nativeAnalytics.offerHint와 같은 이벤트). */
const offerHint = createOfferHint({
  allowed: () => allowed() && loaded && screen !== 'admin',
  send,
});
export const trackOfferHint = (...a: Parameters<typeof offerHint>) => {
  try {
    offerHint(...a);
  } catch {
    /* optional */
  }
};

/** T-11-939 강화 게이지 실험: 강화 시도(@offside/app-core/enhanceMetrics, 앱 nativeAnalytics.enhanceTry와 같은 이벤트). */
const enhanceTry = createEnhanceTry({
  allowed: () => allowed() && loaded && screen !== 'admin',
  send,
});
export const trackEnhanceTry = (...a: Parameters<typeof enhanceTry>) => {
  try {
    enhanceTry(...a);
  } catch {
    /* optional */
  }
};
