// T-11-128 구단주 시즌 결산(웹 SeasonRecap.svelte) — 끝난 시즌의 기록을 서버가 굳힌 그대로 보여 준다.
// 맨 위 시즌 카드(등급 · 한 줄 요약 · 자랑거리) → 숫자 → 이 시즌의 얼굴 → 카드 등급 → 팀 → 순위 → 기록 배지 → 남긴 선수 순.
// 끝난 시즌이 둘 이상이면 시즌 칩으로 고른다(기본은 가장 최근). '결산 공유하기'는 같은 값을 4:5 한 장으로 그린다(RecapShare.tsx).
// 결산을 열면 그 시즌을 '봤다'고 기록해 구단주 허브 카드의 NEW 표시를 끈다. 뒤로 가기는 구단주 허브로 돌아간다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import {
  createContext,
  useContext,
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Animated, Easing, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useSnapshot } from 'valtio';
import type { SeasonRecap as Recap, SeasonRecapResponse } from '@offside/contracts';
import { detailPosOf } from '@offside/contracts/positions';
import { fetchOwnerHonors, fetchSeasonRecap } from '@offside/app-core/api/seasonRecap';
import { cardTier, playerName } from '@offside/app-core/format';
import { EMBLEM_PALETTE } from '@offside/app-core/gradeEmblem';
import { seasonRecapText as L } from '@offside/app-core/i18n/ko/seasonRecap';
import { ownerText as O } from '@offside/app-core/i18n/ko/owner';
import { recapTier, tierReason, tierTitle } from '@offside/app-core/ownerTier';
import { teamSeasonLabel } from '@offside/app-core/seasonName';
import {
  honorViews,
  markRecapSeen,
  rankLine,
  rankText,
  recapCutoffText,
  recapHeadline,
  recapHighlights,
  recapNumbers,
  recapRanks,
  recapStatusText,
  recapTeamSummary,
  recapTierBars,
  signed,
  type HonorView,
} from '@offside/app-core/seasonRecap';
import { teamScoreLabel } from '@offside/app-core/teamScore';
import { num, recordText } from '@offside/app-core/teamText';
import { POS } from '@offside/game/data';
import { useCountUp } from '../../components/CountUp';
import { HonorEmblem } from '../../components/HonorEmblem';
import { useMedal } from '../../components/Laurel';
import { CARD_TONES, PlayerCard } from '../../components/PlayerCard';
import { GradeEmblem } from '../../ui/GradeEmblem';
import { appState, prefs } from '../../store';
import { alpha, mix } from '../../theme/colors';
import { DISPLAY, rem } from '../../theme/type';
import { useColors } from '../../theme/useColors';
import { Btn, Card, Press, Screen, Topbar, Txt } from '../../ui';
import { useRefresh } from '../../ui/refresh';
import { SelectField } from '../settings/parts';
import { RECAP_INK, RecapBackdrop, RecapShare } from './RecapShare';
import { RecapCardReel } from './recap/RecapCardReel';
import { useRecapSeen, type RecapSeen } from './recap/recapSeen';
import { RecapTeamPhoto } from './recap/RecapTeamPhoto';
import { seasonOptions } from '../../ui/seasonOptions';

const StillRecord = createContext(false);

/** 카드 제목 줄(영문 eyebrow 없이 소제목만). */
const Sec = ({ children }: { children: string }) => (
  <Txt v="h2" accessibilityRole="header">
    {children}
  </Txt>
);

/** 카드 제목 아래 한 줄 설명(웹 .sec-lead). */
const Lead = ({ children }: { children: string }) => (
  <Txt tone="muted" style={{ fontSize: rem(FONT.body2), marginTop: -4 }}>
    {children}
  </Txt>
);

/** 칸 격자(웹 grid) — 칸 수만큼 균등, 마지막 줄이 모자라도 칸 폭은 그대로다. 좁은 화면(≤380)은 한 칸 줄인다(웹 @media). */
function Grid({ cols, children }: { cols: number; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const n = width <= 380 ? Math.max(2, cols - 1) : cols;
  const items = Array.isArray(children) ? children.flat() : [children];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 }}>
      {items.filter(Boolean).map((child, i) => (
        <View
          key={i}
          style={{ width: `${100 / n}%`, paddingHorizontal: 4, paddingBottom: 8, minWidth: 0 }}
        >
          {child}
        </View>
      ))}
    </View>
  );
}

/** 이름 · 값 칸(웹 .recap-stats div) — 위에 이름, 아래에 큰 값. */
function Stat({ label, value, testID }: { label: string; value: string; testID?: string }) {
  const c = useColors();
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={`${label} ${value}`}
      style={{
        flex: 1,
        gap: 2,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: RADIUS.md,
        backgroundColor: c.surface2,
      }}
    >
      <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
        {label}
      </Txt>
      <Txt num style={{ fontSize: rem(FONT.title3) }}>
        {value}
      </Txt>
    </View>
  );
}

/** 차오르는 숫자 글자. 스크린 리더에는 처음부터 최종 값을 읽어 준다. */
function CountUp({ value, style, testID }: { value: number; style: object; testID?: string }) {
  const shown = Math.round(useCountUp(value, { ms: 1100, animate: !useContext(StillRecord) }));
  return (
    <Txt num testID={testID} accessibilityLabel={num(value)} style={style}>
      {num(shown)}
    </Txt>
  );
}

/** 큰 숫자 칸(웹 .big-numbers div) — 골 · 발롱도르 칸은 금색. */
function BigNumber({ n }: { n: { key: string; label: string; value: number } }) {
  const c = useColors();
  const lead = n.key === 'goals' || n.key === 'ballon';
  return (
    <View
      testID={`recap-stat-${n.key}`}
      accessible
      accessibilityLabel={`${n.label} ${num(n.value)}`}
      style={{
        alignItems: 'center',
        gap: 2,
        paddingTop: 12,
        paddingBottom: 10,
        paddingHorizontal: 6,
        borderRadius: RADIUS.md,
        backgroundColor: lead ? mix(c.accent, c.surface2, 0.14) : c.surface2,
      }}
    >
      <CountUp
        value={n.value}
        style={{
          fontSize: rem(FONT.title1),
          lineHeight: rem(FONT.title1) * 1.05,
          color: lead ? c.accentText : c.ink,
          textAlign: 'center',
        }}
      />
      <Txt tone="muted" center style={{ fontSize: rem(FONT.caption) }}>
        {n.label}
      </Txt>
    </View>
  );
}

const SHARE_ICON = 'M10 13V3M6 7l4-4 4 4M4 11v5h12v-5';

/** 공유 버튼 — 맨 위 시즌 카드에서는 금색, 맨 아래에서는 초록(웹 .recap-share-btn). */
function ShareButton({ where, onPress }: { where: 'hero' | 'end'; onPress: () => void }) {
  const hero = where === 'hero';
  const c = useColors();
  const fg = hero ? RECAP_INK.goldInk : c.onPitch;
  return (
    <Press
      testID={hero ? 'recap-share' : 'recap-share-end'}
      accessibilityLabel={L.shareBtn}
      onPress={onPress}
      style={{
        minHeight: 44,
        marginTop: 8,
        paddingHorizontal: 20,
        borderRadius: RADIUS.md,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: hero ? RECAP_INK.gold : c.pitch,
        ...(hero
          ? {
              shadowColor: RECAP_INK.gold,
              shadowOpacity: 0.45,
              shadowRadius: 9,
              shadowOffset: { width: 0, height: 5 },
            }
          : {}),
      }}
    >
      <Svg width={18} height={18} viewBox="0 0 20 20">
        <Path
          d={SHARE_ICON}
          fill="none"
          stroke={fg}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
      <Txt style={{ color: fg, fontSize: rem(FONT.body1), fontWeight: '600' }}>{L.shareBtn}</Txt>
    </Press>
  );
}

/** 기록 배지 진열(웹 .recap-honor) — 칸 없이 문장만 세 개씩(76px). 문장 아래에 이름(굵게)과 단계(메달 글자색). */
function HonorBadge({ h }: { h: HonorView }) {
  const { leaf, text } = useMedal(h.medal);
  return (
    <View
      testID={`recap-honor-${h.kind}`}
      accessible
      accessibilityLabel={`${h.title} ${h.detail}`}
      style={{ width: '33.3333%', alignItems: 'center', gap: 4, paddingHorizontal: 3 }}
    >
      {/* 웹 drop-shadow — 메달 색 빛(iOS만 그려지고 안드로이드는 생략). */}
      <View
        style={{
          shadowColor: leaf,
          shadowOpacity: 0.35,
          shadowRadius: 5,
          shadowOffset: { width: 0, height: 4 },
        }}
      >
        <HonorEmblem h={h} size={76} />
      </View>
      <View style={{ gap: 1, alignItems: 'center', minWidth: 0 }} accessibilityElementsHidden>
        <Txt bold center style={{ fontSize: rem(FONT.label), lineHeight: rem(FONT.label) * 1.25 }}>
          {h.title}
        </Txt>
        <Txt
          num={600}
          center
          style={{ fontSize: rem(FONT.caption), color: text, fontWeight: '600' }}
        >
          {h.detail}
        </Txt>
      </View>
    </View>
  );
}

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; res: SeasonRecapResponse };

// T-11-987 onSeen은 명예관의 결산 열람 계측이다.
export default function SeasonRecap({
  record,
  onSeen,
}: { record?: SeasonRecapResponse; onSeen?: RecapSeen } = {}) {
  const embedded = !!record;
  const Container = embedded ? Fragment : Screen;
  // 끝난 시즌(오래된 순)과 고른 시즌 — 고르지 않았으면 가장 최근.
  const [seasons, setSeasons] = useState<number[] | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [st, setSt] = useState<State>({ kind: 'loading' });
  const [retryN, setRetryN] = useState(0);
  const [sharing, setSharing] = useState(false);
  // Embedded records are already loaded by the archive. Registering a refresh
  // control here reparents the Android ScrollView and resets the open archive.
  const { tick, track, pulled } = useRefresh(!embedded);
  const season = picked ?? seasons?.at(-1) ?? null;

  useEffect(() => {
    if (embedded) return;
    let alive = true;
    void track(fetchOwnerHonors()).then((r) => alive && r.ok && setSeasons(r.data.seasons));
    return () => {
      alive = false;
    };
  }, [tick, track, embedded]);

  useEffect(() => {
    if (embedded) return;
    // 시즌 목록이 오기 전에는 서버가 정한 가장 최근 시즌을 받는다(season 생략).
    if (!pulled) setSt({ kind: 'loading' });
    let alive = true; // 더 늦게 고른 시즌의 응답만 쓴다.
    void track(fetchSeasonRecap(season ?? undefined)).then((r) => {
      if (!alive) return;
      if (!r.ok) return setSt({ kind: 'error' });
      setSt({ kind: 'ok', res: r.data });
      if (r.data.status === 'ready') {
        markRecapSeen(r.data.season);
        appState.recapNew = false;
      }
    });
    return () => {
      alive = false;
    };
  }, [season, tick, retryN, track, embedded]);

  const res = record ?? (st.kind === 'ok' ? st.res : null);
  const recap = res?.recap ?? null;
  const shown = res ? teamSeasonLabel(res.season) : '';
  const honors = res ? honorViews(res.honors) : [];
  const muted = { fontSize: rem(FONT.body2) } as const;
  const seasonShown = res?.season ?? -1;
  const ready = res?.status === 'ready' && recap ? onSeen : undefined;
  const squadSeen = useRecapSeen('view', seasonShown, recap?.squad?.length ? ready : undefined);
  const numbersSeen = useRecapSeen('view', seasonShown, ready);
  const endSeen = useRecapSeen('end', seasonShown, ready);

  return (
    <StillRecord.Provider value={embedded}>
      <Container>
        {!embedded ? (
          <>
            <Topbar />
            <Card gap={8} testID="recap">
              <View style={{ gap: 2 }}>
                <Txt v="eyebrow">Season recap</Txt>
                <Txt v="h1" accessibilityRole="header">
                  {res ? L.title({ season: shown }) : L.cardTitle}
                </Txt>
                {recap ? (
                  <Txt tone="muted" style={muted}>
                    {recapCutoffText(recap)}
                  </Txt>
                ) : null}
              </View>
              {seasons && seasons.length > 1 ? (
                <SelectField
                  label={L.pickSeason}
                  testID="recap-season"
                  value={season ?? seasons[seasons.length - 1]!}
                  options={seasonOptions(seasons)}
                  onChange={setPicked}
                  style={{ marginTop: 4 }}
                />
              ) : null}
              {st.kind === 'loading' ? (
                <Txt tone="muted" accessibilityLiveRegion="polite" style={muted}>
                  {'…'}
                </Txt>
              ) : st.kind === 'error' ? (
                <View style={{ gap: 8 }}>
                  <Txt tone="muted" style={muted}>
                    {L.loadFail}
                  </Txt>
                  <Btn
                    sm
                    testID="recap-retry"
                    style={{ alignSelf: 'flex-start' }}
                    onPress={() => setRetryN((n) => n + 1)}
                  >
                    {L.retry}
                  </Btn>
                </View>
              ) : res && res.status !== 'ready' ? (
                <Txt tone="muted" testID={`recap-${res.status}`} style={muted}>
                  {recapStatusText(res)}
                </Txt>
              ) : null}
            </Card>
          </>
        ) : null}

        {res && recap ? (
          <>
            {!embedded ? <Hero recap={recap} onShare={() => setSharing(true)} /> : null}
            {recap.squad?.length ? (
              <View {...squadSeen}>
                <Squad recap={recap} season={shown} still={embedded} />
              </View>
            ) : null}
            <View {...numbersSeen}>
              <Numbers recap={recap} />
            </View>
            <Faces recap={recap} />
            <Specials recap={recap} />
            <Cards recap={recap} />
            <TeamSection recap={recap} />
            <Ranks recap={recap} />

            {!embedded ? (
              <Card gap={10} testID="recap-honors">
                <Sec>{L.secBadges}</Sec>
                {honors.length > 0 ? (
                  <View
                    style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, paddingTop: 4 }}
                  >
                    {honors.map((h) => (
                      <HonorBadge key={`${h.season}-${h.kind}`} h={h} />
                    ))}
                  </View>
                ) : (
                  <Txt tone="muted" style={muted}>
                    {L.honorsNone}
                  </Txt>
                )}
              </Card>
            ) : null}
            <Card gap={8} testID="recap-activity">
              <Sec>{L.secLegacy}</Sec>
              <Grid cols={2}>
                <Stat
                  label={L.retiredNumbers}
                  value={num(recap.retiredNumbers)}
                  testID="recap-stat-retired-numbers"
                />
                <Stat
                  label={L.wallOfHonor}
                  value={num(recap.wallOfHonor)}
                  testID="recap-stat-wall-of-honor"
                />
                <Stat label={L.firsts} value={num(recap.firsts)} testID="recap-stat-firsts" />
                {recap.stats ? (
                  <Stat
                    label={L.numAssists}
                    value={num(recap.stats.assists)}
                    testID="recap-stat-assists"
                  />
                ) : null}
              </Grid>
            </Card>

            <View {...endSeen} style={{ alignItems: 'center', gap: 4, paddingBottom: 4 }}>
              <ShareButton where="end" onPress={() => setSharing(true)} />
              {!embedded ? (
                <Txt tone="muted" center testID="recap-next" style={muted}>
                  {L.next({ season: teamSeasonLabel(res.season + 1) })}
                </Txt>
              ) : null}
            </View>

            {sharing ? <RecapShare recap={recap} close={() => setSharing(false)} /> : null}
          </>
        ) : null}
      </Container>
    </StillRecord.Provider>
  );
}

/** 튀어 나오듯 들어오는 값(웹 pop, 0 → 1) — 700ms 뒤로 살짝 튄다. 동작 줄이기면 바로 1. */
function usePop(delay = 0): Animated.Value {
  const { motionOK } = useSnapshot(prefs);
  const pop = useRef(new Animated.Value(motionOK ? 0 : 1)).current;
  useEffect(() => {
    if (!motionOK) return;
    Animated.timing(pop, {
      toValue: 1,
      duration: 700,
      delay,
      easing: Easing.out(Easing.back(1.6)),
      useNativeDriver: true,
    }).start();
  }, [motionOK, pop, delay]);
  return pop;
}

/** 시즌 카드 — 테마와 상관없이 어두운 바탕(공유 이미지와 같은 첫인상). 등급 색 빛이 가운데서 번진다. */
function Hero({ recap, onShare }: { recap: Recap; onShare: () => void }) {
  const tier = recapTier(recap);
  const palette = EMBLEM_PALETTE[tier];
  const highlights = recapHighlights(recap);
  const title = tierTitle({ tier, season: recap.season });
  // 엠블럼이 튀어 나오듯 들어온다(웹 pop).
  const pop = usePop(150);
  return (
    <View
      testID={`recap-tier-${tier}`}
      style={{
        borderRadius: RADIUS.lg,
        overflow: 'hidden',
        alignItems: 'center',
        gap: 6,
        paddingTop: 18,
        paddingHorizontal: 18,
        paddingBottom: 20,
        backgroundColor: RECAP_INK.bg,
      }}
    >
      <RecapBackdrop tier={tier} />
      <View
        style={{ alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between' }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Txt
          style={{
            color: RECAP_INK.gold,
            fontFamily: DISPLAY[700],
            fontSize: rem(FONT.title3),
            letterSpacing: 1,
          }}
        >
          OFFSIDE
        </Txt>
        <Txt
          style={{
            color: RECAP_INK.muted,
            fontFamily: DISPLAY[700],
            fontSize: rem(FONT.body2),
            letterSpacing: 1,
          }}
        >
          SEASON RECAP
        </Txt>
      </View>
      <Txt
        center
        accessibilityRole="header"
        style={{
          marginTop: 4,
          color: RECAP_INK.ink,
          fontSize: rem(2.25),
          fontWeight: '800',
          lineHeight: rem(2.25) * 1.15,
          letterSpacing: -0.3,
        }}
      >
        {teamSeasonLabel(recap.season)}
      </Txt>
      <Animated.View
        style={{
          marginVertical: 14,
          opacity: pop,
          transform: [
            { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
            { rotate: pop.interpolate({ inputRange: [0, 1], outputRange: ['-8deg', '0deg'] }) },
          ],
        }}
      >
        <GradeEmblem id={tier} size={128} />
      </Animated.View>
      <View
        accessible
        accessibilityLabel={`${title} ${tierReason(recap)}`}
        style={{ alignItems: 'center', gap: 2 }}
      >
        <Txt
          style={{
            color: palette.light,
            fontFamily: DISPLAY[700],
            fontSize: rem(FONT.title1),
            letterSpacing: 0.3,
          }}
        >
          {title}
        </Txt>
        <Txt num style={{ color: RECAP_INK.muted, fontSize: rem(FONT.label) }}>
          {tierReason(recap)}
        </Txt>
      </View>
      <Txt
        center
        testID="recap-headline"
        style={{
          marginTop: 8,
          maxWidth: 300,
          color: RECAP_INK.ink,
          fontSize: rem(FONT.title3),
          fontWeight: '700',
          lineHeight: rem(FONT.title3) * 1.5,
        }}
      >
        {recapHeadline(recap)}
      </Txt>
      {highlights.length > 0 ? (
        <View
          testID="recap-highlights"
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 6,
            marginTop: 6,
          }}
        >
          {highlights.map((h) => (
            <View
              key={h}
              style={{
                paddingVertical: 5,
                paddingHorizontal: 12,
                borderRadius: RADIUS.pill,
                borderWidth: 1,
                borderColor: alpha(palette.light, 0.55),
                backgroundColor: alpha(palette.base, 0.22),
              }}
            >
              <Txt style={{ color: palette.mark, fontSize: rem(FONT.label), fontWeight: '700' }}>
                {h}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}
      <ShareButton where="hero" onPress={onShare} />
    </View>
  );
}

/** 숫자로 본 시즌 — 은퇴한 선수들이 남긴 통산 기록을 큰 숫자로. */
function Numbers({ recap }: { recap: Recap }) {
  return (
    <Card gap={8} testID="recap-section-numbers">
      <Sec>{L.secNumbers}</Sec>
      {recap.stats ? <Lead>{L.numbersLead}</Lead> : null}
      <Grid cols={3}>
        {recapNumbers(recap).map((n) => (
          <BigNumber key={n.key} n={n} />
        ))}
      </Grid>
    </Card>
  );
}

/** 이 시즌의 선수단 — 단체사진과 끝없이 흐르는 카드(웹 data-recap-section=squad). 선수단이 없으면 그리지 않는다. */
function Squad({
  recap,
  season,
  still = false,
}: {
  recap: Recap;
  season: string;
  still?: boolean;
}) {
  const { squad } = recap;
  if (!squad || squad.length === 0) return null;
  return (
    <Card gap={10} testID="recap-section-squad">
      <Sec>{L.secSquad}</Sec>
      <Lead>{L.squadLead({ n: num(recap.retired) })}</Lead>
      <RecapTeamPhoto squad={squad} season={season} />
      {!still ? <RecapCardReel squad={squad} /> : null}
    </Card>
  );
}

/** 이 시즌의 얼굴 — 대표 선수는 카드 등급 색(선수 카드가 있으면 카드와 함께), 최다 득점 선수는 큰 골 수. 둘 다 누르지 않는다. */
function Faces({ recap }: { recap: Recap }) {
  const { best } = recap;
  const scorer = recap.stats?.scorer ?? null;
  if (!best && !scorer) return null;
  return (
    <Card gap={8} testID="recap-legacy">
      <Sec>{L.secFace}</Sec>
      <View style={{ gap: 8 }}>
        {best ? <BestFace best={best} /> : null}
        {scorer ? <ScorerFace scorer={scorer} /> : null}
      </View>
    </Card>
  );
}

type Best = NonNullable<Recap['best']>;

/** 마감 전 은퇴한 선수 가운데 레전드 점수가 가장 높은 선수. 결산 화면 밖으로 나가지 않아 누를 수 없다. */
function BestFace({ best }: { best: Best }) {
  const tier = cardTier(best.score, best.peak ?? 0);
  const sw = CARD_TONES[tier];
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const name = playerName(best.name, best.pos, null);
  const { card } = best;
  // 선수 카드가 튀어 나오듯 들어온다(웹 .face-card pop).
  const pop = usePop();
  const label = `${L.best} ${name} ${L.bestScore({ score: num(best.score) })}`;
  const body = (
    <View
      style={{
        flexDirection: card ? 'row' : 'column',
        alignItems: card ? 'center' : 'stretch',
        gap: 14,
      }}
    >
      {card ? (
        <Animated.View
          testID="recap-best-card"
          style={{
            width: 148,
            opacity: pop,
            transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
          }}
        >
          <PlayerCard
            animate={false}
            code={detailPosOf(card)}
            cell={{
              name,
              careerId: card.careerId,
              look: card.look,
              nation: card.nation,
              season: card.season,
              rating: card.peak,
              number: card.number,
              legendScore: card.legendScore,
              specials: card.specials,
              daily: card.daily,
              attrs: card.attrs,
              attrsEstimated: card.attrsEstimated,
              height: card.height,
              weight: card.weight,
              foot: card.foot,
              cardValue: card.cardValue,
              pos: card.pos,
              youth: false,
            }}
          />
        </Animated.View>
      ) : null}
      <View style={{ flex: card ? 1 : undefined, minWidth: 0, gap: 2 }}>
        <Txt
          style={{ color: sw.ink, opacity: 0.8, fontSize: rem(FONT.caption), fontWeight: '600' }}
        >
          {`${L.best} · ${L.cardTierName({ tier })}`}
        </Txt>
        <Txt
          style={{
            color: sw.ink,
            fontSize: rem(FONT.title3),
            lineHeight: rem(FONT.title3) * 1.3,
            fontWeight: '700',
          }}
        >
          {name}
        </Txt>
        <Txt style={{ color: sw.ink, opacity: 0.8, fontSize: rem(FONT.label) }}>
          {[POS[best.pos].label, best.lastClub].filter(Boolean).join(' · ')}
        </Txt>
        <Txt num style={{ color: sw.ink, marginTop: 6, fontSize: rem(FONT.title3) }}>
          {L.bestScore({ score: num(best.score) })}
        </Txt>
        {best.peak ? (
          <Txt num style={{ color: sw.ink, opacity: 0.85, fontSize: rem(FONT.body1) }}>
            {`${L.peak} ${best.peak}`}
          </Txt>
        ) : null}
      </View>
    </View>
  );
  const box = {
    minHeight: 44,
    padding: 14,
    borderRadius: RADIUS.md,
    borderWidth: 2,
    borderColor: sw.line,
    overflow: 'hidden',
  } as const;
  const bg = (
    <Svg
      width="100%"
      height="100%"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      pointerEvents="none"
    >
      <Defs>
        <LinearGradient id={`${uid}b`} x1="0" y1="0" x2="0.35" y2="1">
          <Stop offset="0" stopColor={sw.base} />
          <Stop offset="1" stopColor={sw.shade} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${uid}b)`} />
    </Svg>
  );
  return (
    <View testID="recap-best" accessible accessibilityLabel={label} style={box}>
      {bg}
      {body}
    </View>
  );
}

/** 가장 많이 넣은 선수 — 큰 골 수(차오른다). */
function ScorerFace({ scorer }: { scorer: NonNullable<NonNullable<Recap['stats']>['scorer']> }) {
  const c = useColors();
  const name = playerName(scorer.name, scorer.pos, null);
  const body = (
    <View style={{ gap: 2 }}>
      <Txt style={{ opacity: 0.8, fontSize: rem(FONT.caption), fontWeight: '600' }}>{L.scorer}</Txt>
      <Txt bold style={{ fontSize: rem(FONT.title3), lineHeight: rem(FONT.title3) * 1.3 }}>
        {name}
      </Txt>
      <Txt tone="muted" style={{ fontSize: rem(FONT.label) }}>
        {POS[scorer.pos].label}
      </Txt>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, paddingTop: 6 }}>
        <CountUp
          value={scorer.goals}
          style={{ fontSize: rem(2.25), lineHeight: rem(2.25), color: c.accentText }}
        />
        <Txt tone="muted" style={{ fontSize: rem(FONT.label) }}>
          {L.numGoals}
        </Txt>
      </View>
    </View>
  );
  const label = `${L.scorer} ${name} ${L.scorerGoals({ n: num(scorer.goals) })}`;
  const box = {
    minHeight: 44,
    padding: 14,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: c.surface2,
  } as const;
  return (
    <View testID="recap-scorer" accessible accessibilityLabel={label} style={box}>
      {body}
    </View>
  );
}

/** 카드 등급 — 한 줄 막대와 범례(0명 등급도 자리를 지킨다). */
function Cards({ recap }: { recap: Recap }) {
  const c = useColors();
  const bars = recapTierBars(recap);
  if (bars.length === 0) return null;
  return (
    <Card gap={10} testID="recap-section-cards">
      <Sec>{L.secCards}</Sec>
      <Lead>{L.cardsLead({ n: num(recap.retired) })}</Lead>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          flexDirection: 'row',
          gap: 2,
          height: 18,
          borderRadius: RADIUS.sm,
          overflow: 'hidden',
        }}
      >
        {bars
          .filter((b) => b.n > 0)
          .map((b) => (
            <View
              key={b.tier}
              style={{
                flexGrow: b.n,
                flexBasis: 0,
                minWidth: 6,
                backgroundColor: mix(CARD_TONES[b.tier].base, CARD_TONES[b.tier].shade, 0.6),
              }}
            />
          ))}
      </View>
      <Grid cols={3}>
        {bars.map((b) => {
          const sw = CARD_TONES[b.tier];
          return (
            <View
              key={b.tier}
              testID={`recap-card-tier-${b.tier}`}
              accessible
              accessibilityLabel={`${b.label} ${L.tierCount({ n: b.n })}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                opacity: b.n === 0 ? 0.45 : 1,
              }}
            >
              <View
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 3,
                  backgroundColor: sw.base,
                  borderWidth: 1,
                  borderColor: sw.line,
                }}
              />
              <Txt
                numberOfLines={1}
                style={{ fontSize: rem(FONT.label), flexShrink: 1, color: c.ink }}
              >
                {b.label}
              </Txt>
              <Txt num style={{ marginLeft: 'auto', fontSize: rem(FONT.body1) }}>
                {L.tierCount({ n: b.n })}
              </Txt>
            </View>
          );
        })}
      </Grid>
    </Card>
  );
}

/** 팀 경쟁 — 승 · 무 · 패 비율 막대와 기록 칸. */
function TeamSection({ recap }: { recap: Recap }) {
  const c = useColors();
  const t = recap.team;
  const sum = t ? recapTeamSummary(t) : null;
  return (
    <Card gap={10} testID="recap-team">
      <Sec>{L.secTeam}</Sec>
      {t && sum ? (
        <>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <Txt bold style={{ flex: 1, fontSize: rem(FONT.title3) }}>
              {t.name}
            </Txt>
            <Txt tone="muted" num style={{ fontSize: rem(FONT.body2) }}>
              {L.played({ n: num(sum.played) })}
            </Txt>
          </View>
          {sum.played > 0 ? (
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{
                flexDirection: 'row',
                gap: 2,
                height: 26,
                borderRadius: RADIUS.sm,
                overflow: 'hidden',
              }}
            >
              {(
                [
                  [t.wins, c.good],
                  [t.draws, mix(c.muted, c.surface, 0.7)],
                  [t.losses, c.bad],
                ] as const
              )
                .filter(([n]) => n > 0)
                .map(([n, bg]) => (
                  <View
                    key={bg}
                    style={{
                      flexGrow: n,
                      flexBasis: 0,
                      minWidth: 22,
                      backgroundColor: bg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Txt num style={{ color: '#ffffff', fontSize: rem(FONT.body2) }}>
                      {String(n)}
                    </Txt>
                  </View>
                ))}
            </View>
          ) : null}
          <Grid cols={2}>
            <Stat
              label={O.statRecord}
              value={recordText({ w: t.wins, d: t.draws, l: t.losses })}
              testID="recap-stat-record"
            />
            <Stat label={L.winRate} value={`${sum.winRate}%`} testID="recap-stat-win-rate" />
            <Stat
              label={teamScoreLabel(recap.season, L, 'rating')}
              value={num(t.rating)}
              testID="recap-stat-rating"
            />
            <Stat label={L.goals} value={num(t.goalsFor)} testID="recap-stat-team-goals" />
            {t.goalsAgainst !== null ? (
              <Stat
                label={L.goalsAgainst}
                value={num(t.goalsAgainst)}
                testID="recap-stat-goals-against"
              />
            ) : null}
            {sum.goalDiff !== null ? (
              <Stat label={L.goalDiff} value={signed(sum.goalDiff)} testID="recap-stat-goal-diff" />
            ) : null}
            <Stat label={L.bestStreak} value={num(t.bestStreak)} testID="recap-stat-streak" />
            {t.bestMargin ? (
              <Stat
                label={L.bestMargin}
                value={L.marginGoals({ n: t.bestMargin })}
                testID="recap-stat-best-margin"
              />
            ) : null}
          </Grid>
        </>
      ) : (
        <Txt tone="muted" style={{ fontSize: rem(FONT.body2) }}>
          {L.noTeam}
        </Txt>
      )}
    </Card>
  );
}

/** 시즌 순위 — 팀 · 업적 · 명예의 전당, 상위 몇 %인지 막대로. */
function Ranks({ recap }: { recap: Recap }) {
  const c = useColors();
  const rows = recapRanks(recap);
  if (rows.length === 0) return null;
  return (
    <Card gap={12} testID="recap-section-ranks">
      <Sec>{L.secRanks}</Sec>
      {rows.map((r) => (
        <View
          key={r.key}
          testID={`recap-rank-${r.key}`}
          accessible
          accessibilityLabel={`${r.label} ${rankLine(r.rank, r.total)}`}
          style={{ gap: 6 }}
        >
          <Txt style={{ fontSize: rem(FONT.body2) }}>{r.label}</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
            <Txt num style={{ flex: 1, minWidth: 0, fontSize: rem(FONT.title3) }}>
              {rankText(r.rank, r.total)}
            </Txt>
            {r.pct !== null ? (
              <View
                style={{
                  paddingVertical: 2,
                  paddingHorizontal: 8,
                  borderRadius: RADIUS.pill,
                  backgroundColor: r.hot ? mix(c.accent, c.surface, 0.18) : c.surface2,
                }}
              >
                <Txt
                  style={{
                    fontSize: rem(FONT.caption),
                    fontWeight: '700',
                    color: r.hot ? c.accentText : c.muted,
                  }}
                >
                  {L.topPct({ pct: r.pct })}
                </Txt>
              </View>
            ) : null}
          </View>
          <View
            style={{ height: 6, borderRadius: 3, backgroundColor: c.surface2, overflow: 'hidden' }}
          >
            <View
              style={{
                height: '100%',
                borderRadius: 3,
                width: `${r.meter}%`,
                backgroundColor: c.accent,
              }}
            />
          </View>
        </View>
      ))}
      {recap.achievements ? (
        <Txt tone="muted" style={{ fontSize: rem(FONT.body2) }}>
          {`${L.achScore} ${num(recap.achievements.score)} · ${L.achDone({ n: recap.achievements.done })}`}
        </Txt>
      ) : null}
    </Card>
  );
}

/** T-11-372 시즌 특별 카드(모든 구단주) — 개인상 셋 다음에 베스트 11, 내 선수는 강조 테두리(웹 SeasonRecap specials). */
function Specials({ recap }: { recap: Recap }) {
  const c = useColors();
  const best = recap.seasonBest ?? [];
  if (best.length === 0) return null;
  const mine = new Set(best.filter((x) => x.mine).map((x) => x.card.careerId)).size;
  return (
    <Card gap={10} testID="recap-section-specials">
      <Sec>{L.secSpecials}</Sec>
      <Lead>{L.specialsLead}</Lead>
      {mine > 0 ? (
        <Txt testID="recap-specials-mine" style={{ fontWeight: '700' }}>
          {L.specialsMineCount({ n: mine })}
        </Txt>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, columnGap: 8 }}>
        {best.map((x) => (
          <View
            key={`${x.special.kind}:${x.card.careerId}`}
            testID={`recap-special-${x.special.kind}`}
            style={{
              width: 74,
              alignItems: 'center',
              gap: 3,
              borderRadius: 6,
              borderWidth: x.mine ? 2 : 0,
              borderColor: c.accent,
              padding: x.mine ? 1 : 3,
            }}
          >
            <PlayerCard
              compact
              animate={false}
              code={detailPosOf(x.card)}
              cell={{
                name: playerName(x.card.publicName, x.card.pos, null),
                careerId: x.card.careerId,
                look: x.card.look,
                nation: x.card.nation,
                season: x.card.season,
                rating: x.card.peak,
                number: x.card.number,
                legendScore: x.card.legendScore,
                specials: [x.special],
                youth: false,
              }}
            />
            {x.mine ? (
              <Txt style={{ color: c.accent, fontSize: rem(0.7), fontWeight: '700' }}>
                {L.specialsMine}
              </Txt>
            ) : null}
          </View>
        ))}
      </View>
    </Card>
  );
}
