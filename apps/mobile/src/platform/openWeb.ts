// 웹 페이지(정책 문서·가이드)를 앱 안 브라우저로 연다.
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { WEB_ORIGIN } from './config';

/**
 * iOS는 주소에 `inapp=ios`를 붙인다. 웹은 이 표식이 있으면 이용 분석 · 광고 측정 쿠키를 만들지 않고 동의 창도 띄우지 않는다
 * (앱에서 '추적 안 함'을 고른 뒤 앱 안 웹에서 쿠키가 생겨 1.1.13이 5.1.1(iv)로 반려됐다). iOS 앱 안 브라우저는 쿠키가
 * Safari와 따로라 일반 웹 방문에 영향이 없다. 안드로이드는 Chrome과 쿠키를 함께 써서 붙이지 않는다.
 */
export function webUrl(path: string, os: string = Platform.OS): string {
  if (os !== 'ios') return `${WEB_ORIGIN}${path}`;
  const [base, hash] = path.split('#');
  return `${WEB_ORIGIN}${base}${base!.includes('?') ? '&' : '?'}inapp=ios${hash === undefined ? '' : `#${hash}`}`;
}

export const openWeb = (path: string) => void WebBrowser.openBrowserAsync(webUrl(path));
