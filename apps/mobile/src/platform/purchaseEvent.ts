// T-11-966 앱 안 결제의 GA4 purchase(@offside/app-core/purchaseEvent). 아이템 묶음 · 시즌 패스 · 첫 구매 묶음 · 멤버십 첫 결제 ·
// 광고 제거가 모두 이 시도 하나를 같이 쓴다(스토어 결제창은 하나만 뜬다). 서버가 거래를 확인한 뒤에만 보내고, Android에서만
// 보낸다(iOS는 Firebase 자동 in_app_purchase와 겹친다). 이용 분석 동의를 하지 않았으면 nativeAnalytics가 보내지 않는다.
import { Platform } from 'react-native';
import { createPurchaseReporter } from '@offside/app-core/purchaseEvent';
import { nativeAnalytics, onAnalyticsConsent } from '../analytics';
import { onSessionChanged } from './session';

export const purchaseEvent = createPurchaseReporter(
  Platform.OS === 'ios' ? 'apple' : 'google',
  (params, alive) => {
    if (Platform.OS === 'android') nativeAnalytics.purchase(params, alive);
  },
);
try {
  onAnalyticsConsent(() => purchaseEvent.reset());
} catch {
  /* 계측이 없는 빌드 */
}
onSessionChanged(() => purchaseEvent.reset());
