// T-11-454 웹 결제(엑솔라) API. 웹 상점만 쓴다(앱은 스토어 인앱 결제). 타입은 type-only import라 번들에 zod가 들어가지 않는다.
import type {
  WebPayConfigResponse,
  WebPayMethod,
  WebPayOrderResponse,
  WebPayOrderStatusResponse,
} from '@offside/contracts';
import { apiFetch, ownerCachedGet, withLang } from './client.js';

export type { WebPayConfigResponse, WebPayMethod, WebPayOrderResponse } from '@offside/contracts';

// 상점 카드 여럿이 같이 묻는다(같은 요청은 하나로 합쳐진다). 켜고 끄는 일은 드물어 10분 메모한다.
export const fetchWebPayConfig = (portraits = false) =>
  ownerCachedGet<WebPayConfigResponse>(
    '/v1/web-pay/config?physique=1' + (portraits ? '&portrait=1' : ''),
    10 * 60_000,
  );

/**
 * 주문을 만들고 엑솔라 결제창 주소를 받는다(결제창 언어는 지금 화면 언어). trackingId는 크리에이터 링크로 들어온 경우만 있다.
 * T-11-736 payMethod를 고르면 서버가 그 수단 입력 화면으로 바로 여는 결제창을 만든다(한국 요청만).
 */
export const createWebPayOrder = (
  productId: string,
  trackingId?: string | null,
  payMethod?: WebPayMethod,
) =>
  apiFetch<WebPayOrderResponse>(withLang('/v1/web-pay/orders'), {
    method: 'POST',
    body: JSON.stringify({
      productId,
      ...(trackingId ? { trackingId } : {}),
      ...(payMethod ? { method: payMethod } : {}),
    }),
  });

/** T-11-704 크리에이터 링크로 들어온 프로필을 서버에 묶는다(다른 기기 · 저장값이 지워진 뒤의 웹 결제도 실적으로 넘기려고). */
export const recordCreatorAttribution = (trackingId: string) =>
  apiFetch<null>('/v1/creator-attribution', {
    method: 'POST',
    body: JSON.stringify({ trackingId }),
  });

/** 결제창에서 돌아온 뒤 주문 상태(메모하지 않는다 — 웹훅이 오면 바뀐다). */
export const fetchWebPayOrder = (orderId: string) =>
  apiFetch<WebPayOrderStatusResponse>(`/v1/web-pay/orders/${encodeURIComponent(orderId)}`);
