// T-11-1001 집중 훈련 장면: 작업대 · 카드 · 망치 · 불꽃. 규칙도 서버도 모른다. 결과를 받아 따라 그리기만 한다.
// - 시계(clock)는 끝이 있는 withTiming 하나다. 칠 때마다 마지막 움직임까지만 돌고 멈추므로 쉬는 동안에는 한 장도 다시 그리지 않는다.
// - 화면을 닫거나 앱을 벗어나면 시계를 멈추고 마지막 모습으로 둔다.
// - 느린 기기에서는 카드 해상도를 낮추고, 그래도 느리면 정지 그림(StillCard)으로 바꾼다. 셰이더를 못 쓰는 기기도 같은 길로 간다.
import {
  Canvas,
  ClipOp,
  FilterMode,
  MipmapMode,
  Picture,
  Skia,
  TileMode,
  createPicture,
  loadData,
  type SkImage,
  type SkShader,
} from '@shopify/react-native-skia';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { AppState, Image, PixelRatio, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  BarlowCondensed_700Bold,
  BarlowCondensed_800ExtraBold,
} from '@expo-google-fonts/barlow-condensed';
import { BG, PLATE, TOOLS } from './art';
import { makeCardMaps, makeNoise, type ForgeFonts } from './maps';
import {
  VIEW,
  drop,
  impact,
  jolt,
  lift,
  lower,
  pose,
  restScene,
  sceneEnd,
  setZone,
  sparkAt,
  toolAt,
  uniforms,
  zoneK,
  type Impact,
  type SceneState,
} from './motion';
import { CARD_SKSL } from './shader';
import { StillCard } from './StillCard';

export type ForgeHandle = {
  /** 망치를 든다. 결과가 올 때까지 든 채로 기다린다. */
  lift: (ms: number) => void;
  /** 내려친다(DROP_MS 뒤에 impact). */
  drop: () => void;
  /** 결과를 받지 못했다. 망치를 내려놓는다. */
  lower: () => void;
  impact: (o: Impact) => void;
  zone: (on: boolean) => void;
  /** 결과 없이 단계만 맞춘다(다시 조회했을 때). */
  level: (lv: number) => void;
  /** 곧 나올 단계의 지도를 미리 만든다. */
  prepare: (lv: number) => void;
};
export type ForgeFace = {
  ovr: number;
  pos: string;
  name: string;
  flag: string;
  /** 합성한 선수 그림(PNG data URI). 만들지 못했으면 null, 아직이면 undefined. */
  uri: string | null | undefined;
};
type MapSet = readonly [SkShader, SkShader, SkShader];

const LEVEL_MAX = 10;
/** 들고 있을 카드 지도(한 단계에 약 4MB). 지금 단계와 다음에 나올 만한 단계다. 지우는 쪽도 같은 목록을 봐야 만들고 지우기를 되풀이하지 않는다. */
const nearLevels = (to: number) =>
  [to, to + 1, to + 2, to - 1].filter((l) => l >= 0 && l <= LEVEL_MAX);
const DPR = PixelRatio.get();
/** 카드 해상도 단계. 화면 배율 2를 넘겨 그리지 않고, 1보다 낮아지면 정지 그림으로 간다. */
const Q0 = Math.min(1, 2 / DPR);
/** 이보다 느리면 한 칸 낮춘다. 아이폰 저전력 모드(초당 30장, 33ms)는 느린 것으로 치지 않는다. */
const SLOW_MS = 40;
const SLOW_N = 24;
/** 이 앱을 켠 동안 정한 해상도. 0이면 정지 그림(다시 열 때마다 버벅이지 않게). */
let quality = Q0;

type Art = { noise: SkShader; tools: SkImage[]; fonts: ForgeFonts };
let artCache: Promise<Art | null> | null = null;
const effect = (() => {
  let made: ReturnType<typeof Skia.RuntimeEffect.Make> | undefined;
  return () => {
    if (made === undefined)
      try {
        made = Skia.RuntimeEffect.Make(CARD_SKSL);
      } catch {
        made = null;
      }
    return made;
  };
})();
async function loadArt(): Promise<Art | null> {
  try {
    const image = (m: number) => loadData(m, (d) => Skia.Image.MakeImageFromEncoded(d));
    const font = (m: number, size: number) =>
      loadData(m, (d) => Skia.Typeface.MakeFreeTypeFaceFromData(d))
        .then((t) => (t ? Skia.Font(t, size) : null))
        .catch(() => null);
    const [tools, ovr, pos] = await Promise.all([
      Promise.all(TOOLS.map(image)),
      font(BarlowCondensed_800ExtraBold, 162),
      font(BarlowCondensed_700Bold, 54),
    ]);
    const noise = makeNoise(Skia);
    if (!noise || tools.some((t) => !t)) return null;
    return {
      noise: noise.makeShaderOptions(
        TileMode.Repeat,
        TileMode.Repeat,
        FilterMode.Linear,
        MipmapMode.None,
      ),
      tools: tools as SkImage[],
      fonts: { ovr, pos },
    };
  } catch {
    return null;
  }
}
const art = () =>
  (artCache ??= loadArt().then((a) => {
    if (!a) artCache = null;
    return a;
  }));

const hot = (T: number, i: 0 | 1 | 2) => {
  'worklet';
  const c = (x: number) => Math.min(1, Math.max(0, x));
  return i === 0
    ? c(0.25 + T * 1.5)
    : i === 1
      ? Math.pow(c((T - 0.2) * 0.82), 1.25)
      : c((T - 0.62) * 0.85);
};
/** 집중 상태에서 등이 꺼진 망치의 색(어둡게 · 붉은 기). q가 0이면 원래 색. */
const dim = (q: number) => {
  'worklet';
  const M = [
    0.426, 0.108, -0.021, 0, 0, 0.044, 0.401, -0.009, 0, 0, 0.018, 0.093, 0.234, 0, 0, 0, 0, 0, 1,
    0,
  ];
  return M.map((v, i) => (i % 6 === 0 ? 1 : 0) * (1 - q) + v * q);
};

export function ForgeScene({
  ref,
  width,
  arena,
  level,
  zone,
  face,
  motion,
}: {
  ref: Ref<ForgeHandle>;
  /** 장면 너비와 카드가 놓일 자리(장면 좌표). */
  width: number;
  arena: { x: number; y: number; w: number; h: number };
  /** 처음 단계 · 집중 상태. 그 뒤로는 handle로만 바꾼다. */
  level: number;
  zone: boolean;
  face: ForgeFace;
  motion: boolean;
}) {
  const k = Math.min(1.9, Math.max(0.4, Math.min(arena.w / 330, arena.h / 278)));
  const cx = arena.x + arena.w / 2 - (arena.w > 500 ? 30 * k : 0);
  const cy = arena.y + arena.h / 2 - 4 * k;

  const [q, setQ] = useState(() => (effect() ? quality : 0));
  const [shown, setShown] = useState({ level, zone });
  const [ready, setReady] = useState(false);

  const scene = useRef<SceneState>(restScene(level, zone));
  const base = useRef(performance.now());
  const maps = useRef(new Map<number, MapSet>());
  const assets = useRef<Art | null>(null);
  const warm = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avatar = useRef<SkImage | null>(null);

  const clock = useSharedValue(0);
  const runFrom = useSharedValue(0);
  const state = useSharedValue<SceneState>(scene.current);
  const pair = useSharedValue<{ a: MapSet; b: MapSet; nz: SkShader } | null>(null);
  const tools = useSharedValue<SkImage[]>([]);
  const zoneOn = useSharedValue(zone ? 1 : 0);
  const still = !motion;

  const now = () => performance.now() - base.current;

  function toStill() {
    cancelAnimation(clock);
    quality = 0;
    setQ(0);
  }
  /** 단계 지도. 못 만들면 정지 그림으로 바꾼다. */
  function ensure(lv: number): MapSet | null {
    const hit = maps.current.get(lv);
    if (hit) return hit;
    if (!assets.current || lv < 0 || lv > LEVEL_MAX) return null;
    const made = makeCardMaps(
      Skia,
      lv,
      { ovr: face.ovr, pos: face.pos, name: face.name, flag: face.flag, avatar: avatar.current },
      assets.current.fonts,
    );
    if (!made) {
      toStill();
      return null;
    }
    const set = made.map((i) =>
      i.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None),
    ) as unknown as MapSet;
    maps.current.set(lv, set);
    const { from, to } = scene.current;
    for (const key of maps.current.keys())
      if (key !== lv && key !== from && !nearLevels(to).includes(key)) maps.current.delete(key);
    return set;
  }
  /** 미리 만들기를 멈춘다. 망치를 드는 동안에는 만들지 않아야 내려치는 순간이 밀리지 않는다. */
  function coolDown() {
    if (warm.current) clearTimeout(warm.current);
    warm.current = null;
  }
  /** 쉬는 동안 다음에 나올 만한 단계를 하나씩 만들어 둔다(치는 순간에 끊기지 않게). */
  function warmUp() {
    coolDown();
    const next = nearLevels(scene.current.to).find((l) => !maps.current.has(l));
    if (next === undefined || !assets.current) return;
    warm.current = setTimeout(
      () => {
        if (ensure(next)) warmUp();
      },
      Math.max(60, sceneEnd(scene.current) - now()),
    );
  }
  /** 장면을 바꾸고 마지막 움직임까지만 시계를 돌린다. */
  function apply(next: SceneState) {
    scene.current = next;
    const t = now();
    const end = sceneEnd(next);
    if (assets.current) {
      const a = ensure(next.from);
      const b = ensure(next.to);
      if (a && b) pair.set({ a, b, nz: assets.current.noise });
    }
    state.set(next);
    runFrom.set(t);
    // 뒤에 있는 동안 온 결과는 끝 장면으로 둔다(돌아왔을 때 맞는 순간에 멈춰 있지 않게).
    const hidden = AppState.currentState === 'background';
    clock.set(hidden ? Math.max(t, end) : t);
    if (!still && q && end > t && !hidden)
      clock.set(
        withTiming(end, {
          duration: end - t,
          easing: Easing.linear,
          reduceMotion: ReduceMotion.Never,
        }),
      );
    setShown((s) =>
      s.level === next.to && s.zone === next.zone ? s : { level: next.to, zone: next.zone },
    );
  }

  useImperativeHandle(ref, () => ({
    lift: (ms) => {
      coolDown();
      if (!still && q) apply(lift(scene.current, now(), ms));
      else scene.current = { ...scene.current, turn: scene.current.turn + 1 };
    },
    drop: () => {
      if (!still && q) apply(drop(scene.current, now()));
    },
    lower: () => {
      if (!still && q) apply(lower(scene.current, now()));
      warmUp();
    },
    impact: (o) => {
      apply(impact(scene.current, now(), o, still || !q));
      warmUp();
    },
    zone: (on) => {
      const next = setZone(scene.current, now(), on, still || !q);
      if (next === scene.current) return;
      zoneOn.set(
        still
          ? on
            ? 1
            : 0
          : withTiming(on ? 1 : 0, { duration: 450, reduceMotion: ReduceMotion.Never }),
      );
      apply(next);
    },
    level: (lv) => {
      if (scene.current.to === lv) return;
      apply({ ...restScene(lv, scene.current.zone), turn: scene.current.turn });
      warmUp();
    },
    prepare: (lv) => void ensure(lv),
  }));

  // 그림 · 글꼴 · 선수 그림이 모두 오면 첫 장을 그린다. 닫으면 시계와 미리 만들기를 멈춘다.
  const uri = face.uri;
  useEffect(() => {
    if (!q || uri === undefined) return;
    let live = true;
    void art().then((a) => {
      if (!live) return;
      if (!a) return toStill();
      assets.current = a;
      avatar.current = uri
        ? Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(uri.slice(uri.indexOf(',') + 1)))
        : null;
      maps.current.clear();
      tools.set(a.tools);
      apply(scene.current);
      setReady(true);
      warmUp();
    });
    return () => {
      live = false;
    };
    // 단계 · 집중 상태는 handle로 바뀐다. 선수 그림이 오거나 해상도를 처음 켤 때만 다시 준비한다.
  }, [uri, !q]);
  useEffect(() => {
    const made = maps.current;
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'background') return;
      cancelAnimation(clock);
      clock.set(sceneEnd(scene.current));
    });
    return () => {
      sub.remove();
      cancelAnimation(clock);
      cancelAnimation(zoneOn);
      if (warm.current) clearTimeout(warm.current);
      made.clear();
    };
  }, [clock, zoneOn]);

  // 느린 기기: 움직이는 동안의 프레임 간격(시계가 실제 시각을 따라가므로 두 값의 차이)을 재서 해상도를 한 칸씩 낮춘다.
  const slow = useSharedValue({ n: 0, sum: 0 });
  function slower() {
    const next = quality * 0.7;
    if (next * DPR < 1) return toStill();
    quality = next;
    setQ(next);
  }
  useAnimatedReaction(
    () => clock.get(),
    (t, prev) => {
      if (prev === null || prev < runFrom.get() || t <= prev) return;
      const s = slow.get();
      const n = s.n + 1;
      const sum = s.sum + Math.min(120, t - prev);
      if (n < SLOW_N) return slow.set({ n, sum });
      slow.set({ n: 0, sum: 0 });
      if (sum / n > SLOW_MS) scheduleOnRN(slower);
    },
  );

  const fx = effect();
  const cardScale = k * q;
  const card = useDerivedValue(() => {
    const m = pair.get();
    return createPicture((c) => {
      if (!m || !fx || !cardScale) return;
      const t = clock.get();
      const s = state.get();
      const u = uniforms(s, t, toolAt(pose(s, t)).head, cardScale * DPR, still);
      const p = Skia.Paint();
      p.setShader(fx.makeShaderWithChildren(u, [...m.a, ...m.b, m.nz]));
      c.scale(cardScale, cardScale);
      c.translate(-VIEW[0], -VIEW[1]);
      c.drawRect(Skia.XYWHRect(VIEW[0], VIEW[1], VIEW[2], VIEW[3]), p);
    });
  });

  // 망치와 불꽃이 지나는 틀. 오른쪽은 화면 끝까지만 둔다.
  const FX = { x: -150, y: -240, w: Math.min(640, (width - cx) / k + 158), h: 500 };
  const over = useDerivedValue(() => {
    const imgs = tools.get();
    return createPicture((c) => {
      if (!imgs.length || !k) return;
      const t = clock.get();
      const s = state.get();
      c.scale(k, k);
      c.translate(-FX.x, -FX.y);
      c.clipRect(Skia.XYWHRect(FX.x, FX.y, FX.w, FX.h), ClipOp.Intersect, false);
      const p = Skia.Paint();
      p.setAntiAlias(true);
      for (const one of s.sparks) {
        const v = sparkAt(one, t);
        if (!v) continue;
        const dx = v.p[0] - v.q[0];
        const dy = v.p[1] - v.q[1];
        const L = Math.hypot(dx, dy) || 1;
        const m = Math.max(v.w * 0.9, Math.min(L, 60));
        const ux = dx / L;
        const uy = dy / L;
        const b = Skia.PathBuilder.Make();
        b.moveTo(v.p[0] + ux * v.w * 0.4, v.p[1] + uy * v.w * 0.4);
        b.lineTo(v.p[0] - uy * v.w * 0.5, v.p[1] + ux * v.w * 0.5);
        b.lineTo(v.p[0] - ux * m, v.p[1] - uy * m);
        b.lineTo(v.p[0] + uy * v.w * 0.5, v.p[1] - ux * v.w * 0.5);
        b.close();
        p.setColor(Float32Array.of(hot(v.heat, 0), hot(v.heat, 1), hot(v.heat, 2), 1));
        c.drawPath(b.build(), p);
      }
      const q = toolAt(pose(s, t));
      const im = imgs[q.img]!;
      const g = Skia.Paint();
      const z = zoneK(s, t);
      if (z > 0) g.setColorFilter(Skia.ColorFilter.MakeMatrix(dim(z)));
      c.save();
      c.translate(q.at[0], q.at[1]);
      c.rotate((q.rot * 180) / Math.PI, 0, 0);
      c.scale(q.scale, q.scale);
      c.drawImageRectOptions(
        im,
        Skia.XYWHRect(0, 0, im.width(), im.height()),
        Skia.XYWHRect(q.rect[0], q.rect[1], q.rect[2], q.rect[3]),
        FilterMode.Linear,
        MipmapMode.None,
        g,
      );
      c.restore();
    });
  });

  const shake = useAnimatedStyle(() => {
    const j = still ? 0 : jolt(state.get(), clock.get());
    return { transform: [{ translateX: j * 2.2 }, { translateY: j * 5 }] };
  });
  const lamp = useAnimatedStyle(() => ({ opacity: zoneOn.get() }));

  const at = (x: number, y: number, w: number, h: number) => ({
    position: 'absolute' as const,
    left: x * k,
    top: y * k,
    width: w * k,
    height: h * k,
  });
  const back = at(-700, -640, 1400, 1120);
  // 카드가 작게 놓이는 화면에서는 바탕 그림이 끝까지 닿지 않는다. 그 바깥은 그림 가장자리 색으로 채운다.
  // 집중 상태 그림은 하나씩 투명도를 준다(크기 없는 묶음 뷰에 주면 iOS에서 자리가 어긋났다).
  const beyond = at(-1100, -1100, 2200, 2200);
  const plate = at(-255, -235, 535, 545);
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}
      testID={q ? (ready ? 'forge-live' : 'forge-wait') : 'forge-still'}
    >
      <Animated.View style={[{ position: 'absolute', left: cx, top: cy }, shake]}>
        <Image source={BG.lamp} style={back} fadeDuration={0} />
        <Image source={PLATE.lamp} style={plate} fadeDuration={0} />
        <Animated.View style={[beyond, { backgroundColor: '#080808' }, lamp]} />
        <Animated.Image source={BG.zone} style={[back, lamp]} fadeDuration={0} />
        <Animated.Image source={PLATE.zone} style={[plate, lamp]} fadeDuration={0} />
        {q ? (
          <>
            <Canvas
              colorSpace="srgb"
              style={{
                position: 'absolute',
                left: VIEW[0] * k,
                top: VIEW[1] * k,
                width: VIEW[2] * cardScale,
                height: VIEW[3] * cardScale,
                transformOrigin: [0, 0, 0],
                transform: [{ scale: 1 / q }],
              }}
            >
              <Picture picture={card} />
            </Canvas>
            <Canvas colorSpace="srgb" style={at(FX.x, FX.y, FX.w, FX.h)}>
              <Picture picture={over} />
            </Canvas>
          </>
        ) : (
          <StillCard
            level={shown.level}
            zone={shown.zone}
            k={k}
            ovr={face.ovr}
            pos={face.pos}
            name={face.name}
            flag={face.flag}
            uri={face.uri ?? undefined}
          />
        )}
      </Animated.View>
    </View>
  );
}
