// T-11-330 선수 플레이의 시트(ui/Sheet.tsx)와 같은 모양으로 아래에서 올라오는 창. 선수 시트는 게임 진행(sheetState)에
// 묶여 있어서, 감독 커리어처럼 화면이 직접 내용을 그리는 곳은 이 틀만 쓴다(웹 PopSheet.svelte). 고르거나 다음으로
// 넘어가야 닫히는 창이라 배경 누르기 · Android 뒤로로 닫지 않는다. step이 바뀌면(다음 이벤트 등) 맨 위로 올린다.
// T-11-344 onClose를 주면(채팅 사용자 창처럼 골라도 그만인 창) 배경 누르기 · Android 뒤로로 닫는다.
// T-11-895c 닫기 규칙 한 벌(웹 PopSheet.svelte): onClose가 있으면 손잡이 줄 오른쪽 위에 ×를 둔다. 머리에 닫기 · 뒤로가 따로 있는
// 시트만 closeX={false}. onClose가 없는 진행 중 결정 시트는 바깥 · 뒤로 · ×로 닫히지 않는다.
import { useEffect, useRef, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { RADIUS } from '@offside/app-core/design-tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { shellMoreText } from '@offside/app-core/i18n/ko/shellMore';
import { useSnapshot } from 'valtio';
import { prefs } from '../store';
import { useColors } from '../theme/useColors';
import { countTouch } from '../platform/playSignals';
import { Press } from './Press';
import { InCard } from './Txt';
import { useSideInsets } from './sideInsets';

export function PopSheet({
  label,
  step = '',
  scrollY,
  testID,
  onClose,
  closeX = true,
  closeTestID,
  footer,
  children,
}: {
  label: string;
  step?: string;
  /** 주어지면 처음부터 이 위치까지 내린다(일정 시트의 이번 라운드, T-11-640). */
  scrollY?: number;
  testID?: string;
  onClose?: () => void;
  /** onClose가 있을 때 오른쪽 위 ×를 그릴지. 머리에 닫기 · 뒤로가 따로 있는 시트만 false. */
  closeX?: boolean;
  /** ×의 testID(e2e). */
  closeTestID?: string;
  /** 스크롤 영역 아래에 고정할 동작. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { motionOK } = useSnapshot(prefs);
  const c = useColors();
  const side = useSideInsets();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollView>(null);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [step]);
  useEffect(() => {
    if (scrollY !== undefined) scroll.current?.scrollTo({ y: scrollY, animated: false });
  }, [scrollY]);
  return (
    <Modal
      visible
      transparent
      animationType={motionOK ? 'slide' : 'none'}
      statusBarTranslucent
      navigationBarTranslucent
      onShow={Keyboard.dismiss}
      onRequestClose={() => onClose?.()}
    >
      {/* 모달은 앱 루트 뷰 밖에 그려져 자동 플레이 탐지 터치를 여기서 따로 센다(T-11-590).
          T-11-861 시트 안 입력칸(엠블럼 글자 · 길드 공지 · 이름 바꾸기 등)을 키보드가 가리지 않게 iOS는 시트를 키보드 위로 올린다.
          Android는 모달 창이 키보드만큼 줄어든다. */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[{ flex: 1, justifyContent: 'flex-end', backgroundColor: c.scrim }, side]}
        onTouchStart={countTouch}
      >
        {onClose ? (
          <Pressable
            accessible={false}
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
            onPress={onClose}
          />
        ) : null}
        <View
          accessibilityViewIsModal
          accessibilityLabel={label}
          testID={testID}
          style={{
            backgroundColor: c.surface,
            borderTopLeftRadius: RADIUS.xl,
            borderTopRightRadius: RADIUS.xl,
            maxHeight: '90%',
          }}
        >
          <ScrollView
            ref={scroll}
            bounces={false}
            // 긴 시트를 내려도 손잡이 줄(×)이 맨 위에 남는다.
            stickyHeaderIndices={onClose && closeX ? [0] : undefined}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingTop: 10,
              paddingHorizontal: 18,
              paddingBottom: footer ? 10 : 18 + insets.bottom,
              gap: 14,
            }}
          >
            <View
              style={onClose && closeX ? { minHeight: 28, backgroundColor: c.surface } : undefined}
            >
              <View
                style={{
                  alignSelf: 'center',
                  width: 36,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: c.line,
                  marginTop: 10,
                  marginBottom: 2,
                }}
              />
              {onClose && closeX ? (
                <Press
                  testID={closeTestID}
                  accessibilityLabel={shellMoreText.close}
                  onPress={onClose}
                  hitSlop={6}
                  style={{
                    position: 'absolute',
                    top: 2,
                    right: -8,
                    width: 32,
                    height: 32,
                    borderRadius: RADIUS.md,
                    backgroundColor: c.surface2,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Svg width={18} height={18} viewBox="0 0 20 20">
                    <Path
                      d="m5 5 10 10M15 5 5 15"
                      fill="none"
                      stroke={c.ink}
                      strokeWidth={1.8}
                      strokeLinecap="round"
                    />
                  </Svg>
                </Press>
              ) : null}
            </View>
            {/* 카드 안에서 연 팝업도 팝업 제목은 22px이다(T-11-1020). */}
            <InCard value={false}>{children}</InCard>
          </ScrollView>
          {footer ? (
            <View
              style={{
                paddingHorizontal: 18,
                paddingTop: 10,
                paddingBottom: Math.max(12, insets.bottom),
                borderTopWidth: 1,
                borderColor: c.line,
              }}
            >
              {footer}
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
