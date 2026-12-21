import { afterEach, describe, expect, it, vi } from 'vitest';
import { inAppBrowser, inAppCookie } from './in-app.js';

describe('iOS 앱 안 브라우저 표식', () => {
  afterEach(() => vi.unstubAllGlobals());
  const at = (search: string, cookie: string) => {
    vi.stubGlobal('location', { search });
    vi.stubGlobal('document', { cookie });
  };

  it('주소 표식이나 워커 쿠키가 있으면 앱 안 브라우저로 본다', () => {
    at('?inapp=ios', '');
    expect(inAppBrowser()).toBe(true);
    at('', `a=1; ${inAppCookie().split(';')[0]}`);
    expect(inAppBrowser()).toBe(true);
  });

  it('표식이 없거나 값이 다르면 일반 방문이다', () => {
    at('', 'offside_consent_region=notice');
    expect(inAppBrowser()).toBe(false);
    at('?inapp=android', 'offside_in_app=0');
    expect(inAppBrowser()).toBe(false);
  });
});
