// 시즌 진행 게이지(웹 SeasonGauge.svelte). 시즌은 정한 날짜가 아니라 유저들이 끝까지 뛴 커리어로 찬다
// (contracts season-gauge.ts). 90%에 닿아 마감이 정해지면 카운트다운으로 바뀐다. 진행 중인 시즌이 없으면 그리지 않는다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import {
  seasonGaugeInfo,
  seasonGaugeLines,
  type SeasonGauge as Gauge,
} from '@offside/app-core/seasonGauge';
import { seasonGaugeText as T } from '@offside/app-core/i18n/ko/seasonGauge';
import { loadSeasonGauge } from '@offside/app-core/seasonSchedule';
import { alpha } from '../../theme/colors';
import { num, rem } from '../../theme/type';
import { useColors } from '../../theme/useColors';
import { SEASON_GAUGE } from '@offside/contracts/season-gauge';
import { Card, Press, Txt, PitchCard } from '../../ui';
import { PopSheet } from '../../ui/PopSheet';
import { useOnPull } from '../../ui/refresh';

const lockPct = Math.round(SEASON_GAUGE.lockAt * 100);
function ProgressBar({
  pct,
  label,
  onPitch = false,
}: {
  pct: number;
  label: string;
  onPitch?: boolean;
}) {
  const c = useColors();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{
        height: onPitch ? 12 : 8,
        borderRadius: RADIUS.pill,
        backgroundColor: onPitch ? alpha(c.onPitch, 0.2) : c.surface2,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: `${pct}%`,
          height: '100%',
          borderRadius: RADIUS.pill,
          backgroundColor: onPitch ? c.pitchAccent : c.accent,
        }}
      />
      {/* 90%(마감이 정해지는 자리) 눈금 */}
      <View
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: `${lockPct}%`,
          width: 2,
          backgroundColor: onPitch ? c.onPitch : alpha(c.ink, 0.4),
        }}
      />
    </View>
  );
}
export function SeasonGauge() {
  const c = useColors();
  const [gauge, setGauge] = useState<Gauge | null>(null);
  const [now, setNow] = useState(Date.now());
  // T-11-435 카드를 누르면 게이지가 무엇을 세는지 · 마감 · 진행 중 커리어 · 보상 위치를 알려 주는 창을 연다.
  const [open, setOpen] = useState(false);
  const reload = useRef<() => Promise<void>>(async () => {});
  useOnPull(() => reload.current());

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const r = await loadSeasonGauge();
      if (!alive) return;
      if (r.ok) setGauge(r.data.gauge);
      setNow(Date.now());
    };
    reload.current = load;
    void load();
    // 서버는 30분마다 세고 엣지는 5분 담는다. 카운트다운은 분 단위라 30초마다 시계만 다시 본다.
    const poll = setInterval(() => {
      if (AppState.currentState === 'active') void load();
    }, 5 * 60_000);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void load();
    });
    return () => {
      alive = false;
      clearInterval(poll);
      clearInterval(tick);
      sub.remove();
    };
  }, []);

  if (!gauge) return null;
  const lines = seasonGaugeLines(gauge, now);
  const locked = !!gauge.endsAt;
  return (
    <>
      <Press
        testID="season-gauge-info"
        accessibilityRole="button"
        accessibilityLabel={T.openLabel({ aria: lines.aria })}
        onPress={() => setOpen(true)}
      >
        {/* T-11-606 웹과 같이 줄인 진행률: 제목 · ⓘ · 퍼센트 한 줄, 얇은 막대, 작은 날짜. */}
        <Card gap={6} testID="season-gauge">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Txt
              v="h2"
              accessibilityRole="header"
              style={{
                flexShrink: 1,
                fontSize: rem(FONT.title3),
                ...(locked ? { color: c.accentText } : null),
              }}
            >
              {lines.countdown ?? lines.title}
            </Txt>
            <View style={{ marginRight: 'auto' }} accessible={false}>
              <Svg width={14} height={14} viewBox="0 0 24 24">
                <Circle cx={12} cy={12} r={9} fill="none" stroke={c.muted} strokeWidth={2} />
                <Path
                  d="M12 11v5M12 8h.01"
                  stroke={c.muted}
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              </Svg>
            </View>
            <Txt
              testID="season-gauge-pct"
              style={[num(700), { fontSize: rem(FONT.title1), color: c.accentText }]}
            >
              {`${lines.pct}%`}
            </Txt>
          </View>
          <ProgressBar pct={lines.pct} label={lines.aria} />
          {lines.endDate ? (
            <Txt testID="season-gauge-date" style={{ fontSize: rem(FONT.caption), color: c.muted }}>
              {lines.endDate}
            </Txt>
          ) : null}
          {lines.why ? (
            <Txt testID="season-gauge-why" style={{ fontSize: rem(FONT.caption), color: c.muted }}>
              {lines.why}
            </Txt>
          ) : null}
        </Card>
      </Press>
      {open ? (
        <PopSheet
          label={T.infoTitle}
          testID="season-gauge-sheet"
          onClose={() => setOpen(false)}
          closeTestID="season-gauge-info-close"
        >
          <PitchCard gap={9} style={{ paddingHorizontal: 16, paddingVertical: 16 }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <Txt v="h2" bold tone="onPitch" accessibilityRole="header" style={{ flex: 1 }}>
                {lines.title}
              </Txt>
              <Txt bold tone="pitchAccent" style={{ fontSize: 30, lineHeight: 36 }}>
                {lines.pct}%
              </Txt>
            </View>
            <ProgressBar pct={lines.pct} label={lines.aria} onPitch />
            <Txt bold tone="onPitch">
              {lines.countdown ?? T.lockHint({ n: lockPct })}
            </Txt>
            {lines.endDate ? (
              <Txt v="sm" tone="onPitch">
                {lines.endDate}
              </Txt>
            ) : null}
          </PitchCard>
          <View
            style={{ padding: 14, borderRadius: RADIUS.md, backgroundColor: c.surface2, gap: 12 }}
          >
            {(
              [
                [T.carryTitle, T.carryBody, 'M4 12L10 18L21 6'],
                [T.resetTitle, T.resetBody, 'M20 11a8 8 0 1 0-2 7M20 4v7h-7'],
              ] as const
            ).map(([title, body, path], i) => (
              <View key={title} style={{ flexDirection: 'row', gap: 10 }}>
                <Svg viewBox="0 0 24 24" width={22} height={22}>
                  <Path
                    d={path}
                    stroke={i ? c.accentText : c.good}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                </Svg>
                <View style={{ flex: 1, gap: 3 }}>
                  <Txt bold tone={i ? 'accent' : 'good'}>
                    {title}
                  </Txt>
                  <Txt v="sm">{body}</Txt>
                </View>
              </View>
            ))}
          </View>
          <SeasonRules />
        </PopSheet>
      ) : null}
    </>
  );
}

function SeasonRules() {
  const c = useColors();
  const [expanded, setExpanded] = useState<number | null>(null);
  return (
    <View>
      {seasonGaugeInfo().map((part, i) => (
        <View key={part.head} style={{ borderBottomWidth: 1, borderColor: c.line }}>
          <Press
            testID={`season-rule-${i}`}
            accessibilityLabel={part.head}
            accessibilityState={{ expanded: expanded === i }}
            onPress={() => setExpanded(expanded === i ? null : i)}
            style={{ minHeight: 50, alignItems: 'center', flexDirection: 'row', gap: 10 }}
          >
            <Txt bold style={{ flex: 1 }}>
              {part.head}
            </Txt>
            <Txt tone="muted" style={{ fontSize: 20 }}>
              {expanded === i ? '−' : '+'}
            </Txt>
          </Press>
          {expanded === i ? (
            <Txt v="sm" style={{ paddingBottom: 14 }}>
              {part.body}
            </Txt>
          ) : null}
        </View>
      ))}
    </View>
  );
}
