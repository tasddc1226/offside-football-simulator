// T-11-895d · T-11-1016 화면 안 탭 한 벌(세그먼트, 웹 ui/Tabs.svelte). 옅은 알약 안에서 고른 칸만 흰 알약, 이름 body2.
// 누르는 높이는 안드로이드 48(기록실 RECORDS_TOUCH와 같다). 다섯 개까지는 칸을 나눠 채우고, 그보다 많으면 줄바꿈 없이 가로로 넘긴다. badge가 있으면 숫자 배지를 붙인다.
// 넘기는 줄은 고른 탭이 보이게 맞춘다. 같은 데이터를 다르게 보는 전환은 세그먼트, 거르기 · 정렬은 칩(ChipGroup)으로 따로 둔다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useRef } from 'react';
import { Platform, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useColors, useIsDark } from '../theme/useColors';
import { rem } from '../theme/type';
import { Press } from './Press';
import { Txt } from './Txt';

/** 위에 붙은 탭(PinnedTabs)이 차지하는 높이. 그 아래에 멈춰야 하는 스크롤이 뺀다. */
export const PINNED_H = (Platform.OS === 'android' ? 48 : 44) + 16;

/** T-11-1019 길게 내려도 위에 붙어 있는 메뉴 탭(커리어 · 내 팀, 웹 .hof-tabs.pinned). Screen의 pinned에 자리 번호를 함께 준다.
 *  안드로이드는 스크롤 창이 상태 막대 밑까지 올라가므로 그만큼 위를 비워 둔다. */
export function PinnedTabs<K extends string>(props: Parameters<typeof Tabs<K>>[0]) {
  const c = useColors();
  return (
    <View style={{ padding: 8, borderRadius: RADIUS.pill, backgroundColor: c.bg }}>
      <Tabs {...props} />
    </View>
  );
}

export type TabItem<K extends string> = {
  key: K;
  label: string;
  badge?: number;
  badgeLabel?: string;
  /** 지금 할 일이 있는 탭을 알리는 짧은 안내(점 + 읽기 글자). */
  hint?: string;
};

export function Tabs<K extends string>({
  tabs,
  value,
  label,
  onPick,
  testIDPrefix,
  style,
}: {
  tabs: readonly TabItem<K>[];
  value: K;
  label?: string;
  onPick: (k: K) => void;
  /** 탭마다 testID `${testIDPrefix}-${key}`, 배지는 `${testIDPrefix}-badge-${key}`. */
  testIDPrefix: string;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const dark = useIsDark();
  const scroll = tabs.length > 5;
  const ref = useRef<ScrollView>(null);
  const xs = useRef<Record<string, { x: number; w: number }>>({});
  const width = useRef(0);
  const reveal = (k: string) => {
    const t = xs.current[k];
    if (!scroll || !t || !width.current) return;
    ref.current?.scrollTo({ x: Math.max(0, t.x + t.w / 2 - width.current / 2), animated: true });
  };
  useEffect(() => reveal(value), [value]);
  const items = tabs.map((t) => {
    const on = value === t.key;
    return (
      <Press
        key={t.key}
        testID={`${testIDPrefix}-${t.key}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={
          t.badge
            ? `${t.label}, ${t.badgeLabel ?? t.badge}`
            : t.hint
              ? `${t.label}, ${t.hint}`
              : t.label
        }
        scale={1}
        hitSlop={{ top: 3, bottom: 3 }}
        onPress={() => onPick(t.key)}
        onLayout={
          scroll
            ? (e) => {
                xs.current[t.key] = { x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width };
                if (on) reveal(t.key);
              }
            : undefined
        }
        style={{
          flex: scroll ? undefined : 1,
          minHeight: Platform.OS === 'android' ? 42 : 38,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          paddingVertical: 8,
          paddingHorizontal: scroll ? 14 : 2,
          borderRadius: RADIUS.pill,
          backgroundColor: on ? c.segOn : 'transparent',
          ...(on && !dark
            ? {
                shadowColor: '#14201a',
                shadowOpacity: 0.14,
                shadowRadius: 4,
                shadowOffset: { width: 0, height: 2 },
                elevation: 2,
              }
            : null),
        }}
      >
        <Txt
          center
          numberOfLines={1}
          style={{
            fontSize: rem(FONT.body2),
            fontWeight: on ? '700' : '600',
            color: c.ink,
          }}
        >
          {t.label}
        </Txt>
        {t.hint && !t.badge ? (
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.accent }} />
        ) : null}
        {t.badge ? (
          <View
            testID={`${testIDPrefix}-badge-${t.key}`}
            style={{
              minWidth: 18,
              height: 18,
              paddingHorizontal: 5,
              borderRadius: 9,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c.bad,
            }}
          >
            <Txt num bold style={{ fontSize: 11, lineHeight: 18, color: '#fff' }}>
              {t.badge}
            </Txt>
          </View>
        ) : null}
      </Press>
    );
  });
  const bar = { padding: 3, borderRadius: RADIUS.pill, backgroundColor: c.fill };
  return scroll ? (
    <ScrollView
      ref={ref}
      horizontal
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width;
        reveal(value);
      }}
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={[{ flexGrow: 0 }, bar, style]}
    >
      {items}
    </ScrollView>
  ) : (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={[{ flexDirection: 'row' }, bar, style]}
    >
      {items}
    </View>
  );
}
