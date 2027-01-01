// T-11-1016 화면 머리의 잔디 면(웹 style.css .ground) — 위는 상태 막대까지, 아래는 콘텐츠 시트의 둥근 모서리가 겹친다.
// 머리가 붙어 있는 동안 상태 막대 자리도 잔디색으로 칠한다. 머리가 없는 화면은 바탕색.
import { GAP, RADIUS } from '@offside/app-core/design-tokens';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { proxy } from 'valtio';
import { useColors } from '../theme/useColors';

/** 시트가 머리 아래를 덮는 높이(둥근 모서리)와 시트 윗선에서 첫 내용까지의 거리. */
const LAP = RADIUS.xl;
const FIRST = 20;

export const ground = proxy({ n: 0 });

/** 머리가 붙어 있는 동안 센다(화면을 옮길 때 새 머리가 먼저 붙어도 어긋나지 않게 수로 둔다). */
export function useGround() {
  useEffect(() => {
    ground.n++;
    return () => void ground.n--;
  }, []);
}

/** 스크롤 내용이 상태 막대 높이만큼 위를 비우는지. 비우는 틀 안에서는 머리가 그만큼 올라가 덮는다. iOS Screen은 바깥에서 비운다. */
export const TopInset = createContext(Platform.OS === 'android');

export function Ground({
  children,
  behind,
  gap = 14,
  sheet,
  flush = false,
  style,
}: {
  children?: ReactNode;
  /** 시트 뒤로 내려가는 그림(머리 아래 끝에 붙는다). */
  behind?: ReactNode;
  /** 이 머리를 담은 틀의 줄 간격. */
  gap?: number;
  /** 아래 시트 색(기본은 화면 바탕). */
  sheet?: string;
  /** 좌우 여백 없는 고정 머리(채팅 · 길드)면 true — 아래 내용이 바로 시트에서 시작한다. */
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const inside = useContext(TopInset) && !flush;
  useGround();
  return (
    <View
      style={[
        {
          marginHorizontal: flush ? 0 : -GAP.gutter,
          marginTop: inside ? -insets.top : 0,
          marginBottom: flush ? 12 - LAP : FIRST - LAP - gap,
          paddingTop: (inside || flush ? insets.top : 0) + 8,
          paddingHorizontal: GAP.gutter,
          paddingBottom: LAP + (flush ? 10 : 14),
          backgroundColor: c.pitch,
        },
        style,
      ]}
    >
      {/* iOS에서 아래로 당겼을 때 머리 위가 비지 않게 잔디를 위로 잇는다. */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: -600,
          left: 0,
          right: 0,
          height: 601,
          backgroundColor: c.pitch,
        }}
      />
      {/* 분필 센터서클 — 시트 윗선에 중심을 둔다. */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          bottom: LAP,
          overflow: 'hidden',
          alignItems: 'center',
        }}
      >
        {flush ? null : (
          <View
            style={{
              position: 'absolute',
              bottom: -92,
              width: 184,
              height: 184,
              borderRadius: 92,
              borderWidth: 1.5,
              borderColor: c.chalk,
            }}
          />
        )}
        {behind}
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: LAP,
          borderTopLeftRadius: LAP,
          borderTopRightRadius: LAP,
          backgroundColor: sheet ?? c.bg,
        }}
      />
      {children}
    </View>
  );
}
