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
import { FONT, RADIUS, SIZE } from '@offside/app-core/design-tokens';
import { Switch } from '../settings/parts';
import { offerHint } from '../../platform/offerHint';
import { prefs } from '../../store';
import { alpha, DARK, mix } from '../../theme/colors';
import { num, rem } from '../../theme/type';
import { Night } from '../../theme/useColors';
import { Opt, Press, Skeleton, Tabs, Txt, type TabItem } from '../../ui';
import { useComposedAvatar } from '../../ui/avatarCompose';
import { useSideInsets } from '../../ui/sideInsets';
import {
  createFocusSession,
  inZone,
  type FocusSession,
  type FocusView,
  type Said,
} from './focusSession';

// 늘 어두운 연출 장면이라 다크 토큰을 그대로 쓴다. 정보판(머리와 같은 잔디 면) 위 글자는 onPitch 짝을 쓴다.
const C = {
  ink: DARK.ink,
  mut: DARK.onPitch2,
  body: DARK.onPitch2,
  gold: DARK.accent,
  great: DARK.accent,
  up: DARK.good,
  keep: DARK.onPitch2,
  down: DARK.bad,
  hot: mix(DARK.bad, DARK.accent, 0.6),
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
  size = rem(FONT.label),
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
  const ink = disabled ? DARK.muted : main ? DARK.accentInk : C.ink;
  return (
    <Press
      {...rest}
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={sub ? `${label}, ${sub}` : label}
      style={[
        {
          minHeight: SIZE.cta,
          paddingVertical: 6,
          paddingHorizontal: 14,
          borderRadius: RADIUS.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: main && !disabled ? DARK.accent : DARK.surface2,
        },
        style,
      ]}
    >
      <T size={rem(FONT.body1)} bold color={ink} style={{ textAlign: 'center' }}>
        {label}
      </T>
      {sub ? (
        <T size={rem(FONT.caption)} color={ink} style={{ textAlign: 'center' }}>
          {sub}
        </T>
      ) : null}
    </Press>
  );
}

/** 작은 알약 버튼. */
const Small = ({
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
    hitSlop={{ top: 4, bottom: 4 }}
    accessibilityState={pressed === undefined ? {} : { selected: pressed }}
    style={{
      minHeight: 36,
      justifyContent: 'center',
      paddingHorizontal: 12,
      borderRadius: RADIUS.pill,
      backgroundColor: DARK.surface2,
    }}
  >
    <T bold color={C.ink}>
      {children}
    </T>
  </Press>
);

const Link = ({
  children,
  onPress,
  testID,
}: {
  children: string;
  onPress: () => void;
  testID: string;
}) => (
  <Press testID={testID} onPress={onPress} style={{ minHeight: 44, justifyContent: 'center' }}>
    <T bold color={C.ink} style={{ textDecorationLine: 'underline' }}>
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
              borderRadius: RADIUS.sm,
              backgroundColor: alpha(DARK.bg, 0.45),
              paddingHorizontal: 2,
              paddingVertical: small ? 3 : 6,
            }}
          >
            <T size={rem(FONT.caption)} bold color={C[k]} numberOfLines={1} adjustsFontSizeToFit>
              {k === 'great' && greatStep > 0 ? L.greatStep({ n: greatStep }) : focusKindName(k)}
            </T>
            <T
              size={rem(FONT.title3)}
              n={700}
              color={hot && (k === 'up' || k === 'great') && odds[k] ? C.great : C.ink}
              testID={`focus-odds-${k}`}
            >
              {focusPct(odds[k])}
            </T>
          </View>
        ))}
      </View>
      <View
        style={{
          flexDirection: 'row',
          gap: 2,
          height: 6,
          marginTop: 2,
          borderRadius: RADIUS.pill,
          overflow: 'hidden',
        }}
      >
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
        style={{ position: 'absolute', inset: 0, backgroundColor: DARK.scrim }}
      />
      <View
        style={{
          maxHeight: '88%',
          width: '100%',
          maxWidth: 480,
          alignSelf: 'center',
          overflow: 'hidden',
          backgroundColor: DARK.surface,
          borderTopLeftRadius: RADIUS.xl,
          borderTopRightRadius: RADIUS.xl,
        }}
      >
        <View
          style={{
            width: 36,
            height: 5,
            marginTop: 10,
            alignSelf: 'center',
            borderRadius: RADIUS.pill,
            backgroundColor: DARK.line,
          }}
        />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 14, gap: 12 }}>
          {children}
        </ScrollView>
        <View style={{ paddingHorizontal: 18, paddingBottom: 16 + insets.bottom }}>{foot}</View>
      </View>
    </View>
  );
}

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
        <T size={rem(FONT.title3)} bold color={C.ink}>
          {L.title}
        </T>
        <T color={DARK.muted}>{L.lead}</T>
      </View>
      <T size={rem(FONT.body2)} bold color={C.ink}>
        {L.coachLabel}
      </T>
      <View accessibilityRole="radiogroup" style={{ gap: 6 }}>
        {FOCUS_COACHES.map((k) => {
          const o = focus.coaches.find((x) => x.coach === k)?.next.odds;
          return (
            <Opt key={k} selected={k === coach} onPress={() => pick(k)} testID={`focus-coach-${k}`}>
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  columnGap: 8,
                }}
              >
                <T size={rem(FONT.body1)} bold color={C.ink}>
                  {focusCoachName(k)}
                </T>
                {o ? (
                  <T size={rem(FONT.body2)} bold color={C.ink}>
                    {(['great', 'up', 'down'] as const)
                      .filter((x) => x !== 'great' || o.great)
                      .map((x) => `${focusKindName(x)} ${focusPct(o[x])}`)
                      .join(' · ')}
                  </T>
                ) : null}
              </View>
              <T color={DARK.muted}>{focusCoachNote(k)}</T>
            </Opt>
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
  const room = Math.min(width, 480) - 36 - CELL_FIRST;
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
        borderBottomColor: DARK.line,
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
  const tabs: TabItem<Tab>[] = [
    { key: 'auto', label: L.tabAuto },
    { key: 'record', label: L.tabRecord },
    { key: 'rules', label: L.tabRules },
  ];
  return (
    <Panel
      close={close}
      foot={<Button label={CE.close} onPress={close} testID="focus-menu-close" />}
    >
      <Tabs tabs={tabs} value={tab} label={L.menu} onPick={setTab} testIDPrefix="focus-tab" />
      {tab === 'auto' ? (
        <>
          <T size={rem(FONT.body2)}>{L.autoNote}</T>
          <T color={DARK.muted}>{L.autoStopAt}</T>
          <View accessibilityRole="radiogroup" style={{ gap: 4 }}>
            {[1, 2, 3, null].map((n) => (
              <Opt
                key={String(n)}
                selected={n === want}
                onPress={() => setWant(n)}
                testID={`focus-auto-${n ?? 'end'}`}
              >
                <T size={rem(FONT.body2)} color={C.ink}>
                  {n === null ? L.autoUntilEnd : L.autoUntil({ n })}
                </T>
              </Opt>
            ))}
          </View>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: SIZE.row, gap: 12 }}
          >
            <T size={rem(FONT.body2)} color={C.ink} style={{ flex: 1 }}>
              {L.autoFast}
            </T>
            <Switch value={fast} onChange={setFast} label={L.autoFast} testID="focus-auto-fast" />
          </View>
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
          <T size={rem(FONT.body2)}>{CE.statsFail}</T>
        ) : !mine.view ? (
          <T size={rem(FONT.body2)} color={C.mut}>
            {CE.mineEmpty}
          </T>
        ) : (
          <>
            <T size={rem(FONT.body2)} bold color={C.ink} testID="focus-mine">
              {mine.view.summary}
            </T>
            {mine.tally.map((t) => (
              <T key={t} size={rem(FONT.body2)}>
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
                    borderBottomColor: DARK.line,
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
            <T size={rem(FONT.caption)} color={C.mut}>
              {[mine.view.spent, CE.mineNote, mine.view.since].filter(Boolean).join('\n')}
            </T>
          </>
        )
      ) : (
        <>
          {[...focusRuleLines(), L.gaugeMoved, CE.effectNote].map((t) => (
            <T key={t} size={rem(FONT.body2)}>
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
      <T size={rem(FONT.caption)} color={C.mut}>
        {`${L.focus} `}
        <T size={rem(FONT.body2)} bold color={C.ink} testID="focus-gauge">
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
              borderRadius: RADIUS.pill,
              backgroundColor: zone ? C.hot : i < card.focus ? C.gold : DARK.chalk,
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
        borderRadius: RADIUS.lg,
        overflow: 'hidden',
        backgroundColor: DARK.pitch,
        flexShrink: 1,
      }}
    >
      <ScrollView
        style={{ flexGrow: 0 }}
        alwaysBounceVertical={false}
        contentContainerStyle={{
          paddingHorizontal: small ? 16 : 18,
          paddingTop: small ? 8 : 12,
          paddingBottom: small ? 8 : 12,
          gap: small ? 3 : 5,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <T
            size={rem(small ? FONT.body : FONT.title3)}
            bold
            color={C.ink}
            numberOfLines={1}
            style={{ flexShrink: 1 }}
          >
            {name}
          </T>
          <T
            size={rem(small ? FONT.title2 : FONT.title1)}
            n={800}
            color={C.ink}
            testID="focus-level"
          >
            {`+${card.level}`}
          </T>
          <View style={{ flex: 1 }} />
          <Press
            testID="focus-close"
            accessibilityLabel={CE.close}
            onPress={close}
            hitSlop={8}
            style={{
              width: 32,
              height: 32,
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: -4,
              borderRadius: RADIUS.pill,
              backgroundColor: DARK.chalk,
            }}
          >
            <T size={rem(FONT.body2)} bold color={C.ink}>
              ✕
            </T>
          </Press>
        </View>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <T size={rem(FONT.caption)} color={C.mut}>
            {L.value}
          </T>
          <T
            size={rem(small ? FONT.title1 : FONT.display)}
            n={800}
            color={C.ink}
            testID="focus-value"
          >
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
              size={rem(FONT.body1)}
              bold
              color={said.kind === 'info' ? C.ink : C[said.kind]}
              testID="focus-result"
            >
              {!canHit && said.text === L.tapCard ? '' : said.text}
            </T>
            {said.gain ? (
              <T size={rem(FONT.body2)} color={C.mut}>
                {said.gain}
              </T>
            ) : null}
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            {maxed ? null : cells}
            <T
              size={rem(FONT.caption)}
              bold={sure}
              color={sure ? C.gold : C.mut}
              testID="focus-sure"
            >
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
          style={{
            borderTopWidth: 1,
            borderTopColor: DARK.chalk,
            paddingTop: 5,
            minHeight: 42 * fs,
          }}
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
    <View style={{ paddingHorizontal: 12, paddingBottom: 6 + insets.bottom, gap: 8 }}>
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
          <T size={rem(FONT.caption2)} color={C.mut}>
            {CE.balance}
          </T>
          <T
            size={rem(FONT.title3)}
            n={700}
            color={C.ink}
            numberOfLines={1}
            adjustsFontSizeToFit
            testID="focus-funds"
          >
            {fundsText(view.balance)}
          </T>
        </View>
        <Small
          testID="focus-menu"
          onPress={() => {
            session.current?.release();
            if (!busy) setPanel('menu');
          }}
        >
          {L.menu}
        </Small>
        <Small testID="focus-sound" onPress={setSound} pressed={sfx}>
          {sfx ? L.soundOn : L.soundOff}
        </Small>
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
    <Night value={true}>
      <View
        testID="focus-training"
        accessibilityLabel={L.sceneAria}
        style={{ flex: 1, backgroundColor: DARK.bg }}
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
    </Night>
  );
}
