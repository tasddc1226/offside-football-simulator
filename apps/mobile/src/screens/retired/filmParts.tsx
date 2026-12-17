// 크레딧 장면 조각(통산 칸 · 챕터 레일 · 사건 줄 · 우승 줄 · 마지막 휘슬). 선수 은퇴 리포트(LegendReport)와 감독 엔딩
// 크레딧(owner/ManagerCredits, T-11-971)이 함께 쓴다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { ChapterEvent } from '@offside/game/retirement-report';
import { EVENT_ICON } from '@offside/app-core/legendReport';
import { legendText as L } from '@offside/app-core/i18n/ko/legend';
import { tn } from '@offside/game/i18n/names';
import { CountUp } from '../../components/CountUp';
import { rem } from '../../theme/type';
import { ClubMark } from '../../ui/ClubBadge';
import { POP, useProgress, useRevealed } from './credit';
import { FText, H2, Kicker, useFilm } from './film';

/** 통산 기록 한 칸(웹 .film-stats div: 3열). */
export function Stat({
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
export function ScrollCue({ text = L.scrollCue }: { text?: string }) {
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
        {text}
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
export function Chapter({ last, children }: { last: boolean; children: ReactNode }) {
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

export function ChStat({ n, label }: { n: number; label: string }) {
  return (
    <FText tone="muted" size={0.8125}>
      <FText display={700} size={1.125} style={{ marginRight: 2 }}>
        {n}
      </FText>
      {label}
    </FText>
  );
}

/** 챕터·대표팀의 사건 한 줄(웹 .ev): 한 줄씩 밀려 들어온다. when은 연도나 시즌. */
export function EventLine({
  kind,
  text,
  n,
  when,
  j,
}: {
  kind: ChapterEvent['kind'];
  text: string;
  n: number;
  when: string;
  j: number;
}) {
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
        size={kind === 'trophy' ? 0.9375 : 0.75}
        style={{ width: 20, textAlign: 'center' }}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {EVENT_ICON[kind]}
      </FText>
      <FText
        size={0.875}
        lh={1.4}
        tone={kind === 'story' ? 'muted' : 'ink'}
        bold={kind === 'trophy'}
        italic={kind === 'story'}
        style={{ flex: 1 }}
      >
        {text}
        {n > 1 ? (
          <FText tone="gold" size={0.875} lh={1.4} bold={kind === 'trophy'}>
            {' '}
            ×{n}
          </FText>
        ) : null}
        <FText tone="muted" display={500} size={0.8125} lh={1.4}>
          {'   '}
          {when}
        </FText>
      </FText>
    </Animated.View>
  );
}

/** 우승 연혁 한 줄: 엔딩 크레딧처럼 가운데 선을 두고 왼쪽엔 이름(오른쪽 정렬), 오른쪽엔 연도나 시즌. */
export function RollLine({
  name,
  n = 1,
  when,
  i,
}: {
  name: string;
  n?: number;
  when: string;
  i: number;
}) {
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
        {name}
        {n > 1 ? ` ×${n}` : ''}
      </FText>
      <FText tone="muted" display={400} size={0.9375} ls={0.06} style={{ flex: 1 }}>
        {when}
      </FText>
    </Animated.View>
  );
}

/** 마지막 휘슬. 구단이나 나이를 모르면 그 줄을 뺀다. 'Full Time'은 장면이 올라오고 1초 뒤 튀어 오른다. */
export function Finale({
  name,
  age,
  club,
  clubId,
}: {
  name: string;
  age: number | null;
  club: string | null;
  clubId?: string | null | undefined;
}) {
  const f = useFilm();
  const revealed = useRevealed();
  const p = useProgress(revealed, 600, { delay: 1000, easing: POP });
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingTop: 36, paddingBottom: 8 }}>
      <ClubMark name={club} id={clubId} size={56} />
      <Kicker>The Final Whistle</Kicker>
      <FText tone="muted" size={0.9375} lh={1.6} center style={{ marginTop: 6 }}>
        {club && age !== null ? `${L.finaleLine1({ age, club: tn(club) })}\n` : ''}
        {L.finaleLine2}
      </FText>
      <H2 size={1.75}>{L.thanks({ name })}</H2>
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
