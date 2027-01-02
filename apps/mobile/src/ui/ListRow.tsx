// T-11-1016 목록 줄 한 벌(웹 ListRow.svelte). 왼쪽 그림(lead) · 제목 · 보조 줄 · 오른쪽 값. 긴 제목은 한 줄에서 자르고
// 오른쪽 값은 줄어들지 않는다. onPress를 주면 줄 전체가 버튼이 되고 오른쪽 끝에 화살표가 붙는다.
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { FONT, GAP, SIZE, SPACE } from '@offside/app-core/design-tokens';
import { rem } from '../theme/type';
import { useColors } from '../theme/useColors';
import { Press } from './Press';
import { Txt } from './Txt';

export function ListRow({
  title,
  sub,
  value,
  lead,
  trail,
  onPress,
  first,
  testID,
}: {
  title: string;
  sub?: string;
  /** 오른쪽 숫자 · 짧은 글자. */
  value?: string | number;
  /** 왼쪽 그림(얼굴 · 엠블럼). */
  lead?: ReactNode;
  /** 오른쪽에 값 대신 그릴 것(배지 · 버튼). 줄 전체가 버튼이면 안에 버튼을 넣지 않는다. */
  trail?: ReactNode;
  onPress?: () => void;
  /** 목록의 첫 줄이면 위 구분선을 그리지 않는다. */
  first?: boolean;
  testID?: string;
}) {
  const c = useColors();
  const style = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP.component,
    minHeight: SIZE.row,
    paddingVertical: SPACE['1_5'],
    borderTopWidth: first ? 0 : 1,
    borderTopColor: c.line,
  } as const;
  const inner = (
    <>
      {lead}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt numberOfLines={1} style={{ fontWeight: '600' }}>
          {title}
        </Txt>
        {sub ? (
          <Txt tone="muted" numberOfLines={1} style={{ fontSize: rem(FONT.label) }}>
            {sub}
          </Txt>
        ) : null}
      </View>
      {value !== undefined ? (
        <Txt num style={{ fontSize: rem(FONT.title3) }}>
          {value}
        </Txt>
      ) : null}
      {trail}
      {onPress ? (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
          <Path
            d="m9 6 6 6-6 6"
            stroke={c.muted}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      ) : null}
    </>
  );
  return onPress ? (
    <Press onPress={onPress} accessibilityRole="button" testID={testID} style={style}>
      {inner}
    </Press>
  ) : (
    <View testID={testID} style={style}>
      {inner}
    </View>
  );
}
