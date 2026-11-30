// ───────── 화면 전환 (웹 ui/nav.ts와 같은 동작) ─────────
// go·openHof·openBoard는 맨 위로 올리고, goHome·goNew·goContinue는 스크롤을 그대로 둔다.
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
  pending = null;
  appState.honorsVisit = null;
  appState.screen = screen;
  scrollTo(0);
}
/** T-11-618 남의 명예관(읽기 전용). teamId는 그 구단주의 팀. */
export function openOwnerHallVisit(teamId: string) {
  go('honors');
  appState.honorsVisit = teamId;
}

// 다른 화면에서 들어올 때 한 칸을 펼쳐 둔다(한 번만 읽힌다). T-11-141 설정 '확률과 공정성' → 확률 도감의 그 칸,
// T-11-152 후보 화면 '리롤권 상점 가기' → 상점 화면의 리롤권 상점(T-11-567), '프리미엄 스카우트권 보기' → 스카우트권 상점.
type Focus =
  | 'fairness'
  | 'glossary'
  | 'rerollShop'
  | 'scoutShop'
  | 'types'
  | 'backup'
  | 'marketRelease'
  | 'membership'
  | 'seasonPass';
let pending: Focus | null = null;
function goFocus(screen: Screen, focus: Focus) {
  go(screen);
  pending = focus;
}
export const goFairness = () => goFocus('dex', 'fairness');
export const goRerollShop = () => goFocus('shop', 'rerollShop');
export const goScoutShop = () => goFocus('shop', 'scoutShop');
// T-11-770b 광고를 고르는 자리의 멤버십 안내 → 내 구단 화면의 클럽 멤버십 창.
export const goMembership = () => goFocus('owner', 'membership');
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
  pendingListing = id;
  go('market');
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
