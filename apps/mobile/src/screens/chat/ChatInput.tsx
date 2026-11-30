// T-11-860 채팅 입력칸(라운지 Chat.tsx에서 뺐다, 길드 채팅도 같이 쓴다). 글이 길어지면 네 줄까지 늘어나고 48x48 화살표로 보낸다.
// 키보드가 떠 있는지는 useKeyboardUp으로 안다(아래 안전 영역 여백을 키보드가 떠 있을 때 뺀다).
import { RADIUS } from '@offside/app-core/design-tokens';
import { CHAT_BODY_MAX } from '@offside/contracts/chat';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Keyboard, Platform, View, type TextInput } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useColors } from '../../theme/useColors';
import { Press } from '../../ui/Press';
import { TextBox } from '../board/parts';

export function useKeyboardUp(): boolean {
  const [up, setUp] = useState(Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setUp(true),
    );
    const hide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setUp(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return up;
}

/** 입력칸 — 글자를 칠 때마다 메시지 목록까지 다시 그리지 않도록 입력 상태를 따로 둔다. */
export type InputHandle = { restore(body: string): void; focus(): void };
export function ChatInput(props: {
  label: string;
  placeholder: string;
  sendLabel: string;
  testID?: string;
  sendTestID?: string;
  onFocus: () => void;
  onResize: () => void;
  send: (body: string) => boolean;
  ref: Ref<InputHandle>;
}) {
  const c = useColors();
  const [text, setText] = useState('');
  const [height, setHeight] = useState(48);
  const box = useRef<TextInput>(null);
  useImperativeHandle(
    props.ref,
    () => ({ restore: (body) => setText((t) => t || body), focus: () => box.current?.focus() }),
    [],
  );
  const submit = () => {
    const body = text.trim();
    if (body && props.send(body)) {
      setText('');
      setHeight(48);
    }
  };
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
      <TextBox
        ref={box}
        testID={props.testID ?? 'chat-input'}
        accessibilityLabel={props.label}
        placeholder={props.placeholder}
        multiline
        scrollEnabled={height >= 112}
        onFocus={props.onFocus}
        onContentSizeChange={(e) => {
          setHeight(Math.min(112, Math.max(48, e.nativeEvent.contentSize.height)));
          props.onResize();
        }}
        maxLength={CHAT_BODY_MAX}
        value={text}
        onChangeText={setText}
        submitBehavior="newline"
        style={{
          flex: 1,
          height: !text ? 48 : Platform.OS === 'ios' ? undefined : height,
          minHeight: 48,
          maxHeight: 112,
          borderRadius: RADIUS.lg,
        }}
      />
      <Press
        testID={props.sendTestID ?? 'chat-send'}
        accessibilityLabel={props.sendLabel}
        accessibilityState={{ disabled: !text.trim() }}
        disabled={!text.trim()}
        onPress={submit}
        style={{
          width: 48,
          height: 48,
          borderRadius: RADIUS.lg,
          backgroundColor: c.pitch,
          opacity: text.trim() ? 1 : 0.45,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
          <Path
            d="M12 19V5m-6 6 6-6 6 6"
            stroke={c.onPitch}
            strokeWidth={2}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Press>
    </View>
  );
}
