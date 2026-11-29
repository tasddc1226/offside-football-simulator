// T-11-849 광고 제거 계정 권한. 앱이 산 · 복원한 광고 제거 거래를 로그인한 구단주 계정에 묶는다(거래 · 구단주마다 한 번만 부른다).
import type { AdFreeIapBody, AdFreeIapResponse } from '@offside/contracts';
import { apiFetch } from './client.js';

export const claimAdFreeIap = (body: AdFreeIapBody) =>
  apiFetch<AdFreeIapResponse>('/v1/iap/ad-free', { method: 'POST', body: JSON.stringify(body) });
