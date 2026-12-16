// T-11-895d 화면 안 탭 한 벌(밑줄 탭, 웹 ui/Tabs.svelte). 높이 44, 이름 body2, 고른 탭은 잉크 글자 + 2px tabOn 밑줄.
// 누르는 높이는 안드로이드 48(기록실 RECORDS_TOUCH와 같다). 다섯 개까지는 칸을 나눠 채우고, 그보다 많으면 줄바꿈 없이 가로로 넘긴다. badge가 있으면 숫자 배지를 붙인다.
// 넘기는 줄은 고른 탭이 보이게 맞춘다. 같은 데이터를 다르게 보는 전환은 세그먼트, 거르기 · 정렬은 칩(ChipGroup)으로 따로 둔다.
import { FONT } from '@offside/app-core/design-tokens';
import { useEffect, useRef } from 'react';
import { Platform, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useColors } from '../theme/useColors';
import { rem } from '../theme/type';
import { Press } from './Press';
import { Txt } from './Txt';

export type TabItem<K extends string> = {
  key: K;
  label: string;
  badge?: number;
  badgeLabel?: string;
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
        accessibilityLabel={t.badge ? `${t.label}, ${t.badgeLabel ?? t.badge}` : t.label}
        scale={1}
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
          minHeight: Platform.OS === 'android' ? 48 : 44,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          paddingVertical: 10,
          paddingHorizontal: scroll ? 14 : 2,
          borderBottomWidth: 2,
          borderBottomColor: on ? c.tabOn : 'transparent',
        }}
      >
        <Txt
          center
          numberOfLines={1}
          style={{
            fontSize: rem(FONT.body2),
            fontWeight: on ? '700' : '500',
            color: on ? c.ink : c.muted,
          }}
        >
          {t.label}
        </Txt>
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
            <Txt num bold style={{ fontSize: 11, color: '#fff' }}>
              {t.badge}
            </Txt>
          </View>
        ) : null}
      </Press>
    );
  });
  const bar = { borderBottomWidth: 1, borderBottomColor: c.line };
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
