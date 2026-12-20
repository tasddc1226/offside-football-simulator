// 게임 화면(웹 Game.svelte, ui.ts renderGame() 포트): 선수 카드 + 시즌·선수·커리어·트로피 탭 + 아래 고정 진행 바와 탭바.
// 탭바(시즌·선수·홈·커리어·트로피 — 홈은 가운데)가 아래 안전 영역을 채우고, 진행 바는 그 바로 위에 붙는다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSnapshot } from 'valtio';
import { posLabel } from '@offside/game/data';
import { ovr } from '@offside/game/attributes';
import { leagueOf, roleOf, fmtMoney, focusOf, labelOf } from '@offside/game/engine';
import { tn } from '@offside/game/i18n/names';
import { mainTitle } from '@offside/game/titles';
import { avatarSpec, avatarWidth } from '@offside/game/avatar';
import { marketValue, MIN_RETIRE_AGE } from '@offside/game/season';
import type { GameState } from '@offside/game/types';
import type { Tab } from '@offside/app-core/state';
import { fmtValue } from '@offside/app-core/format';
import { seasonAction } from '@offside/app-core/seasonAction';
import {
  nextOvrShown,
  ovrDeltaText,
  OVR_DELTA_MS,
  type OvrShown,
} from '@offside/app-core/ovr-delta';
import { gameText as T } from '@offside/app-core/i18n/ko/game';
import { playerNudgeText as PN } from '@offside/app-core/i18n/ko/playerNudge';
import { CareerTab } from '../../components/CareerTab';
import { advance, buzz, navStack, nextPending } from '../../game/host';
import { goHome } from '../../game/nav';
import { Enter, Pop } from '../../sheets/anim';
import { useTween } from '../../sheets/useTween';
import { appState, prefs, sheetState } from '../../store';
import { useColors } from '../../theme/useColors';
import { DISPLAY, rem } from '../../theme/type';
import { ActionBar } from '../../ui/ActionBar';
import { Btn } from '../../ui/Btn';
import { PitchCard } from '../../ui/Card';
import { Portrait } from '../../components/PlayerStyle';
import { PixelAvatar } from '../../ui/PixelAvatar';
import { ClubBadge } from '../../ui/ClubBadge';
import { Press } from '../../ui/Press';
import { AvatarLook } from './AvatarLook';
import { RenameSheet } from '../rename/RenameSheet';
import { renameText as RN } from '@offside/app-core/i18n/ko/rename';
import { playerEditText as PE } from '@offside/app-core/i18n/ko/playerEdit';
import { firstSeasonEditOpen } from '@offside/game/player-edit';
import { dailyBand } from '@offside/app-core/dailyClock';
import { PlayerEditSheet } from './PlayerEditSheet';
import { avatarLookText as LK } from '@offside/app-core/i18n/ko/avatarLook';
import { lookSeen, markLookSeen } from '@offside/app-core/lookSeen';
import { AvatarHint } from './AvatarHint';
import { BarBelow, Screen } from '../../ui/Screen';
import { TabBar, type TabItem } from '../../ui/TabBar';
import { Topbar } from '../../ui/Topbar';
import { Txt } from '../../ui/Txt';
import { scrollTo } from '../../ui/scroll';
import { PlayerTab } from './PlayerTab';
import { PlayerNudge } from './PlayerNudge';
import { notePlayerVisit, playerNudge } from '@offside/app-core/player-nudge';
import { peekOpen } from '@offside/app-core/potential-peek';
import { peekAvailable, potPeek } from '../../platform/rewardedPeek';
import { prepareRetireAd } from '../../platform/interstitial';
import { SeasonTab } from './SeasonTab';
import { SaveHint } from './SaveHint';
import { TitleDex } from './TitleDex';
import { TrophyTab } from './TrophyTab';
import { CoachTarget } from '../../components/Coachmark';

/** 선수 카드 아래 알약(웹 .player .pill: 초록 바탕 위 반투명 흰 알약). fill이면 강조색으로 채운다. */
function HeroPill({
  children,
  fill,
  danger,
}: {
  children: string;
  fill?: 'accent';
  danger?: boolean;
}) {
  const c = useColors();
  const bg = danger ? c.bad : fill === 'accent' ? c.accent : 'rgba(255,255,255,0.12)';
  const border = danger ? c.bad : fill === 'accent' ? c.accent : 'rgba(255,255,255,0.2)';
  const fg = fill === 'accent' ? c.accentInk : c.onPitch;
  return (
    <View
      style={{
        borderRadius: RADIUS.pill,
        paddingVertical: 2,
        paddingHorizontal: 9,
        backgroundColor: bg,
        borderWidth: 1,
        borderColor: border,
      }}
    >
      <Txt style={{ fontSize: rem(FONT.caption), fontWeight: '600', color: fg }}>{children}</Txt>
    </View>
  );
}

/** T-11-756 웹 .ovr-delta — OVR 숫자 왼쪽에 +2 · −1이 튀어 올랐다가 1.6초 뒤 줄어들며 사라진다. opacity는 그대로 둔다.
 *  동작 줄이기면 움직임 없이 떠 있다가 부모가 치운다. */
function OvrDelta({ d }: { d: number }) {
  const c = useColors();
  const { motionOK } = useSnapshot(prefs);
  const v = useRef(new Animated.Value(motionOK ? 0 : 0.5)).current;
  useEffect(() => {
    if (!motionOK) return;
    const a = Animated.timing(v, {
      toValue: 1,
      duration: OVR_DELTA_MS,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [motionOK, v]);
  const at = [0, 0.14, 0.24, 0.8, 1];
  const text = ovrDeltaText(d);
  return (
    <Animated.View
      testID="ovr-delta"
      accessible
      accessibilityRole="text"
      accessibilityLiveRegion="polite"
      accessibilityLabel={`OVR ${text}`}
      style={{
        position: 'absolute',
        right: '100%',
        top: 2,
        marginRight: 6,
        borderRadius: RADIUS.pill,
        paddingVertical: 3,
        paddingHorizontal: 9,
        backgroundColor: d > 0 ? c.accent : c.bad,
        transform: [
          { translateY: v.interpolate({ inputRange: at, outputRange: [10, 0, 0, 0, -8] }) },
          { scale: v.interpolate({ inputRange: at, outputRange: [0.4, 1.18, 1, 1, 0] }) },
        ],
      }}
    >
      <Txt
        numberOfLines={1}
        style={{
          fontFamily: DISPLAY[700],
          fontSize: rem(FONT.body1),
          lineHeight: rem(FONT.body1) * 1.2,
          color: d > 0 ? c.accentInk : '#fff',
          fontVariant: ['tabular-nums'],
        }}
      >
        {text}
      </Txt>
    </Animated.View>
  );
}

/** 웹 .tab-panel — 탭이 바뀔 때마다 새로 마운트돼 아래에서 8px 올라오며 들어온다(160ms, 동작 줄이기면 바로). */
function TabPanel({
  children,
  onLayout,
}: {
  children: ReactNode;
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  return (
    <View onLayout={onLayout}>
      <Enter kind="translateY" from={8} ms={160} style={{ gap: 14 }}>
        {children}
      </Enter>
    </View>
  );
}

/** T-11-865 오늘의 커리어 판이면 맨 위 띠와 남은 시간(1분마다 다시 그린다, 웹 Game.svelte). */
function DailyBand({ day, seasons }: { day: string; seasons: number }) {
  const c = useColors();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return (
    <View
      testID="daily-band"
      accessibilityRole="text"
      style={{
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: RADIUS.md,
        backgroundColor: c.surface2,
      }}
    >
      <Txt v="sm" bold center>
        {dailyBand(day, now, seasons)}
      </Txt>
    </View>
  );
}

export default function Game() {
  const snap = useSnapshot(appState);
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tab = snap.tab;
  const [playerHint, setPlayerHint] = useState(false);
  // T-11-191 도트 선수를 누르면 꾸미기.
  const [lookOpen, setLookOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [lookSeenNow, setLookSeenNow] = useState(lookSeen);
  const openLook = () => {
    setLookOpen(true);
    if (!lookSeenNow) {
      markLookSeen();
      setLookSeenNow(true);
    }
  };
  const s = snap.G as GameState | null;
  // T-11-804 첫 시즌 결산 전에는 이름 옆 연필이 무료 고치기 창을 연다(변경권을 쓰지 않게).
  const freeEdit = !!s && firstSeasonEditOpen(s);
  // OVR 숫자 트윈(T-10-003 goal 3): 훈련·이벤트 결과로 능력치가 바뀔 때마다 즉시 점프하는 대신 짧게 카운트업/다운한다.
  // T-11-756 시트(이벤트 결과 · 경기 중계)가 헤더를 덮는 동안은 숫자를 붙잡아 두고, 닫히면 그동안의 변화를 한 번에 알린다.
  const sheetOpen = useSnapshot(sheetState).open;
  const ovrInt = s ? ovr(s) : 0;
  const cid = s?.cid ?? '';
  const [ovrShown, setOvrShown] = useState<OvrShown>(() => nextOvrShown(null, cid, ovrInt, false));
  useEffect(() => {
    setOvrShown((p) => nextOvrShown(p, cid, ovrInt, sheetOpen));
  }, [cid, ovrInt, sheetOpen]);
  const [ovrBadge, setOvrBadge] = useState<number | null>(null);
  useEffect(() => {
    if (!ovrShown.seq) return setOvrBadge(null);
    setOvrBadge(ovrShown.seq);
    const id = setTimeout(() => setOvrBadge(null), OVR_DELTA_MS);
    return () => clearTimeout(id);
  }, [ovrShown.seq]);
  const [ovrNow] = useTween([ovrShown.n], 420);

  // 대표 칭호를 누르면 트로피 탭의 칭호 도감으로 간다(웹 scrollIntoView 자리 — 탭 패널·도감 위치를 재 둔다).
  const panelY = useRef(0);
  const titlesY = useRef(0);
  const wantTitles = useRef(false);
  const toTitles = () => scrollTo(Math.max(0, panelY.current + titlesY.current - insets.top - 8));
  useEffect(() => {
    if (tab !== 'trophy' || !wantTitles.current) return;
    wantTitles.current = false;
    // 새 탭 패널이 배치될 시간을 잠깐 준다.
    const id = setTimeout(toTitles, 80);
    return () => clearTimeout(id);
  }, [tab]);
  // T-11-455 은퇴할 수 있는 나이부터 은퇴 전면광고를 미리 불러 둔다(시즌마다 한 번 확인, 오래된 광고는 다시 부른다).
  const canRetire = !!s && !s.retired && s.age >= MIN_RETIRE_AGE;
  useEffect(() => {
    if (canRetire) prepareRetireAd();
  }, [canRetire, s?.age]);

  if (!s) return null;

  const L = leagueOf(s.leagueId);
  const role = roleOf(s);
  // T-10-100 연봉 옆에 몸값(이적료 기준)을 같이 둔다 — 연봉을 몸값으로 읽지 않게.
  const contract = [
    s.contract ? T.salary({ v: fmtMoney(s.contract.salary) }) : L.amateur ? T.amateur : '',
    L.amateur ? '' : T.value({ v: fmtValue(marketValue(s)) }),
  ]
    .filter(Boolean)
    // 항목 안(연봉 1억 5,000만)에서는 줄을 바꾸지 않고 · 사이에서만 바꾼다(웹 Game.svelte와 같이).
    .map((x) => x.replace(/ /g, '\u00a0'))
    .join(' · ');
  const title = mainTitle(s);
  // T-11-120 도트 선수(웹 Game.svelte와 같다). 크기는 avatarWidth(좁으면 2배, 아니면 3배).
  const avatar = avatarSpec(s);
  const avatarW = avatarWidth(width);
  const focusName = T.focus({
    names: focusOf(s)
      .map((k) => labelOf(s, k))
      .join('·'),
  });

  // T-11-036 엄지 영역 고정 진행 바(웹 Game.svelte와 같다): 시즌 탭에서는 구간 진행 버튼과 그 위 한 줄 준비 요약(훈련·자기
  // 투자·컨디션)을, 다른 탭에서도 이벤트·시즌 결산이 대기 중이면 그걸 여는 버튼을 띄운다. 요약을 누르면 '다음 구간 준비' 카드로 간다.
  const act = seasonAction(s);
  const showAction = tab === 'season' || act.kind === 'pending';
  function onAct() {
    buzz();
    if (act.kind === 'pending') nextPending();
    else void advance();
  }

  // T-10-117 탭을 바꾸면 이전 탭에서 내려 둔 스크롤을 물려받지 않게 맨 위로 올린다(즉시 이동).
  // T-11-025 지금 보고 있는 탭을 다시 누르면 맨 위로 부드럽게 올린다.
  function switchTab(k: Tab) {
    if (k === 'player')
      notePlayerVisit(playerNudge(s!, peekAvailable() && !peekOpen(s!, potPeek.peek)));
    if (appState.tab === k) return scrollTo(0, prefs.motionOK);
    appState.tab = k;
    scrollTo(0);
  }
  function openTitles() {
    if (appState.tab === 'trophy') return toTitles();
    wantTitles.current = true;
    appState.tab = 'trophy';
  }

  const tabItem = (key: Tab, label: string): TabItem => ({
    key,
    label,
    active: tab === key,
    hint: key === 'player' && playerHint ? PN.tabHint : undefined,
    onPress: () => switchTab(key),
  });
  // 게임 탭 4개 + 가운데 홈. 홈은 화면을 떠나는 버튼이다.
  const items: TabItem[] = [
    tabItem('season', T.tabSeason),
    tabItem('player', T.tabPlayer),
    // T-11-213 아래 탭 막대의 홈이라 하단 메뉴처럼 홈을 맨 아래 기록으로 둔다.
    {
      key: 'home',
      label: T.tabHome,
      active: false,
      onPress: () => (goHome(), navStack.root()),
    },
    tabItem('career', T.tabCareer),
    tabItem('trophy', T.tabTrophy),
  ];

  return (
    <BarBelow.Provider value>
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Screen
          footer={
            showAction ? (
              <ActionBar>
                <PlayerNudge
                  s={s}
                  tab={tab}
                  openPlayer={() => switchTab('player')}
                  onVisibility={setPlayerHint}
                />
                <CoachTarget id="go">
                  <Btn
                    block
                    kind={act.kind === 'pending' ? 'accent' : 'primary'}
                    testID={act.kind === 'pending' ? 'resume' : 'advance'}
                    onPress={onAct}
                    style={
                      act.kind === 'advance'
                        ? { flexDirection: 'column', gap: 1, paddingVertical: 8 }
                        : undefined
                    }
                  >
                    {act.kind === 'advance' ? (
                      // T-11-221 준비 요약(훈련 · 자기 투자 · 컨디션)은 버튼 둘째 줄에 둔다. 전에는 바 위의 작은 글자 링크였다.
                      <>
                        <Txt bold style={{ color: c.onPitch, fontSize: rem(FONT.body1) }}>
                          {`${act.label} →`}
                        </Txt>
                        <Txt
                          numberOfLines={1}
                          style={{ color: c.onPitch, opacity: 0.8, fontSize: rem(FONT.caption) }}
                        >
                          {act.prep}
                        </Txt>
                      </>
                    ) : (
                      `${act.label} →`
                    )}
                  </Btn>
                </CoachTarget>
              </ActionBar>
            ) : undefined
          }
        >
          <Topbar />
          {snap.G?.daily ? (
            <DailyBand day={snap.G.daily.day} seasons={snap.G.career.length} />
          ) : null}
          {lookOpen ? <AvatarLook close={() => setLookOpen(false)} /> : null}
          {renameOpen && freeEdit ? (
            <PlayerEditSheet close={() => setRenameOpen(false)} />
          ) : renameOpen ? (
            <RenameSheet careerId={s.cid} name={s.name} live close={() => setRenameOpen(false)} />
          ) : null}
          <PitchCard gap={12} style={{ paddingTop: 18, paddingHorizontal: 18, paddingBottom: 16 }}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Press
                style={{ alignSelf: 'flex-end' }}
                testID="avatar-look-open"
                accessibilityLabel={LK.open}
                onPress={openLook}
              >
                <Portrait cid={s.cid} trophy={s.trophies.length > 0} size={avatarW}>
                  <PixelAvatar spec={avatar} width={avatarW} />
                </Portrait>
                <AvatarHint fresh={!lookSeenNow} />
              </Press>
              <View style={{ flex: 1 }}>
                <Txt
                  style={{
                    fontFamily: DISPLAY[600],
                    fontSize: rem(FONT.body1),
                    letterSpacing: rem(0.9375) * 0.06,
                    color: c.onPitch,
                    opacity: 0.75,
                  }}
                >{`No.${s.number} · ${posLabel(s)}`}</Txt>
                {title ? (
                  <Press
                    testID="titles"
                    accessibilityLabel={T.titleOpen({ name: title.name })}
                    onPress={openTitles}
                    hitSlop={{ top: 11, bottom: 11, left: 4, right: 12 }}
                    style={{ alignSelf: 'flex-start', marginTop: 4 }}
                  >
                    <Txt
                      style={{ fontSize: rem(FONT.label), fontWeight: '700', color: c.pitchAccent }}
                    >{`‘${title.name}’`}</Txt>
                  </Press>
                ) : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Txt
                    v="h1"
                    accessibilityRole="header"
                    style={{
                      flexShrink: 1,
                      fontSize: rem(FONT.title1),
                      lineHeight: rem(FONT.title1) * 1.55,
                      marginTop: 2,
                      color: c.onPitch,
                    }}
                  >
                    {s.name}
                  </Txt>
                  {/* T-11-377 이름 옆 연필을 누르면 이름 변경권 창. T-11-804 첫 시즌 결산 전에는 무료 고치기 창. */}
                  <Press
                    testID={freeEdit ? 'player-edit-name' : 'rename-open'}
                    accessibilityRole="button"
                    accessibilityLabel={
                      freeEdit ? PE.entryLabel({ name: s.name }) : RN.entryLabel({ name: s.name })
                    }
                    hitSlop={8}
                    onPress={() => setRenameOpen(true)}
                    style={{ padding: 6, opacity: 0.7 }}
                  >
                    <Txt style={{ fontSize: rem(FONT.body), color: c.onPitch }}>✎</Txt>
                  </Press>
                </View>
                <View style={{ marginTop: 4, opacity: 0.85 }}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
                    <Txt
                      style={{
                        fontSize: rem(FONT.label),
                        lineHeight: rem(FONT.label) * 1.55,
                        color: c.onPitch,
                      }}
                    >
                      {`${T.age({ n: s.age })} · `}
                    </Txt>
                    <ClubBadge club={s.club} size={16} />
                    <Txt
                      style={{
                        fontSize: rem(FONT.label),
                        lineHeight: rem(FONT.label) * 1.55,
                        color: c.onPitch,
                      }}
                    >
                      {` ${tn(s.club.name)}`}
                    </Txt>
                  </View>
                  <Txt
                    style={{
                      fontSize: rem(FONT.label),
                      lineHeight: rem(FONT.label) * 1.55,
                      color: c.onPitch,
                    }}
                  >
                    {`${tn(L.name)}${contract ? ` · ${contract}` : ''}`}
                  </Txt>
                </View>
              </View>
              <View
                accessible
                accessibilityLabel={`OVR ${Math.round(ovrNow!)}`}
                style={{ alignItems: 'flex-end' }}
              >
                <Pop key={ovrShown.seq} from={ovrShown.seq ? 1.28 : 1} ms={500}>
                  <Txt
                    style={{
                      fontFamily: DISPLAY[700],
                      fontSize: rem(3.625),
                      lineHeight: rem(3.625) * 0.9,
                      color: c.accent,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {Math.round(ovrNow!)}
                  </Txt>
                </Pop>
                <Txt
                  style={{
                    fontFamily: DISPLAY[400],
                    fontSize: rem(FONT.caption),
                    letterSpacing: rem(0.75) * 0.18,
                    color: c.onPitch,
                    opacity: 0.8,
                  }}
                >
                  OVR
                </Txt>
                {ovrBadge === ovrShown.seq && ovrShown.seq ? (
                  <OvrDelta key={ovrShown.seq} d={ovrShown.delta} />
                ) : null}
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <HeroPill {...(role === '주전' ? { fill: 'accent' as const } : {})}>
                {tn(role)}
              </HeroPill>
              {s.injury ? <HeroPill danger>{T.injury({ n: s.injury })}</HeroPill> : null}
              <HeroPill>{focusName}</HeroPill>
            </View>
          </PitchCard>

          {/* T-11-437 첫 시즌에 한 번 · 기록 저장 위치와 백업 코드 자리. 오늘의 커리어는 백업 코드로 옮길 수 없어 띄우지 않는다. */}
          {tab === 'season' && !s.daily ? <SaveHint pastSeasons={s.career.length} /> : null}

          {/* 탭 전환 모션(T-10-003): 탭이 바뀔 때만 새로 마운트해 들어오는 모션을 건다. 동작 줄이기면 바로. */}
          <TabPanel key={tab} onLayout={(e) => (panelY.current = e.nativeEvent.layout.y)}>
            {tab === 'season' ? (
              <SeasonTab s={s} />
            ) : tab === 'player' ? (
              <PlayerTab s={s} />
            ) : tab === 'career' ? (
              <CareerTab s={s} />
            ) : (
              <>
                <View onLayout={(e) => (titlesY.current = e.nativeEvent.layout.y)}>
                  <TitleDex s={s} />
                </View>
                <TrophyTab s={s} />
              </>
            )}
          </TabPanel>
        </Screen>
        <TabBar label={T.menuLabel} items={items} sub="game" />
      </View>
    </BarBelow.Provider>
  );
}
