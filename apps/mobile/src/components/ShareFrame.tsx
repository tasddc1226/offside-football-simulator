import { useMemo, type ReactNode } from 'react';
import { View, Text, PixelRatio, Platform } from 'react-native';
import Svg, { Rect, Path } from 'react-native-svg';
import { qrPath } from '@offside/app-core/shareArt';
import type { ShareCardKind } from '@offside/app-core/shareActions';
import { shareText as L } from '@offside/app-core/i18n/ko/share';
import { Btn } from '../ui/Btn';

export function FormatButtons({
  story,
  change,
  busy,
}: {
  story: boolean;
  change: (v: boolean) => void;
  busy: boolean;
}) {
  return (
    <View
      accessibilityLabel={L.smformat}
      style={{ flexDirection: 'row', gap: 8, marginVertical: 8, flexWrap: 'wrap' }}
    >
      {[false, true].map((mode) => (
        <Btn
          key={String(mode)}
          disabled={busy}
          accessibilityState={{ selected: mode === story }}
          style={{ flexGrow: 1, minHeight: 48 }}
          kind={mode === story ? 'primary' : 'default'}
          onPress={() => {
            if (story !== mode) change(mode);
          }}
        >
          {mode ? L.smstoryBtn : L.smfeed}
        </Btn>
      ))}
    </View>
  );
}
export function ShareFrame({
  kind,
  story,
  caption,
  children,
}: {
  kind: ShareCardKind;
  story: boolean;
  caption?: string;
  children: ReactNode;
}) {
  const path = useMemo(() => qrPath(kind), [kind]);
  const base = kind === 'numbers' ? 540 : 675;
  const height = story ? 960 : base;
  const scale = story ? 1 : (base - 86) / base;
  const size = story ? 98 : 74;
  return (
    <View style={{ width: 540, height, overflow: 'hidden', backgroundColor: '#0b251e' }}>
      <View style={{ height: base * scale, marginTop: story ? (960 - base - 108) / 2 : 0 }}>
        <View
          style={{
            width: 540,
            height: base,
            transformOrigin: 'top center',
            transform: [{ scale }],
          }}
        >
          {children}
        </View>
      </View>
      <View
        style={{
          height: story ? 108 : 86,
          paddingHorizontal: 20,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Text
            allowFontScaling={false}
            numberOfLines={2}
            adjustsFontSizeToFit
            style={{ color: '#ffdc85', fontSize: 19, fontWeight: '700' }}
          >
            {caption || 'OFFSIDE'}
          </Text>
          <Text allowFontScaling={false} style={{ fontSize: 16, color: '#fff' }}>
            offside-lab.com
          </Text>
        </View>
        <Svg width={size} height={size} viewBox="0 0 49 49">
          <Rect width={49} height={49} fill="#fff" />
          <Path d={path} fill="#000" />
        </Svg>
      </View>
    </View>
  );
}

// ViewShot uses UIKit points on iOS and output pixels on Android.
export function captureSize(width: number, height: number) {
  const scale = Platform.OS === 'ios' ? PixelRatio.get() : 1;
  return { width: width / scale, height: height / scale };
}
