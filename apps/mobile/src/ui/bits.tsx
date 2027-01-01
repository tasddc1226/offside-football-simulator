// 작은 조각들: 줄·쌓기(웹 .row · .stack), 알약(.pill), 칩(.chip), 선택 버튼(.opt), 구분선.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { alpha } from '../theme/colors';
import { useColors } from '../theme/useColors';
import { rem } from '../theme/type';
import { Press } from './Press';
import { Txt } from './Txt';

export function Row({
  children,
  gap = 10,
  wrap = true,
  style,
}: {
  children: ReactNode;
  gap?: number;
  wrap?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: 'center', gap, flexWrap: wrap ? 'wrap' : 'nowrap' },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function Stack({
  children,
  gap = 10,
  style,
}: {
  children: ReactNode;
  gap?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[{ gap }, style]}>{children}</View>;
}

type Tone = 'good' | 'bad' | 'warn';
/** 작은 알약 표시(웹 .pill · .pill.good/bad/warn). */
export function Pill({ children, tone }: { children: ReactNode; tone?: Tone | undefined }) {
  const c = useColors();
  const fg = tone ? c[tone] : c.muted;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        borderRadius: RADIUS.pill,
        paddingVertical: 2,
        paddingHorizontal: 9,
        // 상태 칩은 그 색의 옅은 면(웹 .pill.good · .bad · .warn). warn은 12%에서 대비가 모자라 10%.
        backgroundColor: tone ? alpha(fg, tone === 'warn' ? 0.1 : 0.12) : c.surface2,
        borderWidth: 1,
        borderColor: 'transparent',
      }}
    >
      {typeof children === 'string' ? (
        <Txt style={{ fontSize: rem(FONT.caption), fontWeight: '600', color: fg }}>{children}</Txt>
      ) : (
        children
      )}
    </View>
  );
}

/** 변화 칩(웹 .chip · .chip.up/down) — 시즌 결산·이벤트 결과의 능력치 변화. */
export function Chip({ text, dir }: { text: string; dir?: 'up' | 'down' | '' | undefined }) {
  const c = useColors();
  return (
    <View
      style={{
        borderRadius: RADIUS.pill,
        paddingVertical: 3,
        paddingHorizontal: 9,
        backgroundColor: c.surface2,
        borderWidth: 1,
        borderColor: 'transparent',
      }}
    >
      <Txt
        style={{
          fontSize: rem(FONT.caption),
          fontWeight: '600',
          color: dir === 'up' ? c.good : dir === 'down' ? c.bad : c.ink,
        }}
      >
        {text}
      </Txt>
    </View>
  );
}

/** 선택 버튼(웹 .opt · aria-pressed). 내용은 children. */
export function Opt({
  selected,
  onPress,
  style,
  disabled,
  children,
  testID,
  accessibilityLabel,
  expanded,
}: {
  selected?: boolean;
  /** 드롭다운처럼 펼치는 줄이면 펼침 여부. */
  expanded?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  children?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  return (
    <Press
      scale={0.985}
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: !!selected, disabled: !!disabled, expanded }}
      style={[
        {
          borderWidth: selected ? 2 : 1.5,
          borderColor: selected ? c.tint : 'transparent',
          backgroundColor: selected ? c.tintFill : c.fill,
          borderRadius: RADIUS.md,
          paddingVertical: selected ? 9.5 : 10,
          paddingHorizontal: selected ? 11.5 : 12,
          minHeight: 44,
          justifyContent: 'center',
          gap: 1,
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      {children}
    </Press>
  );
}
