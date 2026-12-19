// T-10-012 확률 도감(웹 EventDex.svelte). 공통 규칙과 이벤트별 선택지 확률(범위·영향 요인)을 게임 코드에서 직접 뽑아 보여
// 준다. 스토리·특별 이벤트는 한 번 겪어야 열린다(스포일러 보호). 분석 코드와 함께 처음 열 때 불러오는 화면이다.
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import '@offside/game/index';
import { DEX_GROUPS, eventDex, type DexEntry, type DexGroup } from '@offside/game/eventDex';
import { dexRules, oddsText } from '@offside/app-core/dexText';
import { dexSeen } from '@offside/app-core/dex';
import { dexText as L } from '@offside/app-core/i18n/ko/dex';
import { takeFocus } from '../../game/nav';
import { appState } from '../../store';
import { rem } from '../../theme/type';
import { useColors } from '../../theme/useColors';
import { Card } from '../../ui/Card';
import { Chip, Pill } from '../../ui/bits';
import { Press } from '../../ui/Press';
import { Screen } from '../../ui/Screen';
import { Topbar } from '../../ui/Topbar';
import { Txt } from '../../ui/Txt';
import { AutoGrid, TabOpt } from '../board/parts';
import { tn } from '@offside/game/i18n/names';
import { Fairness } from './Fairness';
import { PositionGuide } from '../game/PositionGuide';
import { Glossary } from './Glossary';
import { PitchCard } from '../../ui/Card';
import { Fold, Terms } from './Fold';

/** 이벤트 한 칸 — 눌러서 선택지별 확률을 펼친다(웹 <details>). */
function DexItem({
  e,
  found,
  locked,
  first,
}: {
  e: DexEntry;
  found: boolean;
  locked: boolean;
  first: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const wrap = {
    borderTopWidth: first ? 0 : 1,
    borderTopColor: c.line,
    paddingVertical: 10,
    paddingHorizontal: 2,
  } as const;
  // 펼친 이벤트는 테두리 카드(왼쪽 강조 띠)로 감싸 어디까지가 그 이벤트인지 보이게 한다(웹 .dex-list).
  const openWrap = {
    marginVertical: 6,
    borderWidth: 1,
    borderLeftWidth: 4,
    borderColor: `${c.accent}8c`,
    borderLeftColor: c.accent,
    borderRadius: RADIUS.sm,
    backgroundColor: `${c.accent}0f`,
  } as const;
  if (locked)
    return (
      <View testID={`dex-${e.ids[0]}`} style={[wrap, { flexDirection: 'row', gap: 8 }]}>
        <Txt accessibilityElementsHidden style={{ fontSize: rem(FONT.body2) }}>
          🔒
        </Txt>
        <Txt tone="muted" style={{ fontSize: rem(FONT.body2), flex: 1 }}>
          {e.group === 'story' ? L.lockedStory({ stage: e.story?.stage ?? '?' }) : L.lockedSpecial}
        </Txt>
      </View>
    );
  return (
    <View
      testID={`dex-${e.ids[0]}`}
      style={open ? openWrap : { borderTopWidth: first ? 0 : 1, borderTopColor: c.line }}
    >
      <Press
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={L.tapHint}
        onPress={() => setOpen((v) => !v)}
        scale={0.99}
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          minHeight: 48,
          paddingVertical: 8,
          paddingHorizontal: open ? 10 : 2,
        }}
      >
        <Txt bold tone={open ? 'accent' : undefined} style={{ flex: 1 }}>
          {found ? (
            <Txt accessibilityLabel={L.foundMark} style={{ color: c.good, fontWeight: '700' }}>
              {'✓ '}
            </Txt>
          ) : null}
          {e.title}
        </Txt>
        <View
          style={{
            flexDirection: 'row',
            gap: 4,
            flexShrink: 1,
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
          }}
        >
          {e.pos ? <Pill>{e.pos}</Pill> : null}
          {e.story ? <Pill>{`${tn(e.story.name)} ${e.story.stage}/${e.story.total}`}</Pill> : null}
          <Txt
            accessibilityElementsHidden
            importantForAccessibility="no"
            tone={open ? 'accent' : 'muted'}
            style={{ fontSize: 13, lineHeight: 20 }}
          >
            {open ? '▴' : '▾'}
          </Txt>
        </View>
      </Press>
      {open ? (
        <View style={{ gap: 10, paddingHorizontal: 10, paddingBottom: 10 }}>
          <Txt
            tone="muted"
            bold
            style={{
              fontSize: rem(FONT.caption),
              paddingTop: 8,
              borderTopWidth: 1,
              borderStyle: 'dashed',
              borderTopColor: c.line,
            }}
          >
            {L.choicesHead({ n: e.choices.length })}
          </Txt>
          {e.choices.map((ch, i) => (
            <View
              key={i}
              style={{
                gap: 6,
                paddingVertical: 8,
                paddingHorizontal: 10,
                borderRadius: RADIUS.sm,
                backgroundColor: c.surface2,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <Txt style={{ flex: 1, fontSize: rem(FONT.body2) }}>{ch.label}</Txt>
                <Txt
                  bold
                  style={{
                    fontSize: rem(FONT.body2),
                    fontVariant: ['tabular-nums'],
                    color: ch.kind !== 'odds' ? c.good : c.ink,
                  }}
                >
                  {oddsText(ch)}
                </Txt>
              </View>
              {ch.factors.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {ch.factors.map((f) => (
                    <Chip
                      key={f.label}
                      text={`${f.up ? '▲' : '▼'} ${f.label}`}
                      dir={f.up ? 'up' : 'down'}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          ))}
          {e.dependsOnPast ? (
            <Txt tone="muted" style={{ fontSize: rem(FONT.caption), marginTop: -2 }}>
              {L.dependsOnPast}
            </Txt>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export default function Dex() {
  const RULES = useMemo(() => dexRules(), []);
  const [focusFair] = useState(() => takeFocus('fairness'));
  const [focusTypes] = useState(() => takeFocus('types'));
  const [focusGlossary] = useState(() => takeFocus('glossary'));
  const [dex, setDex] = useState<DexEntry[] | null>(null);
  const [filter, setFilter] = useState<DexGroup | 'all'>('all');
  const [rulesOpen, setRulesOpen] = useState(true);
  const seen = useMemo(() => dexSeen(appState.G), []);
  const found = (e: DexEntry) => e.ids.some((id) => seen.has(id));
  const hidden = (e: DexEntry) => DEX_GROUPS.find((g) => g.id === e.group)!.hidden && !found(e);
  // 전체 보기는 분류 순서(커리어 → 포지션 → 스토리 → 특별)로 묶는다.
  const order = (e: DexEntry) => DEX_GROUPS.findIndex((g) => g.id === e.group);
  const shown = dex
    ? dex.filter((e) => filter === 'all' || e.group === filter).sort((a, b) => order(a) - order(b))
    : [];
  const foundCount = dex ? dex.filter(found).length : 0;

  // 분석은 수십~수백 ms라 화면을 먼저 그린 뒤 계산한다.
  useEffect(() => {
    const t = setTimeout(() => setDex(eventDex()), 0);
    return () => clearTimeout(t);
  }, []);

  return (
    <Screen>
      <Topbar />
      <Card gap={14}>
        <View>
          <Txt v="eyebrow">Odds</Txt>
          <Txt v="h1" accessibilityRole="header">
            {L.title}
          </Txt>
          <Txt tone="muted" style={{ fontSize: rem(FONT.label), marginTop: 6 }}>
            {L.intro}
          </Txt>
        </View>

        <PitchCard gap={6}>
          <Txt bold tone="onPitch">
            {L.exampleTitle}
          </Txt>
          <Txt v="sm" tone="onPitch">
            {L.example}
          </Txt>
        </PitchCard>
        <Fairness initialOpen={focusFair} />
        {/* T-11-355 선수 유형 도감(선수 생성 · 시즌 탭과 같은 내용). 진행 중인 커리어가 있으면 그 포지션부터. */}
        <PositionGuide pos={appState.G?.pos ?? 'FW'} initialOpen={focusTypes} />
        {/* T-11-732 용어 사전(게임 숫자 · 축구 용어). 설정 · "?" 설명 창에서 들어오면 펼친다. */}
        <Glossary initialOpen={focusGlossary} />

        <Fold
          title={L.rulesTitle}
          open={rulesOpen}
          onToggle={() => setRulesOpen((v) => !v)}
          testID="dex-rules"
        >
          <Terms list={RULES} />
        </Fold>

        {!dex ? (
          <Txt tone="muted" accessibilityLiveRegion="polite">
            {L.calculating}
          </Txt>
        ) : (
          <>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'baseline',
              }}
            >
              <Txt v="h2" accessibilityRole="header">
                {L.events}
              </Txt>
              <Txt tone="muted" testID="dex-progress" style={{ fontSize: rem(FONT.label) }}>
                {L.foundCount({ n: foundCount, total: dex.length })}
              </Txt>
            </View>
            <AutoGrid
              min={56}
              gap={6}
              items={[
                <TabOpt
                  key="all"
                  tight
                  title={L.filterAll}
                  selected={filter === 'all'}
                  testID="dex-filter-all"
                  onPress={() => setFilter('all')}
                />,
                ...DEX_GROUPS.map((g) => (
                  <TabOpt
                    key={g.id}
                    tight
                    title={g.name}
                    selected={filter === g.id}
                    testID={`dex-filter-${g.id}`}
                    onPress={() => setFilter(g.id)}
                  />
                )),
              ]}
            />
            <Txt tone="muted" style={{ fontSize: rem(FONT.caption), marginTop: -6 }}>
              {L.tapHint}
            </Txt>
            <View>
              {shown.map((e, i) => (
                <DexItem key={e.ids[0]} e={e} found={found(e)} locked={hidden(e)} first={i === 0} />
              ))}
            </View>
            <Txt tone="muted" style={{ fontSize: rem(FONT.caption) }}>
              {L.noteApp}
            </Txt>
          </>
        )}
      </Card>
    </Screen>
  );
}
