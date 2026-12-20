// ───────── 화면 전환 (웹 ui/nav.ts와 같은 동작) ─────────
// go·openHof·openBoard는 맨 위로 올리고, goHome·goNew·goContinue는 스크롤을 그대로 둔다.
import { createNavFocus } from '@offside/app-core/navFocus';
import { setStartVia } from '@offside/app-core/startVia';
import type { BoardKey } from '@offside/contracts/board-limits';
import { hofStart, type Screen } from '@offside/app-core/state';
import { appState } from '../store';
import { scrollTo } from '../ui/scroll';
import { closeSheet, confirmNew, navStack, nextPending, nextRunAsk } from './host';

/** 화면을 바꾸고 맨 위로 올린다. 다른 화면으로 가면 아직 읽히지 않은 focus는 버린다. */
export function go(screen: Screen) {
  if (screen === 'recap') {
    screen = 'honors';
    appState.honorsView = 'records';
  }
  focus.clear();
  appState.honorsVisit = null;
  appState.screen = screen;
  scrollTo(0);
}
/** T-11-618 남의 명예관(읽기 전용). teamId는 그 구단주의 팀. */
export function openOwnerHallVisit(teamId: string) {
  go('honors');
  appState.honorsVisit = teamId;
}

const focus = createNavFocus(go);
export const {
  goFairness,
  goRerollShop,
  goScoutShop,
  goMembership,
  goSeasonPass,
  goMarketRelease,
  goTypeDex,
  goGlossary,
  goBackup,
  takeFocus,
} = focus;

// 라운지 공유 카드 → 그 선수의 구매창.
let pendingListing: string | null = null;
export function goMarketListing(id: string) {
  pendingListing = id;
  go('market');
}
export function takeMarketListing(): string | null {
  const id = pendingListing;
  pendingListing = null;
  return id;
}
export function goNew() {
  // T-11-856 어디서 새 커리어를 시작하러 왔는지(career_start start_via). 시작할 때 한 번 읽고 지운다.
  setStartVia(
    appState.screen === 'retired' ? 'retire_full' : appState.screen === 'home' ? 'home' : 'other',
  );
  if (appState.G && !appState.G.retired) return confirmNew();
  appState.screen = 'create';
}
/** T-11-856 은퇴 화면 '다음 선수'(실험군). 같은 조건 후보 보기 · 다른 포지션으로 시트를 띄운다(웹 nav goNextRun). */
export function goNextRun(track: (cta: 'same' | 'other_pos') => void) {
  nextRunAsk(goNew, track);
}
export function goContinue() {
  appState.screen = 'game';
  // 이어할 이벤트·결산이 있으면 시트를 연다.
  if (appState.G?.pending) nextPending();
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
/** 소식 화면을 연다. postId가 있으면 그 글을 바로 연다. */
export function openBoard(board: BoardKey, postId: string | null = null) {
  appState.board = board;
  appState.boardOpenId = postId;
  go('board');
}
/** '← 이전으로'(BackBar): 이전 기록이 있으면 되살리고, 없으면 fallback. */
export function goBack(fallback: () => void) {
  if (!navStack.back()) fallback();
}
