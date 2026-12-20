// T-11-454 웹 결제(엑솔라 Pay Station). 설정은 웹 결제 묶음(WebPayPacks)이 처음 보일 때 한 번 묻는다(10분 메모). 상품을 고르면
// 서버가 만든 결제창 주소로 같은 탭에서 가고, 끝나면 `/?webpay=<주문>`으로 돌아와 결제를 시작한 화면(경기 · 구단주)으로 간다.
// 아이템은 엑솔라 웹훅이 서버에서 주므로 웹은 주문 상태만 몇 번 묻는다. 그 사이 확인이 안 되면 주문을 기기에 두고 다음에
// 묶음이 보일 때 한 번 더 묻는다.
import { clearApiCache } from '@offside/app-core/api/client';
import {
  createWebPayOrder,
  fetchWebPayConfig,
  fetchWebPayOrder,
  type WebPayConfigResponse,
  type WebPayMethod,
} from '@offside/app-core/api/webPay';
import { webPayText as L } from '@offside/app-core/i18n/ko/webPay';
import { commerceOffer, type CommerceEntry } from '@offside/app-core/commerceStage';
import { commerceContext, trackCommerce, trackPurchase } from '../../analytics/index.js';
import { creatorTrackingId } from '../creatorTracking.js';
import { toast } from '../helpers.js';
import { go, goContinue } from '../nav.js';
import { appState } from '../state.svelte.js';

const PENDING_KEY = 'ft_webpay_pending';
const ORDER_ID = /^wp_[a-f0-9]{32}$/;
/** 결제창에서 돌아와 상태를 묻는 간격 · 횟수(웹훅은 보통 몇 초 안에 온다). */
const POLL_MS = 2000;
const POLL_TRIES = 6;
/** 하루가 지난 미확인 주문은 결제하지 않은 것으로 보고 잊는다. */
const PENDING_TTL_MS = 24 * 3600_000;

export const webPay = $state<{
  config: WebPayConfigResponse | null;
  busy: boolean;
  /** T-11-591 결제가 확인된 횟수. 시즌 패스 · 멤버십 창이 바뀌면 상태를 다시 읽는다. */
  paid: number;
  physiqueDraft: PhysiqueDraft | null;
  /** 결제창에서 돌아온 뒤 구단주 화면이 다시 열 창(시즌 패스 · 멤버십). */
  reopen: 'pass' | 'member' | null;
}>({
  config: null,
  busy: false,
  paid: 0,
  physiqueDraft: null,
  reopen: null,
});

let loading: Promise<void> | null = null;
/** 여러 묶음이 같이 불러도 설정 · 미확인 주문은 한 번만 묻는다(실패하면 다음에 다시). */
export function loadWebPay() {
  if (!loading) {
    loading = fetchWebPayConfig(import.meta.env.VITE_PORTRAITS === '1').then((r) => {
      if (r.ok) webPay.config = r.data;
      else loading = null;
    });
    void checkPending();
  }
  return loading;
}

/**
 * 결제창에서 돌아갈 화면. game은 진행 중인 선수(선수 탭 강화 · 이름 옆 변경권), pass · member는 구단주 화면의 시즌 패스 · 멤버십
 * 창(T-11-591), 아니면 상점 화면(T-11-567, 저장값이라 이름은 owner 그대로).
 */
export type PhysiqueDraft = { card: string; height: number; weight: number; revision: number };
export type WebPayBack = 'game' | 'owner' | 'pass' | 'member' | PhysiqueDraft;
/** productId: T-11-966 결제가 확인되면 GA4 purchase에 싣는다(그 전에 저장된 주문에는 없다). */
type Pending = { orderId: string; at: number; back?: WebPayBack; productId?: string };
/** 구매 퍼널 자리(commerceStage). 결제창에서 돌아갈 화면이 경기면 선수 탭, 아니면 상점. */
export const commerceEntry = (back: WebPayBack): CommerceEntry =>
  back === 'game' ? 'player_tab' : 'shop';
function readPending(): Pending | null {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null') as Pending | null;
    return p &&
      typeof p.orderId === 'string' &&
      ORDER_ID.test(p.orderId) &&
      typeof p.at === 'number'
      ? p
      : null;
  } catch {
    return null;
  }
}
function writePending(p: Pending | null) {
  try {
    if (p) localStorage.setItem(PENDING_KEY, JSON.stringify(p));
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    // 저장소를 못 써도 아이템은 웹훅이 준다. 다음 방문 때 알림만 못 띄운다.
  }
}

/** 주문 상태를 한 번 묻는다. 끝났으면(지급 · 환불 · 없는 주문) 기기에서 지우고 true. */
async function settle(orderId: string, back?: WebPayBack, productId?: string): Promise<boolean> {
  const r = await fetchWebPayOrder(orderId);
  if (!r.ok) {
    if (r.error.retryable) return false;
    writePending(null);
    return true;
  }
  if (r.data.status === 'READY') return false;
  writePending(null);
  if (r.data.status === 'PAID') {
    // T-11-966 서버가 지급을 확인한 주문 하나에 한 번(기기에서 주문을 지운 뒤라 다시 묻지 않는다). 동의 · 태그는 analytics가 본다.
    trackPurchase({ transactionId: orderId, productId, store: 'xsolla' });
    clearApiCache();
    webPay.paid += 1;
    toast(back === 'pass' ? L.donePass : back === 'member' ? L.doneMember : L.done);
  } else toast(L.canceled);
  return true;
}

async function checkPending() {
  const p = readPending();
  if (!p) return;
  if (Date.now() - p.at > PENDING_TTL_MS) return writePending(null);
  await settle(p.orderId, p.back, p.productId);
}

/**
 * 상품을 고르면 주문을 만들고 엑솔라 결제창으로 간다. T-11-736 아이템 묶음(WebPayPacks)은 확인 단계를 거친 뒤 부르고,
 * payMethod를 고르면 결제창이 그 수단 입력 화면으로 바로 열린다.
 */
export async function startWebPay(
  productId: string,
  back: WebPayBack = 'owner',
  payMethod?: WebPayMethod,
) {
  if (webPay.busy) return;
  webPay.busy = true;
  // 강화권 · 스카우트권만 구매 퍼널에 남긴다(리롤권 · 이름 변경권 · 패스 · 멤버십은 null). offer_select는 묶음을 누를 때
  // (WebPayPacks), checkout_request는 확인 단계에서 결제를 고른 뒤 주문 요청을 보내기 직전에 남긴다. 주문 응답을 기다린 뒤의
  // 실패는 그 사이 계정 · 동의가 바뀌지 않았을 때만 남긴다. 결제창으로 떠난 뒤의 취소 · 성공은 이 탭 메모리로 이어 갈 수
  // 없어 남기지 않는다(commerceStage 머리말). 주문 · 미확인 주문 저장은 그대로다.
  const offer = commerceOffer(productId, commerceEntry(back), 'xsolla');
  const alive = commerceContext();
  if (offer) trackCommerce({ ...offer, stage: 'checkout_request' }, alive);
  toast(L.opening);
  const r = await createWebPayOrder(productId, creatorTrackingId(), payMethod);
  if (!r.ok) {
    webPay.busy = false;
    if (offer) trackCommerce({ ...offer, stage: 'checkout_error', reason: 'start_failed' }, alive);
    // 서버 503 문구(webPayUnavailable)는 결제 확인용이라, 결제창을 열지 못했을 때는 여는 실패로 알린다.
    return toast(
      r.error.code === 'SERVICE_UNAVAILABLE' ? L.startFail : r.error.message || L.startFail,
    );
  }
  writePending({ orderId: r.data.orderId, at: Date.now(), back, productId });
  location.assign(r.data.payUrl);
}

/** main.ts: 엑솔라 결제창에서 돌아왔을 때(`?webpay=<주문>`). 주소를 정리하고 결제를 시작한 화면에서 결과를 기다린다. */
export async function handleWebPayReturn() {
  const orderId = new URLSearchParams(location.search).get('webpay') ?? '';
  // 주소만 정리하고 화면 기록(history.svelte.ts)의 상태는 남긴다 — 지우면 다음 탭 이동이 홈으로 튄다(T-11-567).
  window.history.replaceState(window.history.state, '', '/');
  const p = readPending();
  const back = p?.orderId === orderId ? p.back : undefined;
  const productId = p?.orderId === orderId ? p.productId : undefined;
  if (back === 'game' && appState.G && !appState.G.retired) goContinue();
  else if (back === 'pass' || back === 'member') {
    webPay.reopen = back;
    go('owner');
  } else if (back && typeof back === 'object' && typeof back.card === 'string') {
    webPay.physiqueDraft = back;
    appState.playersView = 'manage';
    go('players');
  } else go('shop');
  if (!ORDER_ID.test(orderId)) return;
  toast(L.confirming);
  for (let i = 0; i < POLL_TRIES; i += 1) {
    if (await settle(orderId, back, productId)) return;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  toast(L.pending);
}
