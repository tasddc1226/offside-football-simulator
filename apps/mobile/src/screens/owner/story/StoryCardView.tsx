// 결산 이야기 공유 이미지(웹 ui/story/storyCard.ts와 같은 배치). 너비 390으로 그리고 캡처할 때 1080으로 키운다.
import type { Ref } from 'react';
import { Text, View, type TextStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { cardTitle, STORY_SITE, type StoryCard } from '@offside/app-core/seasonStory';
import { seasonStoryText as L } from '@offside/app-core/i18n/ko/seasonStory';
import { teamSeasonLabel } from '@offside/app-core/seasonName';
import { Led } from './Led';
import { Seats, Spot, Tenths, Trio } from './parts';
import { Stadium } from './Stage';

export const CARD_W = 390;
export type StoryShape = 'story' | 'feed';
export const cardHeight = (shape: StoryShape) =>
  shape === 'story' ? (CARD_W * 16) / 9 : (CARD_W * 5) / 4;
/** 그림이 다 준비돼야 하는 선수 수. */
export const cardFaces = (c: StoryCard) =>
  c.figures.length + (c.squad?.filter((s) => s.face).length ?? 0);

function Line({ y, style, children }: { y: number; style: TextStyle; children: string }) {
  return (
    <Text
      allowFontScaling={false}
      numberOfLines={1}
      adjustsFontSizeToFit
      style={{
        position: 'absolute',
        left: 22,
        right: 22,
        top: y,
        color: '#fff',
        fontWeight: '700',
        includeFontPadding: false,
        ...style,
      }}
    >
      {children}
    </Text>
  );
}

export function StoryCardView({
  ref,
  card: c,
  season,
  shape,
  names,
  onready,
}: {
  ref: Ref<View>;
  card: StoryCard;
  season: number;
  shape: StoryShape;
  names: boolean;
  onready: () => void;
}) {
  const story = shape === 'story';
  const H = cardHeight(shape);
  const T = story ? 92 : 26;
  const B = story ? H - 134 : H - 20;
  const recap = L.recapName({ season: teamSeasonLabel(season) });
  const feet = B - 48;
  const led = c.squad ? (story ? 62 : 50) : 96;
  /** 관중석과 잔디가 만나는 높이. */
  const edge = c.squad ? T + 146 : feet - (story ? 84 : 62);
  const field = T + 97 + led;
  const foot = story ? B + 30 : B + 2;
  const top = field + 42;
  const under = T + 240 + (c.tenths !== undefined ? 16 : 0) + (c.seats !== undefined ? 60 : 0);
  return (
    <View
      ref={ref}
      collapsable={false}
      style={{ width: CARD_W, height: H, overflow: 'hidden', backgroundColor: '#05070b' }}
    >
      <View style={{ position: 'absolute', left: 0, top: edge }}>
        <Stadium width={CARD_W} ads={!c.squad} />
      </View>
      <LinearGradient
        colors={['#05070be6', '#05070b99', '#05070b1a']}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: edge - (c.squad ? 0 : 25),
        }}
      />
      <Line y={T - 9} style={{ fontSize: 19, fontWeight: '900' }}>
        OFFSIDE
      </Line>
      <Line y={T - 5} style={{ fontSize: 13.5, color: '#c3d0de', textAlign: 'right' }}>
        {recap}
      </Line>
      <Line y={T + 27} style={{ fontSize: 15.5, color: '#c3d0de' }}>
        {c.small}
      </Line>
      <Line y={T + 48} style={{ fontSize: 27, fontWeight: '800' }}>
        {cardTitle(c, names)}
      </Line>
      {c.squad ? (
        <>
          <View style={{ position: 'absolute', left: 0, right: 0, top: field, bottom: 0 }}>
            {Array.from({ length: 9 }, (_, i) => (
              <View key={i} style={{ flex: 1, backgroundColor: i % 2 ? '#16512f' : '#1a5b36' }} />
            ))}
          </View>
          <View
            style={{
              position: 'absolute',
              left: 14,
              right: 14,
              top: field + 10,
              height: H,
              borderWidth: 1.6,
              borderColor: '#ffffff80',
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: 14,
              right: 14,
              top: field + (foot - field) * 0.55,
              height: 1.6,
              backgroundColor: '#ffffff80',
            }}
          />
          {c.squad.map((s, i) => (
            <Spot
              key={i}
              s={s}
              left={CARD_W * (0.07 + s.x * 0.0086)}
              top={top + ((foot - 34 - top) * (s.y - 16)) / 75 + 7}
              face={story ? 42 : 36}
              label={names || s.who === 'youth' ? s.name : s.slot}
              onready={onready}
            />
          ))}
          <Line y={foot - 14} style={{ fontSize: 14.5, right: 260 }}>
            {c.line}
          </Line>
          <Line y={foot - 13} style={{ fontSize: 13.5, color: '#dbe6df', textAlign: 'right' }}>
            {STORY_SITE}
          </Line>
        </>
      ) : (
        <>
          <Line y={T + 206} style={{ fontSize: 16.5 }}>
            {c.line}
          </Line>
          <View style={{ position: 'absolute', left: 22, right: 22, top: T + 236, gap: 8 }}>
            {c.tenths !== undefined ? <Tenths on={c.tenths} height={9} /> : null}
            {c.seats !== undefined ? <Seats on={c.seats} height={8} /> : null}
          </View>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: H - feet }}>
            <Trio
              players={c.figures}
              height={Math.min(feet - under + 6, c.figures.length > 1 ? 205 : 250)}
              gap={112}
              onready={onready}
            />
          </View>
          <Line y={B - 31} style={{ fontSize: 18, color: '#ffd98a', textAlign: 'center' }}>
            {c.ask}
          </Line>
          <Line y={B - 6} style={{ fontSize: 13.5, textAlign: 'center' }}>
            {STORY_SITE}
          </Line>
        </>
      )}
      <View style={{ position: 'absolute', left: 0, top: T + 87 }}>
        <Led text={c.led} width={CARD_W} max={led} fixed cell={c.squad ? 2 : 3} />
      </View>
    </View>
  );
}
