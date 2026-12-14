// T-11-934 강화 게이지 실험 계측(app-core enhanceMetrics). 계측 실패가 강화 창에 영향을 주지 않게 감싼다.
import type { EnhanceTryMetric } from '@offside/app-core/enhanceMetrics';
import { nativeAnalytics } from '../analytics';

export function enhanceTry(m: EnhanceTryMetric) {
  try {
    nativeAnalytics.enhanceTry(m);
  } catch {
    /* 계측은 화면에 영향을 주지 않는다. */
  }
}
