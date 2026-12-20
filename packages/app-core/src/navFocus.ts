import type { Screen } from './state.js';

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

/** 화면을 연 뒤 대상 팝업을 한 번만 펼친다. 다른 화면으로 이동하면 남은 요청을 버린다. */
export function createNavFocus(go: (screen: Screen) => void) {
  let pending: Focus | null = null;
  function goFocus(screen: Screen, focus: Focus) {
    go(screen);
    pending = focus;
  }
  const goFairness = () => goFocus('dex', 'fairness');
  const goRerollShop = () => goFocus('shop', 'rerollShop');
  const goScoutShop = () => goFocus('shop', 'scoutShop');
  // T-11-770b 광고를 고르는 자리의 멤버십 안내 → 내 구단 화면의 클럽 멤버십 창.
  const goMembership = () => goFocus('owner', 'membership');
  // T-11-770c 은퇴 화면의 시즌 패스 안내 → 내 구단 화면의 시즌 패스 창.
  const goSeasonPass = () => goFocus('owner', 'seasonPass');
  // T-11-442 상점에서 자금이 모자랄 때 '방출하러 가기' → 이적시장의 방출 화면.
  const goMarketRelease = () => goFocus('market', 'marketRelease');
  // T-11-355 처음 안내 카드 · 설정 → 확률 도감의 선수 유형 도감을 펼친 채로.
  const goTypeDex = () => goFocus('dex', 'types');
  // T-11-732 설정 · "?" 설명 창 → 확률 도감의 용어 사전을 펼친 채로.
  const goGlossary = () => goFocus('dex', 'glossary');
  // T-11-437 게임 화면 저장 위치 안내 → 설정의 백업 코드 카드로.
  const goBackup = () => goFocus('settings', 'backup');
  function takeFocus(focus: Focus): boolean {
    const hit = pending === focus;
    if (hit) pending = null;
    return hit;
  }
  return {
    clear() {
      pending = null;
    },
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
  };
}
