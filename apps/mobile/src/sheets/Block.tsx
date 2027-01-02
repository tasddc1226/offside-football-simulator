// 경기 중계 시트(웹 sheets/Block.svelte, T-10-028): 구간 경기가 한 경기씩 올라오며 승무패·출전 기록이 쌓인다.
// 진행·줄 추가는 sheet-controller가 뷰를 고치며 하고, 여기서는 읽어 그린다.
import { FONT } from '@offside/app-core/design-tokens';
import { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { useSnapshot } from 'valtio';
import type { SheetView } from '@offside/app-core/sheets';
import { sheetCoreText } from '@offside/app-core/i18n/ko/sheetCore';
import { prefs } from '../store';
import { useColors } from '../theme/useColors';
import { DISPLAY, fitLine, rem } from '../theme/type';
import { Txt } from '../ui/Txt';
import { Enter } from './anim';
import { ProgBar, SkipLink, StatGrid } from './parts';
import { TickerLine } from './TickerLine';
import { KeyMoment } from './KeyMoment';
import { partsText, ratingBreakdown } from '@offside/app-core/ratingReport';
import { ratingReportText as R } from '@offside/app-core/i18n/ko/ratingReport';

/** 값이 바뀔 때마다 커졌다 돌아오는 숫자(웹 tally b.bump: 40%에서 1.25배 + 금색). 0·'-'은 그대로. */
export function Bump({ value }: { value: number | string }) {
  const c = useColors();
  const { motionOK } = useSnapshot(prefs);
  const bump = value !== 0 && value !== '-' && motionOK;
  const t = useRef(new Animated.Value(bump ? 0 : 1)).current;
  useEffect(() => {
    if (!bump) return;
    t.setValue(0);
    const a = Animated.timing(t, {
      toValue: 1,
      duration: 300,
      easing: Easing.out(Easing.ease),
      useNativeDriver: false,
    });
    a.start();
    return () => a.stop();
  }, [value, bump, t]);
  return (
    <Animated.Text
      style={[
        fitLine({
          fontFamily: DISPLAY[700],
          fontSize: rem(FONT.title1),
          lineHeight: rem(FONT.title1) * 1.1,
          fontVariant: ['tabular-nums'],
        }),
        {
          color: t.interpolate({ inputRange: [0, 0.4, 1], outputRange: [c.ink, c.accent, c.ink] }),
          transform: [
            { scale: t.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1.25, 1] }) },
          ],
        },
      ]}
    >
      {value}
    </Animated.Text>
  );
}

export function Block({
  v,
  compact = false,
}: {
  v: Extract<SheetView, { kind: 'block' }>;
  compact?: boolean;
}) {
  const s = useSnapshot(v);
  const c = useColors();
  const tally = [
    { key: 'apps', k: s.tally.apps, l: sheetCoreText.tallyApps },
    { key: 'g', k: s.tally.g, l: sheetCoreText.tallyGoals },
    {
      key: 'a',
      k: s.back ? s.tally.cs : s.tally.a,
      l: s.back ? sheetCoreText.tallyCleanSheets : sheetCoreText.tallyAssists,
    },
    { key: 'rating', k: s.tally.rating, l: sheetCoreText.tallyRating },
  ];
  // T-11-379 평점 구성(뛴 경기 평균) — 경기가 다 나온 뒤에 채워진다.
  const parts = s.rated ? ratingBreakdown(v.rated ?? []) : null;
  return (
    <>
      {!compact ? (
        <>
          {s.eyebrow ? <Txt v="eyebrow">{s.eyebrow}</Txt> : null}
          <Txt v="h2" accessibilityRole="header">
            {s.title}
          </Txt>
        </>
      ) : null}
      <ProgBar progress={s.progress} fill={s.fill} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: -6 }}>
        <Txt tone="muted" style={{ fontSize: rem(FONT.caption), fontVariant: ['tabular-nums'] }}>
          {s.round}
        </Txt>
        <Txt
          tone="muted"
          testID="block-wdl"
          style={{ fontSize: rem(FONT.caption), fontVariant: ['tabular-nums'] }}
        >
          {sheetCoreText.wdl(s.wdl)}
        </Txt>
      </View>
      <StatGrid items={tally.map((t) => ({ key: t.key, l: t.l, v: <Bump value={t.k} /> }))} />
      {/* T-11-390 결정적 장면에서 멈추면 경기 줄 대신 선택 카드를 띄운다. */}
      {s.moment ? <KeyMoment m={s.moment} choose={(id) => v.moment?.choose(id)} /> : null}
      {/* 새 경기 줄이 위에 붙고, 지난 줄은 muted로 누른다. */}
      <View style={{ minHeight: 124, gap: 4, display: s.moment ? 'none' : 'flex' }}>
        {s.ticker.map((m, i) => (
          <Enter key={m.key} kind="translateY" from={-6} ms={250}>
            <TickerLine m={m} muted={i > 0} bold={i === 0} />
          </Enter>
        ))}
      </View>
      {parts ? (
        <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }} testID="rating-parts">
          <Txt style={{ fontSize: rem(FONT.caption), fontWeight: '700' }}>{R.partsTitle}</Txt>
          {` · ${partsText(parts)}`}
        </Txt>
      ) : null}
      <View style={{ gap: 6 }}>
        {s.extras.map((x, i) => (
          <Txt
            key={i}
            tone={x.done ? 'muted' : 'ink'}
            style={{ fontSize: rem(FONT.body2), lineHeight: rem(FONT.body2) * 1.55 }}
          >
            {x.done ? (
              <Txt style={{ color: c.good }}>{'✓ '}</Txt>
            ) : (
              <Txt style={{ color: c.accent }}>{'▸ '}</Txt>
            )}
            {x.text}
          </Txt>
        ))}
      </View>
      {s.skip && !compact ? <SkipLink onPress={() => v.skip?.()} /> : null}
    </>
  );
}
