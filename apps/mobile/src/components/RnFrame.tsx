// 영구결번 도트 액자(@offside/game/rnFrame, 웹 RnFrame.svelte). 은퇴 세리머니·기록실 결번 벽·결번 알림·공유 이미지가 같이 쓴다.
// T-11-878 액자는 SVG path 대신 JS에서 구운 그림 한 장으로 보여 준다(rnFrameImage). 겉모습은 그대로다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PixelRatio, Platform, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import Svg, { Path } from 'react-native-svg';
import { useSnapshot } from 'valtio';
import { RN_FRAME_H, RN_FRAME_W } from '@offside/game/rnFrame';
import { prefs } from '../store';
import { rnFrameBox, rnFrameImage, rnFramePixels, type EdgeMode } from './rnFrameImage';

/** 가장자리를 섞는 방식: SVG로 그리던 화면과 같게 플랫폼의 그리기 방식을 따른다(rnFrameImage EdgeMode). */
const EDGE: EdgeMode = Platform.OS === 'android' ? 'snapY' : 'area';

/** 액자 높이(px) — 폭에 맞춘 도안 비율. */
export const rnFrameHeight = (width: number) => (width * RN_FRAME_H) / RN_FRAME_W;

/**
 * 결번 액자. width는 px(칸이 고르게 보이려면 RN_FRAME_W의 정수배가 좋다).
 * 뷰 크기는 react-native-svg의 Svg가 잡던 것과 같다: 폭 · 높이의 소수점 아래를 버린다(폭 40이면 40 × 53). 그림은 그
 * 뷰의 화면 픽셀 크기로 구워 늘이거나 줄이지 않고 그대로 놓는다(도트가 흐려지지 않게). 뷰의 픽셀 크기는 레이아웃이
 * 픽셀 격자에 맞추면서 어림과 1픽셀 다를 수 있다(화면 배율이 소수인 기기). 그때는 실제 크기로 다시 굽는다.
 * onReady는 그림이 화면에 올라온 뒤(또는 못 만들었을 때) 부른다. 공유 이미지가 찍기 전에 기다린다.
 */
export function RnFrame({
  clubId,
  number,
  width,
  onReady,
}: {
  clubId: string | null | undefined;
  number: number;
  width: number;
  onReady?: () => void;
}) {
  const ratio = PixelRatio.get();
  const box = rnFrameBox(width);
  const guess = rnFramePixels(box, ratio);
  /** 레이아웃이 알려 준 실제 픽셀 크기(어림과 다를 때만 둔다). */
  const [laid, setLaid] = useState<{ w: number; h: number; of: string } | null>(null);
  const of = `${width}@${ratio}`;
  const w = laid?.of === of ? laid.w : guess.w;
  const h = laid?.of === of ? laid.h : guess.h;
  const uri = useMemo(() => {
    try {
      return rnFrameImage(clubId, number, w, h, EDGE);
    } catch {
      return null;
    }
  }, [clubId, number, w, h]);
  useEffect(() => {
    if (!uri) onReady?.();
  }, [uri, onReady]);
  return (
    <View
      style={box}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => {
        const pw = Math.round(e.nativeEvent.layout.width * ratio);
        const ph = Math.round(e.nativeEvent.layout.height * ratio);
        if (pw > 0 && ph > 0 && (pw !== w || ph !== h)) setLaid({ w: pw, h: ph, of });
      }}
    >
      {uri ? (
        <ExpoImage
          source={{ uri, width: w, height: h }}
          style={{ width: '100%', height: '100%' }}
          contentFit="fill"
          cachePolicy="memory"
          transition={0}
          accessible={false}
          onLoad={onReady}
          onError={onReady}
        />
      ) : null}
    </View>
  );
}

/** 커튼 주름 4색(4px씩 반복, 웹 .rn-curtain과 같은 색). 마지막 색은 둘째 색과 같아 세 path로 합친다. */
const VELVET = ['#4d0b14', '#7a1420', '#a3202f', '#7a1420'] as const;
/** 도트 커튼 한 폭: 세로 주름(4칸 계단)과 금빛 위 띠. */
function Curtain({ w, h }: { w: number; h: number }) {
  const byFill = new Map<string, string>();
  for (let i = 0; i * 4 < w; i++) {
    const f = VELVET[i % VELVET.length]!;
    byFill.set(f, `${byFill.get(f) ?? ''}M${i * 4} 0h4v${h}h-4z`);
  }
  return (
    <Svg width={w} height={h}>
      {[...byFill].map(([fill, d]) => (
        <Path key={fill} d={d} fill={fill} />
      ))}
      <Path d={`M0 0h${w}v8h-${w}z`} fill="#c9a24a" />
      <Path d={`M0 8h${w}v3h-${w}z`} fill="#6e4f12" />
    </Svg>
  );
}

/** 은퇴 세리머니: 도트 커튼이 계단식으로 걷히며 액자가 드러난다. 동작 줄이기면 바로 액자만. */
export function RnUnveil({
  clubId,
  number,
}: {
  clubId: string | null | undefined;
  number: number;
}) {
  const width = RN_FRAME_W * 3;
  const height = rnFrameHeight(width);
  const { motionOK } = useSnapshot(prefs);
  const open = useRef(new Animated.Value(motionOK ? 0 : 1)).current;
  const [done, setDone] = useState(!motionOK);
  useEffect(() => {
    if (!motionOK) return;
    // 12단계로 끊어 픽셀처럼 걷는다.
    const anim = Animated.timing(open, {
      toValue: 1,
      duration: 1600,
      delay: 300,
      easing: (t) => Math.floor(Easing.inOut(Easing.quad)(t) * 12) / 12,
      useNativeDriver: true,
    });
    anim.start(({ finished }) => finished && setDone(true));
    return () => anim.stop();
  }, [motionOK, open]);
  const half = width / 2 + 6;
  return (
    <View style={{ width, height, overflow: 'hidden' }}>
      <RnFrame clubId={clubId} number={number} width={width} />
      {done ? null : (
        <>
          <Animated.View
            style={{
              position: 'absolute',
              left: -6,
              top: 0,
              transform: [
                { translateX: open.interpolate({ inputRange: [0, 1], outputRange: [0, -half] }) },
              ],
            }}
          >
            <Curtain w={half} h={height} />
          </Animated.View>
          <Animated.View
            style={{
              position: 'absolute',
              right: -6,
              top: 0,
              transform: [
                { translateX: open.interpolate({ inputRange: [0, 1], outputRange: [0, half] }) },
              ],
            }}
          >
            <Curtain w={half} h={height} />
          </Animated.View>
        </>
      )}
    </View>
  );
}
