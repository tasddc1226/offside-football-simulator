import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { useSnapshot } from 'valtio';
import { OwnerArchive as Archive } from '@offside/app-core/ownerArchive';
import { ownerProfileText as L } from '@offside/app-core/i18n/ko/ownerProfile';
import { honorViews, recapCover } from '@offside/app-core/seasonRecap';
import { ownerTierOf } from '@offside/contracts/owner-tier';
import { tierName } from '@offside/app-core/ownerTier';
import { teamSeasonLabel } from '@offside/app-core/seasonName';
import { num } from '@offside/app-core/teamText';
import { EMBLEM_PALETTE } from '@offside/app-core/gradeEmblem';
import { appState, prefs } from '../../store';
import { go } from '../../game/nav';
import { rem } from '../../theme/type';
import { useColors } from '../../theme/useColors';
import { GradeEmblem } from '../../ui/GradeEmblem';
import { HonorEmblem } from '../../components/HonorEmblem';
import { CupHonors } from '../../components/CupHonors';
import { Btn, Card, Press, Txt } from '../../ui';
import { RecapCover } from './recap/RecapCover';
import SeasonRecap from './SeasonRecap';
import { SeasonStory } from './story/SeasonStory';
import { hasStory } from '@offside/app-core/seasonStory';
import { seasonStoryText as S } from '@offside/app-core/i18n/ko/seasonStory';
import { trackFunnel } from '../../analytics';
import { Skeleton } from '../../ui/Skeleton';

export function OwnerArchive() {
  const [archive] = useState(() => new Archive());
  const [state, setState] = useState(archive.state);
  const [storyOpen, setStoryOpen] = useState(false);
  const c = useColors();
  const { motionOK } = useSnapshot(prefs);
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const unsubscribe = archive.subscribe(setState);
    void archive.load(appState.honorsSeason);
    return () => {
      unsubscribe();
      archive.dispose();
    };
  }, [archive]);
  useEffect(() => {
    if (!motionOK) {
      opacity.setValue(1);
      return;
    }
    opacity.setValue(0);
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration: 160,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [state.season, motionOK, opacity]);
  const owner = state.data?.owner;
  const line = owner?.seasons.find((s) => s.season === state.season);
  const pending = state.data?.pendingSeasons.includes(state.season ?? -1);
  const closed =
    !pending &&
    line?.closed &&
    state.detail?.status === 'ready' &&
    state.detail.season === line.season
      ? state.detail.recap
      : null;
  const cover = closed ? recapCover(closed) : null;
  // T-11-1005 이야기로 보는 결산. 집계가 끝난 시즌만 열 수 있다.
  const story = closed && hasStory(closed) ? closed : null;
  const badges = honorViews(state.data?.honors.filter((h) => h.season === state.season) ?? []);
  const cups = owner?.cupHonors.filter((h) => h.season === state.season) ?? [];
  // T-11-489 서버가 시즌마다 정한 티어(시즌 2부터 상위 비율). 옛 응답이면 점수로 정한다.
  const tier =
    line?.tier !== undefined
      ? line.tier
      : line?.achScore == null
        ? null
        : ownerTierOf({ season: line.season, score: line.achScore });
  const small = { fontSize: rem(FONT.label) };
  useEffect(() => {
    if (state.detail?.status === 'ready') appState.recapNew = false;
  }, [state.detail]);
  if (state.loading) return <Skeleton rows={4} />;
  if (state.error)
    return (
      <Card gap={12} testID="archive-error">
        <Txt>{L.archiveError}</Txt>
        <Btn onPress={() => void archive.load(appState.honorsSeason)}>{L.retry}</Btn>
      </Card>
    );
  if (!owner) return null;
  return (
    <View style={{ gap: 16 }} testID="owner-archive">
      <View
        style={{
          flexDirection: 'row',
          paddingVertical: 14,
          borderTopWidth: 1,
          borderBottomWidth: 1,
          borderColor: c.line,
        }}
      >
        {[
          [L.statRetired, owner.stats.retired],
          [L.statRn, owner.stats.retiredNumbers],
          [L.archiveBadges, state.data?.honors.length ?? 0],
        ].map(([label, value]) => (
          <View key={label} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <Txt tone="muted" center style={small}>
              {label}
            </Txt>
            <Txt num={700} style={{ fontSize: rem(FONT.title2) }}>
              {num(Number(value))}
            </Txt>
          </View>
        ))}
      </View>
      <View
        accessibilityLabel={L.archiveChoose}
        style={{ gap: 4, flexDirection: 'row', flexWrap: 'wrap' }}
      >
        {[...owner.seasons].reverse().map((s) => (
          <Press
            key={s.season}
            testID={`archive-season-${s.season}`}
            accessibilityState={{ selected: state.season === s.season }}
            onPress={() => {
              appState.honorsSeason = s.season;
              void archive.select(s.season);
            }}
            style={{
              flexBasis: 78,
              flexGrow: 1,
              flexShrink: 1,
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 48,
              padding: 6,
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: state.season === s.season ? c.pitchAccent : 'transparent',
              backgroundColor: state.season === s.season ? c.surface2 : 'transparent',
            }}
          >
            <Txt bold center>
              {teamSeasonLabel(s.season)}
            </Txt>
            <Txt tone="muted" center style={small}>
              {state.data?.pendingSeasons.includes(s.season)
                ? L.archivePending
                : s.closed
                  ? L.archiveClosed
                  : L.ongoing}
            </Txt>
            {s.achScore !== null ? (
              <Txt accessibilityLabel={L.archiveScore + ' ' + num(s.achScore)} num={600}>
                {num(s.achScore)}
              </Txt>
            ) : null}
          </Press>
        ))}
      </View>
      {line ? (
        <Animated.View style={{ opacity, gap: 16 }}>
          <Card
            gap={14}
            testID="archive-cover"
            style={{
              borderTopWidth: cover ? 0 : 3,
              overflow: 'hidden',
              borderTopColor: tier ? EMBLEM_PALETTE[tier].base : c.accent,
            }}
          >
            {cover ? <RecapCover cover={cover} season={line.season} /> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Txt tone="muted" style={small}>
                  {pending ? L.archivePending : line.closed ? L.archiveClosed : L.ongoing}
                </Txt>
                {!cover ? (
                  <Txt v="h1" accessibilityRole="header">
                    {teamSeasonLabel(line.season)}
                  </Txt>
                ) : null}
                {line.teamName && line.teamName !== cover?.title ? (
                  <Txt bold>{line.teamName}</Txt>
                ) : null}
              </View>
              {tier ? (
                <View
                  style={{
                    alignItems: 'center',
                    gap: 3,
                    flexDirection: cover ? 'row' : 'column',
                    maxWidth: '54%',
                  }}
                >
                  <GradeEmblem id={tier} size={cover ? 42 : 72} />
                  <Txt bold style={[small, { flexShrink: 1 }]}>
                    {tierName(tier)}
                  </Txt>
                </View>
              ) : null}
            </View>
            <View
              style={{
                flexDirection: 'row',
                gap: 12,
                paddingTop: 14,
                paddingBottom: cover ? 0 : 14,
                borderTopWidth: 1,
                borderBottomWidth: cover ? 0 : 1,
                borderColor: c.line,
              }}
            >
              <View style={{ flex: 1, gap: 4 }}>
                <Txt tone="muted" style={small}>
                  {L.archiveScore}
                </Txt>
                <Txt num={700} style={{ fontSize: rem(FONT.title1) }}>
                  {line.achScore === null ? L.none : num(line.achScore)}
                </Txt>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Txt tone="muted" style={small}>
                  {L.archiveTeamRank}
                </Txt>
                <Txt num={700} style={{ fontSize: rem(FONT.title1) }}>
                  {line.teamRank === null ? L.none : L.rank({ n: line.teamRank })}
                </Txt>
              </View>
            </View>
            {story ? (
              <>
                <Txt tone="muted" style={small}>
                  {S.enterLead}
                </Txt>
                <Btn block kind="primary" testID="story-open" onPress={() => setStoryOpen(true)}>
                  {S.enter}
                </Btn>
                {storyOpen ? <SeasonStory recap={story} close={() => setStoryOpen(false)} /> : null}
              </>
            ) : null}
            {!cover ? (
              <Txt tone="muted" style={small}>
                {pending ? L.archivePendingNote : line.closed ? L.archiveFinal : L.archiveLive}
              </Txt>
            ) : null}
          </Card>
          {line.closed && !pending ? (
            <Card gap={14}>
              <Txt v="h2" accessibilityRole="header">
                {L.archiveBadges}
              </Txt>
              {badges.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 }}>
                  {badges.map((h) => (
                    <View
                      key={h.kind}
                      style={{
                        width: '50%',
                        alignItems: 'center',
                        paddingHorizontal: 3,
                        gap: 5,
                      }}
                    >
                      <HonorEmblem h={h} size={64} />
                      <Txt center bold style={small}>
                        {h.title}
                      </Txt>
                      <Txt center tone="muted" style={small}>
                        {h.detail}
                      </Txt>
                    </View>
                  ))}
                </View>
              ) : (
                <Txt tone="muted" style={small}>
                  {L.archiveNoBadges}
                </Txt>
              )}
            </Card>
          ) : null}
          {cups.length ? (
            <CupHonors honors={cups} />
          ) : pending ? null : (
            <Txt tone="muted" style={small}>
              {L.archiveCupEmpty}
            </Txt>
          )}
          <View style={{ gap: 8 }}>
            <Btn
              block
              testID="archive-players"
              onPress={() => {
                appState.playersSeason = state.season;
                appState.playersView = 'records';
                go('players');
              }}
            >
              {L.archivePlayers}
            </Btn>
            {!line.closed ? (
              <Btn
                block
                testID="archive-achievements"
                onPress={() => {
                  appState.teamView = 'achievements';
                  go('team');
                }}
              >
                {L.viewAchievements}
              </Btn>
            ) : null}
          </View>
          {line.closed ? (
            <>
              {state.expanded ? (
                <View style={{ gap: 14 }}>
                  {state.detailLoading ? (
                    <Skeleton rows={4} />
                  ) : state.detailError ? (
                    <>
                      <Txt>{L.archiveError}</Txt>
                      <Btn testID="archive-retry" onPress={() => void archive.expand(true)}>
                        {L.retry}
                      </Btn>
                    </>
                  ) : state.detail ? (
                    <SeasonRecap
                      record={state.detail}
                      onSeen={(action, season) => archive.seen(action, season).forEach(trackFunnel)}
                    />
                  ) : null}
                </View>
              ) : null}
            </>
          ) : null}
        </Animated.View>
      ) : (
        <Txt tone="muted">{L.seasonsEmpty}</Txt>
      )}
    </View>
  );
}
