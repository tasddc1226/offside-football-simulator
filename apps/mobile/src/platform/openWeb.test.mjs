/* global vi, describe, it, expect */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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

// 1.1.13(41)은 푸시 안내 · 멤버십의 방침 링크가 openWeb을 거치지 않고 Safari로 열려 다시 반려됐다.
describe('우리 웹은 openWeb으로만 연다', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const files = readdirSync(root, { recursive: true })
    .map(String)
    .filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.'));
  const read = (f) => readFileSync(`${root}/${f}`, 'utf8');

  it('Linking.openURL에 우리 웹 주소를 넘기지 않는다', () => {
    expect(files.length).toBeGreaterThan(100);
    const bad = files.filter((f) =>
      /openURL\([^;]*(WEB_ORIGIN|offside-lab\.com|webUrl)/.test(read(f)),
    );
    expect(bad).toEqual([]);
  });
  it('앱 안 브라우저는 openWeb.ts에서만 연다', () => {
    const users = files.filter((f) => read(f).includes('openBrowserAsync'));
    expect(users).toEqual(['platform/openWeb.ts']);
  });
});
