/**
 * T-11-966 GA4 권장 이벤트 `purchase`(웹 · 앱 공용). 광고 캠페인별 수익(ROAS)을 GA4에서 보려고, 서버가 결제를 확인한 뒤
 * 그 거래 하나에 한 번만 보낸다. 매출 정본은 여전히 서버 원장(iap_purchases 등)이고, 이 이벤트는 GA4 귀속용이다.
 *
 * - value · currency: 한국 기준가(원, KRW). 서버 매출 추정과 같은 정가표를 쓴다(나라별 현지 가격 · 세금 · 수수료는 반영하지 않는다).
 *   멤버십 첫 달 할인으로 가입하면 할인가를 쓴다.
 * - transaction_id: 스토어 주문 id(Google Play orderId, 웹은 우리 주문 id). GA4가 같은 값의 purchase를 한 번으로 센다.
 * - items: item_id = 상품 id 하나.
 * - 앱은 Android에서만 보낸다. iOS는 Firebase가 StoreKit 거래를 자동 in_app_purchase로 남기고 GA4 구매 수익이 둘을 더해
 *   겹쳐 세기 때문이다.
 * - 이용 분석 동의 · SDK 준비는 보내는 쪽(analytics-native send, 웹 browser send)이 본다. 쌓아 두거나 다시 보내지 않는다.
 */
import { IAP_PRICE_KRW } from '@offside/contracts/admin-items';
import {
  MEMBERSHIP_INTRO_PRICE_KRW,
  MEMBERSHIP_PRICE_KRW,
  MEMBERSHIP_PRODUCT_ID,
} from '@offside/contracts/membership';
import { SEASON_PASS_PRICE_KRW, SEASON_PASS_PRODUCT_ID } from '@offside/contracts/season-pass';
import { STARTER_PACK_PRICE_KRW, STARTER_PACK_PRODUCT_ID } from '@offside/contracts/starter-pack';

export const PURCHASE_EVENT = 'purchase';
export const PURCHASE_CURRENCY = 'KRW';
export type PurchaseStore = 'google' | 'apple' | 'xsolla';
export type PurchaseItem = { item_id: string; price: number; quantity: number };
export type PurchaseParams = {
  transaction_id: string;
  value: number;
  currency: typeof PURCHASE_CURRENCY;
  store: PurchaseStore;
  items: PurchaseItem[];
};
/** 멤버십 결제에 쓴 요금제. intro = 신규 구독자 첫 달 할인. */
export type PurchaseOffer = 'intro';

const STORES: readonly unknown[] = ['google', 'apple', 'xsolla'];
/** GA4 매개변수 값 길이 상한. */
const MAX_ID = 100;

/** 상품 id → 한국 기준가(원). 모르는 상품이면 null. */
export function purchasePriceKrw(productId: unknown, offer?: PurchaseOffer): number | null {
  if (typeof productId !== 'string') return null;
  if (productId === MEMBERSHIP_PRODUCT_ID)
    return offer === 'intro' ? MEMBERSHIP_INTRO_PRICE_KRW : MEMBERSHIP_PRICE_KRW;
  if (productId === SEASON_PASS_PRODUCT_ID) return SEASON_PASS_PRICE_KRW;
  if (productId === STARTER_PACK_PRODUCT_ID) return STARTER_PACK_PRICE_KRW;
  return Object.hasOwn(IAP_PRICE_KRW, productId)
    ? IAP_PRICE_KRW[productId as keyof typeof IAP_PRICE_KRW]
    : null;
}

/** 확인된 결제 하나(거래 id · 상품 id · 스토어 · 요금제). 웹은 이 값만 넘기고 매개변수는 늦게 불러오는 분석 묶음이 만든다. */
export type PurchaseInput = {
  transactionId: unknown;
  productId: unknown;
  store: unknown;
  offer?: PurchaseOffer;
};
/** 허용 목록으로만 매개변수를 만든다. 상품 · 스토어 · 거래 id가 하나라도 맞지 않으면 보내지 않는다(null). */
export function purchaseParams(o: PurchaseInput): PurchaseParams | null {
  const price = purchasePriceKrw(o.productId, o.offer);
  if (price === null || !STORES.includes(o.store)) return null;
  if (typeof o.transactionId !== 'string' || !o.transactionId.trim()) return null;
  return {
    transaction_id: o.transactionId.trim().slice(0, MAX_ID),
    value: price,
    currency: PURCHASE_CURRENCY,
    store: o.store as PurchaseStore,
    items: [{ item_id: o.productId as string, price, quantity: 1 }],
  };
}

/** 스토어 결제 완료 콜백에서 맞춰 보는 값(기기 안에서만 쓴다). transactionId가 있으면 그것을, 없으면 id를 주문 id로 쓴다. */
export type PurchaseRef = {
  id?: unknown;
  transactionId?: unknown;
  productId: string;
  transactionDate?: unknown;
};
export type PurchaseTicket = { params: PurchaseParams; epoch: number };
/** 버튼을 누른 순간보다 이만큼 이른 거래 시각까지 이번 결제로 본다(기기 · 스토어 시계 차이). */
const CLOCK_SLACK_MS = 5 * 60_000;

/**
 * 앱 스토어 결제 시도 하나를 기억했다가, 서버가 확인한 뒤 purchase를 한 번 보낸다. 스토어 결제창은 하나만 뜨므로 모든 상품이
 * 시도 하나를 같이 쓴다.
 * - begin: 사기 버튼을 누름(상품 · 요금제). take: 그 상품의 결제 완료 콜백. 시도가 없거나(앱 재실행 · 복구 · 복원 재전송)
 *   다른 상품이거나 버튼보다 오래된 거래면 표를 주지 않는다. 앱 밖 구독 갱신도 시도가 없어 남지 않는다.
 * - confirmed: 서버 확인이 성공으로 돌아온 뒤 표를 넘긴다. 같은 거래 id는 한 번만 보낸다.
 * - reset: 계정 · 이용 분석 동의가 바뀜. 진행 중 시도와 확인 중인 표를 버린다.
 * emit이 던져도 결제 흐름에는 닿지 않는다.
 */
export function createPurchaseReporter(
  store: Exclude<PurchaseStore, 'xsolla'>,
  emit: (params: PurchaseParams, alive: () => boolean) => void,
  now: () => number = () => Date.now(),
) {
  let attempt: { productId: string; offer?: PurchaseOffer; startedAt: number } | null = null;
  let epoch = 0;
  const sent = new Set<string>();
  return {
    begin(productId: string, offer?: PurchaseOffer) {
      attempt = { productId, startedAt: now(), ...(offer ? { offer } : {}) };
    },
    /** 결제를 시작하지 못했거나 스토어가 취소 · 오류를 알림. */
    end() {
      attempt = null;
    },
    take(p: PurchaseRef): PurchaseTicket | null {
      const a = attempt;
      if (!a || a.productId !== p.productId) return null;
      attempt = null;
      if (
        typeof p.transactionDate !== 'number' ||
        !Number.isFinite(p.transactionDate) ||
        p.transactionDate < a.startedAt - CLOCK_SLACK_MS
      )
        return null;
      const id = typeof p.transactionId === 'string' && p.transactionId ? p.transactionId : p.id;
      const params = purchaseParams({
        transactionId: id,
        productId: p.productId,
        store,
        ...(a.offer ? { offer: a.offer } : {}),
      });
      return params ? { params, epoch } : null;
    },
    confirmed(t: PurchaseTicket | null) {
      if (!t || t.epoch !== epoch || sent.has(t.params.transaction_id)) return;
      sent.add(t.params.transaction_id);
      if (sent.size > 50) sent.delete(sent.values().next().value!);
      const at = t.epoch;
      try {
        emit(t.params, () => at === epoch);
      } catch {
        /* 계측은 결제 · 지급 · 화면에 영향을 주지 않는다. */
      }
    },
    reset() {
      attempt = null;
      epoch++;
    },
  };
}
export type PurchaseReporter = ReturnType<typeof createPurchaseReporter>;
