// 계약서 사인 시트(웹 sheets/Contract.svelte, T-11-039): 이적시장에서 고른 구단과의 계약. 손가락으로 사인하거나
// '이름 사인 사용'으로 선수 이름을 흘려 쓴 사인을 넣으면 확정 버튼이 켜진다. 누르면 도장이 찍히고 onSign. 확정한 사인은
// 홈 카드에서 다시 그리려고 이 기기에만 하나 남긴다(T-11-412, platform/lastSign.ts).
// 웹은 canvas에 그렸지만 앱은 획마다 점을 모아 react-native-svg Path로 그린다. 터치는 패드 위에 덮은 투명 View 하나가
// PanResponder로 잡는다(DragShot과 같다 — 터치 대상이 늘 그 View라 locationX/Y가 패드 기준으로 일정하고, 바깥 스크롤이
// 제스처를 가져가지 못한다).
import { FONT, RADIUS } from '@offside/app-core/design-tokens';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Easing, PanResponder, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { useSnapshot } from 'valtio';
import type { SheetView } from '@offside/app-core/sheets';
import { sheetContractText as L } from '@offside/app-core/i18n/ko/sheetContract';
import {
  MIN_INK,
  REVEAL_MS,
  SKEW_X,
  SKEW_Y,
  STAMP_MS,
  signFlourish,
} from '@offside/app-core/signature';
import { fitInk, inkPaths, inkPoints, packInk } from '@offside/app-core/lastSign';
import { loadLastSign, saveLastSign } from '../platform/lastSign';
import { appState, prefs } from '../store';
import { useColors } from '../theme/useColors';
import { DISPLAY, rem } from '../theme/type';
import { Btn } from '../ui/Btn';
import { ClubBadge } from '../ui/ClubBadge';
import { Press } from '../ui/Press';
import { Txt } from '../ui/Txt';
import { Enter } from './anim';
import { tn } from '@offside/game/i18n/names';

/** 웹 stamp 키프레임의 cubic-bezier(0.2, 1.6, 0.4, 1). */
const STAMP_EASE = Easing.bezier(0.2, 1.6, 0.4, 1);

interface Pt {
  x: number;
  y: number;
}

/** 굵은 이탤릭 글자 폭 어림(RN엔 measureText가 없다) — 한글·한자는 글자 크기만큼, 그 밖은 0.58배. */
function textWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) w += ch === ' ' ? 0.3 : ch.charCodeAt(0) >= 0x2e80 ? 1 : 0.58;
  return w * size;
}

type ContractView = Extract<SheetView, { kind: 'contract' }>;

/** 구단 배지 + 계약 조건 — 사인하는 동안(획마다 다시 그려진다) 함께 다시 그리지 않는다. */
const Terms = memo(function Terms({
  club,
  terms,
}: {
  club: ContractView['club'];
  terms: readonly { label: string; value: string; wide?: boolean }[];
}) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: RADIUS.md,
        backgroundColor: c.surface2,
      }}
    >
      <ClubBadge club={club} size={34} />
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }}>
        {terms.map((t) => (
          <View key={t.label} style={{ width: t.wide ? '100%' : '50%', paddingRight: 8 }}>
            <Txt
              tone="muted"
              style={{ fontSize: rem(FONT.caption2), lineHeight: rem(FONT.caption2) * 1.4 }}
            >
              {t.label}
            </Txt>
            {t.value ? (
              <Txt bold style={{ fontSize: rem(FONT.body2), lineHeight: rem(FONT.body2) * 1.4 }}>
                {tn(t.value)}
              </Txt>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
});

function Stroke({ d, color }: { d: string; color: string }) {
  return (
    <Path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}
/** 다 그은 획들 — 긋는 중인 획만 바뀌므로 따로 둔다. */
const Strokes = memo(function Strokes({ paths, color }: { paths: string[]; color: string }) {
  return paths.map((d, i) => <Stroke key={i} d={d} color={color} />);
});

export function Contract({ v }: { v: ContractView }) {
  const s = useSnapshot(v);
  const c = useColors();
  const { motionOK } = useSnapshot(prefs);

  const [done, setDone] = useState<string[]>([]);
  const [cur, setCur] = useState('');
  const [inked, setInked] = useState(false);
  const [enough, setEnough] = useState(false);
  const [named, setNamed] = useState(false);
  const [reveal, setReveal] = useState(1);
  const [sealed, setSealed] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 150 });
  const ready = named || enough;

  // 터치 핸들러는 한 번만 만들어 쓰므로 최신 값은 ref로 읽는다.
  // 긋는 중인 획: 지금까지의 곡선(body)과 마지막 점. 움직일 때마다 새 구간만 덧붙인다(웹처럼 두 점의 가운데를
  // 끝점으로, 앞 점을 제어점으로 하는 2차 곡선). 그은 길이(ink)는 확정 버튼을 켤 만큼인지만 화면에 알린다.
  const body = useRef('');
  const lastPt = useRef<Pt | null>(null);
  const ink = useRef(0);
  /** 그은 점들(획마다) — 확정하면 줄여서 남긴다. */
  const pts = useRef<Pt[][]>([]);
  const sealedRef = useRef(false);
  const namedRef = useRef(false);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const clear = useCallback(() => {
    cancelAnimationFrame(raf.current);
    body.current = '';
    lastPt.current = null;
    ink.current = 0;
    pts.current = [];
    namedRef.current = false;
    setDone([]);
    setCur('');
    setInked(false);
    setEnough(false);
    setNamed(false);
    setReveal(1);
  }, []);

  const pan = useMemo(() => {
    const at = (e: GestureResponderEvent): Pt => ({
      x: Math.round(e.nativeEvent.locationX * 10) / 10,
      y: Math.round(e.nativeEvent.locationY * 10) / 10,
    });
    const end = () => {
      const l = lastPt.current;
      if (!l) return;
      const d = `${body.current}L${l.x},${l.y}`;
      lastPt.current = null;
      setDone((a) => [...a, d]);
      setCur('');
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !sealedRef.current,
      // 그리는 동안 바깥 스크롤(시트)이 터치를 가져가지 않게 한다.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        if (namedRef.current) clear();
        const p = at(e);
        lastPt.current = p;
        pts.current.push([p]);
        body.current = `M${p.x},${p.y}`;
        setCur(`${body.current}l0.01,0`);
        setInked(true);
      },
      onPanResponderMove: (e) => {
        const p = at(e);
        const a = lastPt.current;
        if (!a) return;
        const d = Math.hypot(p.x - a.x, p.y - a.y);
        if (d < 1) return;
        body.current += `Q${a.x},${a.y} ${(a.x + p.x) / 2},${(a.y + p.y) / 2}`;
        lastPt.current = p;
        pts.current[pts.current.length - 1]?.push(p);
        setCur(`${body.current}L${p.x},${p.y}`);
        ink.current += d;
        if (ink.current >= MIN_INK) setEnough(true);
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, [clear]);

  const { w: W, h: H } = size;
  // 이름 사인 글자 크기: 높이의 42%에서 시작해 폭 70%를 넘으면 줄인다.
  const sign = useMemo(() => {
    let fs = H * 0.42;
    const tw = textWidth(s.name, fs);
    if (tw > W * 0.7) fs *= (W * 0.7) / tw;
    const half = Math.min(W * 0.42, textWidth(s.name, fs) / 2 + fs * 0.9);
    return { fs, flourish: signFlourish(half, fs) };
  }, [s.name, W, H]);

  /** 선수 이름을 기울여 흘려 쓰고 밑줄 꼬리를 붙인다. 동작 줄이기가 아니면 왼쪽부터 써 나간다. */
  function nameSign() {
    if (sealedRef.current || W === 0) return;
    clear();
    namedRef.current = true;
    setNamed(true);
    if (!motionOK) return;
    setReveal(0);
    const t0 = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / REVEAL_MS);
      setReveal(1 - Math.pow(1 - t, 2));
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }

  // T-11-915 이 커리어에서 전에 그린 손 사인이 있으면 '지난 사인'으로 그대로 다시 쓴다(이름 사인은 버튼이 따로 있다).
  const [prev] = useState(() => {
    const cid = appState.G?.cid;
    const m = cid ? loadLastSign(cid)?.mark : null;
    return m?.kind === 'ink' ? m : null;
  });
  function lastSign() {
    if (sealedRef.current || W === 0 || !prev) return;
    clear();
    const mark = fitInk(prev, W, H);
    setDone(inkPaths(mark).map((p) => p.d));
    pts.current = inkPoints(mark);
    ink.current = MIN_INK;
    setInked(true);
    setEnough(true);
  }

  function seal() {
    if (!ready || sealedRef.current) return;
    sealedRef.current = true;
    cancelAnimationFrame(raf.current);
    setReveal(1);
    setSealed(true);
    const cid = appState.G?.cid;
    if (cid)
      saveLastSign({
        cid,
        club: v.club.name,
        mark: namedRef.current
          ? { kind: 'name', name: v.name }
          : packInk(size.w, size.h, pts.current),
      });
    setTimeout(() => v.onSign(), motionOK ? STAMP_MS : 0);
  }

  return (
    <View style={{ gap: 12 }}>
      {s.eyebrow ? <Txt v="eyebrow">{s.eyebrow}</Txt> : null}
      <Txt v="h2" accessibilityRole="header" style={{ paddingRight: 40 }}>
        {s.title}
      </Txt>
      {/* 제목 줄 오른쪽 위 × — 이적시장으로 돌아간다. */}
      <Press
        testID="sign-close"
        accessibilityLabel={L.close}
        disabled={sealed}
        onPress={() => v.onClose()}
        style={{
          position: 'absolute',
          top: -6,
          right: -4,
          width: 40,
          height: 40,
          borderRadius: RADIUS.lg,
          backgroundColor: c.surface2,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: sealed ? 0.45 : 1,
        }}
      >
        <Txt tone="muted" style={{ fontSize: rem(FONT.title2), lineHeight: rem(FONT.title2) }}>
          ×
        </Txt>
      </Press>
      <Txt tone="muted" style={{ marginTop: -4, fontSize: rem(FONT.body1) }}>
        {s.text}
      </Txt>
      <Terms club={s.club} terms={s.terms} />
      {/* T-11-221 사인 보조(다시 쓰기 · 이름 사인)는 사인 칸 오른쪽 위 글자 버튼으로(웹 .sign-tools). 아래엔 주 버튼 하나. */}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
          columnGap: 16,
          marginVertical: -8,
        }}
      >
        {(
          [
            ['sign-clear', L.clear, clear],
            ['sign-name', L.nameSign, nameSign],
            ...(prev ? ([['sign-last', L.lastSign, lastSign]] as const) : []),
          ] as const
        ).map(([id, label, fn]) => (
          <Press
            key={id}
            testID={id}
            accessibilityRole="button"
            disabled={sealed}
            onPress={fn}
            style={{ minHeight: 40, justifyContent: 'center', opacity: sealed ? 0.45 : 1 }}
          >
            <Txt bold style={{ fontSize: rem(FONT.label), color: c.accentText }}>
              {label}
            </Txt>
          </Press>
        ))}
      </View>
      <View
        accessibilityLabel={L.padLabel}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          // 폭이 바뀌면(회전 등) 그린 사인이 어긋나므로 처음부터 다시 받는다(웹 ResizeObserver).
          if (size.w && Math.round(size.w) !== Math.round(width)) clear();
          setSize({ w: width, h: height });
        }}
        style={{
          height: 150,
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: 'transparent',
          borderRadius: RADIUS.md,
          backgroundColor: c.surface2,
          overflow: 'hidden',
        }}
      >
        <Svg width="100%" height="100%" pointerEvents="none">
          <Strokes paths={done} color={c.ink} />
          {cur ? <Stroke d={cur} color={c.ink} /> : null}
          {named && W > 0 ? (
            <>
              <G transform={`translate(${W / 2} ${H * 0.56}) matrix(1 ${SKEW_Y} ${SKEW_X} 1 0 0)`}>
                <SvgText
                  x={0}
                  y={0}
                  textAnchor="middle"
                  fontSize={sign.fs}
                  fontWeight="500"
                  fontStyle="italic"
                  fill={c.ink}
                >
                  {s.name}
                </SvgText>
                <Path
                  d={sign.flourish}
                  fill="none"
                  stroke={c.ink}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                />
              </G>
              {/* 왼쪽부터 써 나가기: 아직 안 쓴 오른쪽을 패드 색으로 덮는다. 안드로이드 react-native-svg는 Defs 안
                  ClipPath의 Rect가 바뀌어도 다시 그리지 않아(첫 프레임 너비 0에 멈춘다) 클립 대신 덮개를 줄인다. */}
              {reveal < 1 ? (
                <Rect x={W * reveal} y={0} width={W * (1 - reveal)} height={H} fill={c.surface2} />
              ) : null}
            </>
          ) : null}
        </Svg>
        {inked || named ? null : (
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
          >
            <Txt tone="muted" style={{ fontSize: rem(FONT.body1) }}>
              {L.signHint}
            </Txt>
          </View>
        )}
        {/* 서명란 밑줄과 × 표시(종이 계약서처럼). */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 18,
            right: 18,
            bottom: 30,
            borderBottomWidth: 1,
            borderBottomColor: c.line,
          }}
        >
          <Txt
            tone="muted"
            style={{
              position: 'absolute',
              left: 0,
              bottom: 2,
              fontSize: rem(FONT.body2),
              lineHeight: rem(FONT.body2),
            }}
          >
            ×
          </Txt>
        </View>
        {sealed ? (
          <View
            pointerEvents="none"
            style={{ position: 'absolute', right: 14, top: 12, transform: [{ rotate: '-14deg' }] }}
          >
            <Enter kind="scale" from={1.8} ms={280} ease={STAMP_EASE}>
              <Stamp name={s.club.name} />
            </Enter>
          </View>
        ) : null}
        <View style={StyleSheet.absoluteFill} {...pan.panHandlers} />
      </View>
      <Txt
        tone="muted"
        center
        style={{ marginTop: -6, fontSize: rem(FONT.caption), lineHeight: rem(FONT.caption) * 1.5 }}
      >
        {L.signNote}
      </Txt>
      <Btn kind="primary" block testID="sign-ok" disabled={!ready || sealed} onPress={seal}>
        {`${s.cta} →`}
      </Btn>
    </View>
  );
}

/** 'SIGNED' 도장 — 웹 .stamp의 이중 테두리 원(double border)을 안팎 두 겹 원으로 그린다. */
function Stamp({ name }: { name: string }) {
  const c = useColors();
  return (
    <View
      style={{
        width: 86,
        height: 86,
        borderRadius: 43,
        borderWidth: 1.5,
        borderColor: c.bad,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View
        style={{
          width: 78,
          height: 78,
          borderRadius: 39,
          borderWidth: 1.5,
          borderColor: c.bad,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Txt
          style={{
            fontFamily: DISPLAY[700],
            fontSize: rem(FONT.title2),
            lineHeight: rem(FONT.title2),
            letterSpacing: rem(1.25) * 0.06,
            color: c.bad,
          }}
        >
          SIGNED
        </Txt>
        <Txt
          numberOfLines={1}
          style={{
            maxWidth: 62,
            marginTop: 3,
            fontSize: rem(FONT.caption2),
            lineHeight: rem(FONT.caption2) * 1.3,
            fontWeight: '700',
            color: c.bad,
          }}
        >
          {tn(name)}
        </Txt>
      </View>
    </View>
  );
}
