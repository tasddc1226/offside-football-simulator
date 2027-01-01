// 홈(웹 Home.svelte와 같은 구조, T-11-606 · T-11-721): 히어로 · 받을 것 · 시즌 · 컵 · 리그 · 전광판 · 라이브 현황 · 타일 · 소식 · 푸터.
// 순위(명예의 전당 · 구단 가치)는 하단 기록실에서 본다.
import { FONT } from '@offside/app-core/design-tokens';
import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import { Linking, useWindowDimensions, View } from 'react-native';
import { useSnapshot } from 'valtio';
import { PHASES, LAST_PHASE, posLabel } from '@offside/game/data';
import { ovr } from '@offside/game/attributes';
import type { GameState } from '@offside/game/types';
import { homeText as L } from '@offside/app-core/i18n/ko/home';
import { shellText as S } from '@offside/app-core/i18n/ko/shell';
import { DC_GALLERY_URL } from '@offside/app-core/links';
import { SiteFooter } from '../../components/SiteFooter';
import { adoptCareer, keepOnDevice } from '../../game/host';
import { go, goContinue, goNew } from '../../game/nav';
import { appState } from '../../store';
import { alpha } from '../../theme/colors';
import { DISPLAY, rem } from '../../theme/type';
import { useColors } from '../../theme/useColors';
import { Btn, Card, Press, Row, Screen, Topbar, Txt } from '../../ui';
import { ClubBadge } from '../../ui/ClubBadge';
import { HeroFigure } from './HeroFigure';
import { CupChampionPopup } from './CupChampionPopup';
import { PartnerPopup } from './PartnerPopup';
import { PortraitIntro } from '../../components/PortraitIntro';
import { HomeGuildPromo } from '../guild/HomeGuildPromo';
import { HomeFirsts } from './HomeFirsts';
import { HomeGift } from './HomeGift';
import { HomeStarter } from './HomeStarter';
import { HomeAttendance } from './HomeAttendance';
import { HomeXmas } from './HomeXmas';
import { xmasPhase } from '@offside/contracts/xmas-dates';
import { HomeTeamRank } from './HomeTeamRank';
import { HomeEvents } from './HomeEvents';
import { HomeRecap } from './HomeRecap';
import { HomeDaily } from './HomeDaily';
import { HomeLive } from './HomeLive';
import { HomeNews } from './HomeNews';
import { HomeVoice } from './HomeVoice';
import { HomeTicker } from './HomeTicker';
import { SeasonGauge } from './SeasonGauge';
import { HomeOnboarding } from './HomeOnboarding';
import { Tile } from './Tile';
import { PushOptInCard } from './PushOptInCard';
import { ManagerResume } from '../owner/ManagerResume';
import { InboxButton } from '../../components/InboxButton';
import { openFriends } from '../../platform/inbox';
import { inviteReward } from '@offside/app-core/friendText';
import { friendText as LF } from '@offside/app-core/i18n/ko/friend';
import { tn } from '@offside/game/i18n/names';
import {
  homeOrder,
  NO_HOME_TODO,
  type HomeBlock,
  type HomeTodo,
} from '@offside/app-core/homeOrder';
import { loadHomeTodo } from '@offside/app-core/homeTodo';
import { useOnPull } from '../../ui/refresh';
import { notificationDestination } from '../../platform/notificationDestination';
import { CoachTarget } from '../../components/Coachmark';
import { GameCenterEntry } from '../../components/GameCenterEntry';
import { careerGoal } from '@offside/app-core/careerGoal';
import { loadHOF } from '@offside/game/hof-store';

// T-11-360 출석 창은 앱을 연 뒤 처음 그린 홈에서만 저절로 띄운다(로그아웃 뒤 · 다른 화면에서 돌아올 때는 아니다).
let homeShown = false;

/** T-11-435 받을 선물 · 오늘 출석. 선물 · 출석 블록이 부르는 것과 같은 메모 조회라 새 요청이 없다. 당기면 다시 본다. */
function useHomeTodo(): HomeTodo {
  const [todo, setTodo] = useState<HomeTodo>(NO_HOME_TODO);
  const reload = useCallback(async () => setTodo(await loadHomeTodo()), []);
  // 알림으로 홈을 열면(home이 늘면) 선물 블록처럼 다시 본다(T-11-388).
  const { home } = useSnapshot(notificationDestination);
  useEffect(() => {
    void reload();
  }, [reload, home]);
  useOnPull(reload);
  return todo;
}

export default function Home() {
  const [firstHome] = useState(() => {
    const first = !homeShown;
    homeShown = true;
    return first;
  });
  const s = useSnapshot(appState);
  const c = useColors();
  const G = s.G && !s.G.retired ? s.G : null;
  const narrow = useWindowDimensions().width < 360;
  const [history] = useState(loadHOF);
  const hasRetirements = history.length > 0;
  // 커리어가 없으면 서버 현황(live)이 받을 것 바로 아래로 온다(웹과 같은 homeOrder).
  const order = homeOrder(useHomeTodo(), !!G);
  const blocks: Record<HomeBlock, ReactNode> = {
    pushOptIn: (
      <>
        <GameCenterEntry place="home" eligible={hasRetirements} />
        <PushOptInCard />
      </>
    ),
    ownerConflict:
      G && s.ownerConflict ? (
        <View testID="owner-conflict">
          <Card gap={8} style={{ borderWidth: 1, borderColor: alpha(c.warn, 0.45) }}>
            <Txt bold>{L.conflictTitle}</Txt>
            <Txt v="sm" tone="muted">
              {L.conflictBody({ name: G.name })}
            </Txt>
            <Row gap={8}>
              <Btn kind="accent" testID="adopt-career" onPress={adoptCareer}>
                {L.conflictAdopt}
              </Btn>
              <Btn sm testID="keep-on-device" onPress={keepOnDevice}>
                {L.conflictKeep}
              </Btn>
            </Row>
          </Card>
        </View>
      ) : null,
    // T-11-338 진행 중인 감독 커리어 이어 하기(기기 세이브가 있을 때만).
    managerResume: <ManagerResume />,
    seasonGauge: <SeasonGauge />,
    // T-11-864b 가입 3일 안 '오늘 할 3가지'(작은 카드, 출석과 같은 메모 조회).
    onboarding: <HomeOnboarding />,
    // T-11-145 · T-11-418 컵 · 리그 소식은 한 줄 두 칸으로(하나만 있으면 한 칸). 신청은 각 대회 화면에서 한다.
    cup: <HomeEvents />,
    league: null,
    // 홈 선물 칸 · 시즌 업적 보상(T-11-386, 받으면 사라진다. T-11-472 구단주 선물은 없앴다).
    // T-11-850 제3기 리그 개막 주말 스타터팩 카드(밸런스 starterHomeCard, 아직 안 산 로그인 구단주만).
    gift: (
      <>
        <HomeGift />
        <HomeStarter />
      </>
    ),
    attendance: <HomeAttendance auto={firstHome} />,
    // T-11-864a 내 팀 구간 순위 한 줄(출석 조회에 실려 온다, 팀이 없으면 그리지 않는다).
    teamRank: <HomeTeamRank />,
    // T-10-122 이적 · 서버 최초 기록 전광판은 같은 서버 소식인 라이브 현황 바로 위에 둔다(웹과 같다).
    live: (
      <>
        <HomeTicker />
        <HomeLive />
      </>
    ),
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        {G ? (
          // 진행 중인 커리어가 있으면 머리에 내 선수를 두고 이어하기를 가장 먼저 보여 준다.
          <>
            <Topbar
              label={S.brandName}
              right={<InboxButton />}
              behind={<HeroFigure G={G as GameState} />}
            >
              <View testID="home-current" style={{ paddingRight: narrow ? 130 : 168 }}>
                <View
                  accessible
                  accessibilityLabel={`OVR ${ovr(appState.G!)}`}
                  style={{ marginTop: 4 }}
                >
                  <Txt
                    style={{
                      fontFamily: DISPLAY[800],
                      fontSize: 104,
                      lineHeight: 92,
                      color: c.onPitch,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {ovr(appState.G!)}
                  </Txt>
                  <Txt style={{ fontSize: rem(FONT.label), color: c.onPitch2 }}>OVR</Txt>
                </View>
                <Txt
                  v="h1"
                  accessibilityRole="header"
                  style={{ marginTop: 6, color: c.onPitch }}
                >
                  {G.name}
                </Txt>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
                  <View style={{ marginTop: 3 }}>
                    <ClubBadge club={G.club} size={18} />
                  </View>
                  <Txt style={{ ...heroSub, flexShrink: 1, color: c.onPitch2 }}>
                    {L.currentLine({ club: tn(G.club.name), age: G.age, pos: posLabel(G) })}
                  </Txt>
                </View>
                <Txt style={{ ...heroSub, color: c.onPitch2 }}>
                  {L.currentMeta({
                    year: G.year,
                    phase: PHASES[Math.min(G.phase, LAST_PHASE + 1)] ?? '',
                  })}
                </Txt>
              </View>
            </Topbar>
            {/* T-11-221 이어하기를 전폭 한 줄로(이름은 위 제목에 있어 버튼에서 뺀다), 새 커리어는 아래 글자 버튼. */}
            <View style={{ gap: 2 }}>
              <Btn
                kind="accent"
                testID="continue"
                accessibilityLabel={L.continueCareer({ name: G.name })}
                onPress={goContinue}
              >
                {`${L.continueBtn} →`}
              </Btn>
              <CoachTarget id="new" style={{ alignSelf: 'center' }}>
                <Press
                  testID="new"
                  accessibilityRole="button"
                  onPress={goNew}
                  style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 }}
                >
                  <Txt bold style={{ fontSize: rem(FONT.body2), color: c.tint }}>
                    {L.newCareer}
                  </Txt>
                </Press>
              </CoachTarget>
            </View>
          </>
        ) : (
          <>
            <Topbar label={S.brandName} right={<InboxButton />}>
              <Txt
                v="h1"
                accessibilityRole="header"
                style={{
                  fontSize: rem(FONT.display),
                  lineHeight: rem(FONT.display) * 1.22,
                  marginTop: 12,
                  color: c.onPitch,
                }}
              >
                {[L.kickoffLine1, L.kickoffLine2, L.kickoffLine3].join('\n')}
              </Txt>
              <Txt style={{ ...heroSub, marginTop: 8, maxWidth: 300, color: c.onPitch2 }}>
                {careerGoal(history)?.text ?? L.kickoffSub}
              </Txt>
            </Topbar>
            <CoachTarget id="new">
              <Btn kind="accent" block testID="new" onPress={goNew}>
                {L.kickoffBtn}
              </Btn>
            </CoachTarget>
          </>
        )}
        {/* T-11-865 · T-11-970 오늘의 커리어(열려 있을 때만 보인다)는 히어로 바로 아래(웹과 같다). */}
        <HomeRecap />
        <HomeDaily />
        {/* T-11-435 히어로 아래 블록 순서는 app-core homeOrder 한 곳에서 정한다(웹과 같다). 받을 선물 · 오늘 출석이 있으면
            그 블록이 히어로 바로 아래로 올라온다. 키로 그려서 순서가 바뀌어도 블록을 다시 만들지 않고 옮기기만 한다. */}
        {/* T-11-834 크리스마스 이벤트 카드는 기기 시계로 기간(12/19~1/4 KST) 안일 때만 그린다. */}
        {xmasPhase(Date.now()) === 'open' ? <HomeXmas /> : null}
        {order.map((b) => (
          <Fragment key={b}>{blocks[b]}</Fragment>
        ))}
        {/* T-11-860f 길드 추천 카드 노출 실험(기본 꺼짐, 신규 로그인 구단주 반씩). */}
        {process.env.EXPO_PUBLIC_PORTRAITS === '1' && G && !G.daily && !s.ownerConflict ? (
          <PortraitIntro cid={G.cid} trophy={G.trophies.length > 0} />
        ) : null}
        <HomeGuildPromo />
        {/* T-11-290 오프사이드 컵 우승 팝업 — 앱을 켜 홈에 왔을 때 한 번(결승 뒤 일주일, 기기마다 '다시 보지 않기'). 배너와 같은 응답. */}
        <CupChampionPopup />
        {/* T-11-423 아마축구 상호 홈 팝업 — 약정 기간 · 한국어 · 하루 숨김. 컵 우승 팝업과 한 번에 하나만. */}
        <PartnerPopup />
        {/* T-11-606 타일은 웹과 같이 두 칸씩: 이적시장 · 서버 최초, 확률 이벤트 · 갤러리, 맨 아래 넓은 칸에 친구 초대. */}
        {/* T-11-080f 구단주 화면을 거치지 않고 이적시장으로 바로 간다(뒤로 가기는 홈으로). 홈에서는 서버를 부르지 않는다. */}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Tile
            testID="home-market"
            title={L.marketTitle}
            sub={L.marketSub}
            onPress={() => go('market')}
          />
          <HomeFirsts />
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Tile
            testID="dex"
            title={L.dexTitle}
            sub={L.dexSubWeb}
            onPress={() => go('dex')}
          />
          {/* T-11-009 디시인사이드 마이너 갤러리로 가는 커뮤니티 타일. */}
          <Tile
            testID="dc-gallery"
            title={L.galleryTitle}
            sub={L.gallerySub}
            onPress={() => void Linking.openURL(DC_GALLERY_URL)}
          />
        </View>
        {/* T-11-175 친구 초대 이벤트는 구단주 → 경기 → 친구까지 들어가야 보여서 홈에서 바로 친구 화면(이벤트 카드가 맨 위)으로 간다. */}
        <Tile
          wide
          testID="home-invite"
          title={LF.eventTitle}
          sub={L.inviteSub(inviteReward())}
          onPress={openFriends}
        />
        {/* 공지 · 릴리즈 노트를 합친 최근 글(최근 공지 1개 + 최신 글). */}
        <HomeNews />
        {/* T-11-802 의견 보내기(소식 아래 · 푸터 위). 시트를 열 때는 요청하지 않는다. */}
        <HomeVoice />
        <SiteFooter />
      </Screen>
    </View>
  );
}

const heroSub = { fontSize: rem(FONT.body2), lineHeight: rem(FONT.body2) * 1.5 };
