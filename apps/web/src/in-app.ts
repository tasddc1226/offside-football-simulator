/**
 * iOS 앱이 앱 안 브라우저로 연 웹 표식. 앱은 주소에 `inapp=ios`를 붙여 열고, 웹 워커가 이 쿠키를 남겨 그 브라우저에서
 * 홈 · 앱 소개로 넘어가도 유지한다. 이 표식이 있으면 이용 분석 · 광고 측정 · 유입 연결을 묻지도 켜지도 않는다
 * (앱에서 '추적 안 함'을 고른 사람의 앱 안 웹에 측정 쿠키가 생기면 안 된다. App Store 심사 5.1.1(iv), 1.1.13 반려).
 * iOS 앱 안 브라우저는 쿠키 저장소가 Safari와 따로라서 일반 웹 방문에는 영향이 없다.
 */
export const IN_APP_COOKIE = 'offside_in_app';
export const IN_APP_PARAM = 'inapp';
export const inAppCookie = () => `${IN_APP_COOKIE}=1; Max-Age=86400; Path=/; SameSite=Lax; Secure`;

/** 화면에서: iOS 앱 안 브라우저로 열린 웹인가(주소 표식 또는 워커가 남긴 쿠키). */
export function inAppBrowser(): boolean {
  try {
    if (new URLSearchParams(location.search).get(IN_APP_PARAM) === 'ios') return true;
    return document.cookie.split(';').some((c) => c.trim() === `${IN_APP_COOKIE}=1`);
  } catch {
    return false;
  }
}
