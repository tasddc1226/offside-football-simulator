import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { RetiredLookButton } from './RetiredLookButton';
import { retiredTitleOf } from '@offside/app-core/retiredTitle';
// 은퇴 리포트 본문(웹 LegendReport.svelte). 은퇴 직후 화면(Retired) · 명예의 전당 상세(Legend) · 공유 링크(Shared)가
// 함께 쓴다 — 진행 중 세이브(G)든 저장된 스냅샷이든 LegendView 하나로 그린다.
// T-10-062: 정보 나열 대신 한 편의 엔딩 크레딧처럼 — 타이틀 → 통산 기록 → 클럽별 챕터(우승·이정표·이야기) →
// 대표팀 → 우승·수상 롤 → 마지막 휘슬. 사용자가 스크롤해 내려가는 대로 장면이 화면에 들어올 때 하나씩 올라온다
// (credit.tsx Reveal). 점수 구성·시즌별 표는 맨 아래 '자세히 보기'에 접어 둔다.
import { WALL_OF_HONOR_TITLE_ID } from '@offside/contracts/hof-rules';
import { retirementPotentialNote } from '@offside/app-core/potential-view';
import { potentialFlowLines, potentialSeedLines } from '@offside/app-core/potential-flow';
import { gamePotentialText as P } from '@offside/app-core/i18n/ko/gamePotential';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSnapshot } from 'valtio';
import { legendScoreBreakdown, legendTitle } from '@offside/game/season';
import {
  careerChapters,
  careerClubs,
  nationalEvents,
  honoursRoll,
  awardsRoll,
  type ChapterEvent,
  type HonourLine,
} from '@offside/game/retirement-report';
import { POS_LABEL } from '@offside/game/pos-label';
import { fmtValue, seasonLabelOf, totals } from '@offside/app-core/format';
import { EVENT_ICON, yearsOf } from '@offside/app-core/legendReport';
import { legendText as L } from '@offside/app-core/i18n/ko/legend';
import { gameTrophyText as GT } from '@offside/app-core/i18n/ko/gameTrophy';
import { TrophyYears } from '../game/TrophyTab';
import { peakValue, retireValue } from '@offside/contracts/market-value';
import { titleById } from '@offside/game/titles';
import type { LegendView } from '@offside/app-core/state';
import { CareerTab } from '../../components/CareerTab';
import { CountUp } from '../../components/CountUp';
import { ValueChart } from '../../components/ValueChart';
import { appState, pickedTitles, prefs, rnResults } from '../../store';
import { go } from '../../game/nav';
import { hofStart } from '@offside/app-core/state';
import { raiserLabel } from '@offside/app-core/hofRaiser';
import { FACE_ABBR, GK_ABBR } from '@offside/game/attributes';
import { useColors } from '../../theme/useColors';
import { DISPLAY, rem } from '../../theme/type';
import { Card } from '../../ui/Card';
import { PixelAvatar } from '../../ui/PixelAvatar';
import { Press } from '../../ui/Press';
import { scrollToView } from '../../ui/scroll';
import { Txt } from '../../ui/Txt';
import { ClubMark } from '../../ui/ClubBadge';
import { LinearGradient } from 'expo-linear-gradient';
import { Pop, POP, Reveal, useProgress, useRevealed } from './credit';
import { FilmBackdrop, FilmPill, FText, H2, Kicker, useFilm } from './film';
import { gradeTier } from '@offside/app-core/reveal';
import { loadKey, saveKey } from '@offside/game/storage';
import { RevealGrade } from '../../components/RevealFx';
import { LateCredits } from './LateCredits';
import { tn } from '@offside/game/i18n/names';
import { NATION_BY_CODE, flagOf } from '@offside/contracts/nations';
import { avatarWidth, retiredAvatarSpec } from '@offside/game/avatar';
import { playSfx } from '../../platform/sfx';

// end: 리포트 맨 아래(다음 행동 버튼 등).
/** T-11-371 은퇴 때 실제 잠재력 공개 연출 — 장면이 화면에 올라온 뒤 시작한다. */
function PotGrade({ real }: { real: string }) {
  const f = useFilm();
  const run = useRevealed();
  return (
    <RevealGrade
      grade={real}
      text={real}
      tier={gradeTier(real)}
      run={run}
      testID="legend-pot-grade"
      hotColor={f.gold}
      style={{ color: f.gold, fontFamily: DISPLAY[700], fontSize: rem(4), lineHeight: rem(4) }}
    />
  );
}

const POT_SEEN = 'ft_reveal_pot';

/** fresh: 은퇴 직후 화면의 커리어 id — 그 커리어를 처음 볼 때만 실제 잠재력 공개 연출(T-11-371). */
export function LegendReport({
  v,
  end,
  fresh,
}: {
  v: LegendView;
  end?: ReactNode;
  fresh?: string | undefined;
}) {
  const [potFx] = useState(() => {
    const on = !!fresh && loadKey<string>(POT_SEEN) !== fresh;
    if (on) {
      saveKey(POT_SEEN, fresh);
      // T-11-738 이 커리어를 처음 볼 때 한 번 — 풀타임 휘슬.
      playSfx('fulltime');
    }
    return on;
  });
  const c = useColors();
  const f = useFilm();
  const { width, height } = useWindowDimensions();
  // 같은 선수면 모습을 다시 만들지 않는다(PixelAvatar는 memo라 다시 그리지 않는다).
  const avatar = useMemo(
    () => (v.avatarId ? retiredAvatarSpec(v.avatarId, v.age, v.avatarLook) : null),
    [v.avatarId, v.age, v.avatarLook],
  );
  const { motionOK } = useSnapshot(prefs);
  const rs = useSnapshot(rnResults);
  const pk = useSnapshot(pickedTitles);
  const d = v.d;
  const back = v.pos === 'GK' || v.pos === 'DF';
  const t = d ? totals(d) : null;
  const ownId = v.own?.id;
  const main = titleById(retiredTitleOf(v.own ? (ownId ?? '') : undefined, v.title, pk));

  // T-11-297 키운 구단주 칩 — 누르면 기록실 구단주 프로필(가장 최근 팀 id로 연다). 팀이 없으면 이름만.
  const raiser = raiserLabel(v.raiser);
  const raiserTeam = v.raiser?.teamId ?? null;
  const openRaiser = () => {
    if (!raiserTeam) return;
    appState.hof = { ...hofStart(), tab: 'teams', team: raiserTeam, owner: true };
    go('hof');
  };
  // T-11-297 최고 시점 능력치 6개 — 카드와 같은 순서·약어(GK는 골키퍼 약어). 가장 높은 둘을 금색으로.
  const attrKeys =
    v.pos === 'GK'
      ? (['def', 'phy', 'pas', 'pac', 'sho', 'dri'] as const)
      : (['pac', 'sho', 'dri', 'pas', 'def', 'phy'] as const);
  const attrAbbr = v.pos === 'GK' ? GK_ABBR : FACE_ABBR;
  const attrs = v.attrs ?? null;
  const topAttrs = new Set(
    attrs ? [...attrKeys].sort((x, y) => attrs[y] - attrs[x]).slice(0, 2) : [],
  );

  const chapters = d ? careerChapters(d) : [];
  /** 거쳐 간 구단 엠블럼 줄(웹 .film-clubs) — 은퇴 가치와 통산 기록 사이에서 커리어를 한눈에. */
  const clubs = d ? careerClubs(d) : [];
  const country = v.nation ? NATION_BY_CODE.get(v.nation) : undefined;
  const national = d ? nationalEvents(d) : [];
  const caps = d ? d.nat.caps : v.totals.caps;
  const honours = d ? honoursRoll(d.trophies) : [];
  // T-11-888 세계 개인상(발롱도르 등)은 횟수와 상관없이 먼저, 나머지는 많이 받은 순으로 8개까지.
  const awardRoll = d ? awardsRoll(d.awards) : { list: [], more: 0 };
  const awards = awardRoll.list;
  const span = d?.career.length ? `${d.career[0]!.year} — ${d.career.at(-1)!.year}` : null;
  const breakdown = d ? legendScoreBreakdown(d) : null;
  // T-10-100 은퇴 가치: 가장 비쌌던 세 시즌 몸값 평균에 레전드 점수만큼 웃돈.
  const worth = d ? retireValue(d.career, v.score) : 0;
  const peakV = d ? peakValue(d.career) : null;
  const maxAbs = breakdown ? Math.max(1, ...breakdown.items.map((i) => Math.abs(i.value))) : 1;

  // ───────── 스크롤 크레딧 ─────────
  // 장면이 화면 아래쪽 15%를 넘어 들어오면 한 번 올라온다(credit.tsx). 동작 줄이기면 처음부터 다 보인다.
  const playing = motionOK;
  /** 숫자를 세기 시작할 장면들(통산 기록·A매치)과, 스크롤 안내를 거둘 첫 장면(여정). */
  const [seen, setSeen] = useState({ highlights: false, national: false, journey: false });
  const see = (key: keyof typeof seen) => () => setSeen((s) => ({ ...s, [key]: true }));
  const [more, setMore] = useState(false);
  // T-11-695 은퇴 뒤에도 연도별 우승 목록을 본다. 크레딧(이름 ×횟수)은 그대로 두고 아래에서 펼친다.
  const [byYear, setByYear] = useState(false);
  // T-11-439 점수 아래 자세히: 맨 아래 접힌 점수 구성을 펼치고 그리로 내려간다.
  const moreRef = useRef<View>(null);
  function openMore() {
    setMore(true);
    requestAnimationFrame(() => scrollToView(moreRef.current, motionOK));
  }

  // ───────── T-10-076 영구결번 ─────────
  // 결번 배지만 여기서 그린다(세리머니는 LateCredits → RetiredNumberCredit). 내 선수는 이번 접속에서 받은 심사 결과
  // (이름 공개 직후 등)를 먼저 본다.
  const rnId = v.own?.id ?? v.shareId;
  const rnv = rnId && rnId in rs ? rs[rnId] : v.rn;
  const rnGranted = rnv?.kind === 'granted' ? rnv : null;

  const nameSize = Math.min(rem(4.5), Math.max(rem(2.75), width * 0.14));

  return (
    <>
      <FilmBackdrop>
        <Reveal
          now
          style={{ minHeight: height - 170, justifyContent: 'center', paddingVertical: 8 }}
        >
          <View
            testID="credit-player"
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              flexGrow: 1,
              paddingBottom: playing ? 72 : 0,
            }}
          >
            {/* T-11-122 은퇴식 정장 차림의 도트 선수. 옛 로컬 기록도 같은 기본 얼굴을 다시 그린다. */}
            {avatar ? <PixelAvatar spec={avatar} width={avatarWidth(width)} /> : null}
            {v.canEditLook && v.avatarId ? <RetiredLookButton v={v} /> : null}
            <Kicker>{`Full Time${v.number != null ? ` · No.${v.number}` : ''}`}</Kicker>
            <FText
              accessibilityRole="header"
              center
              style={{
                fontFamily: DISPLAY[700],
                fontSize: nameSize,
                lineHeight: nameSize * 0.95,
                letterSpacing: -nameSize * 0.01,
                marginTop: 4,
              }}
            >
              {country ? (
                <Text testID="legend-nation" style={{ fontSize: nameSize * 0.6 }}>
                  {`${flagOf(country.code)} `}
                </Text>
              ) : null}
              {v.name}
            </FText>
            <FText tone="muted" size={0.875} center>
              {tn(POS_LABEL[v.pos])}
              {span ? ` · ${span}` : ''} · {L.retiredAge({ age: v.age })}
            </FText>
            {raiser ? (
              <Press
                testID="legend-raiser"
                disabled={!raiserTeam}
                accessibilityRole={raiserTeam ? 'button' : 'text'}
                accessibilityLabel={
                  raiserTeam ? L.raiserOpen({ owner: raiser }) : `${L.raiserLabel} ${raiser}`
                }
                onPress={openRaiser}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  minHeight: 32,
                  marginTop: 2,
                  paddingVertical: 2,
                  paddingHorizontal: 12,
                  borderRadius: RADIUS.pill,
                  borderWidth: 1,
                  borderColor: f.line,
                  backgroundColor: 'rgba(238,244,239,0.06)',
                }}
              >
                <FText tone="muted" size={0.75}>
                  {L.raiserLabel}
                </FText>
                <FText size={0.8125} style={{ fontWeight: '700' }}>
                  {raiser}
                </FText>
                {raiserTeam ? (
                  <FText tone="gold" size={0.8125}>
                    ›
                  </FText>
                ) : null}
              </Press>
            ) : null}
            <View style={{ alignItems: 'center', marginTop: 14 }}>
              <FText
                tone="gold"
                display={700}
                size={4}
                lh={1}
                accessibilityLabel={L.scoreLabel({ score: v.score })}
              >
                <CountUp value={v.score} animate={playing} ms={1800} />
              </FText>
              <FText
                tone="muted"
                size={0.6875}
                ls={0.08}
                style={{ textTransform: 'uppercase' }}
                importantForAccessibility="no"
              >
                {L.scoreTitle}
              </FText>
              {d ? (
                <Press
                  testID="legend-score-more"
                  accessibilityRole="button"
                  accessibilityLabel={L.scoreMoreLabel}
                  onPress={openMore}
                  style={{ paddingVertical: 8, paddingHorizontal: 12 }}
                >
                  <FText tone="muted" size={0.8125} style={{ textDecorationLine: 'underline' }}>
                    {L.scoreMore}
                  </FText>
                </Press>
              ) : null}
            </View>
            {worth > 0 ? (
              <Pop
                on={playing}
                delay={1500}
                style={{ alignItems: 'center', marginTop: 10, gap: 2 }}
              >
                <View testID="legend-value" style={{ alignItems: 'center', gap: 2 }}>
                  <FText tone="muted" size={0.75}>
                    {L.worth}
                  </FText>
                  <FText display={700} size={1.75} lh={1.1}>
                    {fmtValue(worth)}
                  </FText>
                  {peakV ? (
                    <FText tone="muted" size={0.75} center>
                      {L.peakValue({
                        value: fmtValue(peakV.value),
                        season: seasonLabelOf(peakV.row),
                        club: tn(peakV.row.club),
                      })}
                    </FText>
                  ) : null}
                </View>
              </Pop>
            ) : null}
            <Pop
              on={playing}
              delay={1500}
              style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}
            >
              <FilmPill gold>{legendTitle(v.score, v.dpos)}</FilmPill>
              {main && (main.cat !== 'legend' || main.id === WALL_OF_HONOR_TITLE_ID) ? (
                <FilmPill testID="legend-title">{`‘${main.name}’`}</FilmPill>
              ) : null}
              <FilmPill>{L.peakOvr({ peak: v.peak })}</FilmPill>
              {rnGranted ? (
                <FilmPill
                  rn
                  testID="legend-rn-pill"
                  label={L.rnPillTitle({ club: tn(rnGranted.club), number: rnGranted.number })}
                >
                  {L.rnPill({ club: tn(rnGranted.club), number: rnGranted.number })}
                </FilmPill>
              ) : null}
            </Pop>
            {clubs.length ? (
              <Pop on={playing} delay={1500} style={{ marginTop: 8 }}>
                <View
                  testID="legend-clubs"
                  accessible
                  accessibilityLabel={`${L.clubsLabel}: ${clubs.map((k) => tn(k.club)).join(', ')}`}
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    justifyContent: 'center',
                    rowGap: 10,
                    columnGap: 4,
                  }}
                >
                  {clubs.map((k, i) => (
                    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      {i ? (
                        <FText tone="muted" size={1} style={{ marginBottom: 16 }}>
                          ›
                        </FText>
                      ) : null}
                      <View style={{ width: 64, alignItems: 'center', gap: 4 }}>
                        <ClubMark name={k.club} id={k.clubId} size={34} />
                        <FText tone="muted" size={0.6875} numberOfLines={1}>
                          {tn(k.club)}
                        </FText>
                      </View>
                    </View>
                  ))}
                </View>
              </Pop>
            ) : null}
            {/* 통산 기록은 레전드 점수 바로 아래(첫 화면에서 한눈에). */}
            <Reveal
              onSeen={see('highlights')}
              testID="credit-highlights"
              style={{ alignSelf: 'stretch', marginTop: 18 }}
            >
              <View
                accessibilityLabel={L.statsLabel}
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  borderTopWidth: 1,
                  borderBottomWidth: 1,
                  borderColor: f.line,
                  paddingVertical: 18,
                  rowGap: 18,
                }}
              >
                <Stat
                  label={L.statSeasons}
                  value={d ? d.career.length : 0}
                  run={seen.highlights}
                  playing={playing}
                />
                <Stat
                  label={L.statApps}
                  value={t ? t.p : v.totals.apps}
                  run={seen.highlights}
                  playing={playing}
                />
                {back && t ? (
                  <>
                    <Stat
                      label={L.statCleanSheets}
                      value={t.cs}
                      run={seen.highlights}
                      playing={playing}
                    />
                    <Stat
                      label={L.statGaPoints}
                      value={t.g + t.a}
                      run={seen.highlights}
                      playing={playing}
                    />
                  </>
                ) : (
                  <>
                    <Stat
                      label={L.statGoals}
                      value={t ? t.g : v.totals.goals}
                      run={seen.highlights}
                      playing={playing}
                    />
                    <Stat
                      label={L.statAssists}
                      value={t ? t.a : v.totals.assists}
                      run={seen.highlights}
                      playing={playing}
                    />
                  </>
                )}
                <Stat label={L.statCaps} value={caps} run={seen.highlights} playing={playing} />
                <Stat
                  label={L.statTrophies}
                  value={v.totals.trophies}
                  run={seen.highlights}
                  playing={playing}
                />
                <Stat
                  label={L.statBallon}
                  value={v.totals.ballon}
                  run={seen.highlights}
                  playing={playing}
                />
              </View>
            </Reveal>
            {attrs ? (
              <Reveal testID="legend-attrs" style={{ alignSelf: 'stretch', marginTop: 16 }}>
                <View
                  accessibilityLabel={L.peakAttrsTitle}
                  style={{ alignItems: 'center', gap: 10 }}
                >
                  <Kicker>{L.peakAttrsTitle}</Kicker>
                  <View style={{ flexDirection: 'row', gap: 6, alignSelf: 'stretch' }}>
                    {attrKeys.map((k) => {
                      const top = topAttrs.has(k);
                      return (
                        <View
                          key={k}
                          testID={`legend-attr-${k}`}
                          style={{
                            flex: 1,
                            alignItems: 'center',
                            gap: 2,
                            paddingVertical: 8,
                            paddingHorizontal: 2,
                            borderRadius: RADIUS.sm,
                            borderWidth: 1,
                            borderColor: top ? f.gold : f.line,
                            backgroundColor: 'rgba(238,244,239,0.05)',
                          }}
                        >
                          <FText tone="muted" size={0.6875} ls={0.08}>
                            {attrAbbr[k]}
                          </FText>
                          <FText display={700} size={1.375} lh={1.05} tone={top ? 'gold' : 'ink'}>
                            {String(attrs[k])}
                          </FText>
                        </View>
                      );
                    })}
                  </View>
                  <FText tone="muted" size={0.8125} center>
                    {L.peakAttrsNote}
                  </FText>
                </View>
              </Reveal>
            ) : null}
            {!d ? (
              <FText tone="muted" size={0.8125} center>
                {L.noDetailNote}
              </FText>
            ) : null}
            {playing && !seen.journey ? <ScrollCue /> : null}
          </View>
        </Reveal>

        {chapters.length ? (
          <>
            <Reveal onSeen={see('journey')} testID="credit-journey" style={{ marginBottom: -20 }}>
              <View style={{ alignItems: 'center' }}>
                <Kicker>The Journey</Kicker>
                <H2>{L.journeyTitle}</H2>
              </View>
            </Reveal>
            <View>
              {chapters.map((ch, i) => (
                <Reveal key={i} testID={`credit-journey-${i}`}>
                  <Chapter last={i === chapters.length - 1}>
                    <FText display={600} size={1.125} tone="gold" ls={0.06}>
                      {ch.from}
                      {ch.to !== ch.from ? ` — ${ch.to}` : ''}
                    </FText>
                    <View
                      accessibilityRole="header"
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        marginTop: 2,
                        marginBottom: 4,
                      }}
                    >
                      <ClubMark name={ch.club} id={ch.clubId} size={24} />
                      <FText display={700} size={2} lh={1.05} style={{ flexShrink: 1 }}>
                        {tn(ch.club)}
                      </FText>
                    </View>
                    <FText tone="muted" size={0.8125}>
                      {L.chapterMeta({
                        leagues: ch.leagues.map(tn).join(' → '),
                        ageFrom: ch.ageFrom,
                        ageTo: ch.ageTo,
                        seasons: ch.seasons,
                      })}
                    </FText>
                    <View
                      style={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        columnGap: 14,
                        rowGap: 4,
                        marginTop: 8,
                      }}
                    >
                      <ChStat n={ch.apps} label={L.statApps} />
                      {back ? <ChStat n={ch.cs} label={L.statCleanSheets} /> : null}
                      <ChStat n={ch.goals} label={L.statGoals} />
                      <ChStat n={ch.assists} label={L.statAssists} />
                    </View>
                    {ch.events.length ? (
                      <Events list={ch.events} style={{ marginTop: 14 }} />
                    ) : null}
                  </Chapter>
                </Reveal>
              ))}
            </View>
          </>
        ) : null}

        {/* T-10-106 여정 다음에 몸값 흐름: 클럽을 옮겨 다닌 이야기를 숫자 하나의 곡선으로 되짚는다. */}
        {d && peakV ? (
          <Reveal testID="credit-value">
            <View style={{ alignItems: 'center' }}>
              <Kicker>Market Value</Kicker>
              <H2>{L.valueTitle}</H2>
              <ValueScene rows={d.career} />
            </View>
          </Reveal>
        ) : null}

        {caps > 0 || national.length ? (
          <Reveal onSeen={see('national')} testID="credit-national">
            <View style={{ alignItems: 'center' }}>
              <Kicker>For the Country</Kicker>
              <H2>{L.nationalTitle}</H2>
              <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'baseline' }}>
                <FText display={700} size={2.75} lh={1.55} tone="gold" style={{ marginRight: 4 }}>
                  <CountUp value={caps} animate={playing} run={seen.national} />
                </FText>
                <FText tone="muted" size={0.875}>
                  {L.statCaps}
                </FText>
              </View>
              {d?.nat.goals !== undefined ? (
                <FText
                  tone="muted"
                  size={0.9375}
                  testID="nat-ga"
                  style={{ marginTop: 2, fontVariant: ['tabular-nums'] }}
                >
                  {L.natGa({ goals: d.nat.goals, assists: d.nat.assists ?? 0 })}
                </FText>
              ) : null}
              {national.length ? (
                <Events
                  list={national}
                  style={{ marginTop: 14, width: '100%', maxWidth: 320, alignSelf: 'center' }}
                />
              ) : null}
            </View>
          </Reveal>
        ) : null}

        {honours.length || awards.length ? (
          <Reveal testID="credit-honours">
            <View style={{ gap: 10 }}>
              {honours.length ? (
                <>
                  <View style={{ alignItems: 'center', gap: 0 }}>
                    <Kicker>Honours</Kicker>
                    <H2 style={{ marginBottom: 8 }}>{L.honoursTitle}</H2>
                  </View>
                  <RollLines list={honours} from={0} />
                  {d ? (
                    <>
                      <Press
                        testID="honours-by-year"
                        accessibilityRole="button"
                        accessibilityState={{ expanded: byYear }}
                        onPress={() => setByYear((x) => !x)}
                        style={{
                          alignSelf: 'center',
                          marginTop: 6,
                          paddingVertical: 8,
                          paddingHorizontal: 14,
                          borderRadius: RADIUS.pill,
                          borderWidth: 1,
                          borderColor: f.line,
                        }}
                      >
                        <FText bold size={0.875}>
                          {byYear ? GT.byYearClose : GT.byYear}
                        </FText>
                      </Press>
                      {byYear ? (
                        <View
                          testID="honours-by-year-list"
                          style={{
                            paddingHorizontal: 14,
                            paddingVertical: 4,
                            borderRadius: RADIUS.md,
                            borderWidth: 1,
                            borderColor: f.line,
                            backgroundColor: 'rgba(255,255,255,0.04)',
                          }}
                        >
                          <TrophyYears
                            items={d.trophies}
                            still
                            bare
                            film={{ ink: f.ink, muted: f.muted, line: f.line, accent: f.gold }}
                          />
                        </View>
                      ) : null}
                    </>
                  ) : null}
                </>
              ) : null}
              {awards.length ? (
                <>
                  <Kicker style={{ textAlign: 'center', marginTop: 26 }}>Individual Awards</Kicker>
                  <RollLines list={awards} from={honours.length} />
                  {awardRoll.more ? (
                    <FText
                      testID="legend-awards-more"
                      tone="muted"
                      size={0.875}
                      lh={1.35}
                      style={{ textAlign: 'center', marginTop: 4 }}
                    >
                      {L.awardsMore({ n: awardRoll.more })}
                    </FText>
                  ) : null}
                </>
              ) : null}
            </View>
          </Reveal>
        ) : null}

        {v.pot ? (
          <Reveal testID="credit-pot">
            <View testID="legend-pot" style={{ alignItems: 'center', gap: 4 }}>
              <Kicker>Scout Report</Kicker>
              <FText tone="muted" size={0.9375} center>
                {L.potTitle}
              </FText>
              {potFx ? (
                <PotGrade real={v.pot.real} />
              ) : (
                <FText tone="gold" display={700} size={4} lh={1}>
                  {v.pot.real}
                </FText>
              )}
              <FText tone="muted" size={0.9375} center>
                {L.potLine({ value: v.pot.value })}
              </FText>
              <FText tone="muted" size={0.9375} center>
                {retirementPotentialNote()}
              </FText>
              <View
                testID="legend-ach"
                style={{
                  marginTop: 14,
                  paddingVertical: 12,
                  paddingHorizontal: 20,
                  borderWidth: 1,
                  borderColor: f.line,
                  borderRadius: RADIUS.md,
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <FText tone="muted" size={0.8125}>
                  {L.peakOvrLabel}
                </FText>
                <FText display={700} size={2} lh={1.05}>
                  {v.peak}
                </FText>
              </View>
              {v.flow ? (
                <View testID="legend-flow" style={{ marginTop: 10, alignItems: 'center', gap: 2 }}>
                  <FText bold size={0.875}>
                    {P.flowTitle}
                  </FText>
                  {potentialFlowLines(v.flow, v.pot).map((line) => (
                    <FText key={line} size={0.875} center>
                      {line}
                    </FText>
                  ))}
                  {potentialSeedLines(v.flow).map((line) => (
                    <FText key={line} tone="muted" size={0.75} center>
                      {line}
                    </FText>
                  ))}
                </View>
              ) : null}
            </View>
          </Reveal>
        ) : null}

        {d || rnGranted || v.wallOfHonor ? <LateCredits v={v} rn={rnv} /> : null}

        <Reveal id="finale" testID="credit-finale">
          <Finale v={v} />
        </Reveal>
      </FilmBackdrop>

      {d ? (
        // 펼칠 때만 그린다(시즌별 표가 길다).
        <View ref={moreRef} collapsable={false}>
          <Card>
            <Press
              scale={0.985}
              onPress={() => setMore(!more)}
              accessibilityState={{ expanded: more }}
              style={{ paddingVertical: 4 }}
            >
              <Txt style={{ fontWeight: '600', fontSize: rem(FONT.body2) }}>
                {more ? '▾' : '▸'} {L.moreSummary}
              </Txt>
            </Press>
            {more && breakdown ? (
              <View style={{ gap: 10, marginBottom: 18 }}>
                <Txt v="h2" accessibilityRole="header">
                  {L.breakdownTitle}
                </Txt>
                <Txt v="xs" tone="muted">
                  {L.breakdownNote}
                </Txt>
                <View style={{ gap: 6 }}>
                  {breakdown.items.map((it, i) => (
                    <View key={it.key}>
                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          paddingVertical: 6,
                          borderTopWidth: i ? 1 : 0,
                          borderTopColor: c.line,
                        }}
                      >
                        <Txt v="sm">{it.label}</Txt>
                        <Txt
                          style={{
                            fontFamily: DISPLAY[700],
                            fontSize: rem(FONT.body),
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {Math.round(it.value)}
                        </Txt>
                      </View>
                      <View
                        style={{
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: c.surface2,
                          overflow: 'hidden',
                          marginTop: -2,
                        }}
                      >
                        <View
                          style={{
                            height: '100%',
                            backgroundColor: c.accent,
                            width: `${Math.round((Math.abs(it.value) / maxAbs) * 100)}%`,
                          }}
                        />
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            {more ? <CareerTab s={d} chart={false} /> : null}
          </Card>
        </View>
      ) : null}
      {end ? <View style={{ gap: 14 }}>{end}</View> : null}
    </>
  );
}

/** 통산 기록 한 칸(웹 .film-stats div: 3열). */
function Stat({
  label,
  value,
  run,
  playing,
}: {
  label: string;
  value: number;
  run: boolean;
  playing: boolean;
}) {
  return (
    <View style={{ width: '33.333%', alignItems: 'center' }}>
      <FText display={700} size={2} lh={1.05}>
        <CountUp value={value} animate={playing} run={run} />
      </FText>
      <FText tone="muted" size={0.75}>
        {label}
      </FText>
    </View>
  );
}

/** 스크롤 안내(웹 .film-cue): 화살표가 위아래로 까딱인다. 첫 장면(여정)이 올라오면 거둔다. */
function ScrollCue() {
  const f = useFilm();
  const [p] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const ease = Easing.inOut(Easing.ease);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(p, { toValue: 1, duration: 800, easing: ease, useNativeDriver: true }),
        Animated.timing(p, { toValue: 0, duration: 800, easing: ease, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [p]);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 18, alignItems: 'center', gap: 4 }}
    >
      <FText tone="muted" size={0.75}>
        {L.scrollCue}
      </FText>
      <Animated.Text
        style={{
          fontSize: rem(FONT.title3),
          color: f.gold,
          transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [0, 6] }) }],
        }}
      >
        ↓
      </Animated.Text>
    </View>
  );
}

/** 챕터 레일: 왼쪽 세로선 위에 클럽마다 금색 점 하나. 장면이 올라오면 선이 위에서 아래로 그려진다. */
function Chapter({ last, children }: { last: boolean; children: ReactNode }) {
  const f = useFilm();
  const revealed = useRevealed();
  const p = useProgress(revealed, 1100, { easing: Easing.bezier(0.3, 0.7, 0.3, 1) });
  return (
    <View style={{ paddingLeft: 26, paddingBottom: 34 }}>
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 5,
          top: 10,
          bottom: -10,
          width: 2,
          transformOrigin: 'top',
          transform: [{ scaleY: p }],
        }}
      >
        <LinearGradient
          colors={[f.gold, last ? 'rgba(240,180,55,0)' : f.line]}
          style={{ flex: 1 }}
        />
      </Animated.View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: -4,
          top: 2,
          width: 20,
          height: 20,
          borderRadius: RADIUS.sm,
          backgroundColor: f.goldRing,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View style={{ width: 12, height: 12, borderRadius: RADIUS.xs, backgroundColor: f.gold }} />
      </View>
      {children}
    </View>
  );
}

function ChStat({ n, label }: { n: number; label: string }) {
  return (
    <FText tone="muted" size={0.8125}>
      <FText display={700} size={1.125} style={{ marginRight: 2 }}>
        {n}
      </FText>
      {label}
    </FText>
  );
}

/** 챕터·대표팀의 사건 줄(웹 .ch-events): 한 줄씩 밀려 들어온다. */
function Events({ list, style }: { list: ChapterEvent[]; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ gap: 8 }, style]}>
      {list.map((e, j) => (
        <EventLine key={j} e={e} j={j} />
      ))}
    </View>
  );
}

function EventLine({ e, j }: { e: ChapterEvent; j: number }) {
  const revealed = useRevealed();
  const p = useProgress(revealed, 600, { delay: j * 160 + 350, easing: Easing.out(Easing.ease) });
  return (
    <Animated.View
      style={{
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: 6,
        opacity: p,
        transform: [{ translateX: p.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) }],
      }}
    >
      <FText
        tone="gold"
        size={e.kind === 'trophy' ? 0.9375 : 0.75}
        style={{ width: 20, textAlign: 'center' }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {EVENT_ICON[e.kind]}
      </FText>
      <FText
        size={0.875}
        lh={1.4}
        tone={e.kind === 'story' ? 'muted' : 'ink'}
        bold={e.kind === 'trophy'}
        italic={e.kind === 'story'}
        style={{ flex: 1 }}
      >
        {e.text}
        {e.years.length > 1 ? (
          <FText tone="gold" size={0.875} lh={1.4} bold={e.kind === 'trophy'}>
            {' '}
            ×{e.years.length}
          </FText>
        ) : null}
        <FText tone="muted" display={500} size={0.8125} lh={1.4}>
          {'   '}
          {yearsOf(e.years)}
        </FText>
      </FText>
    </Animated.View>
  );
}

/** 우승 연혁: 엔딩 크레딧처럼 가운데 선을 두고 왼쪽엔 이름(오른쪽 정렬), 오른쪽엔 연도. */
function RollLines({ list, from }: { list: HonourLine[]; from: number }) {
  return (
    <>
      {list.map((h, j) => (
        <RollLine key={h.name} h={h} i={from + j} />
      ))}
    </>
  );
}
function RollLine({ h, i }: { h: HonourLine; i: number }) {
  const revealed = useRevealed();
  const p = useProgress(revealed, 600, { delay: i * 90 + 200, easing: Easing.out(Easing.ease) });
  return (
    <Animated.View
      style={{
        flexDirection: 'row',
        alignItems: 'baseline',
        columnGap: 16,
        transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
      }}
    >
      <FText bold size={0.9375} lh={1.35} style={{ flex: 1, textAlign: 'right' }}>
        {tn(h.name)}
        {h.years.length > 1 ? ` ×${h.years.length}` : ''}
      </FText>
      <FText tone="muted" display={400} size={0.9375} ls={0.06} style={{ flex: 1 }}>
        {yearsOf(h.years)}
      </FText>
    </Animated.View>
  );
}

/** 몸값 흐름 장면: 장면이 올라온 뒤에 선을 긋는다. */
function ValueScene({ rows }: { rows: NonNullable<LegendView['d']>['career'] }) {
  const go = useRevealed();
  return (
    <View style={{ alignSelf: 'stretch', marginTop: 16 }}>
      <ValueChart rows={rows} film go={go} />
    </View>
  );
}

/** 마지막 휘슬. 'Full Time'은 장면이 올라오고 1초 뒤 튀어 오른다. */
function Finale({ v }: { v: LegendView }) {
  const f = useFilm();
  const revealed = useRevealed();
  const p = useProgress(revealed, 600, { delay: 1000, easing: POP });
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingTop: 36, paddingBottom: 8 }}>
      <ClubMark name={v.lastClub} id={v.lastClubId} size={56} />
      <Kicker>The Final Whistle</Kicker>
      <FText tone="muted" size={0.9375} lh={1.6} center style={{ marginTop: 6 }}>
        {L.finaleLine1({ age: v.age, club: tn(v.lastClub) })}
        {'\n'}
        {L.finaleLine2}
      </FText>
      <H2 size={1.75}>{L.thanks({ name: v.name })}</H2>
      <Animated.View
        style={{
          marginTop: 18,
          borderTopWidth: 1,
          borderBottomWidth: 1,
          borderColor: f.goldLine,
          paddingVertical: 6,
          transform: [{ scale: p }],
        }}
      >
        <FText
          tone="gold"
          display={700}
          size={2.5}
          lh={1.55}
          style={{ letterSpacing: rem(2.5) * 0.22, paddingLeft: rem(2.5) * 0.22 }}
        >
          Full Time
        </FText>
      </Animated.View>
    </View>
  );
}
