import { CareerOverview } from './CareerOverview';
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { coachFeedback } from '@offside/app-core/career-feedback';
// 시즌 탭(웹 tabs/SeasonTab.svelte, T-11-025): 구간 리포트 → 다음 구간 준비(컨디션·훈련·자기 투자) → 시즌 현황(진행 막대·
// 누적 기록·순위표·대회) → 스토리 → 최근 소식. 진행·이벤트 확인 버튼은 화면 아래 고정 바(Game.tsx, T-11-036)에 있다.
// 리포트와 겹치는 숫자·소식은 다시 그리지 않는다.
// 새 리포트가 뜨면 아래 카드들을 차례로 비추며 내려가는 결과 안내가 돈다(useResultTour).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, View, type LayoutChangeEvent } from 'react-native';
import Svg, { G, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSnapshot } from 'valtio';
import { visibleCareerLog } from '@offside/app-core/potential-view';
import { gameSeasonText as L } from '@offside/app-core/i18n/ko/gameSeason';
import { bracketView, type BracketRow } from '@offside/app-core/bracket';
import { PHASES, LAST_PHASE } from '@offside/game/data';
import {
  roundRange,
  logLabel,
  TRAININGS,
  trainingLabel,
  trainingCard,
  trainingGrowthNotes,
  trainingOvrNote,
  type TrainingGrowthNote,
  INVESTS,
  investCard,
  investCost,
  investName,
  investNote,
  plannedSpend,
  investDef,
  fmtMoney,
  STORIES,
  turnNo,
} from '@offside/game/engine';
import { investHelpText } from '@offside/app-core/invest-view';
import { eventById } from '@offside/game/events-data';
import type { GameState } from '@offside/game/types';
import { PositionGuide } from './PositionGuide';
import { TrainRadar } from './TrainRadar';
import { focusOf } from '@offside/game/player';
import { careerGuideText as CG } from '@offside/app-core/i18n/ko/careerGuide';
import {
  RANK_SEEN_RATIO,
  RESULT_TOUR,
  rankBeforeOf,
  TOUR_PICK_MS,
  TOUR_RANK_DELAY,
  TOUR_RANK_MS,
  type TourGate,
  type TourSpot,
} from '@offside/app-core/resultTour';
import type { PhaseReport as PhaseReportData } from '@offside/app-core/sheets';
import { save } from '../../game/host';
import { useTween } from '../../sheets/useTween';
import { appState, prefs, sheetState } from '../../store';
import { useColors } from '../../theme/useColors';
import { DISPLAY, rem } from '../../theme/type';
import { Card } from '../../ui/Card';
import { Opt, Pill } from '../../ui/bits';
import { measureShown, onScrolled, scrollTo, scrollY, viewH } from '../../ui/scroll';
import { PINNED_H } from '../../ui/Tabs';
import { Press } from '../../ui/Press';
import { Txt } from '../../ui/Txt';
import { Chevron } from '../../ui/Chevron';
import { LeagueTable, SubTitle, type RankPlay } from './LeagueTable';
import { PhaseReport } from './PhaseReport';
import { CompIcon } from '../../ui/CompIcon';
import { tn } from '@offside/game/i18n/names';
import { appFormatText } from '@offside/app-core/i18n/ko/appFormat';
import { TermHelp } from '../../components/TermHelp';

function meterTone(v: number, badAt: number, warnAt: number): 'bad' | 'warn' | 'good' {
  return v < badAt ? 'bad' : v < warnAt ? 'warn' : 'good';
}

/** 컨디션·사기·인기 막대(웹 .meter: 이름 54 · 막대 · 값 34). 값이 바뀌면 막대가 0.4초 동안 따라간다. */
function Meter({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'good' | 'warn' | 'bad' | 'acc';
}) {
  const c = useColors();
  const pct = Math.min(100, Math.round(value));
  const [w] = useTween([pct], 400);
  const fill = tone === 'acc' ? c.accent : c[tone];
  return (
    <View
      accessible
      accessibilityLabel={`${label} ${Math.round(value)}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
    >
      <Txt style={{ width: 72, fontSize: rem(FONT.label) }}>{label}</Txt>
      <View
        style={{
          flex: 1,
          height: 8,
          backgroundColor: c.surface2,
          borderRadius: 4,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: 'transparent',
        }}
      >
        <View style={{ width: `${w}%`, height: '100%', borderRadius: 4, backgroundColor: fill }} />
      </View>
      <Txt
        style={{
          width: 34,
          textAlign: 'right',
          fontFamily: DISPLAY[600],
          fontSize: rem(FONT.body),
        }}
      >
        {Math.round(value)}
      </Txt>
    </View>
  );
}

/** 이름 · (점/문구) · (문구) 한 줄(웹 .story-row: 위에 구분선). */
function StoryRow({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 9,
        borderTopWidth: 1,
        borderTopColor: c.line,
      }}
    >
      {children}
    </View>
  );
}
/** T-11-261 대륙 대회 녹아웃 대진 한 줄(웹 .bracket-row): 단계 · vs 상대 · 차전 · 결과 알약. */
function BracketRows({
  rows,
  note,
  label,
}: {
  rows: BracketRow[];
  note: string | null;
  label: string;
}) {
  const c = useColors();
  const tone = (r: BracketRow) =>
    r.state === 'won' || r.state === 'champion'
      ? c.good
      : r.state === 'lost' || r.state === 'runnerUp'
        ? c.bad
        : c.accent;
  return (
    <View
      accessibilityLabel={label}
      testID="bracket"
      style={{
        marginBottom: 6,
        paddingLeft: 10,
        borderLeftWidth: 2,
        borderLeftColor: c.line,
        gap: 4,
      }}
    >
      {rows.map((r, i) => (
        <View
          key={i}
          testID={`bracket-row-${r.state}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
        >
          <Txt v="sm" style={{ fontWeight: '700' }}>
            {r.stage}
          </Txt>
          <Txt v="sm" style={{ flex: 1 }} numberOfLines={1}>
            {r.vs}
          </Txt>
          <Txt v="sm" tone="muted" style={{ fontSize: rem(FONT.caption) }}>
            {r.legs}
          </Txt>
          <Txt
            v="sm"
            style={{
              fontSize: rem(FONT.caption),
              fontWeight: '700',
              color: tone(r),
              borderWidth: 1,
              borderColor: tone(r),
              borderRadius: RADIUS.pill,
              paddingHorizontal: 7,
              paddingVertical: 1,
            }}
          >
            {r.result}
          </Txt>
        </View>
      ))}
      {note ? (
        <Txt v="sm" tone="muted" testID="bracket-note">
          {note}
        </Txt>
      ) : null}
    </View>
  );
}
const RowMuted = ({ children }: { children: ReactNode }) => (
  <Txt
    tone="muted"
    style={{ fontSize: rem(FONT.caption), minWidth: 64, textAlign: 'right', flexShrink: 1 }}
  >
    {children}
  </Txt>
);

// T-11-025 결과 안내(웹 SeasonTab tour): 중계 시트를 닫고 새 리포트가 뜨면, 리포트를 읽을 시간을 준 뒤 아래 카드들을
// 차례로 화면 위쪽에 맞춰 부드럽게 내려가며 잠깐씩 테두리를 두르고, 최근 소식에서 멈춘다(T-11-036 진행 버튼은 아래 고정 바라
// 'go' 단계는 자리를 등록하지 않아 건너뛴다). 훈련·자기 투자 카드에서는
// 사용자가 하나를 고를 때까지 기다렸다가(고른 카드가 톡 튄다) 넘어가고, 시즌 현황에서는 순위표의 내 팀 순위 변동을
// 움직여 보여 준다. 기다리는 카드 밖의 단계에서 화면을 만지면 바로 그만둔다. 동작 줄이기면 돌지 않는다.
/** 안내를 이미 돈 리포트 — 탭을 오가며 다시 마운트돼도 한 리포트에 한 번만. */
let touredKey = 0;
/** 순위 변동 연출을 이미 튼 리포트 — 안내든 직접 스크롤이든 한 리포트에 한 번만(웹 rankedKey). */
let rankedKey = 0;

interface Tour {
  /** 화면을 만졌다(고르기를 기다리는 중이 아니면 그만둔다). */
  touch: () => void;
  pick: (g: TourGate) => void;
}

function useResultTour(report: PhaseReportData | null) {
  const { motionOK } = useSnapshot(prefs);
  const insets = useSafeAreaInsets();
  const views = useRef<Partial<Record<TourSpot, View | null>>>({});
  const tour = useRef<Tour | null>(null);
  const [spot, setSpot] = useState<TourSpot | null>(null);
  const [wait, setWait] = useState<TourGate | null>(null);
  const [rankPlay, setRankPlay] = useState<RankPlay | null>(null);
  const [touring, setTouring] = useState(false);
  const table = useRef<View | null>(null);
  const rankBefore = rankBeforeOf(report?.rank);
  const playRank = () => {
    if (!report || rankBefore === null || report.key === rankedKey) return;
    rankedKey = report.key;
    setRankPlay({ before: rankBefore, key: report.key });
  };

  // T-11-990 결과 창에서 바로 이벤트를 열면 시트가 덮고 있으니, 닫혀서 리포트가 보일 때부터 돈다(웹 SeasonTab).
  const { open } = useSnapshot(sheetState);
  const [seenKey, setSeenKey] = useState(0);
  useEffect(() => {
    if (!open) setSeenKey(report?.key ?? 0);
  }, [open, report?.key]);

  useEffect(() => {
    const k = seenKey;
    if (!report || !k || k !== report.key || k === touredKey) return;
    touredKey = k;
    if (!motionOK) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const later = (fn: () => void, ms: number) => void timers.push(setTimeout(fn, ms));
    let waiting: TourGate | null = null;
    let alive = true;
    const stop = () => {
      alive = false;
      setTouring(false);
      timers.forEach(clearTimeout);
      waiting = null;
      tour.current = null;
      setSpot(null);
      setWait(null);
    };
    const steps = RESULT_TOUR.filter(([k]) => views.current[k]);
    const go = (i: number) => {
      if (i >= steps.length) return stop();
      const [k, w] = steps[i]!;
      const gate = typeof w !== 'number';
      if (i)
        views.current[k]?.measureInWindow((_x, y, _w, h) => {
          if (!alive) return;
          // 위에 붙은 메뉴 탭(T-11-1019) 바로 아래에 멈춘다.
          let to = scrollY() + y - insets.top - 12 - PINNED_H;
          // 고르기를 기다리는 카드가 화면보다 길면 선택지·설명이 있는 아래쪽이 보이게 바닥에 맞춘다.
          if (gate) to = Math.max(to, scrollY() + y + h - (viewH() - 12));
          scrollTo(Math.max(0, to), true);
        });
      setSpot(k);
      if (gate) {
        waiting = w;
        setWait(w);
        return;
      }
      let ms = w;
      if (k === 'status' && rankBefore !== null) {
        later(playRank, TOUR_RANK_DELAY);
        ms += TOUR_RANK_MS;
      }
      later(() => go(i + 1), ms);
    };
    tour.current = {
      touch: () => void (waiting || stop()),
      pick: (g) => {
        if (g !== waiting) return;
        waiting = null;
        setWait(null);
        const i = steps.findIndex(([k]) => k === (g === 'train' ? 'prep' : 'invest'));
        later(() => go(i + 1), TOUR_PICK_MS);
      },
    };
    setTouring(true);
    go(0);
    return stop;
    // 새 리포트(key)마다 한 번만 돈다.
  }, [seenKey]);

  // T-11-162 안내가 순위 연출까지 가지 못했으면, 사용자가 직접 내려와 순위표가 화면에 들어올 때 한 번 튼다(웹 SeasonTab).
  useEffect(() => {
    if (touring || rankBefore === null || !motionOK || report?.key === rankedKey) return;
    if (seenKey !== report?.key) return;
    // 한 번 틀면 구독을 끊어 스크롤마다 재지 않는다.
    let off = () => {};
    const check = () =>
      measureShown(table.current, (share) => {
        if (share < RANK_SEEN_RATIO) return;
        off();
        playRank();
      });
    off = onScrolled(check);
    check();
    return () => off();
  }, [touring, seenKey, report?.key, motionOK]);

  /** Spotlight에 넘길 등록 함수 — 안내가 스크롤해 갈 카드 자리를 재 둔다. */
  const reg = (id: TourSpot) => (v: View | null) => void (views.current[id] = v);
  return { spot, wait, rankPlay, tour, reg, table };
}

/** 안내가 비추는 카드 감싸개 — 자리를 등록하고, 지금 비추는 카드면 바깥에 강조 테두리를 두른다(웹 [data-tour-spot]). */
function Spotlight({
  reg,
  on,
  onLayout,
  children,
}: {
  reg: (v: View | null) => void;
  on: boolean;
  onLayout?: (e: LayoutChangeEvent) => void;
  children: ReactNode;
}) {
  const c = useColors();
  return (
    <View
      ref={reg}
      collapsable={false}
      onLayout={onLayout}
      style={{
        margin: -5,
        padding: 3,
        borderWidth: 2,
        borderRadius: RADIUS.lg,
        borderColor: on ? c.tint : 'transparent',
      }}
    >
      {children}
    </View>
  );
}

/** 고르기를 기다리는 카드의 안내 줄(웹 .tour-hint). */
function TourHint({ children }: { children: string }) {
  const c = useColors();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        paddingVertical: 6,
        paddingHorizontal: 10,
        borderRadius: RADIUS.sm,
        backgroundColor: c.tintFill,
      }}
    >
      <Txt style={{ fontSize: rem(FONT.label), fontWeight: '700', color: c.tint }}>{children}</Txt>
    </View>
  );
}

/** 고른 선택지가 톡 튄다(웹 .opt[data-picked] — 0.96배로 눌렸다가 1.03배로 튀고 제자리로). */
function PickPop({ on, children }: { on: boolean; children: ReactNode }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!on) return;
    const a = Animated.sequence([
      Animated.timing(v, { toValue: 0.96, duration: 180, useNativeDriver: true }),
      Animated.timing(v, { toValue: 1.03, duration: 180, useNativeDriver: true }),
      Animated.timing(v, { toValue: 1, duration: 240, useNativeDriver: true }),
    ]);
    a.start();
    return () => a.stop();
  }, [on, v]);
  return <Animated.View style={{ flex: 1, transform: [{ scale: v }] }}>{children}</Animated.View>;
}

interface Choice {
  id: string;
  label: string;
  /** 없으면 이름과 태그만(시즌 탭 훈련 칩 — 효과는 고른 뒤 설명 칸에). */
  effect?: string[];
  tag: string;
  /** 주력 능력치 훈련이면 이름 옆 ★(육각형 보기의 축 표시와 같다). */
  star?: boolean;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}

/** 훈련·자기 투자 선택지(웹 .train grid 3열) — 3개씩 끊어 줄로 그리고, 모자란 칸은 빈 칸으로 폭을 맞춘다.
 * T-11-025 카드에는 무엇이 오르는지(첫 효과)와 눈여겨볼 한 가지(주력·비용 등)만 두고, 나머지 효과는 고른 카드의 설명 칸에서. */
function ChoiceGrid({
  testPrefix,
  items,
  popped,
}: {
  testPrefix: string;
  items: Choice[];
  /** 방금 고른 선택지(안내가 고르기를 기다리던 중에 고른 것만) — 톡 튀는 효과를 준다. */
  popped?: string | null;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map((it) => (
        <View key={it.id} testID={`${testPrefix}-${it.id}`} style={{ flexGrow: 1, flexBasis: 100 }}>
          <PickPop on={popped === it.id}>
            <Opt
              selected={it.selected}
              disabled={it.disabled}
              onPress={it.onPress}
              style={{
                flex: 1,
                paddingVertical: it.selected ? 7.5 : 9,
                paddingHorizontal: it.selected ? 8.5 : 10,
              }}
            >
              <Txt style={{ fontSize: rem(FONT.body2), fontWeight: '700' }}>
                {it.label}
                {it.star ? <Txt style={{ color: c.tint }}>{' ★'}</Txt> : null}
              </Txt>
              {it.effect ? (
                <Txt
                  tone="muted"
                  style={{ fontSize: rem(FONT.caption), lineHeight: rem(FONT.caption) * 1.35 }}
                >
                  {it.effect[0]}
                </Txt>
              ) : null}
              {it.tag ? (
                <Txt
                  style={{
                    fontSize: rem(FONT.caption),
                    lineHeight: rem(FONT.caption) * 1.35,
                    fontWeight: '600',
                    color: c.tint,
                  }}
                >
                  {it.tag}
                </Txt>
              ) : null}
            </Opt>
          </PickPop>
        </View>
      ))}
    </View>
  );
}

/** 고른 선택지의 자세한 설명(웹 .train-help) — 제목 옆에 효과 전체를 붙인다. */
type TrainView = 'buttons' | 'radar';
/** T-11-219 훈련 방향 보기(버튼 · 육각형) — 탭을 오가도 앱을 켜 둔 동안 유지한다(웹 SeasonTab의 module 상태). */
let lastTrainView: TrainView = 'buttons';

/** 훈련 방향 제목 오른쪽의 보기 전환 아이콘(웹 .train-view). */
function TrainViewToggle({
  view,
  onChange,
}: {
  view: TrainView;
  onChange: (v: TrainView) => void;
}) {
  const c = useColors();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={L.trainViewGroup}
      style={{
        flexDirection: 'row',
        gap: 2,
        padding: 2,
        borderWidth: 1,
        borderColor: 'transparent',
        borderRadius: RADIUS.sm,
        backgroundColor: c.surface2,
      }}
    >
      {(['buttons', 'radar'] as const).map((v) => {
        const on = view === v;
        const color = on ? c.tint : c.muted;
        return (
          <Press
            key={v}
            onPress={() => onChange(v)}
            testID={`train-view-${v}`}
            accessibilityRole="tab"
            accessibilityLabel={v === 'buttons' ? L.trainViewButtons : L.trainViewRadar}
            accessibilityState={{ selected: on }}
            hitSlop={{ top: 5, bottom: 5 }}
            style={{
              width: 44,
              height: 34,
              borderRadius: RADIUS.sm,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? c.segOn : 'transparent',
            }}
          >
            <Svg width={18} height={18} viewBox="0 0 18 18">
              {v === 'buttons' ? (
                <G fill={color}>
                  <Rect x={1} y={1} width={7} height={7} rx={2} />
                  <Rect x={10} y={1} width={7} height={7} rx={2} />
                  <Rect x={1} y={10} width={7} height={7} rx={2} />
                  <Rect x={10} y={10} width={7} height={7} rx={2} />
                </G>
              ) : (
                <G>
                  <Path
                    d="M9 1.5 15.5 5.25v7.5L9 16.5 2.5 12.75v-7.5Z"
                    fill="none"
                    stroke={color}
                    strokeWidth={1.8}
                    strokeLinejoin="round"
                  />
                  <Path d="M9 5.5 12 8.5 9 12.5 6.5 9Z" fill={color} />
                </G>
              )}
            </Svg>
          </Press>
        );
      })}
    </View>
  );
}

function HelpBox({
  testID,
  title,
  effect,
  notes = [],
  body,
  action,
}: {
  testID: string;
  title: string;
  /** T-11-221 제목 줄 오른쪽 끝 글자 버튼(투자 '선택 해제'). */
  action?: ReactNode;
  effect: string[];
  /** T-11-219 훈련 성장 배율 안내(주력·치우침·최고치). */
  notes?: TrainingGrowthNote[];
  body?: string;
}) {
  const c = useColors();
  return (
    <View
      testID={testID}
      accessibilityLiveRegion="polite"
      style={{
        gap: 4,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: RADIUS.sm,
        backgroundColor: c.surface2,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Txt
          style={{
            flex: 1,
            fontSize: rem(FONT.label),
            lineHeight: rem(FONT.label) * 1.5,
            fontWeight: '700',
          }}
        >
          {title}
          {effect.length ? (
            <Txt tone="muted" style={{ fontSize: rem(FONT.label), fontWeight: '700' }}>
              {` · ${effect.join(' · ')}`}
            </Txt>
          ) : null}
        </Txt>
        {action}
      </View>
      {notes.map((n) => (
        <Txt
          key={n.text}
          tone={n.tone}
          style={{ fontSize: rem(FONT.label), lineHeight: rem(FONT.label) * 1.5 }}
        >
          {n.text}
        </Txt>
      ))}
      {body ? (
        <Txt style={{ fontSize: rem(FONT.label), lineHeight: rem(FONT.label) * 1.5 }}>{body}</Txt>
      ) : null}
    </View>
  );
}

const FEED_SHORT = 5;
const FEED_LONG = 14;

export function SeasonTab({ s }: { s: GameState }) {
  const c = useColors();
  const { report: rep } = useSnapshot(appState);
  const report = rep && rep.year === s.year ? (rep as PhaseReportData) : null;
  const [feedAll, setFeedAll] = useState(false);
  const coach = coachFeedback(s);
  const S = s.season;
  const avg = S.apps ? (S.ratingSum / S.apps).toFixed(2) : '-';
  const phase = Math.min(s.phase, LAST_PHASE);
  // T-11-254 이적시장을 잠시 닫았을 때(웹 SeasonTab과 같다): 끝난 시즌(year - 1)을 '시즌 종료'로 보이고 훈련·투자는 숨긴다.
  const ended = s.pending?.type === 'market';
  const label = ended
    ? L.seasonOver
    : phase === 0
      ? L.preseason
      : `${PHASES[phase]} · ${roundRange(s, phase)}`;
  const back = s.pos === 'GK' || s.pos === 'DF';
  const lastCol = (back ? [L.colCs, S.cs] : [L.colAssists, S.assists]) as [string, number];
  const comps = s.season.comps || [];
  const activeStories = Object.entries(s.story || {}).filter(([, v]) => !v.done);
  const t = turnNo(s);
  const picked = TRAININGS.find((x) => x.id === s.training);
  const invest = investDef(s);
  const spend = plannedSpend(s);
  // 리포트가 개막 후 첫 구간이면 시즌 누적 = 구간 기록이라 누적 칸을 숨긴다. 개막 전(0경기)에도 숨긴다.
  const showTotals = S.played > 0 && !(report?.block && S.played === report.games.length);
  // 최근 소식: 리포트에 이미 나온 구간 기록은 빼고 5줄만, '더 보기'로 14줄까지.
  const hide = report ? logLabel(report.year, report.ph) : null;
  const feed = visibleCareerLog(s.log)
    .filter((l) => l.t !== hide)
    .slice(0, FEED_LONG);
  // 안내가 단계마다 탭을 다시 그리므로 선택지 카드 계산은 게임 상태가 바뀔 때만 한다(설명 칸도 같은 값을 쓴다).
  const [trainView, setTrainViewState] = useState<TrainView>(lastTrainView);
  const setTrainView = (v: TrainView) => {
    lastTrainView = v;
    setTrainViewState(v);
  };
  const trainCards = useMemo(
    () => new Map(TRAININGS.map((tr) => [tr.id, trainingCard(s, tr)])),
    [s],
  );
  const investCards = useMemo(() => new Map(INVESTS.map((d) => [d.id, investCard(s, d)])), [s]);
  const focus = useMemo(() => focusOf(s), [s]);
  const { spot, wait, rankPlay, tour, reg, table } = useResultTour(report);
  const [popped, setPopped] = useState<{ g: TourGate; id: string } | null>(null);

  function pick(g: TourGate, id: string) {
    if (wait === g) {
      setPopped({ g, id });
      setTimeout(() => setPopped(null), TOUR_PICK_MS);
    }
    tour.current?.pick(g);
  }

  function setTraining(id: string) {
    appState.G!.training = id;
    save();
    pick('train', id);
  }

  function setInvest(id: string) {
    appState.G!.invest = id;
    save();
    pick('invest', id);
  }

  function waitText(k: string): string {
    const ch = (s.chains || []).find((x) => {
      const e = eventById(x.id);
      return e && e.story === k;
    });
    if (!ch) return '';
    return ch.at <= t ? L.storySoon : L.storyWait({ n: ch.at - t });
  }

  return (
    <View style={{ gap: 14 }} onTouchStart={() => tour.current?.touch()}>
      {report ? (
        <Spotlight reg={reg('report')} on={spot === 'report'}>
          <PhaseReport key={report.key} r={report} />
        </Spotlight>
      ) : null}

      <CareerOverview s={s} />
      <Spotlight reg={reg('status')} on={spot === 'status'}>
        <Card gap={14}>
          <View>
            <Txt v="h2" accessibilityRole="header">
              {label}
            </Txt>
            <View style={{ flexDirection: 'row', gap: 4, marginTop: 10 }}>
              {[0, 1, 2].map((i) => (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor:
                      ended || i < phase ? c.pitch2 : i === phase ? c.accent : c.line,
                  }}
                />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 4, marginTop: 4 }}>
              {[L.preseason, L.phaseFirst, L.phaseSecond].map((tl) => (
                <Txt key={tl} tone="muted" center style={{ flex: 1, fontSize: rem(FONT.caption2) }}>
                  {tl}
                </Txt>
              ))}
            </View>
          </View>
          {showTotals ? (
            <Txt testID="season-totals" tone="muted" style={{ fontSize: rem(FONT.label) }}>
              {L.totals({
                w: S.w,
                d: S.d,
                l: S.l,
                apps: S.apps,
                goals: S.goals,
                col: lastCol[0],
                colN: lastCol[1],
                rating: avg,
              })}
            </Txt>
          ) : null}
          <View ref={table} collapsable={false}>
            <LeagueTable s={s} play={rankPlay} />
          </View>
          {comps.length ? (
            <View>
              <SubTitle>{L.compsTitle}</SubTitle>
              {comps.map((cp) => {
                const bracket = bracketView(cp);
                return (
                  <View key={cp.name}>
                    <StoryRow>
                      <CompIcon ko={cp.name} size={24} />
                      <Txt style={{ flex: 1, fontSize: rem(FONT.body2), fontWeight: '700' }}>
                        {tn(cp.name)}
                      </Txt>
                      <RowMuted>
                        {`${cp.stage ? tn(cp.stage) : cp.type === 'super' ? L.compSuper : L.compStart}${cp.alive && cp.stage ? ` · ${L.compAlive}` : ''}`}
                      </RowMuted>
                      <RowMuted>{L.compLine({ apps: cp.apps, g: cp.g })}</RowMuted>
                    </StoryRow>
                    {bracket ? (
                      <BracketRows
                        rows={bracket.rows}
                        note={bracket.note}
                        label={L.bracketAria({ name: tn(cp.name) })}
                      />
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}
        </Card>
      </Spotlight>

      {ended ? (
        <Card gap={10} testID="prep-wait">
          <View>
            <Txt v="h2" accessibilityRole="header">
              {L.nextSeasonTitle}
            </Txt>
          </View>
          <Txt v="sm" tone="muted">
            {L.nextSeasonWait}
          </Txt>
        </Card>
      ) : (
        <Spotlight reg={reg('prep')} on={spot === 'prep'}>
          <Card gap={10}>
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Txt v="h2" accessibilityRole="header" style={{ flexShrink: 1 }}>
                  {L.prepTitle}
                </Txt>
                <TermHelp of="seasonPrep" />
              </View>
            </View>
            <View style={{ gap: 9 }}>
              <Meter label={L.condition} value={s.cond} tone={meterTone(s.cond, 40, 65)} />
              <Meter label={L.morale} value={s.morale} tone={meterTone(s.morale, 40, 60)} />
              <Meter label={L.fame} value={s.fame} tone="acc" />
            </View>
            <View style={{ gap: 6 }} testID="coach-feedback">
              <SubTitle>{L.coachMemo}</SubTitle>
              <Txt v="sm">{coach.summary}</Txt>
              {coach.notes.map((note) => (
                <Txt key={note} v="sm" tone="muted">
                  {note}
                </Txt>
              ))}
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <SubTitle>{L.trainingTitle}</SubTitle>
              <TrainViewToggle view={trainView} onChange={setTrainView} />
            </View>
            {wait === 'train' ? (
              <TourHint>{L.trainHint}</TourHint>
            ) : trainView === 'radar' ? (
              <Txt v="sm" tone="muted" testID="train-pick">
                {L.trainPick}
              </Txt>
            ) : null}
            {trainView === 'radar' ? <TrainRadar s={s} onPick={setTraining} /> : null}
            <Txt v="sm" tone="muted">
              {CG.trainWeak}
            </Txt>
            <PositionGuide pos={s.pos} />
            <ChoiceGrid
              testPrefix="train"
              popped={popped?.g === 'train' ? popped.id : null}
              items={(trainView === 'radar' ? TRAININGS.filter((tr) => !tr.attr) : TRAININGS).map(
                (tr) => {
                  const cd = trainCards.get(tr.id)!;
                  return {
                    id: tr.id,
                    label: trainingLabel(s, tr),
                    effect: cd.effect,
                    tag: cd.tag,
                    star: !!tr.attr && focus.includes(tr.attr),
                    selected: s.training === tr.id,
                    onPress: () => setTraining(tr.id),
                  };
                },
              )}
            />
            {picked ? (
              <HelpBox
                testID="train-help"
                title={trainingLabel(s, picked)}
                effect={trainCards.get(picked.id)!.effect}
                notes={trainingGrowthNotes(s, picked)}
                body={trainingOvrNote(s, picked)}
              />
            ) : null}
          </Card>
        </Spotlight>
      )}

      {/* T-11-438 시즌이 끝난 화면(이적시장 대기)에서는 웹처럼 투자 카드를 숨긴다. */}
      {ended ? null : (
        <Spotlight reg={reg('invest')} on={spot === 'invest'}>
          <Card gap={10}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <View style={{ flex: 1 }}>
                <Txt v="h2" accessibilityRole="header">
                  {L.investTitle}
                </Txt>
              </View>
              <Pill>
                {spend
                  ? L.fundsAfter({
                      v: appFormatText.won({ v: fmtMoney(s.money) }),
                      after: appFormatText.won({ v: fmtMoney(Math.max(0, s.money - spend)) }),
                    })
                  : L.funds({ v: appFormatText.won({ v: fmtMoney(s.money) }) })}
              </Pill>
            </View>
            {wait === 'invest' ? <TourHint>{L.investHint}</TourHint> : null}
            {/* T-11-219 드롭다운 대신 칸을 늘 보여 주고(한 번 눌러 고른다), 고른 투자의 설명은 아래 HelpBox에.
              T-11-221 '투자 안 함' 칸은 없애고 2×2만 둔다. 고른 칸을 다시 누르거나 '선택 해제'로 되돌린다. */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {INVESTS.filter((d) => d.id !== 'none').map((d) => {
                const cd = investCards.get(d.id)!;
                const cost = investCost(s, d);
                const note = investNote(d);
                const sel = invest.id === d.id;
                return (
                  <View
                    key={d.id}
                    testID={`invest-${d.id}`}
                    style={{ flexGrow: 1, flexBasis: '45%' }}
                  >
                    <PickPop on={popped?.g === 'invest' && popped.id === d.id}>
                      <Opt
                        selected={sel}
                        disabled={!cd.affordable}
                        onPress={() => setInvest(sel ? 'none' : d.id)}
                        style={{
                          flex: 1,
                          minHeight: 44,
                          paddingVertical: sel ? 7.5 : 9,
                          paddingHorizontal: sel ? 10.5 : 12,
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Txt
                            style={{ flexShrink: 1, fontSize: rem(FONT.body2), fontWeight: '700' }}
                          >
                            {investName(s, d)}
                          </Txt>
                          {note ? (
                            <Txt
                              tone="muted"
                              style={{
                                fontSize: rem(FONT.caption2),
                                fontWeight: '600',
                                paddingHorizontal: 6,
                                paddingVertical: 1,
                                borderRadius: RADIUS.pill,
                                overflow: 'hidden',
                                backgroundColor: c.surface2,
                              }}
                            >
                              {note}
                            </Txt>
                          ) : null}
                        </View>
                        {cost ? (
                          // T-11-1022 좁으면 알림(거의 안 올라요 · 최고치 도달)이 비용 아래 줄로 내려간다.
                          <View
                            style={{
                              flexDirection: 'row',
                              flexWrap: 'wrap',
                              alignItems: 'baseline',
                              columnGap: 8,
                            }}
                          >
                            <Txt
                              style={{
                                fontFamily: DISPLAY[700],
                                fontSize: rem(FONT.label),
                                color: c.tint,
                              }}
                            >
                              {cd.affordable ? appFormatText.won({ v: fmtMoney(cost) }) : cd.tag}
                            </Txt>
                            {cd.note ? (
                              <Txt
                                tone="muted"
                                testID={`invest-note-${d.id}`}
                                style={{ fontSize: rem(FONT.caption), fontWeight: '600' }}
                              >
                                {cd.note}
                              </Txt>
                            ) : null}
                          </View>
                        ) : null}
                      </Opt>
                    </PickPop>
                  </View>
                );
              })}
            </View>
            <HelpBox
              testID="invest-help"
              title={investName(s, invest)}
              effect={investCards.get(invest.id)!.effect}
              body={investHelpText(s, invest)}
              action={
                invest.id !== 'none' || wait === 'invest' ? (
                  <Press
                    testID="invest-none"
                    accessibilityRole="button"
                    onPress={() => setInvest('none')}
                    hitSlop={{ top: 6, bottom: 6 }}
                    style={{ minHeight: 32, justifyContent: 'center', paddingHorizontal: 4 }}
                  >
                    <Txt bold style={{ fontSize: rem(FONT.label), color: c.tint }}>
                      {invest.id !== 'none' ? L.investClear : investName(s, invest)}
                    </Txt>
                  </Press>
                ) : null
              }
            />
          </Card>
        </Spotlight>
      )}

      {activeStories.length ? (
        <Spotlight reg={reg('stories')} on={spot === 'stories'}>
          <Card gap={0}>
            <Txt v="h2" accessibilityRole="header" style={{ marginBottom: 6 }}>
              {L.storiesTitle}
            </Txt>
            {activeStories.map(([k, v]) => (
              <StoryRow key={k}>
                <Txt style={{ flex: 1, fontSize: rem(FONT.body2), fontWeight: '700' }}>
                  {tn(STORIES[k]!.name)}
                </Txt>
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  {Array.from({ length: STORIES[k]!.total }).map((_, i) => (
                    <View
                      key={i}
                      style={{
                        width: 18,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: i < v.stage ? c.accent : c.line,
                      }}
                    />
                  ))}
                </View>
                <RowMuted>{waitText(k)}</RowMuted>
              </StoryRow>
            ))}
          </Card>
        </Spotlight>
      ) : null}

      {feed.length ? (
        <Spotlight reg={reg('feed')} on={spot === 'feed'}>
          <Card gap={0}>
            <Txt v="h2" accessibilityRole="header" style={{ marginBottom: 6 }}>
              {L.feedTitle}
            </Txt>
            <View>
              {(feedAll ? feed : feed.slice(0, FEED_SHORT)).map((l, i) => (
                <View
                  key={i}
                  style={{
                    flexDirection: 'row',
                    gap: 8,
                    paddingVertical: 8,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: c.line,
                  }}
                >
                  <Txt
                    tone="muted"
                    style={{
                      width: 76,
                      fontFamily: DISPLAY[400],
                      fontSize: rem(FONT.caption),
                      letterSpacing: rem(0.75) * 0.03,
                    }}
                  >
                    {tn(l.t)}
                  </Txt>
                  <Txt
                    style={{
                      flex: 1,
                      fontSize: rem(FONT.label),
                      lineHeight: rem(FONT.label) * 1.5,
                      fontWeight: l.kind === 'big' ? '600' : '400',
                      color: l.kind === 'good' ? c.good : l.kind === 'bad' ? c.bad : c.ink,
                    }}
                  >
                    {l.text}
                  </Txt>
                </View>
              ))}
            </View>
            {feed.length > FEED_SHORT ? (
              <Press
                testID="feed-more"
                accessibilityRole="button"
                accessibilityLabel={feedAll ? L.feedLessAria : L.feedMoreAria}
                accessibilityState={{ expanded: feedAll }}
                onPress={() => setFeedAll(!feedAll)}
                style={{
                  minHeight: 44,
                  marginTop: 6,
                  marginBottom: -8,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderTopWidth: 1,
                  borderTopColor: c.line,
                }}
              >
                <Chevron up={feedAll} color={c.muted} />
              </Press>
            ) : null}
          </Card>
        </Spotlight>
      ) : null}
    </View>
  );
}
