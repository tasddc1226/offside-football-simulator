import { ShareFrame, FormatButtons, captureSize } from '../../components/ShareFrame';
import { shareStep } from '@offside/app-core/shareActions';
// T-11-865d 오늘의 커리어 결과 공유 이미지(웹 daily/DailyShare.svelte). 은퇴 카드와 같은 도안(ShareCardView)을 화면 밖에 0.5배로
// 그려 react-native-view-shot으로 1080×1350 PNG를 찍고 공유 시트(expo-sharing)로 보낸다. 이미지에는 웹 주소를 넣지 않고(noUrl),
// 거친 구단은 싣지 않는다.
import { RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import type { DailyChallenge, DailyMeResponse, DailySummary } from '@offside/contracts';
import { dailyShareCard } from '@offside/app-core/dailyView';
import { CARD_H, CARD_W, type ShareCardData } from '@offside/app-core/shareCard';
import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
import { toast } from '../../game/host';
import { Btn, Txt } from '../../ui';
import { ShareCardView } from '../retired/ShareCardView';

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export function DailyShare({
  challenge,
  result,
  me,
}: {
  challenge: DailyChallenge;
  result: { score: number; summary: DailySummary };
  me: DailyMeResponse | null;
}) {
  const [shot, setShot] = useState<string | null>(null);
  const [story, setStory] = useState(false);
  const kind = 'daily' as const;
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState<ShareCardData | null>(null);
  const cardRef = useRef<View>(null);
  const laidOut = useRef<(() => void) | null>(null);
  // 만든 임시 PNG는 다시 만들거나 화면을 떠날 때 지운다(RecapShare · TeamShare와 같다).
  const mounted = useRef(true);
  const uriRef = useRef<string | null>(null);
  useEffect(
    () => () => {
      mounted.current = false;
      if (uriRef.current) releaseCapture(uriRef.current);
    },
    [],
  );

  async function make() {
    if (busy) return;
    setBusy(true);
    try {
      const ready = new Promise<void>((r) => (laidOut.current = r));
      setCard(dailyShareCard(challenge, result, me));
      await Promise.race([ready, new Promise<void>((r) => setTimeout(r, 3000))]);
      await frame();
      await frame();
      const uri = await captureRef(cardRef, {
        format: 'png',
        result: 'tmpfile',
        ...captureSize(CARD_W, story ? 1920 : CARD_H),
      });
      if (!mounted.current) {
        releaseCapture(uri);
        return;
      }
      if (uriRef.current) releaseCapture(uriRef.current);
      uriRef.current = uri;
      shareStep(kind, 'made');
      if (story) shareStep(kind, 'story');
      setShot(uri);
    } catch {
      shareStep(kind, 'make_fail');
      if (mounted.current) toast(L.shareFailed);
    } finally {
      laidOut.current = null;
      if (mounted.current) {
        setCard(null);
        setBusy(false);
      }
    }
  }

  async function send() {
    if (!shot) return;
    try {
      shareStep(kind, 'click');
      if (!(await Sharing.isAvailableAsync())) {
        shareStep(kind, 'fail');
        return toast(L.shareFailed);
      }
      shareStep(kind, 'sheet');
      await Sharing.shareAsync(shot, { mimeType: 'image/png', UTI: 'public.png' });
      shareStep(kind, 'returned');
    } catch {
      shareStep(kind, 'fail');
      toast(L.shareFailed);
    }
  }

  return (
    <View style={{ gap: 8 }} testID="daily-share">
      <Txt bold>{L.shareTitle}</Txt>
      <FormatButtons
        story={story}
        busy={busy}
        change={(v) => {
          setStory(v);
          setShot(null);
        }}
      />
      {shot ? (
        <>
          <Image
            source={{ uri: shot }}
            testID="daily-share-preview"
            accessibilityLabel={L.shareAlt}
            style={{
              width: '100%',
              aspectRatio: story ? 9 / 16 : CARD_W / CARD_H,
              borderRadius: RADIUS.md,
            }}
          />
          <Btn kind="primary" block testID="daily-share-send" onPress={() => void send()}>
            {L.shareSend}
          </Btn>
        </>
      ) : (
        <>
          <Txt v="sm" tone="muted">
            {L.shareNote}
          </Txt>
          <Btn block testID="daily-share-make" disabled={busy} onPress={() => void make()}>
            {busy ? L.shareMaking : L.shareMake}
          </Btn>
        </>
      )}
      {card ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ position: 'absolute', left: -10000, top: 0 }}
        >
          <View
            ref={cardRef}
            collapsable={false}
            onLayout={() => laidOut.current?.()}
            style={{ width: 540 }}
          >
            <ShareFrame kind={kind} story={story}>
              <View style={{ width: 540, height: 675, overflow: 'hidden' }}>
                <View
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    width: CARD_W,
                    height: CARD_H,
                    transformOrigin: 'top left',
                    transform: [{ scale: 0.5 }],
                  }}
                >
                  <ShareCardView c={card} />
                </View>
              </View>
            </ShareFrame>
          </View>
        </View>
      ) : null}
    </View>
  );
}
