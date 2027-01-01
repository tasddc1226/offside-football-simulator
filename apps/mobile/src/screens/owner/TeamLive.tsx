// T-10-097 팀 경기 문자중계(웹 team/TeamLive.svelte) — 한 화면에서 시계가 0'부터 90'+까지 흐르며 중계 줄이 하나씩
// 올라온다. 골이 가까우면 시계가 느려지고, 골이 들어가면 전광판이 번쩍인다. 결과는 이미 서버가 정했고 여기서는 보여
// 주기만 한다. 동작 줄이기여도 진행 템포는 그대로 두고(읽는 시간) 움직임 효과만 뺀다. '결과 바로 보기'로 언제든 끝낸다.
// 대본(liveScript)·시계 표기는 웹과 같은 @offside/app-core/teamLive.
// T-11-387 장면 경기(live)면 장면 분에 시계를 멈추고 선택지 카드를 띄운다. 고르면 서버가 결과를 정하고, 그 골이 중계에
// 끼어든다. 제한 시간이 지나거나 '결과 바로 보기'를 누르면 남은 장면은 감독에게 맡긴다.
// T-11-492 전광판 아래 2D 그라운드가 줄마다 그 장면을 움직임으로 보여 준다(장면 카드를 띄우면 멈추고 선택지 화살표를 그린다).
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, ScrollView, View } from 'react-native';
import { useSnapshot } from 'valtio';
import {
  chooseMoment,
  finishLiveMatch,
  type PlayTeamMatchResponse,
  type TeamLive as TeamLiveData,
  type TeamMatch,
  type TeamMoment,
} from '@offside/app-core/api/team';
import {
  FLASH_MS,
  MOMENTUM_START,
  PHASE_LABEL,
  clockText,
  liveScript,
  momentumAfter,
  momentumDecay,
  playbackPlan,
  waitMs,
  type LiveLine,
  type LivePhase,
} from '@offside/app-core/teamLive';
import {
  GroundPlay,
  groundBall,
  groundLineWaitMs,
  groundSpots,
  type GroundArrow,
  type GroundPose,
  type Pt,
} from '@offside/app-core/matchGround';
import {
  LiveScore,
  liveSkipLabel,
  momentChoices,
  momentLines,
  momentScene,
  momentTimerSpoken,
  momentTitle,
} from '@offside/app-core/teamMoments';
import { teamLiveText as L } from '@offside/app-core/i18n/ko/teamLive';
import { teamMomentsText as M } from '@offside/app-core/i18n/ko/teamMoments';
import { prefs } from '../../store';
import { useColors } from '../../theme/useColors';
import { DISPLAY, rem } from '../../theme/type';
import { Btn, Card, Press, Txt } from '../../ui';
import { Grid2 } from './TeamParts';
import { TeamLogo } from '../../components/TeamLogo';
import { MatchGround } from '../../components/MatchGround';
import { PopSheet } from '../../ui/PopSheet';

/** 중계 줄 하나 — 나타날 때 위에서 살짝 내려앉는다(웹 tl-in). */
function FeedRow({ l, motionOK }: { l: LiveLine; motionOK: boolean }) {
  const c = useColors();
  const a = useRef(new Animated.Value(motionOK ? 0 : 1)).current;
  useEffect(() => {
    if (motionOK) Animated.timing(a, { toValue: 1, duration: 350, useNativeDriver: true }).start();
  }, [a, motionOK]);
  const goal = l.kind === 'goal';
  const marker = l.kind === 'ht' || l.kind === 'ft' || l.kind === 'kickoff';
  // T-11-387 고른 장면 줄은 눈에 띄게(웹 k-moment).
  const moment = l.kind === 'moment';
  return (
    <Animated.View
      testID={`live-line-${l.kind}`}
      style={{
        opacity: a,
        transform: [
          { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) },
          { scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) },
        ],
        flexDirection: 'row',
        gap: 8,
        paddingVertical: 6,
        paddingHorizontal: 10,
        borderRadius: RADIUS.sm,
        backgroundColor: goal ? c.pitch : marker ? 'transparent' : moment ? c.surface : c.surface2,
        ...(marker ? { borderWidth: 1, borderStyle: 'dashed' as const, borderColor: c.line } : {}),
        ...(moment ? { borderWidth: 1, borderColor: c.pitchAccent } : {}),
        overflow: 'hidden',
      }}
    >
      {l.side === 'home' ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: 3,
            backgroundColor: c.pitch2,
          }}
        />
      ) : l.side === 'away' ? (
        <View
          style={{
            position: 'absolute',
            right: 0,
            top: 0,
            bottom: 0,
            width: 3,
            backgroundColor: c.accent,
          }}
        />
      ) : null}
      <Txt
        num
        style={{
          width: rem(0.875) * 3.4,
          fontSize: rem(FONT.body2),
          lineHeight: rem(FONT.body2) * 1.45,
          color: goal ? c.pitchAccent : c.muted,
        }}
      >
        {clockText(l)}
      </Txt>
      <Txt
        style={{
          flex: 1,
          fontSize: rem(FONT.body2),
          lineHeight: rem(FONT.body2) * 1.45,
          fontWeight: goal || marker || moment ? '700' : '400',
          color: goal ? c.onPitch : c.ink,
        }}
      >
        {l.text}
      </Txt>
    </Animated.View>
  );
}

export function TeamLive({
  match,
  name,
  onend,
  neutral = false,
  live,
  onfinal,
}: {
  match: TeamMatch;
  name: (id: string | null, fallback: string) => string;
  onend: () => void;
  /** 내 팀이 없는 경기(컵 공개 경기) — 내 팀 강조 없이 그린다. */
  neutral?: boolean;
  /** T-11-387 고를 장면(장면 경기를 막 시작했을 때만). */
  live?: TeamLiveData | undefined;
  /** 장면 경기가 끝났을 때의 결과(스코어 · 기록 · 레이팅). */
  onfinal?: ((r: PlayTeamMatchResponse) => void) | undefined;
}) {
  const c = useColors();
  const { motionOK } = useSnapshot(prefs);
  // 경기 하나에 한 번 만든다(부모가 경기마다 key로 새로 그린다).
  const [script] = useState(() => liveScript(match, name, { neutral }));
  const [moments] = useState<TeamMoment[]>(() => live?.moments ?? []);
  const [choiceSec] = useState(() => live?.choiceSec ?? 15);
  const [plan] = useState(() =>
    playbackPlan(
      script,
      moments.map((m) => m.minute),
      groundLineWaitMs,
    ),
  );
  const [ground] = useState(() => new GroundPlay(match));
  const [tally] = useState(() => (live ? new LiveScore(match, neutral) : null));

  // 중계 줄은 장면 줄이 끼어들므로 대본 인덱스가 아니라 고정 키로 센다.
  const [shown, setShown] = useState<{ k: number; l: LiveLine }[]>([]);
  const seq = useRef(0);
  const [clock, setClock] = useState(0);
  const [extra, setExtra] = useState(0);
  const [phase, setPhase] = useState<LivePhase>('1st');
  const [score, setScore] = useState<[number, number]>([0, 0]);
  const [flash, setFlash] = useState<'home' | 'away' | null>(null);
  /** 경기 흐름(0 = 원정 쪽이 몰아침, 1 = 홈 쪽이 몰아침). */
  const [momentum, setMomentum] = useState(MOMENTUM_START);
  const [fast, setFast] = useState(false);
  const fastRef = useRef(false);
  const runRef = useRef({ alive: true });
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onendRef = useRef(onend);
  const onfinalRef = useRef(onfinal);
  useEffect(() => {
    onendRef.current = onend;
    onfinalRef.current = onfinal;
  });

  /** 지금 고르는 장면과 남은 초. */
  const [active, setActive] = useState<{ m: TeamMoment; left: number } | null>(null);
  const [sending, setSending] = useState(false);
  const pickRef = useRef<((choice: string | null) => void) | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const finalRef = useRef<PlayTeamMatchResponse | null>(null);
  /** 판정을 받지 못하면 남은 장면은 건너뛰고 끝에서 마감한다. */
  const brokenRef = useRef(false);
  /** T-11-443 아직 고르지 않은 장면 수('결과 바로 보기'가 감독에게 맡긴다는 걸 버튼에 적는다). */
  const [pendingMoments, setPendingMoments] = useState(live?.moments?.length ?? 0);
  const timer = useRef(new Animated.Value(1)).current;

  /** 그라운드에 지금 그리는 자세 · 전환 시간 · 골까지 공이 지난 길 · 선택지 화살표. */
  const [gPose, setGPose] = useState<GroundPose | null>(null);
  const [gDur, setGDur] = useState(700);
  const [gTrail, setGTrail] = useState<readonly Pt[]>([]);
  const [gArrows, setGArrows] = useState<readonly GroundArrow[]>([]);
  const gTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // 점수 튀어 오름 · 흐름 막대(GOAL 배너는 그라운드가 그린다)
  const bump = useRef(new Animated.Value(1)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const mom = useRef(new Animated.Value(MOMENTUM_START)).current;

  useEffect(() => {
    if (!motionOK) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.3, duration: 600, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [motionOK, pulse]);

  useEffect(() => {
    if (!motionOK) return mom.setValue(momentum);
    Animated.timing(mom, { toValue: momentum, duration: 600, useNativeDriver: false }).start();
  }, [momentum, motionOK, mom]);

  useEffect(() => {
    if (!flash || !motionOK) return;
    bump.setValue(1);
    Animated.sequence([
      Animated.timing(bump, { toValue: 1.25, duration: 240, useNativeDriver: true }),
      Animated.timing(bump, { toValue: 1, duration: 360, useNativeDriver: true }),
    ]).start();
  }, [flash, motionOK, bump]);

  useEffect(() => {
    if (!active) return;
    if (!motionOK || active.left >= choiceSec) return timer.setValue(active.left / choiceSec);
    Animated.timing(timer, {
      toValue: active.left / choiceSec,
      duration: 1000,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [active, choiceSec, motionOK, timer]);

  useEffect(() => {
    const run = { alive: true };
    runRef.current = run;
    const sleep = (ms: number) =>
      new Promise<void>((r) => setTimeout(r, waitMs(ms, fastRef.current)));

    /** 줄 하나의 움직임을 줄 대기 시간 안에 차례로 보여 준다. */
    function playGround(l: LiveLine) {
      stopGround();
      const steps = ground.line(l, waitMs(groundLineWaitMs(l.kind), fastRef.current));
      const trail = ground.trail;
      for (const st of steps)
        gTimers.current.push(
          setTimeout(() => {
            setGPose(st.pose);
            setGDur(Math.min(900, st.dur));
            setGTrail(st.pose.goal ? trail : []);
          }, st.at),
        );
    }

    function push(l: LiveLine) {
      const k = seq.current++;
      setShown((prev) => [{ k, l }, ...prev]);
      setMomentum((m) => momentumAfter(m, l));
      if (l.kind === 'goal' && l.score) {
        setScore(l.score);
        setFlash(l.side ?? null);
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => setFlash(null), FLASH_MS);
      }
      playGround(l);
    }

    function show(i: number) {
      const l = script[i]!;
      push(tally ? tally.line(l) : l);
    }

    /** 장면 카드를 띄우고 고른 선택지(시간이 지나면 'auto', 경기를 끝내면 null)를 기다린다. */
    function ask(m: TeamMoment): Promise<string | null> {
      return new Promise((resolve) => {
        let left = choiceSec;
        setActive({ m, left });
        stopGround();
        const g = ground.freeze(m, name);
        setGDur(500);
        setGPose(g.pose);
        setGTrail([]);
        setGArrows(g.arrows);
        pickRef.current = (choice) => {
          pickRef.current = null;
          clearInterval(countdownRef.current);
          resolve(choice);
        };
        countdownRef.current = setInterval(() => {
          left -= 1;
          setActive({ m, left });
          if (left <= 0) pickRef.current?.('auto');
        }, 1000);
      });
    }

    async function moment(k: number) {
      const m = moments[k];
      if (!m || brokenRef.current || !run.alive) return;
      const choice = await ask(m);
      setPendingMoments(moments.length - k - 1);
      if (choice === null || !run.alive) return;
      setSending(true);
      const r = await chooseMoment(match.id, m.index, choice);
      setSending(false);
      setActive(null);
      setGArrows([]);
      if (!r.ok) {
        brokenRef.current = true;
        setPendingMoments(0);
        push({ minute: m.minute, kind: 'moment', text: M.failed });
        return;
      }
      if (r.data.final) finalRef.current = r.data.final;
      for (const l of momentLines(r.data.moment, r.data.goals, name, tally!)) {
        if (!run.alive) return;
        push(l);
        await sleep(groundLineWaitMs(l.kind));
      }
    }

    // 순서·대기 시간은 app-core playbackPlan이 정한다. 여기서는 단계마다 상태를 반영하고 기다린다.
    async function loop() {
      for (const step of plan) {
        if (!run.alive) return;
        if (step.clock !== undefined) setClock(step.clock);
        if (step.extra !== undefined) setExtra(step.extra);
        if (step.moment !== undefined) {
          await moment(step.moment);
          if (!run.alive) return;
        }
        if (step.show !== undefined) show(step.show);
        if (step.phase) setPhase(step.phase);
        if (step.decay) {
          setMomentum(momentumDecay);
          if (ground.settle()) {
            setGPose(null);
            setGTrail([]);
          }
        }
        if (step.wait > 0) await sleep(step.wait);
      }
      void finish();
    }

    void loop();
    return () => {
      run.alive = false;
      pickRef.current?.(null);
      clearTimeout(flashTimer.current);
      clearInterval(countdownRef.current);
      stopGround();
    };
    // 경기 하나에 한 번만 돈다.
  }, []);

  function stopGround() {
    for (const t of gTimers.current) clearTimeout(t);
    gTimers.current = [];
  }

  async function finish() {
    const run = runRef.current;
    if (!run.alive) return;
    run.alive = false;
    pickRef.current?.(null);
    setActive(null);
    setGArrows([]);
    if (live && !finalRef.current) {
      setSending(true);
      const r = await finishLiveMatch(match.id);
      setSending(false);
      if (r.ok) finalRef.current = r.data;
    }
    if (finalRef.current) onfinalRef.current?.(finalRef.current);
    onendRef.current();
  }

  const choices = active ? momentChoices(active.m, name) : [];
  // T-11-443 남은 초는 화면 글자만 매초 바꾸고, 스크린리더에는 처음 안내와 마지막 몇 초만 알린다.
  const spoken = active && !sending ? momentTimerSpoken(active.left, choiceSec) : null;
  useEffect(() => {
    if (spoken) AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);
  const scored = shown
    .map((x) => x.l)
    .filter((l): l is LiveLine & { side: 'home' | 'away' } => l.kind === 'goal' && !!l.side);
  const clockLabel = extra ? `${clock}+${extra}'` : `${clock}'`;
  const done = phase === 'ft';
  const disp = { fontFamily: DISPLAY[700] } as const;

  return (
    <Card gap={12} style={{ padding: 18 }}>
      <Txt
        accessibilityRole="header"
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
      >
        {L.title({ home: match.home.name, away: match.away.name })}
      </Txt>
      {/* 전광판 */}
      <View
        style={{
          gap: 10,
          padding: 14,
          borderRadius: RADIUS.md,
          backgroundColor: c.pitch,
          overflow: 'hidden',
        }}
      >
        {/* 골이 들어가면 전광판 테두리가 번쩍인다(웹 tl-flash). */}
        {flash ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              borderWidth: 4,
              borderRadius: RADIUS.md,
              borderColor: c.pitchAccent,
            }}
          />
        ) : null}
        {active ? (
          // T-11-492 장면을 고르는 동안은 전광판을 한 줄로 접어 멈춘 그라운드가 시트 위에 다 보이게 한다(웹 tl-pause).
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View
              style={{
                paddingVertical: 1,
                paddingHorizontal: 8,
                borderRadius: RADIUS.pill,
                backgroundColor: c.chalk,
              }}
            >
              <Txt
                style={{
                  ...disp,
                  fontSize: rem(FONT.label),
                  color: '#fff',
                  letterSpacing: 0.06 * 13,
                }}
              >
                PAUSE
              </Txt>
            </View>
            <Txt
              testID="live-clock"
              style={{
                ...disp,
                fontSize: rem(FONT.title3),
                color: c.pitchAccent,
                fontVariant: ['tabular-nums'],
              }}
            >
              {clockLabel}
            </Txt>
            <Txt
              numberOfLines={1}
              style={{
                flex: 1,
                minWidth: 0,
                fontWeight: '700',
                fontSize: rem(FONT.body2),
                color: !neutral && match.mine === 'home' ? c.pitchAccent : c.onPitch,
              }}
            >
              {match.home.name}
            </Txt>
            <Txt
              testID="live-score"
              accessibilityLiveRegion="polite"
              accessibilityLabel={L.scoreAria({ a: score[0], b: score[1] })}
              style={{
                fontFamily: DISPLAY[800],
                fontSize: rem(FONT.title3),
                color: c.onPitch,
                fontVariant: ['tabular-nums'],
              }}
            >
              {`${score[0]} : ${score[1]}`}
            </Txt>
            <Txt
              numberOfLines={1}
              style={{
                flex: 1,
                minWidth: 0,
                textAlign: 'right',
                fontWeight: '700',
                fontSize: rem(FONT.body2),
                color: !neutral && match.mine === 'away' ? c.pitchAccent : c.onPitch,
              }}
            >
              {match.away.name}
            </Txt>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingVertical: 1,
                  paddingHorizontal: 8,
                  borderRadius: RADIUS.pill,
                  backgroundColor: done ? c.chalk : c.bad,
                }}
              >
                {done ? null : (
                  <Animated.View
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: '#fff',
                      opacity: pulse,
                    }}
                  />
                )}
                <Txt
                  style={{
                    ...disp,
                    fontSize: rem(FONT.label),
                    color: '#fff',
                    letterSpacing: 0.06 * 13,
                  }}
                >
                  {done ? 'FT' : 'LIVE'}
                </Txt>
              </View>
              <Txt
                testID="live-clock"
                style={{
                  ...disp,
                  fontSize: rem(FONT.title1),
                  lineHeight: rem(FONT.title1) * 1.2,
                  color: c.pitchAccent,
                  minWidth: rem(1.5) * 3.4 * 0.5,
                  fontVariant: ['tabular-nums'],
                }}
              >
                {clockLabel}
              </Txt>
              <Txt
                style={{
                  marginLeft: 'auto',
                  fontSize: rem(FONT.body2),
                  color: c.onPitch,
                  opacity: 0.85,
                }}
              >
                {PHASE_LABEL[phase]}
              </Txt>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View
                style={{
                  flex: 1,
                  minWidth: 0,
                  gap: 2,
                  transform: [{ scale: flash === 'home' && motionOK ? 1.06 : 1 }],
                }}
              >
                <TeamLogo logo={match.home.logo} name={match.home.name} size={40} decorative />
                <Txt
                  style={{
                    fontWeight: '700',
                    lineHeight: 19,
                    color: !neutral && match.mine === 'home' ? c.pitchAccent : c.onPitch,
                  }}
                >
                  {match.home.name}
                </Txt>
                <Txt style={{ fontSize: rem(FONT.caption), color: c.onPitch, opacity: 0.75 }}>
                  {match.home.owner}
                </Txt>
              </View>
              <Animated.View
                testID="live-score"
                accessibilityLiveRegion="polite"
                accessible
                accessibilityLabel={L.scoreAria({ a: score[0], b: score[1] })}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  transform: [{ scale: bump }],
                }}
              >
                <Txt
                  style={{
                    fontFamily: DISPLAY[800],
                    fontSize: rem(2.6),
                    lineHeight: rem(2.6),
                    color: flash ? c.pitchAccent : c.onPitch,
                  }}
                >
                  {score[0]}
                </Txt>
                <Txt
                  accessible={false}
                  style={{
                    fontFamily: DISPLAY[800],
                    fontSize: rem(2.6),
                    lineHeight: rem(2.6),
                    color: c.onPitch,
                  }}
                >
                  :
                </Txt>
                <Txt
                  style={{
                    fontFamily: DISPLAY[800],
                    fontSize: rem(2.6),
                    lineHeight: rem(2.6),
                    color: flash ? c.pitchAccent : c.onPitch,
                  }}
                >
                  {score[1]}
                </Txt>
              </Animated.View>
              <View
                style={{
                  flex: 1,
                  minWidth: 0,
                  gap: 2,
                  alignItems: 'flex-end',
                  transform: [{ scale: flash === 'away' && motionOK ? 1.06 : 1 }],
                }}
              >
                <TeamLogo logo={match.away.logo} name={match.away.name} size={40} decorative />
                <Txt
                  style={{
                    fontWeight: '700',
                    lineHeight: 19,
                    textAlign: 'right',
                    color: !neutral && match.mine === 'away' ? c.pitchAccent : c.onPitch,
                  }}
                >
                  {match.away.name}
                </Txt>
                <Txt style={{ fontSize: rem(FONT.caption), color: c.onPitch, opacity: 0.75 }}>
                  {match.away.owner}
                </Txt>
              </View>
            </View>
            {/* 시간 막대: 채움 · 하프타임 눈금 · 골 점 */}
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ height: 6, borderRadius: 3, backgroundColor: c.chalk }}
            >
              <View
                style={{
                  height: '100%',
                  width: `${Math.min(100, (clock / 90) * 100)}%`,
                  borderRadius: 3,
                  backgroundColor: c.pitchAccent,
                }}
              />
              <View
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: -3,
                  width: 2,
                  height: 12,
                  backgroundColor: c.onPitch,
                  opacity: 0.6,
                }}
              />
              {scored.map((g, k) => (
                <View
                  key={k}
                  style={{
                    position: 'absolute',
                    left: `${(g.minute / 90) * 100}%`,
                    top: -4,
                    width: 10,
                    height: 10,
                    marginLeft: -5,
                    borderRadius: RADIUS.xs,
                    backgroundColor: g.side === 'away' ? c.pitchAccent : c.onPitch,
                    borderWidth: 2,
                    borderColor: c.pitch,
                  }}
                />
              ))}
            </View>
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: 0.85 }}
            >
              <Txt style={{ fontSize: rem(FONT.caption), color: c.onPitch }}>{L.flow}</Txt>
              <View
                style={{
                  flex: 1,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: c.pitchAccent,
                  overflow: 'hidden',
                }}
              >
                <Animated.View
                  style={{
                    height: '100%',
                    backgroundColor: c.onPitch,
                    width: mom.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
                  }}
                />
              </View>
            </View>
          </>
        )}
      </View>

      <MatchGround
        spots={groundSpots(ground.players, gPose, momentum)}
        ball={groundBall(gPose, momentum)}
        dur={gDur}
        goal={gPose?.goal ?? null}
        trail={gTrail}
        arrows={gArrows}
        home={match.home.name}
        away={match.away.name}
        motionOK={motionOK}
      />

      {/* T-11-387 결정적 장면은 아래에서 올라오는 시트로 띄운다. 고르거나 시간이 다 돼야 닫힌다(웹 PopSheet와 같다). */}
      {active ? (
        <PopSheet label={momentTitle(active.m)} step={`${active.m.index}`}>
          <View testID="live-moment" style={{ gap: 10 }}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'baseline',
              }}
            >
              <Txt
                accessibilityRole="header"
                style={{
                  ...disp,
                  fontSize: rem(FONT.title3),
                  color: active.m.kind === 'crisis' ? c.bad : c.pitch2,
                }}
              >
                {momentTitle(active.m)}
              </Txt>
              <Txt tone="muted" style={{ ...disp, fontVariant: ['tabular-nums'] }}>
                {`${active.m.minute}' · ${score[0]} : ${score[1]}`}
              </Txt>
            </View>
            <Txt style={{ lineHeight: rem(FONT.body) * 1.5 }}>{momentScene(active.m, name)}</Txt>
            <Txt style={{ lineHeight: rem(FONT.body) * 1.5 }}>
              {`${M.ask} `}
              <Txt tone="muted" style={{ fontSize: rem(FONT.label) }}>
                {active.m.kind === 'chance' ? M.chancePct : M.crisisPct}
              </Txt>
            </Txt>
            <View style={{ gap: 6 }}>
              {choices.map((ch, k) => (
                <Press
                  key={ch.id}
                  testID={`live-moment-choice-${ch.id}`}
                  disabled={sending}
                  onPress={() => pickRef.current?.(ch.id)}
                  accessibilityLabel={`${ch.label} ${M.pct({ p: ch.pct })}${ch.tags.length ? `, ${ch.tags.join(' · ')}` : ''}`}
                  accessibilityState={{ disabled: sending }}
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    columnGap: 10,
                    rowGap: 2,
                    minHeight: 48,
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                    borderRadius: RADIUS.sm,
                    borderWidth: 1,
                    borderColor: 'transparent',
                    backgroundColor: c.surface2,
                    opacity: sending ? 0.6 : 1,
                  }}
                >
                  {/* T-11-492 그라운드 화살표 번호 */}
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: RADIUS.sm,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: c.pitch,
                    }}
                  >
                    <Txt style={{ ...disp, fontSize: 12, lineHeight: 14, color: c.pitchAccent }}>
                      {k + 1}
                    </Txt>
                  </View>
                  <Txt bold style={{ flex: 1, minWidth: 0 }}>
                    {ch.label}
                  </Txt>
                  <Txt
                    style={{ ...disp, fontSize: rem(FONT.title3), fontVariant: ['tabular-nums'] }}
                  >
                    {M.pct({ p: ch.pct })}
                  </Txt>
                  {ch.tags.length ? (
                    <Txt
                      tone="muted"
                      style={{ width: '100%', paddingLeft: 32, fontSize: rem(FONT.caption) }}
                    >
                      {ch.tags.join(' · ')}
                    </Txt>
                  ) : null}
                </Press>
              ))}
            </View>
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ height: 4, borderRadius: 2, backgroundColor: c.line, overflow: 'hidden' }}
            >
              <Animated.View
                style={{
                  height: '100%',
                  backgroundColor: c.pitch2,
                  width: timer.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0%', '100%'],
                    extrapolate: 'clamp',
                  }),
                }}
              />
            </View>
            <Txt
              tone="muted"
              style={{ fontSize: rem(FONT.label), lineHeight: rem(FONT.label) * 1.5 }}
            >
              {sending ? M.sending : M.timer({ s: active.left })}
            </Txt>
            <Btn testID="live-moment-skip" disabled={sending} onPress={() => void finish()}>
              {M.skipToManager}
            </Btn>
          </View>
        </PopSheet>
      ) : null}

      {/* 중계 줄(새 줄이 맨 위) */}
      <ScrollView
        nestedScrollEnabled
        style={{ maxHeight: rem(22) }}
        contentContainerStyle={{ gap: 6 }}
      >
        {shown.map((x) => (
          <FeedRow key={x.k} l={x.l} motionOK={motionOK} />
        ))}
      </ScrollView>

      <Grid2>
        <Btn
          block
          testID="live-fast"
          accessibilityLabel={fast ? L.speedNormal : L.speedFast}
          onPress={() => {
            fastRef.current = !fast;
            setFast(!fast);
          }}
        >
          {fast ? L.speedNormal : L.speedFast}
        </Btn>
        <Btn
          block
          kind="primary"
          testID="live-skip"
          disabled={sending}
          onPress={() => void finish()}
        >
          {sending ? M.sending : liveSkipLabel(pendingMoments)}
        </Btn>
      </Grid2>
    </Card>
  );
}
