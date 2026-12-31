// T-11-1001 집중 훈련 API. 강화 창(지연 청크)만 import한다. 조회와 이어 하기는 cardEnhance의 fetchEnhanceState다(응답에 focus가
// 있으면 새 방식). 시작 · 이어 치기는 같은 시도를 다시 보낼 때 같은 멱등 키를 써서 서버가 한 번만 판정 · 차감한다.
import { IDEMPOTENCY_KEY_HEADER } from '@offside/contracts/headers';
import type {
  FocusStartBody,
  FocusStopBody,
  FocusStopResponse,
  FocusTryBody,
  FocusTryResponse,
} from '@offside/contracts';
import { apiFetch } from './client.js';

const path = (careerId: string, step: string) =>
  `/v1/cards/${encodeURIComponent(careerId)}/focus/${step}`;

export const focusStart = (careerId: string, body: FocusStartBody, requestKey: string) =>
  apiFetch<FocusTryResponse>(path(careerId, 'start'), {
    method: 'POST',
    headers: { [IDEMPOTENCY_KEY_HEADER]: requestKey },
    body: JSON.stringify(body),
  });

export const focusTry = (careerId: string, body: FocusTryBody, requestKey: string) =>
  apiFetch<FocusTryResponse>(path(careerId, 'try'), {
    method: 'POST',
    headers: { [IDEMPOTENCY_KEY_HEADER]: requestKey },
    body: JSON.stringify(body),
  });

export const focusStop = (careerId: string, body: FocusStopBody) =>
  apiFetch<FocusStopResponse>(path(careerId, 'stop'), {
    method: 'POST',
    body: JSON.stringify(body),
  });
