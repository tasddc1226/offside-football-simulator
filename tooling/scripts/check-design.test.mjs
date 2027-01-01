import { describe, expect, it } from 'vitest';
import { rawValues } from './check-design.mjs';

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
});
