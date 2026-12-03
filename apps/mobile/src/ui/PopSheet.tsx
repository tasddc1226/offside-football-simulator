// T-11-330 선수 플레이의 시트(ui/Sheet.tsx)와 같은 모양으로 아래에서 올라오는 창. 선수 시트는 게임 진행(sheetState)에
// 묶여 있어서, 감독 커리어처럼 화면이 직접 내용을 그리는 곳은 이 틀만 쓴다(웹 PopSheet.svelte). 고르거나 다음으로
// 넘어가야 닫히는 창이라 배경 누르기 · Android 뒤로로 닫지 않는다. step이 바뀌면(다음 이벤트 등) 맨 위로 올린다.
// T-11-344 onClose를 주면(채팅 사용자 창처럼 골라도 그만인 창) 배경 누르기 · Android 뒤로로 닫는다.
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSnapshot } from 'valtio';
import { prefs } from '../store';
import { useColors } from '../theme/useColors';
import { countTouch } from '../platform/playSignals';

export function PopSheet({
  label,
  step = '',
  scrollY,
  testID,
  onClose,
  children,
}: {
  label: string;
  step?: string;
  /** 주어지면 처음부터 이 위치까지 내린다(일정 시트의 이번 라운드, T-11-640). */
  scrollY?: number;
  testID?: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  const { motionOK } = useSnapshot(prefs);
  const c = useColors();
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
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: c.scrim }}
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
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            maxHeight: '90%',
          }}
        >
          <ScrollView
            ref={scroll}
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingTop: 10,
              paddingHorizontal: 18,
              paddingBottom: 18 + insets.bottom,
              gap: 14,
            }}
          >
            <View
              style={{
                alignSelf: 'center',
                width: 40,
                height: 5,
                borderRadius: 3,
                backgroundColor: c.line,
                marginTop: 10,
                marginBottom: 2,
              }}
            />
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
