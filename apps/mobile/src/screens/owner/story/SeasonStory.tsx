// T-11-1005 이야기로 보는 시즌 결산(웹 ui/story/SeasonStory.svelte). 장 · 값 · 문구는 app-core seasonStory.ts가 정한다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, PanResponder, Pressable, ScrollView, StatusBar, View } from 'react-native';
import { useFonts } from 'expo-font';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSnapshot } from 'valtio';
import { holdAchCheck } from '@offside/app-core/achDirty';
import {
  saveStoryMuted,
  saveStoryReaction,
  STORY_PAGE_MS,
  storyCards,
  storyMuted,
  storyPages,
  storyReaction,
  storyTracker,
  type StoryPage,
  type StoryRecap,
} from '@offside/app-core/seasonStory';
import {
  STORY_REACTIONS,
  type StoryCardKey,
  type StoryReaction,
} from '@offside/app-core/storyActions';
import { seasonStoryText as L } from '@offside/app-core/i18n/ko/seasonStory';
import { teamSeasonLabel } from '@offside/app-core/seasonName';
import { num } from '@offside/app-core/teamText';
import { trackFunnel } from '../../../analytics';
import { DISMISS_MS } from '../../../components/TeamDialog';
import { goNew } from '../../../game/nav';
import { playStoryMusic } from '../../../platform/storyMusic';
import { prefs } from '../../../store';
import { Press, Txt } from '../../../ui';
import { Led, LED_FONT } from './Led';
import { INK, Seats, Spot, Tenths, Trio } from './parts';
import { Stage } from './Stage';
import { StoryBtn, StoryShare } from './StoryShare';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const LED_FILE: number = require('../../../../assets/story/story-led.ttf');
const PAD = 22;
const CLOSE = 'M6 6l12 12M18 6 6 18';

function IconBtn({
  label,
  onPress,
  children,
  testID,
}: {
  label: string;
  onPress: () => void;
  children: React.ReactNode;
  testID: string;
}) {
  return (
    <Press
      testID={testID}
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: 44,
        height: 44,
        borderRadius: 4,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: INK.chip,
      }}
    >
      <Svg
        width={22}
        height={22}
        viewBox="0 0 24 24"
        fill="none"
        stroke={INK.fg}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </Svg>
    </Press>
  );
}

/** 이름 · 값이 놓인 줄. share가 있으면 막대도 그린다. */
function Rows({ page, tight }: { page: StoryPage; tight: boolean }) {
  const rows = page.key === 'rank' && tight ? page.rows!.slice(0, 2) : page.rows!;
  const spread = page.key === 'position' || page.key === 'kind' || page.key === 'rank';
  return (
    <View
      pointerEvents="none"
      style={spread ? { flex: 1, justifyContent: 'space-evenly' } : undefined}
    >
      {rows.map((r) => (
        <View
          key={r.label}
          accessible
          style={{
            borderTopWidth: 1,
            borderColor: INK.rule,
            paddingVertical: tight ? 6 : 11,
            gap: 5,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Txt bold maxFontSizeMultiplier={1.2} style={{ color: r.on ? INK.led : INK.fg }}>
                {r.label}
              </Txt>
              {r.sub ? (
                <Txt
                  v="sm"
                  maxFontSizeMultiplier={1.2}
                  style={{ color: r.on ? '#e6d3a6' : INK.dim }}
                >
                  {r.sub}
                </Txt>
              ) : null}
            </View>
            <Txt bold maxFontSizeMultiplier={1.2} style={{ color: r.on ? INK.led : INK.fg }}>
              {r.value}
            </Txt>
          </View>
          {r.share !== undefined ? (
            <View style={{ height: tight ? 14 : 22, backgroundColor: '#232b35' }}>
              <View
                style={{
                  height: '100%',
                  width: `${r.share}%`,
                  backgroundColor: r.on ? INK.led : '#a9b8c9',
                }}
              />
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** 승 · 무 · 패는 큰 숫자, 마지막 줄은 승률. */
function TeamRecord({ rows }: { rows: NonNullable<StoryPage['rows']> }) {
  const rate = rows.at(-1)!;
  const digits = (fontSize: number) =>
    ({ fontFamily: LED_FONT, fontSize, lineHeight: fontSize * 1.2, color: INK.fg }) as const;
  return (
    <View pointerEvents="none" style={{ marginTop: 'auto' }}>
      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: INK.rule }}>
        {rows.slice(0, -1).map((r, i) => (
          <View
            key={r.label}
            accessible
            style={{
              flex: 1,
              paddingVertical: 14,
              paddingLeft: i ? 14 : 0,
              borderLeftWidth: i ? 1 : 0,
              borderColor: INK.rule,
            }}
          >
            <Txt allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={digits(54)}>
              {r.value}
            </Txt>
            <Txt bold style={{ color: INK.dim }}>
              {r.label}
            </Txt>
          </View>
        ))}
      </View>
      <View
        accessible
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTopWidth: 1,
          borderColor: INK.rule,
          paddingVertical: 10,
        }}
      >
        <Txt bold style={{ color: INK.dim }}>
          {rate.label}
        </Txt>
        <Txt allowFontScaling={false} style={digits(28)}>
          {rate.value}
        </Txt>
      </View>
    </View>
  );
}

function Squad({ page }: { page: StoryPage }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          columnGap: 10,
        }}
      >
        {page.legend!.map((l) => (
          <View key={l.who} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 2,
                backgroundColor:
                  l.who === 'raised' ? INK.led : l.who === 'signed' ? '#fff' : 'transparent',
                borderWidth: l.who === 'youth' ? 1 : 0,
                borderColor: '#b9c6d4',
              }}
            />
            <Txt v="sm" bold maxFontSizeMultiplier={1.1} style={{ color: INK.soft }}>
              {l.text}
            </Txt>
          </View>
        ))}
      </View>
      <View
        style={{ flex: 1, borderWidth: 2, borderColor: '#ffffff8c', overflow: 'hidden' }}
        onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      >
        {Array.from({ length: 10 }, (_, i) => (
          <View key={i} style={{ flex: 1, backgroundColor: i % 2 ? '#1f6b40' : '#1a5f38' }} />
        ))}
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '50%',
            height: 2,
            backgroundColor: '#ffffff73',
          }}
        />
        {box.w
          ? page.squad!.map((s, i) => (
              <Spot
                key={i}
                s={s}
                left={box.w * (0.07 + s.x * 0.0086)}
                top={56 + ((box.h - 96) * (s.y - 16)) / 75}
                face={Math.min(46, box.h * 0.11)}
                label={s.name}
              />
            ))
          : null}
      </View>
    </>
  );
}

export function SeasonStory({ recap, close }: { recap: StoryRecap; close: () => void }) {
  const insets = useSafeAreaInsets();
  const { motionOK } = useSnapshot(prefs);
  // 글꼴을 못 받아도 기본 글꼴로 보여 준다.
  const [font, fontError] = useFonts({ [LED_FONT]: LED_FILE });
  const { season } = recap;
  const pages = useMemo(() => storyPages(recap), [recap]);
  const cards = useMemo(() => storyCards(recap), [recap]);
  const [track] = useState(() => storyTracker(season, trackFunnel));
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [bodyH, setBodyH] = useState(0);
  const [at, setAt] = useState(0);
  const [answer, setAnswer] = useState<number | 'skip' | null>(null);
  const [sheet, setSheet] = useState<StoryCardKey | null>(null);
  const [muted, setMuted] = useState(storyMuted);
  const [reaction, setReaction] = useState<StoryReaction | null>(() => storyReaction(season));
  const page = pages[at]!;
  const last = at === pages.length - 1;
  const asking = !!page.quiz && answer === null;
  const { w, h } = size;
  const tight = h < 660;

  useEffect(() => {
    track('open');
    // 이 창 위에 업적 시트가 겹치지 않게 닫힌 뒤 확인한다(TeamDialog와 같다).
    const release = holdAchCheck();
    return () => void setTimeout(release, DISMISS_MS);
  }, [track]);
  useEffect(() => (muted ? undefined : playStoryMusic()), [muted]);
  useEffect(() => {
    const id = setTimeout(() => {
      track(`page_${page.key}`);
      if (last) track('end');
    }, STORY_PAGE_MS);
    return () => clearTimeout(id);
  }, [page.key, last, track]);

  function reveal(v: number | 'skip') {
    setAnswer(v);
    track(v === 'skip' ? 'quiz_skip' : v === page.quiz!.right ? 'quiz_right' : 'quiz_wrong');
  }
  function move(step: 1 | -1) {
    if (step > 0 && asking) return reveal('skip');
    setAt(Math.max(0, Math.min(pages.length - 1, at + step)));
  }
  const latest = useRef(move);
  useEffect(() => {
    latest.current = move;
  });
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 24 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > 45) latest.current(g.dx < 0 ? 1 : -1);
      },
    }),
  );

  const big = Math.round(
    h * (page.squad || page.key === 'kind' ? 0.12 : page.key === 'next' ? 0.13 : 0.19),
  );
  const led = page.quiz && answer !== null ? L.goals({ n: num(page.quiz.right) }) : page.led;
  const figures = page.key === 'cards' || page.key === 'next' ? [] : (page.figures ?? []);
  const cam = page.key === 'open' ? 'wide' : figures.length ? 'pitch' : 'stand';

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={motionOK ? 'fade' : 'none'}
      onRequestClose={() => (sheet ? setSheet(null) : close())}
    >
      <StatusBar barStyle="light-content" />
      <View
        accessibilityViewIsModal
        testID="season-story"
        style={{ flex: 1, backgroundColor: '#030407', alignItems: 'center' }}
      >
        <View
          style={{ flex: 1, width: '100%', maxWidth: 480, overflow: 'hidden' }}
          onLayout={(e) =>
            setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
          }
        >
          {w && (font || fontError) ? (
            <>
              <Stage width={w} height={h} cam={cam} motionOK={motionOK} />
              <View style={{ paddingTop: insets.top + 10, paddingHorizontal: PAD }}>
                <View
                  style={{ flexDirection: 'row', gap: 4 }}
                  importantForAccessibility="no-hide-descendants"
                  accessibilityElementsHidden
                >
                  {pages.map((p, i) => (
                    <View
                      key={p.key}
                      style={{
                        flex: 1,
                        height: 3,
                        borderRadius: 2,
                        backgroundColor: i <= at ? '#fff' : '#ffffff33',
                      }}
                    />
                  ))}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 56 }}>
                  <Txt bold style={{ flex: 1, color: INK.fg }}>
                    {teamSeasonLabel(season)}
                  </Txt>
                  <IconBtn
                    testID="story-music"
                    label={muted ? L.musicOn : L.musicOff}
                    onPress={() => {
                      setMuted(!muted);
                      saveStoryMuted(!muted);
                      track(muted ? 'music_on' : 'music_off');
                    }}
                  >
                    <Path d="M9 18V6l10-2v12" />
                    <Circle cx={6.5} cy={18} r={2.5} />
                    <Circle cx={16.5} cy={16} r={2.5} />
                    {muted ? <Path d="M3 3l18 18" /> : null}
                  </IconBtn>
                  <IconBtn testID="story-close" label={L.close} onPress={close}>
                    <Path d={CLOSE} />
                  </IconBtn>
                </View>
              </View>

              <View
                style={{ flex: 1 }}
                onLayout={(e) => setBodyH(e.nativeEvent.layout.height)}
                {...(page.key === 'cards' ? {} : pan.panHandlers)}
              >
                <ScrollView
                  key={page.key}
                  scrollEnabled={!page.squad}
                  bounces={false}
                  showsVerticalScrollIndicator={false}
                  pointerEvents="box-none"
                  style={{ flex: 1 }}
                  contentContainerStyle={{ minHeight: bodyH }}
                >
                  <View
                    testID={`story-page-${page.key}`}
                    pointerEvents="box-none"
                    style={{
                      ...(page.squad || page.key === 'cards'
                        ? { height: bodyH }
                        : { minHeight: bodyH }),
                      paddingHorizontal: PAD,
                      paddingVertical: 6,
                      gap: tight ? 8 : 12,
                    }}
                  >
                    {/* 빈 곳을 누르면 넘어간다. 왼쪽 30%는 이전 장이다. */}
                    {page.key === 'cards' || page.key === 'next' ? null : (
                      <Pressable
                        accessible={false}
                        importantForAccessibility="no"
                        style={{ position: 'absolute', inset: 0 }}
                        onPress={(e) => move(e.nativeEvent.locationX < w * 0.3 ? -1 : 1)}
                      />
                    )}
                    <View pointerEvents="none" style={{ gap: tight ? 6 : 10 }}>
                      <Txt v="sm" bold maxFontSizeMultiplier={1.2} style={{ color: INK.dim }}>
                        {page.small}
                      </Txt>
                      {page.title ? (
                        <Txt
                          accessibilityRole="header"
                          maxFontSizeMultiplier={1.15}
                          style={{
                            color: '#fff',
                            fontWeight: '800',
                            fontSize: Math.min(w * 0.07, h * 0.04),
                            lineHeight: Math.min(w * 0.07, h * 0.04) * 1.3,
                          }}
                        >
                          {page.title}
                        </Txt>
                      ) : null}
                      {led ? (
                        <View style={{ marginHorizontal: -PAD }}>
                          <Led key={led} text={led} width={w} max={big} run={motionOK} />
                        </View>
                      ) : null}
                      {page.body ? (
                        <Txt bold maxFontSizeMultiplier={1.2} style={{ color: INK.soft }}>
                          {page.body}
                        </Txt>
                      ) : null}
                      {page.quiz && answer !== null ? (
                        <Txt
                          bold
                          accessibilityLiveRegion="polite"
                          testID="story-quiz-result"
                          style={{ color: '#fff' }}
                        >
                          {(answer === page.quiz.right ? L.quizRight : L.quizWrong)({
                            goals: num(page.quiz.right),
                          })}
                        </Txt>
                      ) : null}
                      {page.tenths !== undefined ? <Tenths on={page.tenths} height={12} /> : null}
                      {page.seats !== undefined ? (
                        <Seats on={page.seats} height={tight ? 9 : 13} />
                      ) : null}
                    </View>

                    {page.quiz && answer === null
                      ? page.quiz.options.map((o) => (
                          <Press
                            key={o}
                            testID={`story-quiz-${o}`}
                            onPress={() => reveal(o)}
                            style={{
                              minHeight: tight ? 48 : 58,
                              justifyContent: 'center',
                              paddingHorizontal: 18,
                              borderRadius: 4,
                              borderWidth: 1,
                              borderColor: '#4a5664',
                              backgroundColor: '#090c11e8',
                            }}
                          >
                            <Txt
                              style={{
                                color: '#fff',
                                fontSize: 22,
                                lineHeight: 28,
                                fontWeight: '800',
                              }}
                            >
                              {L.goals({ n: num(o) })}
                            </Txt>
                          </Press>
                        ))
                      : null}
                    {page.squad ? (
                      <View pointerEvents="none" style={{ flex: 1, gap: tight ? 8 : 12 }}>
                        <Squad page={page} />
                      </View>
                    ) : null}
                    {page.rows?.length ? (
                      page.key === 'team' ? (
                        <TeamRecord rows={page.rows} />
                      ) : (
                        <Rows page={page} tight={tight} />
                      )
                    ) : null}

                    {page.key === 'cards' ? (
                      <StoryShare cards={cards} season={season} track={track} />
                    ) : null}
                    {page.key === 'next' ? (
                      <>
                        <StoryBtn
                          tone="light"
                          testID="story-create"
                          onPress={() => {
                            track('create');
                            close();
                            // 이 창이 다 닫힌 뒤에 옮긴다(iOS는 닫히는 중에 다음 시트를 못 띄운다).
                            setTimeout(goNew, DISMISS_MS);
                          }}
                        >
                          {L.create}
                        </StoryBtn>
                        <View
                          style={{
                            marginTop: 'auto',
                            borderTopWidth: 1,
                            borderColor: INK.rule,
                            paddingTop: 14,
                            gap: 10,
                          }}
                        >
                          <Txt bold style={{ color: INK.fg }}>
                            {L.askTitle}
                          </Txt>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                            {STORY_REACTIONS.map((v) => (
                              <StoryBtn
                                key={v}
                                grow
                                testID={`story-react-${v}`}
                                selected={reaction === v}
                                onPress={() => {
                                  setReaction(v);
                                  saveStoryReaction(season, v);
                                  track(`react_${v}`);
                                }}
                              >
                                {L[v]}
                              </StoryBtn>
                            ))}
                          </View>
                          <Txt
                            v="sm"
                            accessibilityLiveRegion="polite"
                            style={{ color: INK.soft, minHeight: 20 }}
                          >
                            {reaction ? L.askThanks : ''}
                          </Txt>
                        </View>
                      </>
                    ) : null}
                    {figures.length ? <FigureSpace figures={figures} width={w} /> : null}
                  </View>
                </ScrollView>
              </View>

              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: PAD,
                  paddingTop: 8,
                  paddingBottom: insets.bottom + 12,
                }}
              >
                <StoryBtn testID="story-back" disabled={at === 0} onPress={() => move(-1)}>
                  {L.back}
                </StoryBtn>
                <Txt v="sm" bold center numberOfLines={1} style={{ flex: 1, color: INK.soft }}>
                  {L.page({ n: at + 1, total: pages.length })}
                </Txt>
                {page.card ? (
                  <StoryBtn
                    testID="story-card"
                    onPress={() => {
                      track(`from_${page.card!}`);
                      setSheet(page.card!);
                    }}
                  >
                    {L.share}
                  </StoryBtn>
                ) : null}
                <StoryBtn
                  tone="light"
                  testID={last ? 'story-replay' : 'story-next'}
                  onPress={() => {
                    if (!last) return move(1);
                    track('replay');
                    setAnswer(null);
                    setAt(0);
                  }}
                >
                  {last ? L.replay : asking ? L.reveal : L.next}
                </StoryBtn>
              </View>

              {sheet ? (
                <View
                  testID="story-sheet"
                  accessibilityViewIsModal
                  style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundColor: '#10151c',
                    paddingTop: insets.top + 8,
                    paddingBottom: insets.bottom + 8,
                    paddingHorizontal: PAD,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52 }}>
                    <Txt bold accessibilityRole="header" style={{ flex: 1, color: INK.fg }}>
                      {L.cardsTitle}
                    </Txt>
                    <IconBtn
                      testID="story-sheet-close"
                      label={L.close}
                      onPress={() => setSheet(null)}
                    >
                      <Path d={CLOSE} />
                    </IconBtn>
                  </View>
                  <StoryShare cards={cards} season={season} first={sheet} track={track} />
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

/** 남은 높이만큼 선수를 세운다. */
function FigureSpace({
  figures,
  width,
}: {
  figures: NonNullable<StoryPage['figures']>;
  width: number;
}) {
  const [room, setRoom] = useState(0);
  const solo = figures.length === 1;
  const height = Math.min(room, width * (solo ? 1 : 0.72));
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      onLayout={(e) => setRoom(e.nativeEvent.layout.height)}
      style={{ flex: 1, minHeight: 90, marginHorizontal: -PAD, justifyContent: 'flex-end' }}
    >
      {room ? (
        <Trio players={figures} height={height} gap={Math.min(width * 0.31, height * 0.46)} />
      ) : null}
    </View>
  );
}
