// T-11-1001 집중 훈련 장면의 움직임. 시각 하나(ms)와 장면 상태만으로 그림이 정해지는 순수 계산이다(UI 스레드에서 돈다).
// 움직임은 모두 끝이 있다. sceneEnd가 마지막으로 바뀌는 시각을 알려 주고, 그 뒤에는 아무것도 다시 그리지 않는다.
import { CAM, SPEC } from './spec';

export type HitKind = 'great' | 'up' | 'keep' | 'down';
type Pt = readonly [number, number];
export type Pose = { pt: Pt; y: number; lift: number; off: number; roll: number };
type Ease = { from: number; a: number; t: number };
type Act =
  | { ph: 'rest' }
  /** 들기. 응답이 늦으면 든 채로 멈춰 기다린다. */
  | { ph: 'lift'; t: number; ms: number; from: Pose; pt: Pt }
  | { ph: 'drop'; t: number; from: Pose; pt: Pt }
  | { ph: 'lower'; t: number; from: Pose }
  | { ph: 'hit'; t: number; kind: HitKind; pt: Pt };
type Dent = {
  x: number;
  z: number;
  an: number;
  t: number;
  deep: number;
  heat: number;
  cool: number;
  r: number;
  soot: number;
};
/** 한 구간의 자리와 속도(바닥에 한 번 튀면 두 구간). */
type Leg = readonly [
  t: number,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
];
export type Spark = {
  t0: number;
  life: number;
  w: number;
  heat: number;
  drag: number;
  a: Leg;
  b: Leg | null;
};
export type SceneState = {
  from: number;
  to: number;
  mixAt: number;
  hitAt: Pt;
  dents: Dent[];
  sparks: Spark[];
  warp: Ease;
  tilt: Ease;
  hop: number;
  zone: boolean;
  zoneT: number;
  act: Act;
  turn: number;
  joltAt: number;
  joltA: number;
};

const LONG_AGO = -1e9;
const SC = 0.72;
const G0 = 1.8 * SC;
const HH = 0.27 * SC;
const CY = Math.cos(0.62);
const SY = Math.sin(0.62);
/** 망치가 떨어지는 시간(ms). */
export const DROP_MS = 75;
const LOWER_MS = 260;
const MIX_MS = 420;
/** 치는 자리. 모두 오른쪽 테두리와 아래 모서리라 선수 · 이름 · 숫자에 닿지 않는다. */
const PT: readonly Pt[] = [
  [0.475, 0.24],
  [0.4, 0.42],
  [0.49, 0.04],
  [0.33, 0.54],
  [0.485, 0.14],
];
export const HIT = {
  keep: { hold: 33, deep: 0.003, heat: 0.34, cool: 6, r: 0.09, n: 3, jolt: 0.16 },
  up: { hold: 67, deep: 0.016, heat: 1, cool: 2.7, r: 0.12, n: 20, jolt: 0.55 },
  great: { hold: 150, deep: 0.034, heat: 1.5, cool: 1.75, r: 0.17, n: 38, jolt: 1 },
  down: { hold: 50, deep: 0.011, heat: 0.42, cool: 5, r: 0.09, n: 6, jolt: 0.6 },
} as const;
const HOT_MIN = 0.012;

/** 카드 · 불꽃을 그리는 틀(카드 가운데가 0). */
export const VIEW = [-150, -162, 310, 345] as const;

const clamp = (x: number, a = 0, b = 1) => {
  'worklet';
  return Math.min(b, Math.max(a, x));
};
const mix = (a: number, b: number, t: number) => {
  'worklet';
  return a + (b - a) * t;
};
const sm = (a: number, b: number, x: number) => {
  'worklet';
  const q = clamp((x - a) / (b - a));
  return q * q * (3 - 2 * q);
};
/** 놓인 면의 점 → 화면(카드 좌표)과 크기 배율. */
export const project = (x: number, y: number, z: number): [number, number, number] => {
  'worklet';
  const k = CAM.foc / (CAM.dist - (y * CAM.sp + z * CAM.cp));
  return [x * k, -(y * CAM.cp - z * CAM.sp) * k, k / CAM.card];
};

export const restScene = (level: number, zone = false): SceneState => ({
  from: level,
  to: level,
  mixAt: LONG_AGO,
  hitAt: PT[0]!,
  dents: [],
  sparks: [],
  warp: { from: 0, a: 0, t: LONG_AGO },
  tilt: { from: 0, a: 0, t: LONG_AGO },
  hop: LONG_AGO,
  zone,
  zoneT: LONG_AGO,
  act: { ph: 'rest' },
  turn: 0,
  joltAt: LONG_AGO,
  joltA: 0,
});

export const mixK = (s: SceneState, t: number) => {
  'worklet';
  return clamp((t - s.mixAt) / MIX_MS);
};
export const zoneK = (s: SceneState, t: number) => {
  'worklet';
  const q = sm(0, s.zone ? 400 : 480, t - s.zoneT);
  return s.zone ? q : 1 - q;
};
const ease = (o: Ease, t: number, ms: number) => {
  'worklet';
  return mix(o.from, o.a, sm(0, ms, t - o.t));
};

export function pose(s: SceneState, t: number): Pose {
  'worklet';
  const y = mix(SPEC[s.from]!.th, SPEC[s.to]!.th, mixK(s, t));
  const rest: Pose = { pt: [0.47, 0.47], y, lift: 0.42, off: 0.12, roll: 0 };
  const lerp = (a: Pose, b: Pose, q: number): Pose => ({
    pt: [mix(a.pt[0], b.pt[0], q), mix(a.pt[1], b.pt[1], q)],
    y,
    lift: mix(a.lift, b.lift, q),
    off: mix(a.off, b.off, q),
    roll: mix(a.roll, b.roll, q),
  });
  const a = s.act;
  if (a.ph === 'rest') return rest;
  const u = Math.max(0, t - a.t);
  if (a.ph === 'lift') {
    const up: Pose = { pt: [a.pt[0], Math.max(a.pt[1], 0.14)], y, lift: 0.8, off: 0.02, roll: 0 };
    return lerp(a.from, up, Math.pow(sm(0, 1, u / a.ms), 0.8));
  }
  if (a.ph === 'drop')
    return lerp(
      a.from,
      { pt: a.pt, y, lift: 0, off: 0, roll: 0 },
      Math.pow(clamp(u / DROP_MS), 2.4),
    );
  if (a.ph === 'lower') return lerp(a.from, rest, sm(0, LOWER_MS, u));
  const H = HIT[a.kind];
  const base: Pose = { pt: a.pt, y, lift: 0, off: 0, roll: 0 };
  if (u < H.hold) return { pt: a.pt, y: y - H.deep, lift: 0, off: 0, roll: 0 };
  const w = u - H.hold;
  const b = a.kind === 'keep' ? 0.3 : a.kind === 'down' ? 0.36 : 0;
  if (!b) return lerp(base, rest, sm(0, 340, w));
  // 유지 · 하락은 되튄다. 하락은 옆으로 비껴 나간다.
  const slip = a.kind === 'down' ? 1 : 0;
  const q = clamp(w / 160);
  const e: Pose = {
    pt: [a.pt[0] + 0.08 * q * slip, a.pt[1]],
    y,
    lift: b * Math.sin(q * Math.PI * 0.62),
    off: 0.08 * q,
    roll: 0.42 * Math.sin(q * Math.PI * 0.8) * slip,
  };
  return w < 160 ? e : lerp(e, rest, sm(160, 420, w));
}

/** 망치 그림(각도 열다섯 장)의 각도 · 놓을 자리 · 크기 · 잡은 점. */
const TOOL: readonly (readonly [
  lift: number,
  roll: number,
  x: number,
  y: number,
  w: number,
  h: number,
  px: number,
  py: number,
  pz: number,
])[] = [
  [0, 0, 58.125, -24.375, 342.5, 244.375, 0.42, 0.08, 0.3],
  [0.08, 0, 57.5, -35.625, 342.5, 256.875, 0.4107, 0.1842, 0.2934],
  [0.16, 0, 58.125, -45.625, 341.25, 267.5, 0.4083, 0.289, 0.2916],
  [0.24, 0, 60.625, -54.375, 337.5, 276.875, 0.4126, 0.3936, 0.2947],
  [0.32, 0, 65, -62.5, 332.5, 285.625, 0.4238, 0.4975, 0.3027],
  [0.4, 0, 71.25, -69.375, 324.375, 293.125, 0.4417, 0.6, 0.3155],
  [0.48, 0, 79.375, -75, 315, 298.75, 0.4661, 0.7004, 0.3329],
  [0.56, 0, 89.375, -78.75, 303.125, 302.5, 0.4971, 0.7981, 0.355],
  [0.64, 0, 101.25, -81.25, 289.375, 305, 0.5343, 0.8924, 0.3816],
  [0.72, 0, 115.625, -81.875, 272.5, 305.625, 0.5775, 0.9828, 0.4124],
  [0.8, 0, 131.875, -81.25, 254.375, 304.375, 0.6264, 1.0687, 0.4474],
  [0.88, 0, 150, -80.625, 233.75, 303.75, 0.6808, 1.1494, 0.4862],
  [0.12, 0.14, 60, -37.5, 339.375, 258.75, 0.4246, 0.2384, 0.2699],
  [0.24, 0.28, 66.25, -47.5, 331.875, 270, 0.4453, 0.401, 0.2521],
  [0.32, 0.42, 73.75, -50.625, 322.5, 273.75, 0.4742, 0.5136, 0.2413],
];

const axisAngle = (p: readonly [number, number, number], lift: number) => {
  'worklet';
  const c = Math.cos(lift);
  const a = project(p[0], p[1], p[2]);
  const b = project(p[0] + CY * c, p[1] - Math.sin(lift), p[2] + SY * c);
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
};

export type ToolAt = {
  img: number;
  /** 놓을 점(카드 좌표) · 돌림(rad) · 배율 · 그림의 왼쪽 위(놓을 점 기준) · 크기. */
  at: [number, number];
  rot: number;
  scale: number;
  rect: [number, number, number, number];
  /** 망치 머리의 자리(셰이더 그림자). */
  head: [number, number, number];
};
export function toolAt(q: Pose): ToolAt {
  'worklet';
  let n = 0;
  let near = 9;
  for (let i = 0; i < TOOL.length; i++) {
    const d = Math.abs(TOOL[i]![0] - q.lift) + Math.abs(TOOL[i]![1] - q.roll) * 1.4;
    if (d < near) {
      near = d;
      n = i;
    }
  }
  const c = Math.cos(q.lift);
  const s = Math.sin(q.lift);
  const cr = Math.cos(q.roll);
  const sr = Math.sin(q.roll);
  const head: [number, number, number] = [
    q.pt[0] + CY * (G0 + q.off) - CY * c * G0 - (CY * s * cr - SY * sr) * HH,
    q.y + HH + s * G0 - c * cr * HH,
    q.pt[1] + SY * (G0 + q.off) - SY * c * G0 - (SY * s * cr + CY * sr) * HH,
  ];
  const m = TOOL[n]!;
  const mp: [number, number, number] = [m[6], m[7], m[8]];
  const ms = project(m[6], m[7], m[8]);
  const at = project(head[0], head[1], head[2]);
  return {
    img: n,
    at: [at[0], at[1]],
    rot: axisAngle(head, q.lift) - axisAngle(mp, m[0]),
    scale: at[2] / ms[2],
    rect: [m[2] - ms[0], m[3] - ms[1], m[4], m[5]],
    head,
  };
}

/** 부딪힌 흔들림(-1~1쯤). */
export const jolt = (s: SceneState, t: number) => {
  'worklet';
  const u = (t - s.joltAt) / 1000;
  return u < 0 || u > 0.4
    ? 0
    : s.joltA * Math.exp(-u * 17) * Math.sin(Math.min(u * 62, Math.PI * 3));
};

/** 카드 셰이더에 넣는 값. 순서는 shader.ts의 uniform 선언과 같다. */
export function uniforms(
  s: SceneState,
  t: number,
  head: readonly [number, number, number],
  pxScale: number,
  still: boolean,
): number[] {
  'worklet';
  const A = SPEC[s.from]!;
  const B = SPEC[s.to]!;
  const m = mixK(s, t);
  const z = zoneK(s, t);
  const q = (t - s.hop) / 1000;
  const hop =
    q <= 0 || q >= 0.38
      ? 0
      : q < 0.26
        ? 0.13 * Math.sin((q / 0.26) * Math.PI)
        : 0.03 * Math.sin(((q - 0.26) / 0.12) * Math.PI);
  const tilt = ease(s.tilt, t, 260);
  const out: number[] = [
    ...VIEW,
    m >= 1 ? 9 : m * 1.55 - 0.12,
    z * 0.62,
    mix(1, 0.12, z),
    1 / pxScale / CAM.card,
    ...A.g,
    ...B.g,
    tilt * 0.3,
    hop,
    0,
    -0.075 + tilt,
    ease(s.warp, t, 60),
    0.62,
    0.784,
    0.18,
    head[0],
    head[2],
    head[1],
    still ? 0 : 1,
    mix(A.th, B.th, m),
    Math.max(0.0005, mix(A.bev, B.bev, m)),
    mix(A.metal, B.metal, m),
    s.hitAt[0],
    s.hitAt[1],
  ];
  const heat: number[] = [];
  for (let i = 0; i < 4; i++) {
    const d = s.dents[i];
    if (!d) {
      out.push(0, 0, 0, 0);
      heat.push(0, 0, 0, 0);
      continue;
    }
    const u = Math.max(0, (t - d.t) / 1000);
    const T = still ? 0 : d.heat * Math.exp(-u * d.cool);
    out.push(d.x, d.z, d.deep * (still ? 1 : sm(0, 0.02, u)), d.an);
    heat.push(
      T < HOT_MIN ? 0 : T,
      d.r + (still ? 0 : Math.min(u, 0.7) * 0.05),
      d.soot * (still ? 1 : sm(0.03, 0.2, u)),
      0,
    );
  }
  for (let i = 0; i < 16; i++) out.push(heat[i]!);
  return out;
}

const G = 8.5;
/** 끌림과 중력을 받는 자리(식으로 바로 구한다). */
const fly = (l: Leg, drag: number, t: number): Leg => {
  'worklet';
  const u = t - l[0];
  const e = Math.exp(-drag * u);
  const k = (1 - e) / drag;
  const g = G / drag;
  return [
    t,
    l[1] + l[4] * k,
    l[2] + (l[5] + g) * k - g * u,
    l[3] + l[6] * k,
    l[4] * e,
    (l[5] + g) * e - g,
    l[6] * e,
  ];
};
/** 불꽃 한 점. 바닥에 닿는 때를 미리 찾아 둔다(그리는 동안에는 셈만 한다). */
export function makeSpark(o: Omit<Spark, 'a' | 'b'>, a: Leg): Spark {
  let b: Leg | null = null;
  for (let t = 1 / 60; t < o.life; t += 1 / 60) {
    const p = fly(a, o.drag, t);
    const floor = Math.hypot(p[1] - 0.06, p[3] - 0.1) < 1.05 ? 0 : -0.23;
    if (p[2] >= floor) continue;
    b = [t, p[1], floor, p[3], p[4] * 0.62, Math.abs(p[5]) * 0.36, p[6] * 0.62];
    break;
  }
  return { ...o, a, b };
}
/** 지금 보이는 불꽃: 머리 점 · 꼬리 점 · 굵기 · 뜨거움. 아직이거나 꺼졌으면 null. */
export function sparkAt(
  s: Spark,
  now: number,
): { p: [number, number, number]; q: [number, number, number]; w: number; heat: number } | null {
  'worklet';
  const g = (now - s.t0) / 1000;
  if (g <= 0 || g > s.life) return null;
  const f = fly(s.b && g >= s.b[0] ? s.b : s.a, s.drag, g);
  const u = g / s.life;
  const y = s.b ? Math.max(f[2], s.b[2]) : f[2];
  return {
    p: project(f[1], y, f[3]),
    q: project(f[1] - f[4] * 0.026, y - f[5] * 0.026, f[3] - f[6] * 0.026),
    w: s.w * (1 - 0.55 * u),
    heat: s.heat * (1 - Math.pow(u, 1.3)) + 0.12,
  };
}
function burst(kind: HitKind, pt: Pt, t: number, r: () => number): Spark[] {
  return Array.from({ length: HIT[kind].n }, () => {
    const big = r() ** 3;
    const v = (0.9 + r() ** 1.8 * 5.2) * (kind === 'great' ? 1.2 : 1) * (1 - big * 0.45);
    const a = 1.75 + (r() + r() - 1) * 1.15;
    const el = 0.08 + r() ** 2 * 0.85;
    return makeSpark(
      {
        t0: t + 12 + r() ** 2 * 35,
        life: 0.09 + r() ** 1.7 * 0.62 + big * 0.35,
        w: 1.5 + big * 4.2 + r() * 1.1,
        heat: 0.9 + r() * 0.45,
        drag: 1.2 + r() * 3,
      },
      [
        0,
        pt[0] - 0.1 + r() * 0.16,
        0.06,
        pt[1] + 0.08 + (r() - 0.5) * 0.1,
        Math.cos(a) * Math.cos(el) * v,
        Math.sin(el) * v * 0.95,
        Math.sin(a) * Math.cos(el) * v,
      ],
    );
  });
}

// ───────── 일어나는 일 → 다음 장면 ─────────

/** 치기 시작: 망치를 든다. 결과를 받을 때까지 든 채로 멈춰 있다. */
export function lift(s: SceneState, t: number, ms: number): SceneState {
  const turn = s.turn + 1;
  return { ...s, turn, act: { ph: 'lift', t, ms, from: pose(s, t), pt: PT[turn % PT.length]! } };
}
/** 결과를 받았다: 내려친다. DROP_MS 뒤에 impact를 부른다. */
export function drop(s: SceneState, t: number): SceneState {
  return { ...s, act: { ph: 'drop', t, from: pose(s, t), pt: PT[s.turn % PT.length]! } };
}
/** 결과를 받지 못했다: 망치를 내려놓는다. */
export function lower(s: SceneState, t: number): SceneState {
  return { ...s, act: { ph: 'lower', t, from: pose(s, t) } };
}
export type Impact = {
  kind: HitKind;
  from: number;
  to: number;
  /** 이 시도로 훈련이 끝났는가(하락이면 카드가 튀고 휜다). */
  over: boolean;
};
export function impact(
  s: SceneState,
  t: number,
  o: Impact,
  still: boolean,
  r: () => number = Math.random,
): SceneState {
  const H = HIT[o.kind];
  const pt = PT[s.turn % PT.length]!;
  const rose = o.to > o.from;
  const bent = o.kind === 'down' && o.over;
  const settle = (e: Ease, a: number): Ease =>
    bent ? { from: 0, a, t: t + H.hold } : e.a ? { from: e.a, a: 0, t } : e;
  return {
    ...s,
    from: o.from,
    to: o.to,
    mixAt: o.from === o.to || still ? LONG_AGO : t + H.hold * 0.8,
    hitAt: pt,
    act: still ? { ph: 'rest' } : { ph: 'hit', t, kind: o.kind, pt },
    dents: [
      ...s.dents
        .map((d) => ({
          ...d,
          deep: d.deep * 0.6 * (rose ? 0.75 : 1),
          soot: d.soot * (rose ? 0.2 : 0.8),
        }))
        .slice(-3),
      {
        x: pt[0],
        z: pt[1],
        an: 0.55 + (s.turn % 3) * 0.12,
        t,
        deep: H.deep,
        heat: H.heat,
        cool: H.cool,
        r: H.r,
        soot: o.kind === 'down' ? 0.85 : 0,
      },
    ],
    warp: settle(s.warp, 1.1),
    tilt: settle(s.tilt, 0.09),
    hop: bent && !still ? t + H.hold : LONG_AGO,
    joltAt: still ? LONG_AGO : t + H.hold * 0.6,
    joltA: o.kind === 'down' && !o.over ? 0.3 : H.jolt,
    sparks: still
      ? []
      : [...s.sparks.filter((k) => t < k.t0 + k.life * 1000), ...burst(o.kind, pt, t, r)],
  };
}
export const setZone = (s: SceneState, t: number, zone: boolean, still: boolean): SceneState =>
  s.zone === zone ? s : { ...s, zone, zoneT: still ? LONG_AGO : t };

/** 마지막으로 그림이 바뀌는 시각. 이 뒤로는 어떤 t를 넣어도 같은 그림이다. */
export function sceneEnd(s: SceneState): number {
  const a = s.act;
  const act =
    a.ph === 'rest'
      ? 0
      : a.t +
        (a.ph === 'lift'
          ? a.ms
          : a.ph === 'drop'
            ? DROP_MS
            : a.ph === 'lower'
              ? LOWER_MS
              : HIT[a.kind].hold + 420);
  return Math.max(
    act,
    s.mixAt + MIX_MS,
    s.zoneT + 480,
    s.joltAt + 400,
    s.hop + 380,
    s.warp.t + 60,
    s.tilt.t + 260,
    ...s.dents.map((d) => d.t + Math.max(700, (Math.log(d.heat / HOT_MIN) / d.cool) * 1000 + 1)),
    ...s.sparks.map((k) => k.t0 + k.life * 1000),
    0,
  );
}
