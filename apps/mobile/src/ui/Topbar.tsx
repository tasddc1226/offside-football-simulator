// T-11-1016 화면 머리(웹 Topbar.svelte). 잔디가 화면 위 끝까지 이어지고 아래 콘텐츠 시트의 둥근 모서리가 겹친다.
// 왼쪽은 뒤로(탭의 첫 화면이면 없다), 오른쪽은 소식 · 설정. 화면 이름은 title로 주면 큰 제목이 된다. 선수 그림처럼 머리에 더 그릴
// 것은 children으로 넣는다. behind는 시트 뒤로 내려가는 그림(머리 아래 끝에 붙는다).
import { FONT, GAP, RADIUS } from '@offside/app-core/design-tokens';
import { hasMainNav, isTabRoot, parentScreen } from '@offside/app-core/mainNavigation';
import { shellText as L } from '@offside/app-core/i18n/ko/shell';
import type { ReactNode } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSnapshot } from 'valtio';
import { go, goBack, openBoard } from '../game/nav';
import { appState } from '../store';
import { useColors } from '../theme/useColors';
import { DISPLAY, rem } from '../theme/type';
import { useGround } from './ground';
import { Press } from './Press';
import { TabIcon } from './TabIcon';
import { Txt } from './Txt';

/** 시트가 머리 아래를 덮는 높이(둥근 모서리)와 시트 윗선에서 첫 내용까지의 거리. */
const LAP = RADIUS.xl;
const FIRST = 20;

export function Topbar({
  title,
  label,
  sub,
  back,
  side,
  right,
  behind,
  gap = 14,
  children,
}: {
  title?: string;
  /** 막대 안 작은 이름(홈 · 시즌처럼 머리 안에 큰 제목이 따로 있을 때). */
  label?: string;
  sub?: string;
  /** 화면 안에서 한 단계 들어간 곳의 뒤로(없으면 방문 기록을 따른다). */
  back?: (() => void) | undefined;
  /** 제목 오른쪽 숫자(구단 자금 등). */
  side?: ReactNode;
  /** 소식 · 설정 앞에 더 둘 도구 버튼. */
  right?: ReactNode;
  behind?: ReactNode;
  /** 이 머리를 담은 Screen의 줄 간격(다르면 넘긴다). */
  gap?: number;
  children?: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { screen } = useSnapshot(appState);
  useGround();
  const root = !back && isTabRoot(screen);
  const nav = hasMainNav(screen);
  const h1 = (
    <Txt
      v="h1"
      accessibilityRole="header"
      numberOfLines={root ? 1 : 2}
      style={{ flexShrink: 1, color: c.onPitch }}
    >
      {title}
    </Txt>
  );
  return (
    <View
      style={{
        marginHorizontal: -GAP.gutter,
        marginTop: Platform.OS === 'android' ? -insets.top : 0,
        marginBottom: FIRST - LAP - gap,
        paddingTop: (Platform.OS === 'android' ? insets.top : 0) + 8,
        paddingHorizontal: GAP.gutter,
        paddingBottom: LAP + 14,
        backgroundColor: c.pitch,
      }}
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
          backgroundColor: c.bg,
        }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
        {!root ? (
          <ToolGroup>
            <ToolBtn
              icon="back"
              label={L.navBack}
              testID="topbar-back"
              onPress={() => (back ? back() : goBack(() => go(parentScreen(screen))))}
            />
          </ToolGroup>
        ) : title ? (
          <View style={{ flex: 1, minWidth: 0 }}>{h1}</View>
        ) : null}
        {label ? (
          <Txt
            bold
            numberOfLines={1}
            style={{ flex: 1, minWidth: 0, fontSize: rem(FONT.body), color: c.onPitch }}
          >
            {label}
          </Txt>
        ) : root && title ? null : (
          <View style={{ flex: 1 }} />
        )}
        {right || nav ? (
          <ToolGroup>
            {right}
            {nav && screen !== 'board' ? (
              <ToolBtn
                icon="news"
                label={L.navBoard}
                testID="topbar-board"
                onPress={() => openBoard('notice')}
              />
            ) : null}
            {nav && screen !== 'settings' ? (
              <ToolBtn
                icon="gear"
                label={L.navSettings}
                testID="topbar-settings"
                onPress={() => go('settings')}
              />
            ) : null}
          </ToolGroup>
        ) : null}
      </View>
      {(title && !root) || side ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 12,
            marginTop: 10,
            maxWidth: width,
          }}
        >
          {title && !root ? h1 : <View />}
          {side ? <View style={{ alignItems: 'flex-end' }}>{side}</View> : null}
        </View>
      ) : null}
      {sub ? (
        <Txt style={{ marginTop: 4, fontSize: rem(FONT.body2), color: c.onPitch2 }}>{sub}</Txt>
      ) : null}
      {children}
    </View>
  );
}

/** 머리 오른쪽 숫자(웹 .ground-side): 작은 이름 위, 금색 큰 숫자 아래. */
export function GroundFigure({
  label,
  value,
  testID,
}: {
  label: string;
  value: string;
  testID?: string;
}) {
  const c = useColors();
  return (
    <>
      <Txt style={{ fontSize: rem(FONT.label), color: c.onPitch2 }}>{label}</Txt>
      <Txt
        testID={testID}
        style={{
          fontFamily: DISPLAY[700],
          fontSize: rem(FONT.display),
          lineHeight: rem(FONT.display) * 1.1,
          color: c.pitchAccent,
          fontVariant: ['tabular-nums'],
        }}
      >
        {value}
      </Txt>
    </>
  );
}

/** 머리의 도구 버튼 묶음(웹 .glass-group). */
export function ToolGroup({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        borderRadius: RADIUS.pill,
        borderWidth: 0.5,
        borderColor: 'rgba(255,255,255,0.35)',
        backgroundColor: c.pitch2,
      }}
    >
      {children}
    </View>
  );
}

export function ToolBtn({
  icon,
  label,
  onPress,
  testID,
  dot,
  children,
}: {
  icon?: React.ComponentProps<typeof TabIcon>['name'];
  label: string;
  onPress: () => void;
  testID?: string;
  dot?: boolean;
  /** 메뉴 아이콘이 아닌 그림(알림함 등). */
  children?: ReactNode;
}) {
  const c = useColors();
  return (
    <Press
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ width: 46, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      {icon ? <TabIcon name={icon} size={22} color={c.onPitch} /> : children}
      {dot ? (
        <View
          style={{
            position: 'absolute',
            top: 9,
            right: 10,
            width: 9,
            height: 9,
            borderRadius: 5,
            backgroundColor: c.bad,
            borderWidth: 1.5,
            borderColor: c.pitch2,
          }}
        />
      ) : null}
    </Press>
  );
}
