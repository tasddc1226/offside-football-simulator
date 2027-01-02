import { describe, expect, it } from 'vitest';
import { headless, rawValues } from './check-design.mjs';

describe('check-design', () => {
  it('직접 적은 색 · 글자 크기 · 모서리만 센다', () => {
    const src = [
      '.a { color: #fff; font-size: 13px; border-radius: 12px; }',
      '.b { color: var(--ink); font-size: var(--fs-body); border-radius: var(--radius-md); }',
      '.c { border-radius: 50%; border-radius: 0; }',
      '/* #123456 */',
      '// #123456',
      'const s = { fontSize: 11, borderRadius: 8, color: c.ink }; // #abc',
      "const kit = '#123456'; // design-ignore 유니폼",
      '/* design-ignore 구글 로그인 */',
      "const g = '#4285f4';",
      'url(#grad-1)',
    ].join('\n');
    expect(rawValues(src)).toEqual([
      [1, '색 #fff'],
      [1, '글자 크기 font-size: 13px'],
      [1, '모서리 border-radius: 12px'],
      [6, '글자 크기 fontSize: 11'],
      [6, '모서리 borderRadius: 8'],
    ]);
  });

  it('화면이 직접 만든 탭 · 팝업 · 층을 세고, 공용 부품 파일은 세지 않는다', () => {
    const src = [
      '<div role="tablist"></div>',
      '<View accessibilityRole="tablist" />',
      '<Modal visible>',
      '<div class="sheet my">',
      '.a { z-index: 50; } .b { z-index: 2; } .c { z-index: var(--z-sheet); }',
      '.d { background: rgb(0 0 0 / 0.4); color: rgb(from var(--ink) r g b); }',
    ].join('\n');
    expect(rawValues(src, 'apps/web/src/ui/New.svelte').map(([line, v]) => [line, v])).toEqual([
      [1, '직접 만든 탭 role="tablist"'],
      [2, '직접 만든 탭 accessibilityRole="tablist"'],
      [3, '직접 만든 팝업 <Modal'],
      [4, '직접 만든 팝업 class="sheet'],
      [5, '직접 적은 층 z-index: 50'],
      [6, '색 rgb(0'],
    ]);
    expect(rawValues('<div role="tablist"></div>', 'apps/web/src/ui/Tabs.svelte')).toEqual([]);
  });

  it('등록된 화면은 모두 공용 머리를 쓴다', () => {
    expect(headless(new URL('../..', import.meta.url).pathname)).toEqual([]);
  });
});
