// T-11-1005 전광판 한 줄(웹 ui/story/Led.svelte). 켜진 글자 위에 구멍 뚫린 판을 덮어 칸으로 보이게 한다. 공유 이미지 캡처에도 그대로 담긴다.
import { useEffect, useId, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';
import { getLocale } from '@offside/app-core/i18n/core';

/** Do Hyeon(OFL, assets/story/story-led-OFL.txt)에서 결산 문구 글자만 남긴 글꼴. SeasonStory가 열릴 때 불러온다. */
export const LED_FONT = 'StoryLed';
/** 글꼴에 없는 글자를 쓰는 언어는 기기의 굵은 글꼴로 그린다. */
const cjk = () => getLocale() === 'ja' || getLocale() === 'zh';
/** 글자 하나의 폭(em). iOS의 자동 글자 줄이기는 줄 높이와 부딪혀 쓰지 않고, 글꼴 폭에 여유를 조금 둬 크기를 정한다. */
const em = (ch: string) => {
  const wide = cjk();
  if (ch > '\u2e80') return wide ? 1.02 : 0.8;
  if (/\d/.test(ch)) return wide ? 0.66 : 0.57;
  if (/[ ,.]/.test(ch)) return 0.31;
  if (/[Wmw%]/.test(ch)) return 0.88;
  return wide ? 0.68 : 0.6;
};

/** 큰 수는 0에서 올라간다. */
function useCount(text: string, run: boolean) {
  const m = /^(\D*)([\d,]+)(?![\d,.])(.*)$/.exec(text);
  const n = m ? Number(m[2]!.replace(/,/g, '')) : 0;
  const moving = run && n >= 10;
  const [k, setK] = useState(moving ? 0 : 1);
  useEffect(() => {
    if (!moving) return setK(1);
    const start = Date.now();
    setK(0);
    const id = setInterval(() => {
      const p = Math.min(1, (Date.now() - start) / 750);
      setK(1 - (1 - p) ** 3);
      if (p === 1) clearInterval(id);
    }, 40);
    return () => clearInterval(id);
  }, [text, moving]);
  if (!m || k === 1) return text;
  const v = Math.round(n * k);
  return m[1]! + (m[2]!.includes(',') ? v.toLocaleString('en-US') : v) + m[3]!;
}

export function Led({
  text,
  width,
  max,
  fixed,
  cell = 3.2,
  run = false,
}: {
  text: string;
  width: number;
  max: number;
  /** 높이를 글자에 맞추지 않고 max로 둔다(공유 카드). */
  fixed?: boolean;
  cell?: number;
  run?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const shown = useCount(text, run);
  const units = [...text].reduce((s, ch) => s + em(ch), 0);
  const size = Math.min((width - cell * 6) / units, (max - cell * 5) / 0.86);
  const height = Math.round(fixed ? max : Math.min(max, size * 0.86 + cell * 7));
  const r = cell * 0.43;
  const h = cell / 2;
  return (
    <View
      accessible
      accessibilityLabel={text}
      style={{
        width,
        height: height + 10,
        borderTopWidth: 5,
        borderBottomWidth: 5,
        borderColor: '#20252c',
        backgroundColor: '#1a1d21',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        style={{
          width: width * 1.2,
          textAlign: 'center',
          color: '#ffc958',
          fontSize: size,
          lineHeight: size * 1.2,
          includeFontPadding: false,
          textShadowColor: '#ff9a1a',
          textShadowRadius: cell * 2,
          textShadowOffset: { width: 0, height: 0 },
          ...(cjk() ? { fontWeight: '900' } : { fontFamily: LED_FONT }),
        }}
      >
        {shown}
      </Text>
      <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Defs>
          <Pattern id={uid} patternUnits="userSpaceOnUse" width={cell} height={cell}>
            <Path
              fillRule="evenodd"
              fill="#050608"
              d={`M0 0H${cell}V${cell}H0ZM${h - r} ${h}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`}
            />
          </Pattern>
        </Defs>
        <Rect width={width} height={height} fill={`url(#${uid})`} />
      </Svg>
    </View>
  );
}
