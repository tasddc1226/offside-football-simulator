// 아래에서 올라오는 시트(웹 Sheet.svelte). 선택이 필수인 시트(진행 중·이벤트 대기)는 배경 누르기·끌어 내리기·
// Android 뒤로로 닫히지 않는다. 본문은 SheetBody가 뷰 종류별로 그리고, 버튼은 sheetState.buttons 그대로.
import { useState } from 'react';
import { PanResponder, Keyboard, Modal, Pressable, ScrollView, View } from 'react-native';
import { RADIUS } from '@offside/app-core/design-tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSnapshot } from 'valtio';
import { canDismissSheet, canTapOutsideSheet } from '@offside/app-core/sheet-controller';
import { sheetLabel, type SheetView } from '@offside/app-core/sheets';
import { appState, prefs, sheetState } from '../store';
import { buzz, dismissSheet, sheet } from '../game/host';
import { useColors } from '../theme/useColors';
import { SheetBody } from '../sheets/SheetBody';
import { CoachLayer, Coachmark } from '../components/Coachmark';
import { countTouch } from '../platform/playSignals';
import { Btn } from './Btn';
import { RewardBtn } from './RewardBtn';
import { shellMoreText } from '@offside/app-core/i18n/ko/shellMore';
import { useSideInsets } from './sideInsets';

export function Sheet() {
  const s = useSnapshot(sheetState);
  const { G } = useSnapshot(appState);
  const { motionOK } = useSnapshot(prefs);
  const c = useColors();
  const side = useSideInsets();
  const insets = useSafeAreaInsets();
  const v = sheetState.view;
  const solid = v?.kind === 'block';
  // T-11-990 여는 방식은 열 때 정하고 닫을 때까지 그대로 둔다. Android는 animationType이 바뀌면 창을 새로 만들어, 결과 창에서
  // 다음 장면을 열 때 뒤 화면이 잠깐 드러났다. 중계는 불투명한 막이 시트와 함께 밀려 올라오지 않게 페이드로 연다.
  const enter = !motionOK ? 'none' : solid ? 'fade' : 'slide';
  const [anim, setAnim] = useState<{ open: boolean; type: 'none' | 'fade' | 'slide' }>({
    open: false,
    type: enter,
  });
  if (anim.open !== s.open) setAnim({ open: s.open, type: s.open ? enter : anim.type });
  const dismissible = canDismissSheet(
    { busy: s.busy, view: s.view as SheetView | null },
    G?.pending as Parameters<typeof canDismissSheet>[1],
  );
  // T-11-895c 배경 누르기 · 끌어 내리기는 진행 중 결정(이벤트 · 이적 제안)이 없는 시트만. Android 뒤로는 직접 누른 닫기라 받는다.
  const outside = canTapOutsideSheet(
    { busy: s.busy, view: s.view as SheetView | null },
    G?.pending as Parameters<typeof canTapOutsideSheet>[1],
  );
  const close = () => dismissible && dismissSheet();
  const closeOutside = () => outside && dismissSheet();
  // 경기 중계 · 프리시즌 · 시즌 결산 연출을 넘길 수 있는 동안은 시트 어디를 눌러도 건너뛴다. 장면을 고를 때는 skip이 비어 눌리지 않는다.
  const skip =
    (s.view?.kind === 'block' || s.view?.kind === 'steps') && s.view.skip
      ? () => (v as typeof s.view)?.skip?.()
      : undefined;
  const handlePan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => outside && g.dy > 10 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderRelease: (_, g) => {
      if (g.dy > 90) closeOutside();
    },
  });
  return (
    <Modal
      visible={s.open}
      transparent
      animationType={anim.type}
      statusBarTranslucent
      navigationBarTranslucent
      onShow={Keyboard.dismiss}
      onRequestClose={close}
    >
      {/* 모달은 앱 루트 뷰 밖에 그려져 자동 플레이 탐지 터치를 여기서 따로 센다(T-11-590). */}
      <View
        style={[{ flex: 1, justifyContent: 'flex-end' }, side]}
        pointerEvents={s.hold ? 'none' : 'auto'}
        onTouchStart={countTouch}
      >
        <Pressable
          accessibilityLabel={shellMoreText.close}
          onPress={closeOutside}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            // T-11-479 구간 진행 중계는 불투명하게 덮는다(뒤 화면에 장면을 고르기 전 결과가 보였다, 웹 .modal-solid).
            // T-11-479b 화면 배경색(밝은 테마는 거의 흰색)이 아니라 scrim과 같은 어두운 색 — 진행할 때마다 하얗게 번쩍였다.
            backgroundColor: solid ? c.scrimSolid : c.scrim,
          }}
        />
        <Pressable
          accessible={false}
          disabled={!skip}
          onPress={skip}
          accessibilityViewIsModal
          accessibilityLabel={s.view ? sheetLabel(s.view as SheetView) : undefined}
          style={{
            backgroundColor: c.surface,
            borderTopLeftRadius: RADIUS.xl,
            borderTopRightRadius: RADIUS.xl,
            maxHeight: '90%',
          }}
        >
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingTop: 10,
              paddingHorizontal: 18,
              paddingBottom: 18 + insets.bottom,
              gap: 14,
            }}
          >
            <View {...handlePan.panHandlers} style={{ minHeight: 24, justifyContent: 'center' }}>
              <View
                style={{
                  alignSelf: 'center',
                  width: 36,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: c.line,
                  marginBottom: 2,
                }}
              />
            </View>
            {/* 스냅숏이 아니라 원본 뷰를 넘긴다 — 본문(미니게임 등)이 뷰를 고치고, 읽을 때는 각자 useSnapshot으로 구독한다. */}
            {s.view ? (
              <CoachLayer value="sheet">
                <SheetBody v={sheetState.view!} />
              </CoachLayer>
            ) : null}
            {s.view?.kind === 'market' && s.buttons.length > 0 ? (
              <View style={{ borderTopWidth: 1, borderColor: c.line, marginTop: 4 }} />
            ) : null}
            {s.buttons.map((b, i) => {
              const btn = {
                block: true,
                cls: b.cls,
                testID: `sheet-${i}`,
                onPress: () => {
                  buzz();
                  sheet.pressButton(i);
                },
              };
              return b.reward ? (
                <RewardBtn key={i} place={b.reward} disabled={s.busy} {...btn}>
                  {b.label}
                </RewardBtn>
              ) : (
                <Btn key={i} {...btn}>
                  {b.label}
                </Btn>
              );
            })}
          </ScrollView>
        </Pressable>
        {/* T-11-473 시트는 다른 창이라 첫 커리어 안내도 시트 안에 따로 둔다. */}
        <Coachmark layer="sheet" />
      </View>
    </Modal>
  );
}
