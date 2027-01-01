// T-11-1016 떠 있는 하단 메뉴(웹 MainNav.svelte) — 홈 · 커리어 · 내 구단 · 기록실 네 칸과 옆의 라운지 채팅 버튼. 보이는 화면은
// app-core mainNavigation이 정한다. 스크롤에 따라 숨는 움직임은 navBar.ts.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import Reanimated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSnapshot } from 'valtio';
import { recapUnseen } from '@offside/app-core/api/seasonRecap';
import { FONT, GAP, RADIUS, SIZE } from '@offside/app-core/design-tokens';
import { NAV_TABS, navTab, type NavTab } from '@offside/app-core/mainNavigation';
export { hasMainNav } from '@offside/app-core/mainNavigation';
import { ownerDotLabel } from '@offside/app-core/ownerDots';
import { homeText as H } from '@offside/app-core/i18n/ko/home';
import { homeMoreText } from '@offside/app-core/i18n/ko/homeMore';
import { shellText as L } from '@offside/app-core/i18n/ko/shell';
import { navStack } from '../game/host';
import { go, goContinue, goHome, goNew, openHof } from '../game/nav';
import { chatUnread } from '../platform/chatUnread';
import { watchFriendPending } from '../platform/friendPending';
import { appState } from '../store';
import { alpha } from '../theme/colors';
import { rem } from '../theme/type';
import { useColors, useIsDark } from '../theme/useColors';
import { barHeightUI, barHidden, noteBarH, watchBarLocks } from './navBar';
import { Press } from './Press';
import { scrollTo } from './scroll';
import { TabIcon } from './TabIcon';
import { Txt } from './Txt';

const OPEN: Record<NavTab, () => void> = {
  home: goHome,
  // 진행 중인 커리어가 있으면 이어 하고, 없으면 새 선수를 만든다.
  career: () => (appState.G && !appState.G.retired ? goContinue() : goNew()),
  owner: () => go('owner'),
  hof: openHof,
};
// T-11-213 탭끼리는 쌓지 않는다 — 누른 탭이 맨 아래 기록이 된다. 선수 만들기는 탭바 없는 흐름이라 쌓아서 뒤로 돌아오게 한다.
function open(k: NavTab) {
  OPEN[k]();
  scrollTo(0);
  if (navTab(appState.screen) === k) navStack.root();
}

/** 메뉴는 화면마다 다시 그려진다 — 결산 확인은 앱을 연 뒤 한 번만. */
let recapChecked = false;

export function MainNav() {
  const { screen, achNew, recapNew, friendReq, honorsVisit } = useSnapshot(appState);
  const { n } = useSnapshot(chatUnread);
  const c = useColors();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const ownerDot = ownerDotLabel({ friendReq, achNew, recapNew });
  const on = navTab(screen, !!honorsVisit);
  // T-11-128 새 시즌 결산(안 열어 본 결산이 있으면 내 구단 탭에 점). 앱을 열 때 한 번.
  useEffect(() => {
    if (recapChecked) return;
    recapChecked = true;
    void recapUnseen().then((v) => (appState.recapNew = v));
  }, []);
  useEffect(watchFriendPending, []);
  useEffect(watchBarLocks, []);
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateY: barHidden.value * barHeightUI.value }],
  }));
  const label: Record<NavTab, string> = {
    home: L.navHome,
    career: L.navCareer,
    owner: L.navOwner,
    hof: L.navHof,
  };
  // 유리 대신 거의 불투명한 면을 쓴다. 진짜 유리(expo-glass-effect)는 스토어 빌드가 필요해 따로 낸다.
  const float: ViewStyle = {
    height: SIZE.tabbar,
    borderRadius: RADIUS.pill,
    backgroundColor: dark ? 'rgba(38,48,42,0.97)' : 'rgba(255,255,255,0.97)',
    borderWidth: 0.5,
    borderColor: dark ? 'rgba(255,255,255,0.16)' : 'rgba(16,21,18,0.06)',
    shadowColor: '#14201a',
    shadowOpacity: dark ? 0.5 : 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  };
  return (
    <Reanimated.View
      pointerEvents="box-none"
      onLayout={(e) => noteBarH(e.nativeEvent.layout.height)}
      // T-11-962 앱 틀이 좌우 inset(iPhone Duo 상태 표시 자리)만큼 좁아도 페이드는 화면 끝까지 칠하고 칸은 안쪽에 둔다.
      style={[{ position: 'absolute', left: -insets.left, right: -insets.right, bottom: 0 }, slide]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={[alpha(c.bg, 0), alpha(c.bg, 0.92), c.bg]}
        locations={[0, 0.5, 1]}
        style={{ position: 'absolute', top: -14, left: 0, right: 0, bottom: 0 }}
      />
      <View
        pointerEvents="box-none"
        style={{
          flexDirection: 'row',
          justifyContent: 'center',
          gap: 10,
          paddingTop: 8,
          paddingLeft: GAP.gutter + insets.left,
          paddingRight: GAP.gutter + insets.right,
          // iOS 홈 막대는 얇아 조금 겹쳐도 되고, 안드로이드는 시스템 버튼 자리를 다 비운다.
          paddingBottom:
            Platform.OS === 'ios' ? Math.max(12, insets.bottom - 8) : 10 + insets.bottom,
        }}
      >
        <View
          accessibilityRole="tablist"
          accessibilityLabel={L.navLabel}
          style={[float, { flex: 1, maxWidth: 420, flexDirection: 'row', padding: 4 }]}
        >
          {NAV_TABS.map((k) => {
            const active = on === k;
            const dot = k === 'owner' ? ownerDot : undefined;
            const color = active ? c.tabOn : c.ink;
            return (
              <Press
                key={k}
                testID={`tab-${k}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={dot ? `${label[k]}, ${dot}` : undefined}
                onPress={() => open(k)}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 1,
                  borderRadius: RADIUS.pill,
                  backgroundColor: active ? c.fill : 'transparent',
                }}
              >
                <View>
                  <TabIcon name={k} color={color} />
                  {dot ? (
                    <View
                      testID={`tab-${k}-dot`}
                      style={{
                        position: 'absolute',
                        top: -2,
                        right: -5,
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        backgroundColor: c.bad,
                        borderWidth: 1.5,
                        borderColor: c.surface,
                      }}
                    />
                  ) : null}
                </View>
                {/* T-11-038 아주 큰 글씨 설정에서 탭 이름이 옆 칸까지 번져 겹쳤다 — 한 줄, 확대는 1.3배까지. */}
                <Txt
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.3}
                  adjustsFontSizeToFit
                  style={{
                    fontSize: rem(FONT.caption2),
                    lineHeight: rem(FONT.caption2) * 1.3,
                    fontWeight: active ? '700' : '600',
                    color,
                  }}
                >
                  {label[k]}
                </Txt>
              </Press>
            );
          })}
        </View>
        {/* T-11-015 라운지 채팅. T-11-440 안 읽은 수는 앱이 앞에 있을 때 붙는 채팅 소켓이 센다. */}
        <Press
          testID="chat-fab"
          accessibilityRole="button"
          accessibilityLabel={n ? H.chatLabelUnread({ n }) : homeMoreText.chatLabelApp}
          onPress={() => go('chat')}
          style={[float, { width: SIZE.tabbar, alignItems: 'center', justifyContent: 'center' }]}
        >
          <TabIcon name="chat" color={c.ink} />
          {n ? (
            <View
              testID="chat-unread"
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              style={{
                position: 'absolute',
                top: 6,
                right: 4,
                minWidth: 20,
                height: 20,
                paddingHorizontal: 5,
                borderRadius: RADIUS.pill,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: c.bad,
              }}
            >
              <Txt
                num
                bold
                maxFontSizeMultiplier={1.2}
                style={{ color: dark ? c.accentInk : '#fff', fontSize: 12, lineHeight: 15 }}
              >
                {n > 99 ? '99+' : n}
              </Txt>
            </View>
          ) : null}
        </Press>
      </View>
    </Reanimated.View>
  );
}
