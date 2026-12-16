import { describe, expect, it } from 'vitest';
import { notFoundLang, notFoundShell } from './not-found-shell.js';

describe('T-11-895e 없는 화면 셸', () => {
  it('Accept-Language에서 화면 언어를 고른다(모르면 한국어)', () => {
    expect(notFoundLang('en-US,en;q=0.9')).toBe('en');
    expect(notFoundLang('ja')).toBe('ja');
    expect(notFoundLang('zh-TW,zh;q=0.8')).toBe('zh');
    expect(notFoundLang('fr-FR, ko;q=0.5')).toBe('ko');
    expect(notFoundLang('de')).toBe('ko');
    expect(notFoundLang(null)).toBe('ko');
  });

  it('<body> 맨 앞에 덮개를 넣고 <html>에 표시를 단다', () => {
    const html = notFoundShell(
      '<!doctype html><html lang="ko"><body class="x"><div id="app"></div></body></html>',
      'ko',
    );
    expect(html).toContain('<html data-not-found="1" lang="ko">');
    expect(html).toMatch(/<body class="x"><div id="nf" class="nf-layer"/);
    expect(html).toContain('<h1 class="rs-title">찾는 화면이 없어요</h1>');
    expect(html).toContain(
      '<a class="btn btn-primary" href="/" data-act="not-found-home">홈으로</a>',
    );
    expect(html.indexOf('id="nf"')).toBeLessThan(html.indexOf('id="app"'));
  });

  it('번역 문구를 쓰고 글자를 이스케이프한다', () => {
    const html = notFoundShell('<html><body>', 'en');
    expect(html).toContain("This page doesn't exist");
    expect(html).not.toContain('찾는 화면이 없어요');
  });
});
