// T-11-1001 집중 훈련 화면(카드 강화의 새 방식). 서버가 강화 조회에 focus를 실어 줄 때만 EnhanceSheet가 이 화면을 연다.
// 정보판 · 카드 · 버튼이 한 화면에 있고, 카드나 버튼을 눌러 치고 누르고 있으면 이어 친다. 확률 · 비용 · 결과는 모두 서버 값이다.
// 진행 순서는 focusSession.ts, 그림은 components/forge가 맡는다. 화면이 닫히면 둘 다 멈춘다.
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  AccessibilityInfo,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSnapshot } from 'valtio';
import type { EnhanceStateResponse, FocusState } from '@offside/contracts';
import { enhanceValue } from '@offside/contracts/card-enhance';
import {
  FOCUS_COACHES,
  FOCUS_RULES,
  type FocusCoach,
  type FocusKind,
  type FocusOdds,
} from '@offside/contracts/focus-training';
import { DEFAULT_NATION, NATION_BY_CODE, flagOf } from '@offside/contracts/nations';
import { fetchEnhanceMine, fetchEnhanceState } from '@offside/app-core/api/cardEnhance';
import { focusStart, focusStop, focusTry } from '@offside/app-core/api/focusTraining';
import type { TeamPlayer } from '@offside/app-core/api/team';
import {
  enhanceMineView,
  rankIncomeHint,
  type EnhanceMineView,
} from '@offside/app-core/cardEnhance';
import {
  focusCoachName,
  focusCoachNote,
  focusKindName,
  focusNextOf,
  focusOddsWhy,
  focusPct,
  focusRuleLines,
  focusTallyLines,
} from '@offside/app-core/focusTraining';
import { fmtValue } from '@offside/app-core/format';
import { fundsText } from '@offside/app-core/funds';
import { cardEnhanceText as CE } from '@offside/app-core/i18n/ko/cardEnhance';
import { focusTrainingText as L } from '@offside/app-core/i18n/ko/focusTraining';
import { cardAvatarSpec } from '@offside/game/avatar';
import { avatarImagePlan } from '@offside/game/avatar-image';
import { loadKey, saveKey } from '@offside/game/storage';
import { ForgeScene, type ForgeHandle } from '../../components/forge/ForgeScene';
import { goFairness } from '../../game/nav';
import { hapticsOn, toast } from '../../game/host';
import { playSfx, primeSfx } from '../../platform/sfx';
import { enhanceTry } from '../../platform/enhanceMetrics';
import { offerHint } from '../../platform/offerHint';
import { prefs } from '../../store';
import { num } from '../../theme/type';
import { Press, Skeleton, Txt } from '../../ui';
import { useComposedAvatar } from '../../ui/avatarCompose';
import { useSideInsets } from '../../ui/sideInsets';
import {
  createFocusSession,
  inZone,
  type FocusSession,
  type FocusView,
  type Said,
} from './focusSession';

const C = {
  ink: '#f4efe0',
  mut: '#b7ad95',
  body: '#e3dcc6',
  panel: '#171d1a',
  board: '#19211d',
  edge: '#38423c',
  line: 'rgba(255,255,255,0.14)',
  main: '#d99a12',
  mainInk: '#241700',
  btn: '#1f2823',
  btnLine: '#47524b',
  cell: '#ffd98a',
  hotCell: '#ff7a2a',
  gold: '#ffd75e',
  great: '#ffc94d',
  up: '#6fe3a8',
  keep: '#c9cfc9',
  down: '#ff7a6b',
};
const ORDER: readonly FocusKind[] = ['down', 'keep', 'up', 'great'];
const COACH_KEY = 'ft_focus_coach';
/** 숫자는 맞은 뒤 조금 늦게 바뀐다. */
const VALUE_LAG = 130;
/** 이만큼 앱을 떠났다 오면 상태를 다시 조회한다. */
const AWAY_MS = 60_000;
/** 정보판은 한눈에 보는 자리라 글자가 이보다 커지지 않는다(그 안에서 넘치면 스크롤된다). */
const MAX_FONT = 1.4;

function T({
  size = 13,
  color = C.body,
  bold,
  n,
  style,
  children,
  ...rest
}: {
  size?: number;
  color?: string;
  bold?: boolean;
  /** 숫자 서체 굵기. */
  n?: 600 | 700 | 800;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  testID?: string;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
}) {
  return (
    <Txt
      maxFontSizeMultiplier={MAX_FONT}
      {...rest}
      style={[
        { fontSize: size, lineHeight: size * 1.38, color },
        bold ? { fontWeight: '700' } : null,
        n ? num(n) : null,
        style,
      ]}
    >
      {children}
    </Txt>
  );
}

function Button({
  label,
  sub,
  main,
  disabled,
  style,
  ...rest
}: {
  label: string;
  sub?: string | undefined;
  main?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
}) {
  const ink = disabled ? '#a9aea7' : main ? C.mainInk : C.ink;
  return (
    <Press
      {...rest}
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={sub ? `${label}, ${sub}` : label}
      style={[
        {
          minHeight: 54,
          paddingVertical: 6,
          paddingHorizontal: 10,
          borderRadius: 3,
          borderWidth: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: disabled ? '#262c28' : main ? C.main : C.btn,
          borderColor: disabled ? 'rgba(255,255,255,0.12)' : main ? '#f0b437' : C.btnLine,
        },
        style,
      ]}
    >
      <T size={15} bold color={ink} style={{ textAlign: 'center' }}>
        {label}
      </T>
      {sub ? (
        <T size={12} color={ink} style={{ textAlign: 'center' }}>
          {sub}
        </T>
      ) : null}
    </Press>
  );
}

const Link = ({
  children,
  onPress,
  testID,
  pressed,
}: {
  children: string;
  onPress: () => void;
  testID: string;
  pressed?: boolean;
}) => (
  <Press
    testID={testID}
    onPress={onPress}
    accessibilityState={pressed === undefined ? {} : { selected: pressed }}
    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 }}
  >
    <T color="#ddd6c2" style={{ textDecorationLine: 'underline' }}>
      {children}
    </T>
  </Press>
);

function Odds({
  odds,
  greatStep,
  hot,
  small,
}: {
  odds: FocusOdds;
  greatStep: number;
  hot: boolean;
  small: boolean;
}) {
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {ORDER.map((k) => (
          <View
            key={k}
            accessible
            accessibilityLabel={`${focusKindName(k)} ${focusPct(odds[k])}`}
            style={{
              flex: 1,
              alignItems: 'center',
              borderTopWidth: 2,
              borderTopColor: C[k],
              paddingTop: small ? 2 : 4,
            }}
          >
            <T size={12} color={C[k]} numberOfLines={1} adjustsFontSizeToFit>
              {k === 'great' && greatStep > 0 ? L.greatStep({ n: greatStep }) : focusKindName(k)}
            </T>
            <T
              size={small ? 19 : 21}
              n={700}
              color={hot && (k === 'up' || k === 'great') && odds[k] ? C.great : C.ink}
              testID={`focus-odds-${k}`}
            >
              {focusPct(odds[k])}
            </T>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', height: 4, backgroundColor: 'rgba(0,0,0,0.5)' }}>
        {ORDER.map((k) => (
          <View key={k} style={{ flex: odds[k], backgroundColor: C[k] }} />
        ))}
      </View>
    </>
  );
}

/**
 * 아래에서 올라오는 칸(코치 · 자동 · 기록 · 규칙). 모달을 겹치지 않으려고 같은 화면 안에 그린다.
 * 닫기 단추(foot)는 스크롤 밖에 둔다. 내용이 길면 안드로이드 시스템 바 뒤에 깔려, 누르면 홈으로 나갔다.
 */
function Panel({
  children,
  foot,
  close,
}: {
  children: ReactNode;
  foot: ReactNode;
  close: () => void;
}) {
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  return (
    <View
      accessibilityViewIsModal
      style={[{ position: 'absolute', inset: 0, justifyContent: 'flex-end' }, side]}
    >
      <Pressable
        accessibilityLabel={CE.close}
        onPress={close}
        style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(4,7,6,0.6)' }}
      />
      <View
        style={{
          maxHeight: '88%',
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
          backgroundColor: C.panel,
          borderTopWidth: 1,
          borderTopColor: 'rgba(255,255,255,0.18)',
        }}
      >
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 12, gap: 12 }}>
          {children}
        </ScrollView>
        <View style={{ paddingHorizontal: 16, paddingBottom: 16 + insets.bottom }}>{foot}</View>
      </View>
    </View>
  );
}

const Option = ({
  on,
  onPress,
  children,
  testID,
  role = 'radio',
}: {
  on: boolean;
  onPress: () => void;
  children: ReactNode;
  testID: string;
  role?: 'radio' | 'switch';
}) => (
  <Press
    testID={testID}
    onPress={onPress}
    scale={0.985}
    accessibilityRole={role}
    accessibilityState={role === 'radio' ? { selected: on, checked: on } : { checked: on }}
    style={{
      minHeight: 44,
      justifyContent: 'center',
      paddingVertical: 9,
      paddingHorizontal: 12,
      borderRadius: 3,
      borderWidth: on ? 2 : 1,
      margin: on ? 0 : 1,
      borderColor: on ? C.main : C.line,
      backgroundColor: on ? '#29271a' : '#1c2420',
    }}
  >
    {children}
  </Press>
);

function CoachPanel({
  focus,
  coach,
  pick,
  close,
}: {
  focus: FocusState;
  coach: FocusCoach;
  pick: (c: FocusCoach) => void;
  close: () => void;
}) {
  return (
    <Panel
      close={close}
      foot={<Button main label={CE.close} onPress={close} testID="focus-coach-done" />}
    >
      <View>
        <T size={22} bold color={C.ink}>
          {L.title}
        </T>
        <T color={C.mut}>{L.lead}</T>
      </View>
      <T size={14} bold color={C.ink}>
        {L.coachLabel}
      </T>
      <View accessibilityRole="radiogroup" style={{ gap: 6 }}>
        {FOCUS_COACHES.map((k) => {
          const o = focus.coaches.find((x) => x.coach === k)?.next.odds;
          return (
            <Option key={k} on={k === coach} onPress={() => pick(k)} testID={`focus-coach-${k}`}>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  columnGap: 8,
                }}
              >
                <T size={16} bold color={C.ink}>
                  {focusCoachName(k)}
                </T>
                {o ? (
                  <T size={14} bold color={C.great}>
                    {(['great', 'up', 'down'] as const)
                      .filter((x) => x !== 'great' || o.great)
                      .map((x) => `${focusKindName(x)} ${focusPct(o[x])}`)
                      .join(' · ')}
                  </T>
                ) : null}
              </View>
              <T color="#cfc8b4">{focusCoachNote(k)}</T>
            </Option>
          );
        })}
      </View>
    </Panel>
  );
}

type Tab = 'auto' | 'record' | 'rules';
const CELL_FIRST = 104;
function Cells({ rows }: { rows: (string | number)[][] }) {
  const { width, fontScale } = useWindowDimensions();
  // 열이 칸 끝에 딱 맞게 잘리면 +8 · +9가 더 있는 줄 모른다. 열 폭을 화면에 맞춰 한 번에 보이고, 글씨가 커서 모자랄 때만 옆으로 민다.
  const room = Math.min(width, 560) - 32 - CELL_FIRST;
  const cell = Math.min(
    34,
    Math.max(22 * Math.min(Math.max(fontScale, 1), 1.3), room / (rows[0]!.length - 1)),
  );
  return rows.map((r, i) => (
    <View
      key={i}
      style={{
        flexDirection: 'row',
        paddingVertical: 6,
        borderBottomWidth: 1,
        borderBottomColor: C.line,
      }}
    >
      {r.map((v, j) => (
        <T
          key={j}
          color={i ? C.body : C.mut}
          style={j ? { width: cell, textAlign: 'right' } : { width: CELL_FIRST }}
        >
          {String(v)}
        </T>
      ))}
    </View>
  ));
}
function MenuPanel({
  view,
  canHit,
  start,
  close,
  leave,
}: {
  view: FocusView;
  canHit: boolean;
  start: (want: number | null, fast: boolean) => void;
  close: () => void;
  leave: () => void;
}) {
  const [tab, setTab] = useState<Tab>('auto');
  const [want, setWant] = useState<number | null>(2);
  const [fast, setFast] = useState(false);
  const [mine, setMine] = useState<
    { view: EnhanceMineView | null; tally: string[] } | 'error' | null
  >(null);
  // 기록은 그 탭을 열 때만 받는다(치기가 성공하면 메모가 비워져 다음에 새 숫자가 온다).
  useEffect(() => {
    if (tab !== 'record') return;
    let live = true;
    void fetchEnhanceMine().then((r) => {
      if (live)
        setMine(
          r.ok ? { view: enhanceMineView(r.data), tally: focusTallyLines(r.data.focus) } : 'error',
        );
    });
    return () => {
      live = false;
    };
  }, [tab]);
  const tabs: [Tab, string][] = [
    ['auto', L.tabAuto],
    ['record', L.tabRecord],
    ['rules', L.tabRules],
  ];
  return (
    <Panel
      close={close}
      foot={<Button label={CE.close} onPress={close} testID="focus-menu-close" />}
    >
      <View
        accessibilityRole="tablist"
        style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line }}
      >
        {tabs.map(([k, label]) => (
          <Press
            key={k}
            testID={`focus-tab-${k}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: k === tab }}
            onPress={() => setTab(k)}
            style={{
              flex: 1,
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
              borderBottomWidth: 3,
              borderBottomColor: k === tab ? C.main : 'transparent',
            }}
          >
            <T size={14} bold={k === tab} color={k === tab ? C.ink : C.mut}>
              {label}
            </T>
          </Press>
        ))}
      </View>
      {tab === 'auto' ? (
        <>
          <T size={14}>{L.autoNote}</T>
          <T color={C.mut}>{L.autoStopAt}</T>
          <View accessibilityRole="radiogroup" style={{ gap: 4 }}>
            {[1, 2, 3, null].map((n) => (
              <Option
                key={String(n)}
                on={n === want}
                onPress={() => setWant(n)}
                testID={`focus-auto-${n ?? 'end'}`}
              >
                <T size={14} color={C.ink}>
                  {n === null ? L.autoUntilEnd : L.autoUntil({ n })}
                </T>
              </Option>
            ))}
          </View>
          <Option on={fast} onPress={() => setFast(!fast)} role="switch" testID="focus-auto-fast">
            <T size={14} color={C.ink}>
              {`${fast ? '✓ ' : ''}${L.autoFast}`}
            </T>
          </Option>
          <Button
            main
            disabled={!canHit}
            label={view.focus.run ? L.autoResume : L.autoStart}
            onPress={() => start(want, fast)}
            testID="focus-auto-go"
          />
        </>
      ) : tab === 'record' ? (
        mine === null ? (
          <Skeleton height={120} />
        ) : mine === 'error' ? (
          <T size={14}>{CE.statsFail}</T>
        ) : !mine.view ? (
          <T size={14} color={C.mut}>
            {CE.mineEmpty}
          </T>
        ) : (
          <>
            <T size={14} bold color={C.ink} testID="focus-mine">
              {mine.view.summary}
            </T>
            {mine.tally.map((t) => (
              <T key={t} size={14}>
                {t}
              </T>
            ))}
            <View>
              {[
                {
                  step: CE.mineStep,
                  tries: CE.mineTries,
                  success: CE.mineSuccess,
                  expected: CE.mineExpected,
                },
                ...mine.view.lines,
              ].map((l, i) => (
                <View
                  key={i}
                  style={{
                    flexDirection: 'row',
                    paddingVertical: 6,
                    borderBottomWidth: 1,
                    borderBottomColor: C.line,
                  }}
                >
                  <T color={i ? C.body : C.mut} style={{ flex: 1.4 }}>
                    {l.step}
                  </T>
                  {[l.tries, l.success, l.expected].map((v, j) => (
                    <T key={j} color={i ? C.body : C.mut} style={{ flex: 1, textAlign: 'right' }}>
                      {v}
                    </T>
                  ))}
                </View>
              ))}
            </View>
            <T size={12} color={C.mut}>
              {[mine.view.spent, CE.mineNote, mine.view.since].filter(Boolean).join('\n')}
            </T>
          </>
        )
      ) : (
        <>
          {[...focusRuleLines(), L.gaugeMoved, CE.effectNote].map((t) => (
            <T key={t} size={14}>
              {t}
            </T>
          ))}
          {FOCUS_COACHES.map((k) => {
            const r = FOCUS_RULES.coach[k];
            return (
              <ScrollView key={k} horizontal>
                <View>
                  <Cells
                    rows={[
                      [`${focusCoachName(k)} (%)`, ...r.up.map((_, i) => `+${i}`)],
                      [L.great, ...r.great],
                      [L.up, ...r.up],
                      [L.downFirst, ...r.down],
                    ]}
                  />
                </View>
              </ScrollView>
            );
          })}
          <Link testID="focus-fairness" onPress={leave}>
            {CE.statsMore}
          </Link>
        </>
      )}
    </Panel>
  );
}

export default function FocusTraining({
  player,
  name,
  info,
  close,
  back,
  onLevel,
  onLeave,
  matchesLeft,
  onRank,
}: {
  player: TeamPlayer;
  name: string;
  info: EnhanceStateResponse & { focus: FocusState };
  close: () => void;
  /** 뒤로 가기(안드로이드)를 먼저 받는 자리. 열린 칸을 닫았으면 true. */
  back: RefObject<(() => boolean) | null>;
  onLevel: (level: number) => void;
  onLeave: (info: EnhanceStateResponse) => void;
  matchesLeft: number;
  onRank?: (() => void) | undefined;
}) {
  const { motionOK, sfx } = useSnapshot(prefs);
  const insets = useSafeAreaInsets();
  const side = useSideInsets();
  const win = useWindowDimensions();
  const scene = useRef<ForgeHandle | null>(null);
  const session = useRef<FocusSession | null>(null);
  const [view, setView] = useState<FocusView>(() => ({
    focus: info.focus,
    balance: info.balance,
    coach: 'steady',
    busy: false,
    auto: false,
    autoStopping: false,
    said: { kind: 'info', text: '', gain: '' },
    last: '',
    error: null,
  }));
  const [panel, setPanel] = useState<'coach' | 'menu' | null>(
    info.focus.run || info.focus.card.sureLeft === null || player.listing ? null : 'coach',
  );
  const [arena, setArena] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const call = useRef({ onLevel, onLeave });
  call.current = { onLevel, onLeave };

  useEffect(() => {
    const id = player.careerId;
    const saved = loadKey<FocusCoach>(COACH_KEY);
    let spoken: Said | null = null;
    /** 방식이 바뀌어 옛 화면으로 돌아갔다. */
    let left = false;
    const s = createFocusSession(
      {
        focus: info.focus,
        balance: info.balance,
        coach: saved && FOCUS_COACHES.includes(saved) ? saved : 'steady',
        blocked: !!player.listing,
      },
      {
        start: (b, key) => focusStart(id, b, key),
        again: (b, key) => focusTry(id, b, key),
        stop: (b) => focusStop(id, b),
        fetch: () => fetchEnhanceState(id),
        scene: () => scene.current,
        newKey: () => crypto.randomUUID(),
        sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
        now: () => performance.now(),
        sound: playSfx,
        buzz: (k) => {
          if (!hapticsOn()) return;
          const { impactAsync, ImpactFeedbackStyle: I } = Haptics;
          const style = k === 'great' ? I.Heavy : k === 'keep' ? I.Light : I.Medium;
          void impactAsync(style).catch(() => {});
        },
        toast,
        track: (o, miss, auto) =>
          enhanceTry({
            level: o.from,
            gauge: miss,
            max: FOCUS_RULES.sure[o.from] ?? 1,
            success: o.to > o.from,
            sure: o.sure,
            mode: auto ? 'auto' : 'one',
          }),
        onView: (v) => {
          // 안드로이드는 결과 칸(accessibilityLiveRegion)이 읽는다.
          if (Platform.OS === 'ios' && v.said !== spoken && v.said.kind !== 'info')
            AccessibilityInfo.announceForAccessibility(
              [v.said.text, v.said.gain].filter(Boolean).join(', '),
            );
          spoken = v.said;
          setView(v);
        },
        onLevel: (lv) => call.current.onLevel(lv),
        onLeave: (i) => {
          left = true;
          toast(L.changed);
          call.current.onLeave(i);
        },
      },
    );
    session.current = s;
    setView(s.view);
    primeSfx(['forge-lift', 'forge-keep', 'forge-up', 'forge-great', 'forge-nick', 'forge-down']);
    let away = 0;
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') {
        s.release();
        away ||= Date.now();
        return;
      }
      if (away && Date.now() - away > AWAY_MS) void s.reload();
      away = 0;
    });
    return () => {
      sub.remove();
      if (!left && s.view.focus.run) toast(L.expires);
      s.close();
    };
    // 창 하나는 연 카드만 다룬다. 조회값은 처음 것만 쓰고 그 뒤는 session이 들고 있다.
  }, []);
  useEffect(() => {
    back.current = () => {
      if (!panel) return false;
      setPanel(null);
      return true;
    };
    return () => {
      back.current = null;
    };
  }, [back, panel]);

  const { focus, coach, busy, auto, said } = view;
  const { card, run } = focus;
  const maxed = card.sureLeft === null;
  // 다시 조회했더니 하던 훈련이 있으면 코치 칸을 닫는다(훈련이 끝난 뒤 저절로 다시 열리지 않게).
  if (run && panel === 'coach') setPanel(null);
  const next = focusNextOf(focus, coach);
  const zone = inZone(focus);
  const sure = !!next?.sure;
  const short = !!next && view.balance < next.cost;
  const listed = !!player.listing;
  const canHit = !!next && !short && !listed && focus.open;
  const up = run ? run.level > run.start : false;

  // 강화 가치 숫자는 맞은 뒤 조금 늦게 바뀐다.
  const [worth, setWorth] = useState(card.level);
  useEffect(() => {
    if (worth === card.level) return;
    const id = setTimeout(() => setWorth(card.level), motionOK ? VALUE_LAG : 0);
    return () => clearTimeout(id);
  }, [worth, card.level, motionOK]);

  const plan = useMemo(
    () => avatarImagePlan(cardAvatarSpec({ careerId: player.careerId, look: player.look }), true),
    [player.careerId, player.look],
  );
  const avatar = useComposedAvatar(plan);
  const country = NATION_BY_CODE.get(player.nation ?? DEFAULT_NATION);
  const face = {
    ovr: player.peak,
    pos: player.dpos ?? player.pos,
    name,
    flag: country ? flagOf(country.code) : '',
    uri: avatar.uri ?? (avatar.failed ? null : undefined),
  };

  const wide = win.width >= 700;
  const small = !wide && win.height - insets.top - insets.bottom < 720;
  const fs = Math.min(MAX_FONT, Math.max(1, win.fontScale));

  // 누르는 순간 치기 시작하고 손을 떼면 이어 치기를 멈춘다. 화면 읽기 도구는 onPress만 보내므로 한 번만 친다.
  const touched = useRef(false);
  const hitProps = {
    onPressIn: () => {
      touched.current = true;
      void session.current?.press();
    },
    onPressOut: () => session.current?.release(),
    onPress: () => {
      if (!touched.current) void session.current?.press(false);
      touched.current = false;
    },
  };
  const coachName = focusCoachName(run?.coach ?? coach);
  const stay = up ? L.stopFixes({ lv: card.level }) : L.stopSame({ lv: card.level });
  const foot: string[] = maxed
    ? [L.endMax]
    : listed
      ? [CE.listed]
      : !focus.open
        ? [L.closed]
        : short
          ? [CE.short, run ? stay : coachName]
          : run
            ? [
                `${next!.odds.down ? L.downEnds({ lv: next!.fallTo }) : L.noDown} · ${stay}`,
                `${coachName} · ${L.triesOf({ n: run.tries, max: FOCUS_RULES.maxTries })}`,
              ]
            : [
                [view.last, coachName].filter(Boolean).join(' · '),
                !next!.odds.down
                  ? L.firstNoDown
                  : next!.fallTo === card.level
                    ? L.firstDownSame({ lv: next!.fallTo })
                    : L.firstDown({ lv: next!.fallTo }),
              ];
  const why = focusOddsWhy(focus);
  const rankHint = short && onRank ? rankIncomeHint(matchesLeft) : null;
  const cost = next
    ? [
        next.fee
          ? L.costWithFee({ cost: fmtValue(next.cost), fee: fmtValue(next.fee) })
          : fmtValue(next.cost),
        next.listCost ? CE.rookieList({ cost: fmtValue(next.listCost) }) : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  const cells = (
    <View
      accessible
      accessibilityLabel={`${L.focus} ${zone ? L.zoneReady({ n: card.zone }) : L.focusCount({ n: card.focus, max: FOCUS_RULES.focusMax })}`}
      style={{ alignItems: 'flex-end', gap: 4 }}
    >
      <T size={12} color={C.mut}>
        {`${L.focus} `}
        <T size={15} bold color={C.ink} testID="focus-gauge">
          {zone
            ? L.zoneReady({ n: card.zone })
            : L.focusCount({ n: card.focus, max: FOCUS_RULES.focusMax })}
        </T>
      </T>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {Array.from({ length: FOCUS_RULES.focusMax }, (_, i) => (
          <View
            key={i}
            style={{
              width: win.width < 350 ? 11 : 15,
              height: 8,
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.15)',
              backgroundColor: zone ? C.hotCell : i < card.focus ? C.cell : '#0b1510',
            }}
          />
        ))}
      </View>
    </View>
  );
  const board = (
    <View
      accessibilityLabel={L.boardAria}
      style={{
        marginHorizontal: 12,
        borderRadius: 3,
        borderWidth: 1,
        borderColor: C.edge,
        backgroundColor: C.board,
        flexShrink: 1,
      }}
    >
      <ScrollView
        style={{ flexGrow: 0 }}
        alwaysBounceVertical={false}
        contentContainerStyle={{
          paddingHorizontal: small ? 14 : 16,
          paddingTop: small ? 4 : 8,
          paddingBottom: small ? 6 : 10,
          gap: small ? 3 : 5,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <T size={small ? 17 : 20} bold color={C.ink} numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </T>
          <T size={small ? 25 : 30} n={800} color={C.ink} testID="focus-level">
            {`+${card.level}`}
          </T>
          <View style={{ flex: 1 }} />
          <Press
            testID="focus-close"
            accessibilityLabel={CE.close}
            onPress={close}
            hitSlop={6}
            style={{
              width: 40,
              height: 40,
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: -8,
            }}
          >
            <T size={20} color={C.mut}>
              ✕
            </T>
          </Press>
        </View>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <T size={12} color={C.mut}>
            {L.value}
          </T>
          <T size={small ? 28 : 34} n={800} color="#fff6da" testID="focus-value">
            {fundsText(enhanceValue(worth))}
          </T>
        </View>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            gap: 10,
            minHeight: 42 * fs,
          }}
        >
          <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
            <T
              size={16}
              bold
              color={said.kind === 'info' ? C.ink : C[said.kind]}
              testID="focus-result"
            >
              {!canHit && said.text === L.tapCard ? '' : said.text}
            </T>
            {said.gain ? (
              <T size={14} color={C.mut}>
                {said.gain}
              </T>
            ) : null}
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            {maxed ? null : cells}
            <T size={12} bold={sure} color={sure ? C.gold : C.mut} testID="focus-sure">
              {maxed ? '' : sure ? L.sureNow : L.sureLeft({ n: card.sureLeft ?? 0 })}
            </T>
          </View>
        </View>
        {next ? (
          <Odds
            odds={next.odds}
            greatStep={next.greatTo - card.level}
            hot={zone || sure || !!run?.stack}
            small={small}
          />
        ) : null}
        <View style={{ minHeight: 37 * fs }}>
          {foot.map((t, i) => (
            <T key={i} color={(short || listed) && !i ? C.down : C.body} testID={`focus-foot-${i}`}>
              {t}
            </T>
          ))}
        </View>
        <View
          style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 5, minHeight: 42 * fs }}
        >
          {view.error ? (
            <T color={C.down} testID="focus-error">
              {view.error}
            </T>
          ) : rankHint ? (
            <>
              <T>{rankHint}</T>
              {matchesLeft > 0 ? (
                <Link
                  testID="focus-rank"
                  onPress={() => {
                    offerHint('click', 'rank_short', 'go');
                    close();
                    onRank?.();
                  }}
                >
                  {CE.rankIncomeGo}
                </Link>
              ) : null}
            </>
          ) : why.length ? (
            why.map((w) => (
              <T key={w.why} testID="focus-why">
                <T bold color={C.ink}>{`${w.why}  `}</T>
                <T color={w.good ? C.up : C.down}>{w.change}</T>
              </T>
            ))
          ) : maxed ? null : (
            <T color={C.mut}>{L.oddsChanged}</T>
          )}
        </View>
      </ScrollView>
    </View>
  );
  const hintShown = !!rankHint;
  useEffect(() => {
    if (hintShown) offerHint('view', 'rank_short');
  }, [hintShown]);

  const setSound = () => {
    prefs.sfx = !sfx;
    saveKey('ft_sfx', !sfx);
  };
  const hud = (
    <View style={{ paddingHorizontal: 12, paddingBottom: 6 + insets.bottom, gap: 4 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {auto ? (
          <Button
            style={{ flex: 1 }}
            testID="focus-stop"
            label={view.autoStopping ? L.autoStopping : L.autoStop}
            disabled={view.autoStopping}
            onPress={() => void session.current?.stop()}
          />
        ) : run ? (
          <Button
            style={{ flex: 1 }}
            testID="focus-stop"
            label={L.stop}
            sub={`+${card.level} ${up ? L.fixed : L.same}`}
            onPress={() => void session.current?.stop()}
          />
        ) : (
          <Button
            style={{ flex: 1 }}
            testID="focus-coach"
            label={L.coachChange}
            sub={coachName}
            disabled={maxed}
            onPress={() => {
              if (!busy) setPanel('coach');
            }}
          />
        )}
        <Button
          main
          style={{ flex: 1.6 }}
          testID="focus-go"
          disabled={!canHit}
          label={maxed ? L.endMax : run ? L.again : L.start}
          sub={cost || undefined}
          {...hitProps}
        />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T size={11} color={C.mut}>
            {CE.balance}
          </T>
          <T
            size={19}
            n={700}
            color="#ffdf8f"
            numberOfLines={1}
            adjustsFontSizeToFit
            testID="focus-funds"
          >
            {fundsText(view.balance)}
          </T>
        </View>
        <Link
          testID="focus-menu"
          onPress={() => {
            session.current?.release();
            if (!busy) setPanel('menu');
          }}
        >
          {L.menu}
        </Link>
        <Link testID="focus-sound" onPress={setSound} pressed={sfx}>
          {sfx ? L.soundOn : L.soundOff}
        </Link>
      </View>
    </View>
  );
  const pad = 8;
  const stage = (
    <View
      // 작은 화면에 큰 글자면 카드보다 확률이 다 보이는 쪽이 먼저다.
      style={{ flex: 1, minHeight: small && fs > 1.15 ? 96 : 130 }}
      onLayout={(e) => {
        const { width: w, height: h, ...at } = e.nativeEvent.layout;
        // 넓은 화면은 정보판과 나란한 줄 안이라 그 줄의 자리를 더해 화면 기준으로 맞춘다.
        const x = at.x + (wide ? side.paddingLeft : 0);
        const y = at.y + (wide ? insets.top + pad : 0);
        setArena((a) =>
          a && a.x === x && a.y === y && a.w === w && a.h === h ? a : { x, y, w, h },
        );
      }}
    >
      {arena ? (
        <Pressable
          testID="focus-card"
          accessibilityRole="button"
          accessibilityLabel={L.cardAria({ name, ovr: player.peak, lv: card.level })}
          accessibilityState={{ disabled: !canHit }}
          disabled={!canHit}
          {...hitProps}
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            alignSelf: 'center',
            width: Math.min(arena.w, arena.h * 0.95),
          }}
        />
      ) : null}
    </View>
  );
  return (
    <View
      testID="focus-training"
      accessibilityLabel={L.sceneAria}
      style={{ flex: 1, backgroundColor: '#1b1b1a' }}
    >
      {arena ? (
        <ForgeScene
          ref={scene}
          width={win.width}
          arena={arena}
          level={card.level}
          zone={zone}
          face={face}
          motion={motionOK}
        />
      ) : null}
      {wide ? (
        <View style={[{ flex: 1, paddingTop: insets.top + pad }, side]}>
          <View style={{ flex: 1, flexDirection: 'row' }}>
            <View style={{ width: '42%', maxWidth: 440, justifyContent: 'center' }}>{board}</View>
            {stage}
          </View>
          {hud}
        </View>
      ) : (
        <View style={[{ flex: 1, paddingTop: insets.top + pad }, side]}>
          {board}
          {stage}
          {hud}
        </View>
      )}
      {panel === 'coach' && !run ? (
        <CoachPanel
          focus={focus}
          coach={coach}
          pick={(c) => {
            saveKey(COACH_KEY, c);
            void session.current?.pick(c);
          }}
          close={() => setPanel(null)}
        />
      ) : panel === 'menu' ? (
        <MenuPanel
          view={view}
          canHit={canHit}
          start={(want, fast) => {
            setPanel(null);
            void session.current?.autoRun(want, fast);
          }}
          close={() => setPanel(null)}
          leave={() => {
            close();
            goFairness();
          }}
        />
      ) : null}
    </View>
  );
}
