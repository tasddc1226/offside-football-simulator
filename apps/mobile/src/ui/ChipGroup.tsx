// T-11-895d 거르기 · 정렬 칩 한 벌(웹 ChipGroup.svelte · .hof-sort). 높이 36 알약, 고른 칩은 잉크 면 + 흰 글자, 나머지는 옅은 면.
// 칩 사이에 다른 버튼을 섞어야 하는 화면은 Chip을 바로 쓴다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useColors } from '../theme/useColors';
import { rem } from '../theme/type';
import { Press } from './Press';
import { Txt } from './Txt';

export function Chip({
  on,
  label,
  onPress,
  testID,
  accessibilityLabel,
  disabled,
  role = 'button',
  children,
}: {
  on: boolean;
  label: string;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  /** 탭처럼 고르는 칩 줄이면 'tab'. */
  role?: 'button' | 'tab';
  /** 글자 대신 그릴 내용(글자 크기 키우기를 따르는 화면 전용 글자 등). */
  children?: ReactNode;
}) {
  const c = useColors();
  return (
    <Press
      testID={testID}
      accessibilityRole={role}
      accessibilityState={{ selected: on, disabled: !!disabled }}
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 36,
        paddingHorizontal: 14,
        borderRadius: RADIUS.pill,
        borderWidth: 1,
        borderColor: on ? c.ink : 'transparent',
        backgroundColor: on ? c.ink : c.surface2,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {children ?? (
        <Txt
          style={{ fontSize: rem(FONT.label), fontWeight: '600', color: on ? c.surface : c.ink }}
        >
          {label}
        </Txt>
      )}
    </Press>
  );
}

export function ChipGroup<K extends string>({
  items,
  value,
  label,
  onPick,
  testIDPrefix,
  style,
}: {
  items: readonly { key: K; label: string }[];
  value: K | null | undefined;
  label?: string;
  onPick: (k: K) => void;
  testIDPrefix: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      accessibilityLabel={label}
      style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, style]}
    >
      {items.map((it) => (
        <Chip
          key={it.key}
          on={value === it.key}
          label={it.label}
          testID={`${testIDPrefix}-${it.key}`}
          onPress={() => onPick(it.key)}
        />
      ))}
    </View>
  );
}
