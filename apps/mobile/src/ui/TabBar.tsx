// 하단 탭바(웹 .tabs) — 게임 탭(시즌·선수·홈·커리어·트로피), 홈 하단 메뉴(기록실·소식·홈·구단주·설정), 내 팀 메뉴
// (편성·경기·구단주·업적·기록, T-11-026)가 같은 모양.
// T-11-031 세 벌이 같은 모양이라 바뀐 걸 알아보게: 메뉴가 새로 붙으면 칸들이 왼쪽부터 차례로 올라오고, 게임·내 팀
// 메뉴(sub)는 위쪽 강조선으로 메인 메뉴와 구분하며, 처음 볼 때 한 번 말풍선을 띄운다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, View } from 'react-native';
import Reanimated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSnapshot } from 'valtio';
import { NAV_INTRO_MS, takeNavIntro, type SubNav } from '@offside/app-core/navIntro';
import { Enter } from '../sheets/anim';
import { prefs, sheetState } from '../store';
import { alpha } from '../theme/colors';
import { useColors } from '../theme/useColors';
import { rem } from '../theme/type';
import { barHeightUI, barHidden, noteBarH, watchBarLocks } from './navBar';
import { Press } from './Press';
import { TabIcon, type TabIconName } from './TabIcon';
import { Txt } from './Txt';
import { shellText as L } from '@offside/app-core/i18n/ko/shell';

export interface TabItem {
  key: TabIconName;
  label: string;
  active: boolean;
  onPress: () => void;
  /** 기본은 tab-{key}. */
  testID?: string;
  /** T-11-034 아직 보지 않은 새 업적 수 — 있으면 아이콘 오른쪽 위에 점(웹 .tab-dot). */
  dot?: number;
  /** 점의 접근성 글자(기본은 새 업적 수). */
  dotLabel?: string;
  /** 현재 가능한 행동을 알리는 짧은 탭 안내. */
  hint?: string;
}

export const TABBAR_H = 60;

/** 처음 볼 때 한 번 가운데 나가기 버튼 위에 뜨는 말풍선(웹 NavIntro.svelte). 시트가 덮고 있으면 닫힐 때까지 미룬다.
 * 터치는 아래로 통과하고(pointerEvents none) 화면 읽기에서는 숨긴다 — 메뉴 이름은 탭바 라벨로 읽힌다. */
function NavIntro({ kind, onShow }: { kind: SubNav; onShow: (on: boolean) => void }) {
  const c = useColors();
  const { open } = useSnapshot(sheetState);
  const [text, setText] = useState<string | null>(null);
  const done = useRef(false);
  useEffect(() => {
    if (open || done.current) return;
    let hide: ReturnType<typeof setTimeout> | undefined;
    const show = setTimeout(() => {
      done.current = true;
      const t = takeNavIntro(kind);
      if (!t) return;
      setText(t);
      onShow(true);
      hide = setTimeout(() => {
        setText(null);
        onShow(false);
      }, NAV_INTRO_MS);
    }, 360);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
      if (hide) {
        setText(null);
        onShow(false);
      }
    };
  }, [open, kind]);
  // Keep the home icon pulse, but never place a bubble over the season action.
  if (!text || kind === 'game') return null;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: '100%',
        marginBottom: 10,
        alignItems: 'center',
      }}
    >
      <Enter kind="translateY" from={6} ms={180} style={{ alignItems: 'center' }}>
        <View
          style={{
            paddingVertical: 9,
            paddingHorizontal: 12,
            borderRadius: RADIUS.md,
            backgroundColor: c.ink,
            shadowColor: '#000',
            shadowOpacity: 0.25,
            shadowRadius: 9,
            shadowOffset: { width: 0, height: 6 },
            elevation: 10,
          }}
        >
          <Txt center style={{ fontSize: rem(FONT.label), fontWeight: '600', color: c.bg }}>
            {text}
          </Txt>
        </View>
        <View
          style={{
            width: 0,
            height: 0,
            borderLeftWidth: 7,
            borderRightWidth: 7,
            borderTopWidth: 7,
            borderLeftColor: 'transparent',
            borderRightColor: 'transparent',
            borderTopColor: c.ink,
          }}
        />
      </Enter>
    </View>
  );
}

/** 아이콘 둥근 바탕 — 지금 보고 있는 탭에만 깐다(T-11-221). 가운데 나가기 버튼은 말풍선이 떠 있는 동안 고리가
 * 세 번 퍼진다(웹 .tab-ping). */
function IconChip({ ping, on, children }: { ping: boolean; on: boolean; children: ReactNode }) {
  const c = useColors();
  const { motionOK } = useSnapshot(prefs);
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!ping || !motionOK) return;
    v.setValue(0);
    const a = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration: 1200,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      { iterations: 3 },
    );
    a.start();
    return () => a.stop();
  }, [ping, motionOK, v]);
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', margin: -4 }}>
      {ping ? (
        <Animated.View
          style={{
            position: 'absolute',
            width: 28,
            height: 28,
            borderRadius: RADIUS.md,
            borderWidth: 2,
            borderColor: c.accent,
            opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
            transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }],
          }}
        />
      ) : null}
      <View
        style={{
          padding: 4,
          borderRadius: RADIUS.pill,
          backgroundColor: on ? alpha(c.accent, 0.22) : 'transparent',
        }}
      >
        {children}
      </View>
    </View>
  );
}

/** sub: 게임·내 팀 메뉴 — 가운데(3번째) 칸이 그 화면에서 나가는 버튼이다. */
export function TabBar({ items, label, sub }: { items: TabItem[]; label: string; sub?: SubNav }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [ping, setPing] = useState(false);
  useEffect(watchBarLocks, []);
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateY: barHidden.value * barHeightUI.value }],
  }));
  return (
    <Reanimated.View
      onLayout={(e) => noteBarH(e.nativeEvent.layout.height)}
      // T-11-962 앱 틀이 좌우 inset(iPhone Duo 상태 표시 자리)만큼 좁아도 막대 배경은 화면 끝까지 칠하고 칸은 안쪽에 둔다.
      style={[{ position: 'absolute', left: -insets.left, right: -insets.right, bottom: 0 }, slide]}
    >
      <View
        accessibilityRole="tablist"
        accessibilityLabel={label}
        style={{
          flexDirection: 'row',
          backgroundColor: c.surface,
          borderTopWidth: sub ? 2 : 1,
          borderTopColor: sub ? c.accent : c.line,
          paddingTop: 6,
          paddingLeft: 4 + insets.left,
          paddingRight: 4 + insets.right,
          paddingBottom: 6 + insets.bottom,
          shadowColor: '#14201a',
          shadowOpacity: 0.12,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: -4 },
          elevation: 8,
        }}
      >
        {sub ? <NavIntro kind={sub} onShow={setPing} /> : null}
        {items.map((t, i) => {
          const color = t.active ? c.tabOn : c.muted;
          const icon = <TabIcon name={t.key} color={color} />;
          return (
            <Enter
              key={t.key}
              kind="translateY"
              from={14}
              ms={320}
              delay={i * 40}
              style={{ flex: 1 }}
            >
              <Press
                accessibilityRole="tab"
                accessibilityState={{ selected: t.active }}
                accessibilityLabel={
                  t.hint
                    ? `${t.label}, ${t.hint}`
                    : t.dot
                      ? `${t.label}, ${t.dotLabel ?? L.achNew({ n: t.dot })}`
                      : undefined
                }
                onPress={t.onPress}
                testID={t.testID ?? `tab-${t.key}`}
                style={(pressed) => ({
                  flex: 1,
                  minHeight: 44,
                  borderRadius: RADIUS.sm,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 3,
                  paddingVertical: 6,
                  backgroundColor: pressed
                    ? 'rgba(128,128,128,0.12)'
                    : t.hint
                      ? alpha(c.accent, 0.15)
                      : 'transparent',
                  borderWidth: t.hint ? 2 : 0,
                  borderColor: c.accent,
                })}
              >
                <View
                  style={
                    t.active ? { transform: [{ translateY: -1 }, { scale: 1.06 }] } : undefined
                  }
                >
                  <IconChip ping={!!sub && i === 2 && ping} on={t.active}>
                    {icon}
                  </IconChip>
                  {t.dot ? (
                    <View
                      testID={`${t.testID ?? `tab-${t.key}`}-dot`}
                      style={{
                        position: 'absolute',
                        top: -4,
                        right: -8,
                        width: 12,
                        height: 12,
                        borderRadius: RADIUS.xs,
                        backgroundColor: c.bad,
                        borderWidth: 2,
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
                    fontWeight: '600',
                    color,
                  }}
                >
                  {t.label}
                </Txt>
              </Press>
            </Enter>
          );
        })}
      </View>
    </Reanimated.View>
  );
}
