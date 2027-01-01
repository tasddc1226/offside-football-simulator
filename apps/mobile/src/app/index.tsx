// ───────── 화면 고르기 (웹 App.svelte) ─────────
// 웹처럼 주소가 아니라 appState.screen으로 화면을 그린다(expo-router는 딥링크 입구만 맡는다). 화면이 바뀔 때마다
// 방문 기록을 쌓아 Android 뒤로 버튼이 이전 화면으로 간다(마지막이면 앱을 닫는다).
import RecapScreen from '../screens/owner/RecapScreen';
import { useEffect, type ComponentType } from 'react';
import { BackHandler, View } from 'react-native';
import { subscribe, useSnapshot } from 'valtio';
import { subscribeKey } from 'valtio/utils';
import { achCheckable, isAchDirty, onAchDirty } from '@offside/app-core/achDirty';
import type { Screen } from '@offside/app-core/state';
import { trackPage } from '../analytics';
import { appState, sheetState } from '../store';
import { achNudge } from '../game/achNudge';
import { closeSheet, navStack } from '../game/host';
import { MainNav, hasMainNav } from '../ui/MainNav';
import { BarBelow } from '../ui/Screen';
import { EdgeSwipeBack } from '../ui/EdgeSwipeBack';
import { RefreshRoot } from '../ui/refresh';
import { Sheet } from '../ui/Sheet';
import { Coachmark, startCoach } from '../components/Coachmark';
import { TABBAR_H } from '../ui/TabBar';
import { Toast } from '../ui/Toast';
import { NewsBanner } from '../banners/NewsBanner';
import { UpdateBanner } from '../banners/UpdateBanner';
import { RetiredNumberAlert } from '../banners/RetiredNumberAlert';
import { useColors } from '../theme/useColors';
import Home from '../screens/home/Home';
import Create from '../screens/create/Create';
import Game from '../screens/game/Game';
import Retired from '../screens/retired/Retired';
import Legend from '../screens/retired/Legend';
import Shared from '../screens/retired/Shared';
import Hof from '../screens/hof/Hof';
import Firsts from '../screens/hof/Firsts';
import Dex from '../screens/hof/Dex';
import Board from '../screens/board/Board';
import Chat from '../screens/chat/Chat';
import Owner from '../screens/owner/Owner';
import Guild from '../screens/guild/Guild';
import OwnerPlayers from '../screens/owner/OwnerPlayers';
import OwnerHonors from '../screens/owner/OwnerHonors';
import Team from '../screens/owner/Team';
import Market from '../screens/owner/Market';
import FundsHistory from '../screens/owner/FundsHistory';
import Shop from '../screens/owner/Shop';
import SquadTour from '../screens/owner/SquadTour';
import Manager from '../screens/owner/Manager';
import ManagerCredits from '../screens/owner/ManagerCredits';
import Cup from '../screens/owner/CupScreen';
import League from '../screens/league/LeagueScreen';
import Settings from '../screens/settings/Settings';
import Admin from '../screens/settings/Admin';
import Daily from '../screens/daily/Daily';
import DailyResult from '../screens/daily/DailyResult';
import { leaveDailyOnScreen } from '../game/daily';
import { ReviewNudge } from '../components/ReviewNudge';
import { AnalyticsAsk } from '../components/AnalyticsAsk';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const SCREENS: Record<Screen, ComponentType> = {
  home: Home,
  create: Create,
  game: Game,
  retired: Retired,
  legend: Legend,
  shared: Shared,
  hof: Hof,
  firsts: Firsts,
  dex: Dex,
  board: Board,
  chat: Chat,
  owner: Owner,
  honors: OwnerHonors,
  players: OwnerPlayers,
  team: Team,
  market: Market,
  funds: FundsHistory,
  // T-11-567 상점(구단주 화면의 상점 칸으로 연다).
  shop: Shop,
  // T-11-826 원정 투어(구단주 화면의 원정 투어 칸으로 연다).
  tour: SquadTour,
  // T-11-860 길드(구단주 화면의 길드 칸으로 연다, 밸런스 guildOpen이 켜졌을 때만).
  guild: Guild,
  // T-11-310 감독 커리어(구단주 화면의 감독 커리어 카드로 연다).
  manager: Manager,
  // T-11-971 감독 엔딩 크레딧(커리어가 끝나는 순간 · 감독 카드의 다시 보기로 연다).
  managerCredits: ManagerCredits,
  // T-11-128 구단주 시즌 결산(구단주 화면의 결산 카드로 연다).
  recap: RecapScreen,
  // T-11-145 오프사이드 컵(구단주 화면의 컵 배너로 연다).
  cup: Cup,
  // T-11-418 오프사이드 리그(홈의 리그 배너로 연다).
  league: League,
  settings: Settings,
  admin: Admin,
  // T-11-865 오늘의 커리어(홈 칸으로 연다). 판은 게임 · 결과 화면에서만 열려 있다.
  daily: Daily,
  dailyResult: DailyResult,
};

const checkAch = () => {
  if (achCheckable(appState.screen, appState.teamView, sheetState.open) && isAchDirty())
    void achNudge.check();
};

export default function App() {
  const snap = useSnapshot(appState);
  const c = useColors();
  const insets = useSafeAreaInsets();
  useEffect(() => trackPage(snap.screen), [snap.screen]);
  // 상태가 바뀔 때마다(묶어서) 기록 단위가 바뀌었는지 본다 — 같으면 track()이 아무것도 안 한다.
  useEffect(() => subscribe(appState, () => navStack.track()), []);
  // T-11-865 게임 · 결과 화면 밖으로 가면 데일리 판에서 나와 일반 커리어를 다시 읽는다(웹 App.svelte). 다음 화면을 그리기 전에
  // 바꾸려고 렌더 효과가 아니라 상태 구독에서 한다(판이 열려 있지 않으면 바로 돌아온다). 화면 값이 바뀔 때만 본다 — 모든 상태
  // 변경에 반응하면 이어 하기(소개 화면에서 판을 연 직후, 화면을 'game'으로 바꾸기 전)에 앞선 저장의 알림이 판을 다시 닫는다.
  useEffect(() => subscribeKey(appState, 'screen', (screen) => leaveDailyOnScreen(screen)), []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sheetState.open) {
        // 선택이 필수인 시트는 Sheet의 onRequestClose가 막는다 — 여기 오는 건 닫을 수 있는 시트다.
        closeSheet();
        return true;
      }
      return navStack.back();
    });
    return () => sub.remove();
  }, []);

  // T-11-034 업적 달성 알림(웹 App.svelte) — 업적이 바뀌었을 수 있는 쓰기 뒤 홈·기록실·구단주·내 팀에 오면 한 번 업적을
  // 받아 새 업적을 시트로 알린다(경기 결과를 보는 중이거나 다른 시트가 떠 있으면 닫힌 뒤). 은퇴 업로드가 끝나면 화면을
  // 옮기지 않아도 다시 본다. 보지 않은 새 업적 수(하단 점)는 앱을 열 때 되살린다. 시트는 구독으로 봐서 루트가 시트마다
  // 다시 그려지지 않게 한다.
  useEffect(() => {
    achNudge.restore();
    const offs = [onAchDirty(checkAch), subscribe(sheetState, checkAch)];
    return () => offs.forEach((off) => off());
  }, []);
  useEffect(checkAch, [snap.screen, snap.teamView]);
  useEffect(startCoach, []);

  const Current = SCREENS[snap.screen];
  const main = hasMainNav(snap.screen);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {/* T-11-962 iPhone Duo 바깥 화면 · 안쪽 가로는 오른쪽 위 상태 표시 자리를 오른쪽 inset으로 준다. 일반 아이폰(세로 고정)은 좌우 0이라 그대로다.
          시트(Modal)와 첫 커리어 안내(창 좌표)는 이 틀 밖에 둔다. */}
      <View style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}>
        <BarBelow.Provider value={main}>
          {/* 게시판은 게시판을 바꿀 때 새로 그린다(웹 {#key appState.board}). 새로고침 범위도 화면마다 새로 연다. */}
          <EdgeSwipeBack>
            <RefreshRoot key={snap.screen === 'board' ? `board:${snap.board}` : snap.screen}>
              <Current />
            </RefreshRoot>
          </EdgeSwipeBack>
        </BarBelow.Provider>
        {main ? <MainNav /> : null}
        <UpdateBanner />
        <NewsBanner />
        <RetiredNumberAlert />
        <ReviewNudge />
        <AnalyticsAsk />
        {/* 아래 탭 막대(메인·게임)가 있으면 그 위로 띄운다(웹 body:has(nav.tabs) .toast). */}
        <Toast lift={main || snap.screen === 'game' ? TABBAR_H : 0} />
      </View>
      <Sheet />
      {/* T-11-473 첫 커리어 따라가기 안내(시트가 열려 있으면 시트 안의 덮개가 대신한다). */}
      <Coachmark layer="root" />
    </View>
  );
}
