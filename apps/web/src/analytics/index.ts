import { configureShares } from '@offside/app-core/shareActions';
import { configureMeasurement, type OperationResult } from '@offside/app-core/measurement';
import type { Progress } from '@offside/app-core/player-metrics';
import { enabled } from './config.js';
import type { Career } from '@offside/app-core/analytics-model';
import type { AppStoreOs } from '@offside/app-core/appPromo';
import { configureMilestones } from '@offside/app-core/featureMilestones';
import { onClubSignal, setClubAccountKey } from '@offside/app-core/clubSignals';
import type { AccountKey } from '@offside/app-core/retireExpMetrics';
import type { ShareOutcome } from '@offside/app-core/shareMeasurement';
import type { CommerceObservation } from '@offside/app-core/commerceStage';
import type { PurchaseInput } from '@offside/app-core/purchaseEvent';
import type { OfferHintAction, OfferHintPlace, OfferHintStep } from '@offside/app-core/offerHint';
import type { FunnelEvent } from '@offside/app-core/funnelEvents';
import type { EnhanceTryMetric } from '@offside/app-core/enhanceMetrics';
export { enabled } from './config.js';
let adapter: typeof import('./browser.js') | undefined;
let screen = 'home';
let initializing = false;
const pending: OperationResult[] = [];
configureMeasurement((result) => {
  if (adapter) return adapter.trackOperation(result);
  try {
    if (
      enabled() &&
      localStorage.getItem('offside_analytics_consent_v1') === 'granted' &&
      pending.length < 20
    )
      pending.push(result);
  } catch {
    /* storage denied */
  }
});
// Optional analytics never blocks mounting, game actions or save recovery. No action replay.
export function initializeAnalytics(initialScreen: string, restoredCareerId: string | null = null) {
  screen = initialScreen;
  if (initializing || !enabled()) return;
  initializing = true;
  void import('./browser.js')
    .then((m) => {
      adapter = m;
      attachRetireExp(m);
      m.initializeAnalytics(screen, restoredCareerId);
      for (const result of pending.splice(0)) m.trackOperation(result);
      for (const e of early.splice(0)) m.trackFunnel(e);
      for (const p of earlyPurchases.splice(0)) m.trackPurchase(p);
    })
    .catch(() => {});
}
export function trackPage(next: string) {
  screen = next;
  adapter?.trackPage(next);
}
export const analytics = {
  complete: (p: Progress) => adapter?.analytics.complete(p),
  replace: () => adapter?.analytics.replace(),
  start: (s: Career, previous: Career | null, via?: string) =>
    adapter?.analytics.start(s, previous, via),
  play: (s: Career, firstAction = false) => adapter?.analytics.play(s, firstAction),
  firstSeason: (s: Career) => adapter?.analytics.firstSeason(s),
  retire: (s: Career, ending?: string) => adapter?.analytics.retire(s, ending),
};
/**
 * T-11-792 로그인 시도 · 이번 시즌 팀 저장 · 따라가기 안내 단계(@offside/app-core/funnelEvents, 앱과 같은 이벤트).
 * 로그인에서 돌아온 직후처럼 어댑터가 오기 전 것은 몇 개만 들고 있다가 넘긴다(동의 · 허용 목록은 어댑터가 본다).
 */
const early: FunnelEvent[] = [];
export const trackFunnel = (e: FunnelEvent) => {
  if (adapter) adapter.trackFunnel(e);
  else if (early.length < 8) early.push(e);
};
/** T-11-668 커리어 링크 공유 시도와 결과(의미는 @offside/app-core/shareMeasurement). */
export const trackShare = (o: ShareOutcome) => adapter?.trackShare(o);
/**
 * 강화권 · 스카우트권 구매 퍼널(@offside/app-core/commerceStage). 어댑터 · 동의 전이면 버린다(쌓거나 나중에 다시 보내지 않는다).
 * alive: commerceContext()가 만든 조건. 결제 시도를 시작한 뒤 계정이나 이용 분석 동의가 바뀌었으면 늦게 온 단계를 버린다.
 */
export const trackCommerce = (o: CommerceObservation, alive?: () => boolean) => {
  try {
    if (alive && !alive()) return;
    adapter?.trackCommerce(o);
  } catch {
    /* optional */
  }
};
/**
 * T-11-966 서버가 확인한 웹 결제(엑솔라)의 GA4 purchase(@offside/app-core/purchaseEvent). 결제창에서 돌아온 직후라 태그를
 * 아직 불러오는 중일 수 있어 몇 개만 들고 있다가 넘긴다(동의는 어댑터가 본다).
 */
const earlyPurchases: PurchaseInput[] = [];
export const trackPurchase = (p: PurchaseInput) => {
  try {
    if (adapter) adapter.trackPurchase(p);
    else if (enabled() && earlyPurchases.length < 4) earlyPurchases.push(p);
  } catch {
    /* optional */
  }
};
let commerceEpoch = 0;
let commerceKey: AccountKey | 'unset' = 'unset';
/** 계정 키가 바뀔 때마다 세대를 올린다(A → B → A로 돌아와도 A 때 시작한 시도는 무효). */
function noteCommerceAccount() {
  const key = accountKeyNow();
  if (key === commerceKey) return;
  commerceKey = key;
  commerceEpoch++;
}
/** 지금 계정(profileKey) · 동의 상태에 묶인 조건. 동의가 한 번이라도 바뀌거나(거절 → 재동의 포함) 계정이 한 번이라도 바뀌면
 * (다시 돌아와도) false. */
export function commerceContext(): () => boolean {
  const epoch = commerceEpoch;
  const key = accountKeyNow();
  return () => epoch === commerceEpoch && accountKeyNow() === key;
}
/** T-11-092 앱 스토어 링크를 누른 곳(T-11-449 어느 스토어인지도 남긴다). T-11-790 shared: 공유받은 커리어 화면. */
export type AppStorePlace =
  'home' | 'home_top' | 'retire' | 'sheet' | 'settings' | 'shop' | 'shared';
export const trackAppStoreClick = (place: AppStorePlace, store: AppStoreOs) =>
  adapter?.trackAppStoreClick(place, store);

/** T-11-506 home_top: 휴대폰 웹 홈 맨 위 한 줄 띠. T-11-611 retire: 은퇴 리포트 끝. T-11-790 shared: 공유받은 커리어 끝 카드. */
export type AppConversionPlace = 'home' | 'home_top' | 'shop' | 'retire' | 'shared';
export const trackAppConversion = (
  action: 'view' | 'click' | 'dismiss',
  place: AppConversionPlace,
  target: 'ios' | 'android' | 'both',
) => adapter?.trackAppConversion(action, place, target);

/** T-11-423 제휴 홈 팝업. 노출 · 이동 · 닫기(오늘 하루 숨김 포함)와 소재(a·b)를 남긴다. */
export type PartnerPopupAction = 'view' | 'click' | 'close' | 'hide_today';
export const trackPartnerPopup = (action: PartnerPopupAction, variant: 'a' | 'b') =>
  adapter?.trackPartnerPopup(action, variant);

/** T-11-779 상품 안내(은퇴 뒤 시즌 패스 안내 카드) 보임 · 누름 · 닫음. 어댑터 · 동의 전이면 버린다. */
/** T-11-939 강화 게이지 실험: 강화 시도 한 번(게이지가 켜졌을 때만 부른다). */
export const trackEnhanceTry = (m: EnhanceTryMetric) => adapter?.trackEnhanceTry(m);
export const trackOfferHint = (
  action: OfferHintAction,
  place: OfferHintPlace,
  step?: OfferHintStep,
) => adapter?.trackOfferHint(action, place, step);

/** T-11-669 은퇴 화면 실험 계측. 노출은 이용 분석이 준비될 때까지 보류하고(어댑터 · 동의 · 태그), 노출이 나가기 전의
 * 장면 · 다음 행동 클릭은 보내지 않는다(되돌려 보내지 않음). 계정 키는 원래 ID가 아니라 profileKey다. */
type RetireExpApi = typeof import('./browser.js').retireExp;
let retireView: Parameters<RetireExpApi['view']>[0] | null = null;
// 계정 상태는 ui/account-state가 불러와질 때 여기에 건다(첫 화면 번들에 계정 화면 코드 · 문구를 싣지 않게 의존 방향을 뒤집었다).
let accountSource: (() => AccountKey) | null = null;
const accountKeyNow = (): AccountKey => (accountSource ? accountSource() : undefined);
export function setRetireAccountSource(fn: () => AccountKey) {
  accountSource = fn;
}
/** account-state가 계정 확인 결과가 바뀔 때 부른다. 다른 계정이면 이전 노출 귀속을 지운다. */
export const noteRetireAccount = () => {
  noteCommerceAccount();
  adapter?.retireExp.account(accountKeyNow());
};
let accountAsked = false;
/** 귀속 기록이 남아 있는데 계정을 아직 모를 때 한 번만(5분 메모 계정 확인) 묻는다. */
function needRetireAccount() {
  if (accountAsked) return;
  accountAsked = true;
  void import('../ui/account-state.svelte.js').then((m) => m.ensureAccount()).catch(() => {});
}
setClubAccountKey(accountKeyNow);
configureMilestones(() => enabled() && adapter?.getConsent() === 'granted', accountKeyNow);
function attachRetireExp(m: typeof import('./browser.js')) {
  if (nextView) m.retireNext.view(nextView);
  m.setRetireAccountKey(accountKeyNow, needRetireAccount);
  m.onConsent(() => void commerceEpoch++);
  if (retireView) m.retireExp.view(retireView);
}
export const retireExp = {
  view: (x: Parameters<RetireExpApi['view']>[0]) => {
    retireView = x;
    adapter?.retireExp.view(x);
  },
  leave: (...a: Parameters<RetireExpApi['leave']>) => {
    retireView = null;
    adapter?.retireExp.leave(...a);
  },
  end: () => {
    retireView = null;
    adapter?.retireExp.end();
  },
  scene: (...a: Parameters<RetireExpApi['scene']>) => adapter?.retireExp.scene(...a),
  cta: (...a: Parameters<RetireExpApi['cta']>) => adapter?.retireExp.cta(...a),
  error: (...a: Parameters<RetireExpApi['error']>) => adapter?.retireExp.error(...a),
};
/** T-11-856 은퇴 화면 '다음 판' 실험 계측(@offside/app-core/retireNext). 어댑터가 오기 전 노출은 들고 있다가 넘긴다. */
type RetireNextApi = typeof import('./browser.js').retireNext;
let nextView: Parameters<RetireNextApi['view']>[0] | null = null;
export const retireNext = {
  view: (x: Parameters<RetireNextApi['view']>[0]) => {
    nextView = x;
    adapter?.retireNext.view(x);
  },
  click: (...a: Parameters<RetireNextApi['click']>) => adapter?.retireNext.click(...a),
  end: () => {
    nextView = null;
    adapter?.retireNext.end();
  },
};
// 서버가 팀 저장 · 구단 경기 결과를 돌려준 순간(api/team). 요청 당시 계정 키와 함께 넘긴다.
onClubSignal((sig, requestKey) => adapter?.retireExp.club(sig, requestKey));

configureShares((kind, step) => adapter?.trackContentShare(kind, step));
