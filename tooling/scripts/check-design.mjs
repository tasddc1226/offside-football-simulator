#!/usr/bin/env node
// T-11-1016 디자인 게이트. 화면 코드에 색 · 글자 크기 · 모서리 값을 직접 새로 적으면 실패한다.
//
// 웹 · 앱 화면 소스에서 토큰을 거치지 않은 값을 파일마다 세어 기준선(`tooling/design-baseline.json`)과 비교한다.
// 기준선은 토큰 도입 전부터 남은 값이고, 줄기만 해야 한다(래칫).
// - 늘었으면 실패: `packages/app-core/src/design-tokens.ts`의 토큰(웹 var(--…), 앱 c · FONT · RADIUS)을 쓴다.
// - 줄었으면 실패: `pnpm lint:design --update`로 기준선을 낮춰 함께 커밋한다.
// - 탭 · 팝업 · 겹침 층을 화면이 직접 만든 것도 같은 방식으로 센다(공용 부품: ui/Tabs · ui/PopSheet · --z-*).
// - 화면 등록표(웹 App.svelte · 앱 app/index.tsx)의 모든 화면이 공용 머리(Topbar)를 쓰는지도 본다. 연출 화면만 NO_HEAD에 이유와 함께 둔다.
// - 카드 그림 · 유니폼 · 로그인 버튼처럼 색이 정해진 줄은 같은 줄이나 바로 윗줄에 `design-ignore` 주석을 단다.
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare } from './check-i18n.mjs';

const ROOTS = ['apps/web/src', 'apps/mobile/src'];
/** 검사하지 않는 경로: 토큰에서 만든 파일, 테스트, 운영 도구, 색이 곧 그림인 것(도트 · 카드 · 유니폼). */
const SKIP =
  /(^|\/)(admin|node_modules)\/|(^|\/)Admin\.(svelte|tsx)$|\.(test|spec)\.|\/tokens\.css$/;
export const BASELINE = 'tooling/design-baseline.json';

const RULES = [
  ['색', /#[0-9a-fA-F]{3,8}\b(?![-\w])|\brgba?\(\s*\d/g],
  ['글자 크기', /font-size:\s*[\d.]+(?:px|rem)|fontSize:\s*[\d.]+/g],
  ['모서리', /border-radius:\s*(?!0\b|50%)[\d.]+px|borderRadius:\s*(?!0\b)[\d.]+/g],
];

/** 화면이 직접 만들지 않는 것 — [이름, 찾는 모양, 만들어도 되는 파일]. */
const PARTS = [
  ['직접 만든 탭', /(?:role|accessibilityRole)="tablist"/g, /\/ui\/(Tabs|MainNav)\.(svelte|tsx)$/],
  ['직접 만든 팝업', /<Modal\b|class="sheet\b/g, /\/ui\/(Sheet|PopSheet)\.(svelte|tsx)$/],
  ['직접 적은 층', /z-index:\s*\d{2,}|zIndex:\s*\d{2,}/g, /$^/],
];

/** 토큰 · 공용 부품을 거치지 않은 값 — [줄 번호, '종류 값']. */
export function rawValues(src, file = '') {
  const rules = [...RULES, ...PARTS.filter(([, , ok]) => !ok.test(file))];
  const lines = src
    .replace(/\/\*(?![^*]*design-ignore)[\s\S]*?\*\/|<!--[\s\S]*?-->/g, (m) =>
      m.replace(/[^\n]/g, ''),
    )
    .split('\n');
  const out = [];
  lines.forEach((line, i) => {
    if (line.includes('design-ignore') || lines[i - 1]?.includes('design-ignore')) return;
    const code = line.replace(/(^|[^:'"`\\])\/\/.*$/, '$1');
    for (const [name, re] of rules)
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
      const hits = rawValues(readFileSync(path.join(root, rel), 'utf8'), rel);
      if (hits.length) found[rel] = hits;
    }
  return found;
}

/** 화면 등록표. */
const SCREEN_LISTS = ['apps/web/src/ui/App.svelte', 'apps/mobile/src/app/index.tsx'];
/** 공용 머리 없이 그려도 되는 화면(파일 이름)과 이유. 새로 더하려면 design-system.md의 '화면의 뼈대'를 먼저 본다. */
const NO_HEAD = {
  ManagerCredits: '엔딩 크레딧 연출',
  Create: '단계 막대가 든 머리(.ground)를 직접 그린다',
  SquadTour: '경기 중 어둡게 바뀌는 머리(.ground)를 직접 그린다',
  Chat: '목록만 스크롤하는 낮은 머리(.chat-head)',
};

const readIf = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '');
/** 상대 경로 import를 실제 화면 파일로 푼다. */
const resolve = (from, spec) =>
  [spec, `${spec}.tsx`, `${spec}.svelte`]
    .map((s) => path.resolve(path.dirname(from), s))
    .find((f) => /\.(tsx|svelte)$/.test(f) && existsSync(f));

/** 이 화면이나 이 화면이 부르는 화면 조각(세 단계까지)에 공용 머리가 있는지. */
function hasHead(file, depth = 3, seen = new Set()) {
  if (!file || depth < 0 || seen.has(file)) return false;
  seen.add(file);
  const src = readIf(file);
  if (/<(Topbar|Ground)\b/.test(src)) return true;
  return [...src.matchAll(/(?:from|import\()\s*'(\.[^']+)'/g)].some((m) =>
    hasHead(resolve(file, m[1]), depth - 1, seen),
  );
}

/** 공용 머리가 없는 화면 파일. */
export function headless(root) {
  const out = [];
  for (const list of SCREEN_LISTS) {
    const from = path.join(root, list);
    const src = readIf(from);
    const screens = list.endsWith('.svelte')
      ? [...src.matchAll(/\w+: \(\) => import\('(\.[^']+)'\)/g)].map((m) => m[1])
      : [...src.matchAll(/import \w+ from '(\.\.\/screens\/[^']+)'/g)].map((m) => m[1]);
    for (const spec of new Set(screens)) {
      const file = resolve(from, spec);
      const name = path.basename(spec).replace(/\.svelte$/, '');
      if (name !== 'Admin' && !NO_HEAD[name] && !hasHead(file))
        out.push(path.relative(root, file ?? spec));
    }
  }
  return out;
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
      '\n색 · 글자 크기 · 모서리 · 층은 토큰을, 탭 · 팝업은 공용 부품을 쓴다(docs/operations/design-system.md). 정해진 색이면 `design-ignore` 주석을 단다.',
    );
  for (const s of shrank) console.error(`↓ ${s.file}: 직접 적은 값 ${s.was} → ${s.now}`);
  if (shrank.length)
    console.error('\n값이 줄었다. `pnpm lint:design --update`로 기준선을 낮춰 함께 커밋한다.');
  const bare = headless(root);
  for (const f of bare) console.error(`✗ ${f}: 공용 머리(Topbar)가 없는 화면`);
  if (bare.length)
    console.error(
      '\n새 화면은 견본(DesignSample)처럼 Topbar로 시작한다. 연출 화면이면 NO_HEAD에 이유를 적는다.',
    );
  if (grew.length || shrank.length || bare.length) process.exit(1);
  console.log(`check:design OK (값 ${total}개)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
