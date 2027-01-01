#!/usr/bin/env node
// T-11-1016 디자인 게이트. 화면 코드에 색 · 글자 크기 · 모서리 값을 직접 새로 적으면 실패한다.
//
// 웹 · 앱 화면 소스에서 토큰을 거치지 않은 값을 파일마다 세어 기준선(`tooling/design-baseline.json`)과 비교한다.
// 기준선은 토큰 도입 전부터 남은 값이고, 줄기만 해야 한다(래칫).
// - 늘었으면 실패: `packages/app-core/src/design-tokens.ts`의 토큰(웹 var(--…), 앱 c · FONT · RADIUS)을 쓴다.
// - 줄었으면 실패: `pnpm lint:design --update`로 기준선을 낮춰 함께 커밋한다.
// - 카드 그림 · 유니폼 · 로그인 버튼처럼 색이 정해진 줄은 같은 줄이나 바로 윗줄에 `design-ignore` 주석을 단다.
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare } from './check-i18n.mjs';

const ROOTS = ['apps/web/src', 'apps/mobile/src'];
/** 검사하지 않는 경로: 토큰에서 만든 파일, 테스트, 운영 도구, 색이 곧 그림인 것(도트 · 카드 · 유니폼). */
const SKIP =
  /(^|\/)(admin|node_modules)\/|(^|\/)Admin\.(svelte|tsx)$|\.(test|spec)\.|\/tokens\.css$/;
export const BASELINE = 'tooling/design-baseline.json';

const RULES = [
  ['색', /#[0-9a-fA-F]{3,8}\b(?![-\w])/g],
  ['글자 크기', /font-size:\s*[\d.]+(?:px|rem)|fontSize:\s*[\d.]+/g],
  ['모서리', /border-radius:\s*(?!0\b|50%)[\d.]+px|borderRadius:\s*(?!0\b)[\d.]+/g],
];

/** 토큰을 거치지 않은 값 — [줄 번호, '종류 값']. */
export function rawValues(src) {
  const lines = src
    .replace(/\/\*(?![^*]*design-ignore)[\s\S]*?\*\/|<!--[\s\S]*?-->/g, (m) =>
      m.replace(/[^\n]/g, ''),
    )
    .split('\n');
  const out = [];
  lines.forEach((line, i) => {
    if (line.includes('design-ignore') || lines[i - 1]?.includes('design-ignore')) return;
    const code = line.replace(/(^|[^:'"`\\])\/\/.*$/, '$1');
    for (const [name, re] of RULES)
      for (const m of code.matchAll(re)) out.push([i + 1, `${name} ${m[0]}`]);
  });
  return out;
}

function scan(root) {
  const found = {};
  for (const r of ROOTS)
    for (const f of globSync(`${r}/**/*.{svelte,css,ts,tsx}`, { cwd: root }).sort()) {
      const rel = f.split(path.sep).join('/');
      if (SKIP.test(rel)) continue;
      const hits = rawValues(readFileSync(path.join(root, rel), 'utf8'));
      if (hits.length) found[rel] = hits;
    }
  return found;
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const file = path.join(root, BASELINE);
  const found = scan(root);
  const counts = Object.fromEntries(Object.entries(found).map(([f, r]) => [f, r.length]));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (process.argv.includes('--update')) {
    writeFileSync(file, `${JSON.stringify(counts, null, 2)}\n`);
    console.log(`디자인 기준선 갱신: 파일 ${Object.keys(counts).length}개, 값 ${total}개`);
    return;
  }
  const { grew, shrank } = compare(found, JSON.parse(readFileSync(file, 'utf8')));
  for (const g of grew) {
    console.error(`✗ ${g.file}: 직접 적은 값 ${g.was} → ${g.now}`);
    for (const [line, v] of g.runs) console.error(`    ${line}: ${v}`);
  }
  if (grew.length)
    console.error(
      '\n색 · 글자 크기 · 모서리는 토큰을 쓴다(docs/operations/design-system.md). 정해진 색이면 `design-ignore` 주석을 단다.',
    );
  for (const s of shrank) console.error(`↓ ${s.file}: 직접 적은 값 ${s.was} → ${s.now}`);
  if (shrank.length)
    console.error('\n값이 줄었다. `pnpm lint:design --update`로 기준선을 낮춰 함께 커밋한다.');
  if (grew.length || shrank.length) process.exit(1);
  console.log(`check:design OK (값 ${total}개)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
