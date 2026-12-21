/* global vi, describe, it, expect */
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-web-browser', () => ({ openBrowserAsync: async () => ({}) }));
vi.mock('./config', () => ({ WEB_ORIGIN: 'https://offside-lab.com' }));

const { webUrl } = await import('./openWeb');

describe('앱 안 브라우저 주소', () => {
  it('iOS는 측정 끄기 표식을 해시 앞에 붙인다', () => {
    expect(webUrl('/legal/terms/', 'ios')).toBe('https://offside-lab.com/legal/terms/?inapp=ios');
    expect(webUrl('/legal/privacy/#analytics', 'ios')).toBe(
      'https://offside-lab.com/legal/privacy/?inapp=ios#analytics',
    );
    expect(webUrl('/guide/?a=1', 'ios')).toBe('https://offside-lab.com/guide/?a=1&inapp=ios');
  });
  it('안드로이드는 붙이지 않는다', () => {
    expect(webUrl('/legal/privacy/#analytics', 'android')).toBe(
      'https://offside-lab.com/legal/privacy/#analytics',
    );
  });
});
