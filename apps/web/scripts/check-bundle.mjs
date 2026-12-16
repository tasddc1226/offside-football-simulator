#!/usr/bin/env node
// 첫 화면에 내려받는 JS(index.html의 진입 스크립트 + modulepreload) gzip 합이 예산을 넘지 않는지 검사한다.
// T-10-051: 예전엔 index-*.js만 셌다 — 번들러가 공유 모듈을 정적 청크로 떼어 내면 실제 첫 화면 크기는 그대로인데
// 숫자만 오르내렸다. 동적 import 청크(account, 도감, 관리자 등)는 첫 화면에 받지 않으므로 넣지 않는다.
// T-10-104: 게임 화면·액션·게임 시트도 지연 청크로 뗐다(홈이 한가할 때 미리 받는다 — nav.warmGame).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// T-10-051: 첫 화면 JS 전체 ~120KB(index 63 + season 51 + 작은 공유 청크) — 여유 약 13%로 잡는다.
// T-10-096: 국적 표(211개국, 게임 엔진이 동기로 쓴다)로 +1.2KB — 생성 화면·영어 이름을 지연 청크로 떼고도 넘어 138KB로(사용자 결정).
// T-11-106: 게임 엔진 문구를 네임스페이스로 옮기며(키 이름·함수 문구·getter) 첫 화면에 실린 엔진 청크가 +6KB —
// 영어 사전은 지연 청크라 한국어 사용자가 받는 영어는 없다. 엔진을 첫 화면 밖으로 빼는 건 따로 할 일이라 141KB로.
// T-11-155: 시즌 자동 전환(시즌 일정을 입히는 contracts 코드) · 은퇴 리포트 엠블럼 줄 · 플레이스타일 이름이 엔진과 함께
// 첫 화면에 실려 +0.7KB(시즌 게이지 화면은 지연 청크로 뺐다). 엔진을 첫 화면 밖으로 빼기 전까지 142KB로.
// T-11-198: 검색엔진이 홈에서 찾도록 푸터에 공개 페이지 링크 4개(가이드·FAQ·공정성·소식)와 공개 글의 게임 링크(`/?news=`)
// 처리가 첫 화면에 실려 +0.12KB — 운영 빌드(GA·픽셀 설정 포함) 142.09KB로 넘었다. 링크는 서버 HTML에 있어야 해서 지연 청크로
// 못 뺀다. 엔진을 첫 화면 밖으로 빼기 전까지 143KB로.
// T-11-256: 커리어 장면 이벤트 6종의 한국어 문구(엔진 사전)가 첫 화면에 실려 운영 빌드 143.01KB로 넘었다. 이벤트 정의는
// 추첨 풀(엔진)과 함께 있어야 해서 지연 청크로 못 뺀다. 엔진을 첫 화면 밖으로 빼기 전까지 144KB로.
// T-11-292: FIFA 상표 사용 중단 요청으로 대회·상 이름을 바꾸며(엔진 한국어 사전이 길어지고, 저장값을 그릴 때 바꾸는
// koName이 tn과 함께 첫 화면에 실린다) 운영 빌드 144.05KB로 넘었다. 법적 요청이라 미룰 수 없어 145KB로.
// T-11-550: 시즌 2 묶음의 엔진 쪽 추가(선수 칭호 단계 · 국가대표 색깔 23개국 · 숨은 잠재력 밸런스 키 · 만들기 외형)가 엔진과
// 함께 첫 화면에 실려 운영 빌드 144.29KB → 145.18KB. 모두 엔진이 동기로 쓰는 코드라 지연 청크로 못 뺀다. 146KB로.
// T-11-599: 리그 개인 기록과 시상식이 같은 공용 집계를 동기로 읽는다. 일정·순위 화면과 사전은 지연 청크에 두고,
// 엔진의 집계·저장 호환·아시안게임 보정을 더한 로컬 첫 화면은 146.40KB다. 예산은 147KB로 제한한다.
// T-11-844: LW · RW 공격수 윙어 유형(엔진 유형 표 한 줄 · 세부 포지션으로 유형을 거르는 함수)이 엔진과 함께 첫 화면에 실려
// 운영 빌드 147.03KB로 넘었다(로컬 146.84KB). 유형 표는 선수 생성 엔진이 동기로 쓴다. 운영자 결정으로 148KB로.
// T-11-865b: 오늘의 커리어 진입 연결 코드(화면 라우트 · 판에서 나오는 훅 · 홈 칸 지연 import · 세이브 분기)가 첫 화면에 실려
// 로컬 147.42KB → 148.24KB(+0.82KB). 엔진(데일리 저널 · 그날 선수)과 화면 본체는 모두 지연 청크다. 운영자 결정으로 149KB로.
// T-11-834: main이 운영 빌드 148.94KB인 상태에서 크리스마스 카드 입구(지연 import 한 블록) · 밸런스 키 xmasEvent가 실려 149.01KB.
// 기간 판정 · 카드 본체는 모두 지연 청크다. 운영자 결정(12-07)으로 150KB로.
// TODO(T-11-834): 크리스마스 이벤트 코드 정리(2027-01-05 이후) 때 149KB로 되돌린다.
const LIMIT_BYTES = 150 * 1024;

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(scriptDir, '../dist');
const distAssetsDir = path.resolve(distDir, 'assets');

if (!existsSync(path.join(distDir, 'index.html'))) {
  console.error('dist/index.html을 찾지 못했다. 먼저 pnpm --filter @offside/web build를 실행하라.');
  process.exit(1);
}

// T-10-033: 이벤트 정의는 import 부수효과로 EVENTS에 등록된다. 게임 경로에서 import가 빠지면 정의가
// 지연 청크(EventDex)로만 가고 일반 플레이에서 이벤트가 안 뜬다 — 모듈마다 첫 이벤트 id로 확인한다.
// military.ts는 season.ts가 정적으로 import해 공유 청크로 가므로 여기서는 나머지 네 모듈만 본다.
// T-10-104: 게임 화면(Game.svelte → actions.ts → turn.ts → event-registry)이 첫 화면 번들에서 지연 청크로 빠졌다.
// 그래서 첫 화면 청크가 아니라 '게임 청크(Game-*.js)에서 정적 import로 따라가 닿는 청크들'에 마커가 있는지 본다 —
// 게임 화면이 뜨면 함께 실행되는 범위이고, 동적 import(EventDex 등)는 따라가지 않는다.
const EVENT_MARKERS = ['knock', 'rival-1', 'var', 'fw-drought'];
const GAME_CHUNK = /^Game-[^/]+\.js$/;
// 정적 import·재수출(`import{..}from"./x.js"`, `import"./x.js"`, `export{..}from"./x.js"`)만 잡는다. `import("./x.js")`(동적)는 제외.
const STATIC_IMPORT = /\b(?:import|export)\s*(?:[^"'`;()]*?\bfrom\s*)?["']\.\/([^"']+\.js)["']/g;
/** dist/assets에서 entry 청크들이 정적 import로 닿는 청크 파일명 집합. */
function staticClosure(entries) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f) || !existsSync(path.join(distAssetsDir, f))) continue;
    seen.add(f);
    const src = readFileSync(path.join(distAssetsDir, f), 'utf8');
    for (const m of src.matchAll(STATIC_IMPORT)) queue.push(m[1]);
  }
  return seen;
}
const indexHtml = readFileSync(path.join(distDir, 'index.html'), 'utf8');
const initialFiles = [...indexHtml.matchAll(/(?:src|href)="\/?assets\/([^"]+\.js)"/g)].map(
  (m) => m[1],
);
if (!initialFiles.some((f) => /^index-/.test(f))) {
  console.error('index.html이 가리키는 index-*.js를 dist/assets에서 찾지 못했다.');
  process.exit(1);
}
let totalGzipBytes = 0;
for (const file of initialFiles) {
  const bytes = readFileSync(path.join(distAssetsDir, file));
  const gzipBytes = gzipSync(bytes).length;
  totalGzipBytes += gzipBytes;
  console.log(`${file}: ${(gzipBytes / 1024).toFixed(2)} KB gzip`);
}

const totalKb = (totalGzipBytes / 1024).toFixed(2);
console.log(`합계: ${totalKb} KB gzip (예산 ${LIMIT_BYTES / 1024} KB)`);

if (totalGzipBytes > LIMIT_BYTES) {
  console.error(`첫 화면 JS gzip 합이 ${LIMIT_BYTES / 1024}KB 예산을 초과했다.`);
  process.exit(1);
}
// T-11-967 PR CI(check-bundle-prod)는 가짜 공개 설정으로 빌드해 운영 빌드보다 조금(0.02KB) 작게 잰다. 예산에 바짝 붙은 PR이
// 통과하고 운영 배포 검사에서 멈추지 않게, 그 검사는 이만큼 여유를 남기라고 요구한다(예산 숫자는 그대로).
const marginBytes = Math.round(Number(process.env.BUNDLE_MARGIN_KB ?? 0) * 1024);
if (marginBytes > 0 && totalGzipBytes > LIMIT_BYTES - marginBytes) {
  console.error(
    `첫 화면 JS gzip 합이 예산까지 ${(marginBytes / 1024).toFixed(2)}KB 여유를 남기지 않았다(운영 빌드는 조금 더 크다).`,
  );
  process.exit(1);
}

// T-11-102 화면 문구 네임스페이스(app-core i18n/ko/*.ts)는 파일째 청크에 실린다. 첫 화면 모듈이 큰 화면 네임스페이스의
// 키 몇 개만 써도 그 화면 문구 전체가 첫 화면에 실리므로, 첫 화면에 실리는 네임스페이스를 아래로 고정한다
// (docs/operations/i18n.md 규칙 8). 늘어나면 첫 화면이 쓰는 키만 작은 네임스페이스로 나누거나, 정말 필요하면 여기에 더한다.
const EAGER_NAMESPACES = new Set([
  // 게임 엔진(packages/game/src/i18n/ko) — 첫 화면에 실리는 엔진 모듈(season·military 청크)의 문구.
  'gAttrLabel',
  'gBoost',
  'gComps',
  'gData',
  'gGkLabel',
  'gLegend',
  'gMilitary',
  'gNational',
  'gRarity',
  'gRecords',
  'gRoleName',
  'gSeason',
  'gStats',
  'gSubs',
  'gTitles',
  'gTraining',
  'gTurn',
  // 화면(packages/app-core/src/i18n/ko)
  'boardLabel',
  'chatReject',
  'clubSync',
  'firstsTab',
  'gamePotentialNote',
  'hof',
  'home',
  'homeLive',
  'legendToast',
  'ownerConflict',
  // T-11-562 명예의 전당(hof) 시즌 고르기 칸의 상태 · 기간 문구(작은 묶음).
  'seasonPick',
  'settingsApi',
  'sheetCore',
  // T-11-588 업무 모드 틀(main.ts가 바로 붙이는 SheetChrome · skin 탭 제목)의 꾸밈 글자. 전에는 코드에 박힌 한국어였다.
  'sheetChrome',
  'shell',
  'shellInstall',
  'shellLogin',
  'titleTag',
]);
const nsNames = new Set(
  ['app-core', 'game'].flatMap((pkg) =>
    readdirSync(path.resolve(scriptDir, `../../../packages/${pkg}/src/i18n/ko`))
      .filter((f) => f.endsWith('.ts'))
      .map((f) => f.slice(0, -3)),
  ),
);
// 압축된 ns('이름', { … }) 호출 — 함수 이름은 바뀌어도 첫 인자 문자열과 객체 리터럴은 남는다.
const NS_CALL = /\(\s*["'`]([A-Za-z]+)["'`]\s*,\s*\{/g;
const eagerFound = new Set();
for (const file of initialFiles)
  for (const m of readFileSync(path.join(distAssetsDir, file), 'utf8').matchAll(NS_CALL))
    if (nsNames.has(m[1])) eagerFound.add(m[1]);
const unexpected = [...eagerFound].filter((n) => !EAGER_NAMESPACES.has(n));
if (unexpected.length) {
  console.error(
    `첫 화면 청크에 예상하지 않은 문구 네임스페이스가 실렸다: ${unexpected.join(', ')}`,
  );
  process.exit(1);
}

const gameEntries = readdirSync(distAssetsDir).filter((f) => GAME_CHUNK.test(f));
if (!gameEntries.length) {
  console.error(
    'dist/assets에서 게임 청크(Game-*.js)를 찾지 못했다 — App.svelte가 Game.svelte를 지연 import하는지 확인하라.',
  );
  process.exit(1);
}
const gameSource = [...staticClosure(gameEntries)]
  .map((f) => readFileSync(path.join(distAssetsDir, f), 'utf8'))
  .join('\n');
const missing = EVENT_MARKERS.filter(
  (id) => !new RegExp(`id:\\s*["'\`]${id}["'\`]`).test(gameSource),
);
if (missing.length) {
  console.error(
    `게임 청크의 정적 import 범위에 이벤트 정의가 없다(${missing.join(', ')}) — 게임 경로(Game.svelte → ui/actions.ts → game/turn.ts)에서 game/event-registry.js가 정적으로 import되는지 확인하라.`,
  );
  process.exit(1);
}

console.log('check:bundle OK');
