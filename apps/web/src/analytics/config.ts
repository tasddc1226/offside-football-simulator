import { inAppBrowser } from '../in-app.js';

const env = import.meta.env;
export const id = String(env.VITE_GA4_MEASUREMENT_ID ?? '');
export const hostname = String(env.VITE_GA4_HOSTNAME ?? '');
export const prodId = 'G-BZPYZFDE9M';
export function enabled(): boolean {
  if (typeof window === 'undefined') return false;
  // No wildcard hosts and no production data from a test host, even with a misconfigured build.
  // iOS 앱 안 브라우저로 열린 웹은 이용 분석 · 광고 측정 · 동의 창을 모두 끈다.
  if (inAppBrowser()) return false;
  return (
    /^G-[A-Z0-9]+$/.test(id) &&
    hostname !== '' &&
    window.location.hostname === hostname &&
    (id === prodId ? hostname === 'offside-lab.com' : hostname !== 'offside-lab.com')
  );
}
