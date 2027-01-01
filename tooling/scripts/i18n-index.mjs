// T-11-102·106 영어 사전 묶음(en/index.ts)을 한국어 네임스페이스 파일 목록에서 만든다 — 게임 엔진(packages/game)과
// 화면(packages/app-core) 두 곳. 파일 이름 = ns() 이름 = 영어 파일의 export 이름 = 묶음의 키.
// 게임 묶음에는 네임스페이스가 아닌 자료(_names: 저장된 이름 대응표, _events: 이벤트 문구)를 더하고,
// 화면 묶음은 게임 묶음을 함께 싣는다(영어 사용자가 한 번에 받는다). `--check`면 쓰지 않고 다르면 실패한다.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../../packages/', import.meta.url);
const NAME = { en: '영어', ja: '일본어', zh: '번체 중국어' };
const head = (lang) =>
  `// ${NAME[lang]} 사전 묶음 — 파일 이름 = ns() 이름 = export 이름 = 여기 키. ${NAME[lang]} 사용자에게만 불러온다(웹은 지연 청크).\n` +
  '// 직접 고치지 않는다: node tooling/scripts/i18n-index.mjs\n';

/** 화면 하나에서만 쓰는 큰 사전 — 묶음에 넣지 않고 그 화면이 따로 불러온다(game/src/endings/load.ts). */
const LAZY = new Set(['gEndings']);

function namesIn(pkg) {
  return readdirSync(new URL(`${pkg}/src/i18n/ko/`, root))
    .filter((f) => f.endsWith('.ts') && !f.startsWith('_'))
    .map((f) => f.slice(0, -3))
    .filter((f) => !LAZY.has(f))
    .sort();
}

// 네임스페이스마다 한 번만 내보낸다. 다른 언어를 함께 불러오지 않도록 언어별 진입점을 유지한다.
const targets = {};
for (const lang of Object.keys(NAME)) {
  for (const pkg of ['game', 'app-core']) {
    const dir = `${pkg}/src/i18n/${lang}`;
    const messages = namesIn(pkg).map((n) => `export { ${n} } from './${n}';`);
    targets[`${dir}/_messages.ts`] = head(lang) + messages.join('\n') + '\n';
    const imports =
      pkg === 'game'
        ? `import { events } from './_events';
import { names } from './_names';
import { roman } from './_roman';`
        : `import { ${lang} as gameEngine } from '@offside/game/i18n/${lang}/index';`;
    const extra =
      pkg === 'game'
        ? '  __events: events,\n  __names: names,\n  __roman: roman,'
        : '  ...gameEngine,';
    targets[`${dir}/index.ts`] = `${head(lang)}${imports}
import * as messages from './_messages';

export const ${lang} = {
${extra}
  ...messages,
};
`;
  }
}

const check = process.argv.includes('--check');
let stale = false;
for (const [file, out] of Object.entries(targets)) {
  const target = new URL(file, root);
  if (!check) writeFileSync(target, out);
  else if (readFileSync(target, 'utf8') !== out) {
    console.error(`packages/${file} is stale — run: node tooling/scripts/i18n-index.mjs`);
    stale = true;
  }
}
if (stale) process.exit(1);
