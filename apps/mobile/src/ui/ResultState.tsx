// T-11-895e 빈 화면 · 오류 · 로그인 게이트 한 틀(웹 ui/ResultState.svelte). 가운데 정렬로 아이콘 + 제목(title3) +
// 설명(body2 muted) + 버튼 0~1개. 문장은 해요체 한 문장, 오류는 다시 시도를 같이 둔다(docs/tracking/copy-style.md).
// 목록 안 빈 칸처럼 작게 둘 때는 compact. 없는 화면(notFound)은 웹 주소에만 있어 앱은 쓰지 않는다.
import { FONT } from '@offside/app-core/design-tokens';
import { resultStateText as L } from '@offside/app-core/i18n/ko/resultState';
import { shellMoreText } from '@offside/app-core/i18n/ko/shellMore';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { mix } from '../theme/colors';
import { rem } from '../theme/type';
import { useColors } from '../theme/useColors';
import { Btn } from './Btn';
import { Txt } from './Txt';

type Variant = 'empty' | 'error' | 'loginGate';

export function ResultState({
  variant = 'empty',
  title,
  body,
  retry,
  compact = false,
  action,
  testID,
}: {
  variant?: Variant;
  /** 없으면 변형 기본 제목(오류). 빈 화면 · 로그인 게이트는 설명만 쓴다(같은 말을 두 번 하지 않게). */
  title?: string;
  body?: string;
  /** 오류일 때 다시 시도. */
  retry?: () => void;
  compact?: boolean;
  /** 버튼 자리(로그인 버튼 등). retry가 있으면 그 버튼이 먼저다. */
  action?: ReactNode;
  testID?: string;
}) {
  const c = useColors();
  const heading = title ?? (variant === 'error' ? L.errorTitle : undefined);
  const size = compact ? 36 : 44;
  const stroke = variant === 'error' ? c.bad : c.muted;
  return (
    <View
      testID={testID}
      style={{
        alignItems: 'center',
        gap: 6,
        paddingVertical: compact ? 16 : 28,
        paddingHorizontal: compact ? 8 : 16,
      }}
    >
      <View
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        style={{
          width: size,
          height: size,
          marginBottom: 4,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: mix(c.ink, c.surface, 0.07),
        }}
      >
        <Svg
          width={22}
          height={22}
          viewBox="0 0 24 24"
          fill="none"
          stroke={stroke}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {variant === 'error' ? (
            <>
              <Path d="M12 8v5M12 16.5v.01" />
              <Circle cx={12} cy={12} r={9} />
            </>
          ) : variant === 'loginGate' ? (
            <>
              <Rect x={5} y={11} width={14} height={9} rx={2} />
              <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </>
          ) : (
            <>
              <Path d="M4 13.5 6.5 6h11L20 13.5V18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
              <Path d="M4 13.5h4.5l1 2h5l1-2H20" />
            </>
          )}
        </Svg>
      </View>
      {heading ? (
        <Txt
          center
          bold
          accessibilityRole="header"
          style={{ fontSize: rem(compact ? FONT.body1 : FONT.title3) }}
        >
          {heading}
        </Txt>
      ) : null}
      {body ? (
        <Txt
          center
          tone="muted"
          style={{ fontSize: rem(FONT.body2), lineHeight: rem(FONT.body2) * 1.5, maxWidth: 320 }}
        >
          {body}
        </Txt>
      ) : null}
      {retry || action ? (
        <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: 8, marginTop: 8 }}>
          {retry ? (
            <Btn sm onPress={retry} testID="result-retry">
              {shellMoreText.retry}
            </Btn>
          ) : null}
          {action ? (
            <View style={{ alignSelf: 'stretch', maxWidth: 320, width: '100%' }}>{action}</View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
