// T-11-849 광고 제거 계정 권한 API(POST /v1/iap/ad-free).
import { z } from 'zod';
import { IapStoreSchema } from './cup-api.js';

/** 앱이 산 · 복원한 광고 제거 거래. Apple: 서명된 거래(JWS), Google: purchaseToken. */
export const AdFreeIapBodySchema = z.strictObject({
  store: IapStoreSchema,
  token: z.string().min(1).max(16384),
});
export type AdFreeIapBody = z.infer<typeof AdFreeIapBodySchema>;

/** 묶은 뒤 이 구단주에게 끝나지 않은 광고 제거 권한이 있나(가족 공유 · 환불된 거래면 false). */
export const AdFreeIapResponseSchema = z.strictObject({ adFree: z.boolean() });
export type AdFreeIapResponse = z.infer<typeof AdFreeIapResponseSchema>;
