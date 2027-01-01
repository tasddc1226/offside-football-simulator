import type { Screen } from './state.js';

// T-11-1016 하단 메뉴는 어느 화면에서나 같은 네 칸이다(홈 · 커리어 · 내 구단 · 기록실). 소식 · 설정은 화면 오른쪽 위,
// 라운지 채팅은 탭바 옆 동그란 버튼. 게임(시즌 · 선수 …)과 내 팀(편성 · 경기 …)의 메뉴는 화면 안 탭이다.
export const NAV_TABS = ['home', 'career', 'owner', 'hof'] as const;
export type NavTab = (typeof NAV_TABS)[number];

/** 각 탭의 첫 화면. 여기서는 뒤로 버튼을 두지 않는다. */
const ROOT: Record<NavTab, Screen> = { home: 'home', career: 'game', owner: 'owner', hof: 'hof' };

/** 탭바가 보이는 화면과 그때 켜지는 탭. 없는 화면(선수 만들기 · 은퇴 · 채팅 · 길드 · 원정 투어 · 오늘의 커리어 · 공유 기록)은 한 가지
 *  일에 집중하는 흐름이라 탭바 없이 연다. */
const TAB_OF: Partial<Record<Screen, NavTab>> = {
  home: 'home',
  board: 'home',
  settings: 'home',
  admin: 'home',
  dex: 'home',
  game: 'career',
  owner: 'owner',
  team: 'owner',
  players: 'owner',
  market: 'owner',
  funds: 'owner',
  shop: 'owner',
  manager: 'owner',
  managerCredits: 'owner',
  recap: 'owner',
  honors: 'owner',
  cup: 'owner',
  league: 'owner',
  hof: 'hof',
  firsts: 'hof',
  legend: 'hof',
};

export const hasMainNav = (screen: Screen): boolean => screen in TAB_OF;
/** 지금 켤 탭. 남의 명예관(visit)은 기록실에서 들어온다. */
export const navTab = (screen: Screen, visit = false): NavTab | undefined =>
  visit && screen === 'honors' ? 'hof' : TAB_OF[screen];
/** 탭의 첫 화면인지(뒤로 버튼이 없다). */
export const isTabRoot = (screen: Screen): boolean => ROOT[TAB_OF[screen] ?? 'home'] === screen;
/** 쌓인 기록이 없을 때 뒤로 버튼이 갈 곳. */
export const parentScreen = (screen: Screen): Screen => {
  if (screen === 'guild' || screen === 'tour') return 'owner';
  const root = ROOT[TAB_OF[screen] ?? 'home'];
  return root === screen ? 'home' : root;
};
