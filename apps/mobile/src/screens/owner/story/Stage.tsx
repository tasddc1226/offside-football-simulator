// 뒤에 이어지는 경기장. 그림은 웹 ui/story/led.ts로 한 번 그려 둔 것이고(assets/story), 장마다 카메라만 위아래로 움직인다.
import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';

/* eslint-disable @typescript-eslint/no-require-imports */
const STAND: number = require('../../../../assets/story/stand.webp');
const GRASS: number = require('../../../../assets/story/grass.webp');
const ADS: number = require('../../../../assets/story/ads.webp');
/* eslint-enable @typescript-eslint/no-require-imports */

/** 관중석과 잔디가 0에서 만나는 그림. 부모가 만나는 높이로 옮긴다. */
export function Stadium({ width: w, ads = true }: { width: number; ads?: boolean }) {
  const at = { position: 'absolute', left: 0, width: w } as const;
  const stand = (w * 1034) / 430;
  return (
    <>
      <Image source={STAND} style={{ ...at, top: -stand, height: stand }} contentFit="fill" />
      <Image source={GRASS} style={{ ...at, top: 0, height: (w * 470) / 430 }} contentFit="fill" />
      {ads ? (
        <Image
          source={ADS}
          style={{ ...at, top: (-w * 27) / 430, height: (w * 27) / 430 }}
          contentFit="fill"
        />
      ) : null}
    </>
  );
}

export type Cam = 'wide' | 'pitch' | 'stand';
const HORIZON: Record<Cam, number> = { wide: 0.7, pitch: 0.71, stand: 1.12 };

export function Stage({
  width,
  height,
  cam,
  motionOK,
}: {
  width: number;
  height: number;
  cam: Cam;
  motionOK: boolean;
}) {
  const y = useRef(new Animated.Value(height * HORIZON[cam])).current;
  useEffect(() => {
    const toValue = height * HORIZON[cam];
    if (!motionOK) return y.setValue(toValue);
    const move = Animated.timing(y, {
      toValue,
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    move.start();
    return () => move.stop();
  }, [cam, height, motionOK, y]);
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: '#05070b' }}
    >
      <Animated.View
        style={{ position: 'absolute', left: 0, top: 0, transform: [{ translateY: y }] }}
      >
        <Stadium width={width} />
      </Animated.View>
      <LinearGradient
        colors={
          cam === 'stand'
            ? ['#05070bd9', '#05070ba6', '#05070bd9']
            : ['#05070bd9', '#05070b8c', '#05070b00']
        }
        locations={cam === 'stand' ? [0, 0.4, 1] : [0, 0.34, 0.62]}
        style={{ position: 'absolute', inset: 0 }}
      />
    </View>
  );
}
