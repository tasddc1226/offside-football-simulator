// T-11-895a 정의되지 않은 CSS 변수를 막는다. `var(--surface2)`처럼 이름이 틀리면 폴백이 없을 때 속성이 통째로 빠지는데
// 브라우저는 아무 오류도 내지 않는다. 쓰는 변수는 tokens.css · style.css · 컴포넌트 안(`--x:`, `style:--x`, `setProperty`)
// 어딘가에서 정의돼 있어야 한다.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(svelte|css|ts)$/.test(name) && !name.endsWith('.test.ts') ? [p] : [];
  });
}

/** 정의를 코드로 찾을 수 없는 변수(JS가 값을 계산해 넣는다). 새로 더할 때는 이유를 적는다. */
const RUNTIME = new Set([
  // 영구결번 카드 색: 번호마다 JS가 style로 넣고, CSS는 폴백을 갖는다.
  'rn-base',
  // T-11-895a 길드 홈 초대 코드 글자 크기 — 열린 길드 PR(#1366)과 겹쳐 다음 묶음에서 --fs-title3로 고친다.
  'fs-lg',
]);

describe('CSS 변수', () => {
  it('쓰는 변수는 모두 정의돼 있다', () => {
    const used = new Map<string, string>();
    const defined = new Set<string>();
    for (const f of files(ROOT)) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/var\(--([a-zA-Z0-9_-]+)/g)) {
        const name = m[1]!;
        if (!used.has(name)) used.set(name, f.slice(ROOT.length + 1));
      }
      for (const m of src.matchAll(/(?:^|[\s;{"'`(:])--([a-zA-Z0-9_-]+)\s*:/g)) defined.add(m[1]!);
      for (const m of src.matchAll(/style:--([a-zA-Z0-9_-]+)/g)) defined.add(m[1]!);
      for (const m of src.matchAll(/['"`]--([a-zA-Z0-9_-]+)['"`]/g)) defined.add(m[1]!);
    }
    const missing = [...used]
      .filter(([name]) => !defined.has(name) && !RUNTIME.has(name))
      .map(([name, file]) => `--${name} (${file})`);
    expect(missing).toEqual([]);
  });
});
