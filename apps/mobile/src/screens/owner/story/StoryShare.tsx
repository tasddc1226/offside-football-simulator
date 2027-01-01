// 공유 카드 고르기(웹 ui/story/StoryShare.svelte). 보이는 카드를 그대로 캡처해 기기 공유 창으로 넘긴다. 이미지 저장은 공유 창에 있다.
import { useCallback, useRef, useState } from 'react';
import { ScrollView, Switch, View, type LayoutChangeEvent } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import { cardHasNames, storyShareText, type StoryCard } from '@offside/app-core/seasonStory';
import type { StoryCardKey } from '@offside/app-core/storyActions';
import { shareStep } from '@offside/app-core/shareActions';
import { seasonStoryText as L } from '@offside/app-core/i18n/ko/seasonStory';
import { captureSize } from '../../../components/ShareFrame';
import { Press, Txt } from '../../../ui';
import { INK } from './parts';
import { CARD_W, cardFaces, cardHeight, StoryCardView, type StoryShape } from './StoryCardView';

export function StoryBtn({
  children,
  onPress,
  tone = 'chip',
  selected,
  disabled,
  grow,
  testID,
}: {
  children: string;
  onPress: () => void;
  tone?: 'chip' | 'light' | 'led';
  selected?: boolean;
  disabled?: boolean;
  grow?: boolean;
  testID?: string;
}) {
  const on = selected || tone === 'light';
  return (
    <Press
      {...(testID ? { testID } : {})}
      {...(disabled ? { disabled } : {})}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      style={{
        minHeight: 44,
        minWidth: 44,
        paddingHorizontal: 12,
        borderRadius: 4,
        alignItems: 'center',
        justifyContent: 'center',
        flexGrow: grow ? 1 : 0,
        opacity: disabled ? 0.4 : 1,
        backgroundColor: tone === 'led' ? INK.led : on ? INK.fg : INK.chip,
      }}
    >
      <Txt
        bold
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
        style={{ color: tone === 'led' ? INK.onLed : on ? '#0a0e14' : INK.fg }}
      >
        {children}
      </Txt>
    </Press>
  );
}

export function StoryShare({
  cards,
  season,
  first,
  track,
}: {
  cards: StoryCard[];
  season: number;
  first?: StoryCardKey;
  track: (action: string) => void;
}) {
  const [key, setKey] = useState(first ?? cards[0]!.key);
  const [shape, setShape] = useState<StoryShape>('story');
  const [names, setNames] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const card = cards.find((c) => c.key === key) ?? cards[0]!;
  // 선수 그림이 다 나온 뒤에만 캡처한다.
  const [loaded, setLoaded] = useState({ key, n: 0 });
  const onready = useCallback(
    () => setLoaded((v) => (v.key === key ? { key, n: v.n + 1 } : { key, n: 1 })),
    [key],
  );
  const ready = cardFaces(card) === 0 || (loaded.key === key && loaded.n >= cardFaces(card));
  const shot = useRef<View>(null);
  const H = cardHeight(shape);
  const scale = Math.min(box.w / CARD_W, box.h / H) || 0;

  function pick(next: StoryCardKey) {
    if (next === key) return;
    setKey(next);
    setMessage('');
    track(`card_${next}`);
  }
  async function share() {
    if (busy || !ready) return;
    setBusy(true);
    setMessage('');
    shareStep('recap', 'click');
    let uri: string;
    try {
      uri = await captureRef(shot, {
        format: 'jpg',
        quality: 0.93,
        result: 'tmpfile',
        ...captureSize(1080, Math.round((H * 1080) / CARD_W)),
      });
      shareStep('recap', 'made');
      if (shape === 'story') shareStep('recap', 'story');
    } catch {
      shareStep('recap', 'make_fail');
      setMessage(L.makeFail);
      return setBusy(false);
    }
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error('sharing');
      shareStep('recap', 'sheet');
      await Sharing.shareAsync(uri, {
        mimeType: 'image/jpeg',
        UTI: 'public.jpeg',
        dialogTitle: L.cardsTitle,
      });
      shareStep('recap', 'returned');
      // 앱 공유 창은 취소했는지 알려 주지 않는다. 돌아온 것까지 센다.
      track(`shared_${card.key}`);
    } catch {
      shareStep('recap', 'fail');
      setMessage(L.makeFail);
    } finally {
      releaseCapture(uri);
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await Clipboard.setStringAsync(storyShareText(card, season, names));
      shareStep('recap', 'copy');
      setMessage(L.copied);
    } catch {
      setMessage(L.copyFail);
    }
  }

  return (
    <View style={{ flex: 1, gap: 10 }} testID="story-share-studio">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0, marginHorizontal: -22 }}
        contentContainerStyle={{ gap: 6, paddingHorizontal: 22 }}
      >
        {cards.map((c) => (
          <StoryBtn
            key={c.key}
            testID={`story-card-${c.key}`}
            selected={c.key === card.key}
            onPress={() => pick(c.key)}
          >
            {c.tab}
          </StoryBtn>
        ))}
      </ScrollView>
      <Press
        accessibilityRole="button"
        accessibilityLabel={L.preview({ card: card.tab })}
        onPress={() => pick(cards[(cards.indexOf(card) + 1) % cards.length]!.key)}
        onLayout={(e: LayoutChangeEvent) =>
          setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
        }
        style={{ flex: 1, minHeight: 140, alignItems: 'center', justifyContent: 'center' }}
      >
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          pointerEvents="none"
          style={{ width: CARD_W * scale, height: H * scale }}
        >
          <View
            style={{
              width: CARD_W,
              height: H,
              transformOrigin: 'top left',
              transform: [{ scale }],
            }}
          >
            <StoryCardView
              key={key}
              ref={shot}
              card={card}
              season={season}
              shape={shape}
              names={names}
              onready={onready}
            />
          </View>
        </View>
      </Press>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
        {(['story', 'feed'] as const).map((s) => (
          <StoryBtn
            key={s}
            testID={`story-shape-${s}`}
            selected={shape === s}
            onPress={() => {
              setShape(s);
              track(`shape_${s}`);
            }}
          >
            {L[s]}
          </StoryBtn>
        ))}
        <View style={{ flex: 1 }} />
        {cardHasNames(card) ? (
          <>
            <Txt bold maxFontSizeMultiplier={1.2} style={{ color: INK.fg }}>
              {L.names}
            </Txt>
            <Switch
              accessibilityLabel={L.names}
              value={names}
              trackColor={{ true: INK.led, false: '#ffffff40' }}
              onValueChange={(v) => {
                setNames(v);
                if (v) track('name_on');
              }}
            />
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <StoryBtn
          grow
          tone="led"
          testID="story-share"
          disabled={busy || !ready}
          onPress={() => void share()}
        >
          {L.shareNow}
        </StoryBtn>
        <StoryBtn testID="story-copy" onPress={() => void copy()}>
          {L.copy}
        </StoryBtn>
      </View>
      <Txt center accessibilityLiveRegion="polite" style={{ color: INK.fg, minHeight: 20 }}>
        {message}
      </Txt>
    </View>
  );
}
