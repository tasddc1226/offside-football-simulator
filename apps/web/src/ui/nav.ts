// ───────── 화면 전환 ─────────
// 화면(appState.screen)을 바꾸는 곳. go·openHof·openBoard는 맨 위로 올리고, goHome·goNew·goContinue는
// 스크롤을 그대로 둔다(원래 동작).
import { setStartVia } from '@offside/app-core/startVia';
import type { BoardKey } from '@offside/contracts/board-limits';
import { loadGameSheets } from './sheets/gameSheets.svelte.js';
import { closeSheet } from './sheetState.svelte.js';
import { appState, hofStart, type Screen } from './state.svelte.js';

/** 화면을 바꾸고 맨 위로 올린다. 다른 화면으로 가면 아직 읽히지 않은 focus는 버린다. */
export function go(screen: Screen) {
  if (screen === 'recap') {
    screen = 'honors';
    appState.honorsView = 'records';
  }
  pending = null;
  appState.honorsVisit = null;
  appState.screen = screen;
  window.scrollTo(0, 0);
}
/** T-11-618 남의 명예관(읽기 전용). teamId는 그 구단주의 팀. */
export function openOwnerHallVisit(teamId: string) {
  go('honors');
  appState.honorsVisit = teamId;
}

// 다른 화면에서 들어올 때 한 칸을 펼쳐 둔다(한 번만 읽힌다). T-11-141 설정 '확률과 공정성' → 확률 도감의 그 칸,
// T-11-152 후보 화면 '리롤권 상점 가기' → 상점 화면의 리롤권 상점(T-11-567).
type Focus =
  'fairness' | 'glossary' | 'rerollShop' | 'types' | 'backup' | 'marketRelease' | 'seasonPass';
let pending: Focus | null = null;
function goFocus(screen: Screen, focus: Focus) {
  go(screen);
  pending = focus;
}
export const goFairness = () => goFocus('dex', 'fairness');
export const goRerollShop = () => goFocus('shop', 'rerollShop');
// T-11-770c 은퇴 화면의 시즌 패스 안내 → 내 구단 화면의 시즌 패스 창.
export const goSeasonPass = () => goFocus('owner', 'seasonPass');
// T-11-442 상점에서 자금이 모자랄 때 '방출하러 가기' → 이적시장의 방출 화면.
export const goMarketRelease = () => goFocus('market', 'marketRelease');
// T-11-355 처음 안내 카드 · 설정 → 확률 도감의 선수 유형 도감을 펼친 채로.
export const goTypeDex = () => goFocus('dex', 'types');
// T-11-732 설정 · "?" 설명 창 → 확률 도감의 용어 사전을 펼친 채로.
export const goGlossary = () => goFocus('dex', 'glossary');
// T-11-437 게임 화면 저장 위치 안내 → 설정의 백업 코드 카드로.
export const goBackup = () => goFocus('settings', 'backup');
// 라운지 공유 카드 → 그 선수의 구매창.
let pendingListing: string | null = null;
export function goMarketListing(id: string) {
  go('market');
  pendingListing = id;
}
export function takeMarketListing(): string | null {
  const id = pendingListing;
  pendingListing = null;
  return id;
}
export function takeFocus(focus: Focus): boolean {
  const hit = pending === focus;
  if (hit) pending = null;
  return hit;
}

// T-10-104: 게임 화면·액션(게임 엔진 포함)·게임 시트 본문은 홈에서 바로 쓰지 않아 첫 화면 번들에서 뗐다. 누르는 순간
// 불러오되, 홈이 한가할 때(main.ts)나 버튼에 손이 닿을 때(warmGame) 미리 받아 둬 첫 클릭이 느리지 않게 한다.
const loadActions = () => Promise.all([import('./actions.js'), loadGameSheets()]).then(([a]) => a);
/** 게임 진입에 필요한 청크를 미리 받아 둔다(실행은 안 한다). 실패해도 클릭 때 다시 시도한다. */
export function warmGame() {
  void Promise.all([import('./Game.svelte'), loadActions()]).catch(() => {});
}

export function goNew() {
  // T-11-856 어디서 새 커리어를 시작하러 왔는지(career_start start_via). 시작할 때 한 번 읽고 지운다.
  setStartVia(
    appState.screen === 'retired' ? 'retire_full' : appState.screen === 'home' ? 'home' : 'other',
  );
  if (appState.G && !appState.G.retired) return void loadActions().then((a) => a.confirmNew());
  appState.screen = 'create';
  warmGame(); // 선수를 만드는 동안 게임 청크를 받아 둔다.
}
/**
 * T-11-856 은퇴 화면 '다음 선수'(실험군). 같은 조건 후보 보기 · 다른 포지션으로 시트를 띄운다. 만들기로 갈 때는 이 탭에 남은
 * 고르던 입력 기록을 먼저 지워, 만들기 화면이 열리며 방금 넣은 조건을 옛 입력으로 덮지 않게 한다.
 */
export function goNextRun(track: (cta: 'same' | 'other_pos') => void) {
  Promise.all([loadActions(), import('./createDraft.js')])
    .then(([a, d]) =>
      a.nextRunAsk(() => {
        d.clearCreateDraft();
        goNew();
      }, track),
    )
    // 청크를 못 받으면(배포 직후 등) 지금 만들기 화면으로 간다.
    .catch(() => goNew());
}
export function goContinue() {
  appState.screen = 'game';
  // 이어할 이벤트·결산이 있으면 게임 청크가 온 뒤 시트를 연다(Game 화면은 App이 같은 청크를 불러 그린다).
  if (appState.G && appState.G.pending) void loadActions().then((a) => a.nextPending());
}
export function goHome() {
  appState.screen = 'home';
  closeSheet();
}
/** 명예의 전당 전체 보기(100명씩 페이지). */
export function openHof() {
  appState.hof = hofStart();
  go('hof');
}
/** 소식 화면을 연다. postId가 있으면 그 글을 바로 연다(홈의 소식 섹션에서). */
export function openBoard(board: BoardKey, postId: string | null = null) {
  appState.board = board;
  appState.boardOpenId = postId;
  go('board');
}
