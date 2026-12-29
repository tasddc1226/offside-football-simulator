// T-11-1001 셰이더를 못 쓰거나 느린 기기의 카드. 미리 그린 빈 카드에 선수 그림과 글자만 얹는다. 움직이는 것은 하나도 없다.
import { Image, Text, View } from 'react-native';
import { DISPLAY } from '../../theme/type';
import { BLANKS } from './art';
import { project } from './motion';
import { MAP, SPEC } from './spec';

const TURN = -0.075;

export function StillCard({
  level,
  zone,
  k,
  ovr,
  pos,
  name,
  flag,
  uri,
}: {
  level: number;
  zone: boolean;
  /** 장면 배율. */
  k: number;
  ovr: number;
  pos: string;
  name: string;
  flag: string;
  /** 선수 그림. */
  uri: string | undefined;
}) {
  const S = SPEC[level]!;
  /** 카드 지도의 점(640 x 870)을 가운데로 하는 상자. */
  const box = (x: number, y: number, w: number, h: number) => {
    const u = x / MAP.W - 0.5;
    const v = (y / MAP.H - 0.5) * 1.36;
    const c = Math.cos(TURN);
    const s = Math.sin(TURN);
    const p = project(c * u - s * v, S.th, s * u + c * v);
    const f = ((p[2] * 212) / MAP.W) * k;
    return {
      f,
      style: {
        position: 'absolute' as const,
        left: p[0] * k - (w * f) / 2,
        top: p[1] * k - (h * f) / 2,
        width: w * f,
        height: h * f,
        alignItems: 'center' as const,
        justifyContent: 'center' as const,
        transform: [{ rotate: `${TURN}rad` }, { scaleY: 0.9 }],
      },
    };
  };
  const line = (
    s: string,
    size: number,
    x: number,
    y: number,
    w: number,
    font: { fontFamily?: string; fontWeight?: '700' },
  ) => {
    const b = box(x, y, w, size * 1.3);
    return (
      <View style={b.style}>
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.4}
          style={[
            {
              fontSize: size * b.f,
              lineHeight: size * b.f * 1.25,
              color: S.ink,
              includeFontPadding: false,
            },
            font,
          ]}
        >
          {s}
        </Text>
      </View>
    );
  };
  const L = level >= 8 ? 80 : 70;
  const art = box(380, 378, 392, 343);
  const card = {
    position: 'absolute' as const,
    left: -145 * k,
    top: -150 * k,
    width: 290 * k,
    height: 325 * k,
  };
  return (
    <>
      <Image source={BLANKS[level]!} style={card} fadeDuration={0} />
      {zone ? (
        <Image
          source={BLANKS[level]!}
          tintColor="#ff6a14"
          style={[card, { opacity: 0.42 }]}
          fadeDuration={0}
        />
      ) : null}
      {uri ? (
        <View style={art.style}>
          <Image source={{ uri }} style={{ width: '100%', height: '100%' }} fadeDuration={0} />
        </View>
      ) : null}
      {line(String(ovr), 130, L + 58, 252, 150, { fontFamily: DISPLAY[800] })}
      {line(pos, 50, L + 40, 342, 100, { fontFamily: DISPLAY[700] })}
      {line(flag, 42, L + 34, 402, 80, {})}
      {line(name, 56, MAP.W / 2, 648, 470, { fontWeight: '700' })}
    </>
  );
}
