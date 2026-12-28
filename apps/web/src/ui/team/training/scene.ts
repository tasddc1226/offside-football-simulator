// 집중 훈련 장면: 받침 위의 카드(셰이더) · 망치(미리 그린 그림) · 불꽃 · 소리. 판정도 규칙도 모른다. 서버가 돌려준 결과(impact)만
// 받아 따라 그린다. 서버 응답이 늦으면 망치를 든 채 기다리고(raise), 응답이 온 뒤에 내려친다(drop).
import { SHAPE, TEX_H, TEX_W, drawFace, lightInk, specOf, type CardLook } from './cardTex';
import { createCardGl, project, type CardGl, type Vec3 } from './cardGl';
import { createSound } from './sound';
import toolMeta from './toolMeta.json';

const files = import.meta.glob('../../../assets/training/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const asset = (name: string) => files[`../../../assets/training/${name}.webp`] ?? '';
const two = (i: number) => String(i).padStart(2, '0');

export type HitKind = 'great' | 'up' | 'keep' | 'down';
/** 판정 결과에서 그림이 쓰는 값. */
export type Impact = { kind: HitKind; from: number; to: number };
export type SceneKind = 'gl' | 'still';
export type SceneOptions = {
  /** 그림을 넣을 빈 상자(위치만 잡는다) · 카드가 들어갈 자리 · 둘의 기준 상자 · 카드 누름 칸 · 함께 흔들 정보판. */
  stage: HTMLElement;
  arena: HTMLElement;
  cam: HTMLElement;
  hit: HTMLElement;
  board: HTMLElement;
  /** 동작 줄이기: 망치 · 흔들림 · 불꽃 · 번쩍임 없이 카드만 바뀐다. */
  still: boolean;
  sound: boolean;
  look: CardLook;
  level: number;
  onkind: (k: SceneKind) => void;
};
export type Scene = {
  /** 망치를 든다. 응답을 기다리는 동안 든 채로 있는다. */
  raise: (ms: number) => void;
  /** 내려친다. 카드에 닿는 순간 끝난다. */
  drop: () => Promise<void>;
  /** 치지 않고 망치를 내려놓는다(응답 실패). */
  lower: () => void;
  impact: (o: Impact) => void;
  /** 연출 없이 카드를 바꾼다. */
  card: (level: number, look?: CardLook) => void;
  zone: (on: boolean) => void;
  sound: (on: boolean) => void;
  wake: () => void;
  /** 자국 · 휨을 지운다(새 훈련). */
  reset: () => void;
  layout: () => void;
  destroy: () => void;
};

/** 내려치는 시간(ms). */
export const DROP_MS = 75;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const q = clamp((x - a) / (b - a));
  return q * q * (3 - 2 * q);
};

// 망치 크기 · 자루 방향 · 머리 높이.
const SC = 0.72;
const GRIP = 1.8 * SC;
const HEAD = 0.27 * SC;
const CY = Math.cos(0.62);
const SY = Math.sin(0.62);
type Point = readonly [number, number];
/** 치는 자리. 모두 오른쪽 테두리와 아래 모서리라 선수 · 이름 · 숫자에 닿지 않는다(카드 가운데가 0). */
const POINTS: readonly Point[] = [
  [0.475, 0.24],
  [0.4, 0.42],
  [0.49, 0.04],
  [0.33, 0.54],
  [0.485, 0.14],
];
type Pose = { pt: Point; y: number; lift: number; off: number; roll: number };
const REST = { pt: [0.47, 0.47] as Point, lift: 0.42, off: 0.12 };
const UP = { lift: 0.8, off: 0.02 };
/** 결과별 멈칫 시간(ms) · 자국 깊이 · 열 · 식는 빠르기 · 반지름 · 불꽃 수 · 흔들림. */
const HIT = {
  keep: { hold: 33, deep: 0.003, heat: 0.34, cool: 6, r: 0.09, n: 3, jolt: 0.16 },
  up: { hold: 67, deep: 0.016, heat: 1, cool: 2.7, r: 0.12, n: 20, jolt: 0.55 },
  great: { hold: 150, deep: 0.034, heat: 1.5, cool: 1.75, r: 0.17, n: 38, jolt: 1 },
  down: { hold: 50, deep: 0.011, heat: 0.42, cool: 5, r: 0.09, n: 6, jolt: 0.6 },
} as const;
/** 카드 · 불꽃 캔버스가 덮는 범위(배율 1, [x, y, 너비, 높이]). */
const VIEW = [-150, -162, 310, 345] as const;
const SPARK_VIEW = [-150, -240, 420, 500] as const;
const FAR = -1e9;

type Act =
  | { ph: 'rest'; t: number; from?: Pose }
  | { ph: 'raise'; t: number; ms: number; from: Pose }
  | { ph: 'drop'; t: number; from: Pose }
  | { ph: 'hit'; t: number; kind: HitKind; pt: Point };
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
type Spark = {
  t0: number;
  a: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  w: number;
  heat: number;
  drag: number;
};
type Ease = { a: number; from: number; t: number };

const place = (q: Pose) => {
  const c = Math.cos(q.lift);
  const s = Math.sin(q.lift);
  const cr = Math.cos(q.roll);
  const sr = Math.sin(q.roll);
  const ax: Vec3 = [CY * c, -s, SY * c];
  const ay: Vec3 = [CY * s * cr - SY * sr, c * cr, SY * s * cr + CY * sr];
  const grip: Vec3 = [q.pt[0] + CY * (GRIP + q.off), q.y + HEAD, q.pt[1] + SY * (GRIP + q.off)];
  const p = grip.map((v, i) => v - ax[i]! * GRIP - ay[i]! * HEAD) as Vec3;
  return { p, ax };
};
const angle = (p: Vec3, ax: Vec3) => {
  const a = project(...p);
  const b = project(p[0] + ax[0], p[1] + ax[1], p[2] + ax[2]);
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
};
/** 미리 그린 망치 그림: [든 각도, 기운 각도, 왼쪽, 위, 너비, 높이, 머리 자리(x, y, z)]. */
const TOOLS = toolMeta.map((m) => {
  const p = m.slice(6) as Vec3;
  const c = Math.cos(m[0]!);
  const ax: Vec3 = [CY * c, -Math.sin(m[0]!), SY * c];
  return {
    lift: m[0]!,
    roll: m[1]!,
    x: m[2]!,
    y: m[3]!,
    w: m[4]!,
    s: project(...p),
    an: angle(p, ax),
  };
});

export function createScene(o: SceneOptions): Scene {
  const now = () => performance.now();
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string) => {
    const e = document.createElement(tag);
    e.className = cls;
    return e;
  };
  const picture = (name: string, cls: string) => {
    const i = el('img', cls);
    i.alt = '';
    i.draggable = false;
    i.src = asset(name);
    return i;
  };
  const backs = [
    picture('bg-lamp', 'tr-back'),
    picture('plate-lamp', 'tr-plate'),
    picture('bg-zone', 'tr-back tr-hot'),
    picture('plate-zone', 'tr-plate tr-hot'),
  ];
  let cv = el('canvas', 'tr-card');
  const fx = el('canvas', 'tr-fx');
  const X = fx.getContext('2d')!;
  const tool = el('div', 'tr-tool');
  const tools = TOOLS.map((m, i) => {
    const im = picture(`tool-${two(i)}`, '');
    im.style.width = `${m.w}px`;
    tool.append(im);
    return im;
  });
  o.stage.replaceChildren(...backs, cv, fx, tool);

  const sound = createSound(o.sound);
  const still = o.still;
  let gl: CardGl | null = null;
  let kind: SceneKind = 'gl';
  let ready = false;
  let dead = false;
  let k = 1;
  let sized = false;
  let cx = 0;
  let cy = 0;
  let dpr = Math.min(2, window.devicePixelRatio || 1);
  let raf = 0;
  let look = o.look;
  let from = o.level;
  let to = o.level;
  let mixAt = FAR;
  let hitAt: Point = POINTS[0]!;
  let dents: Dent[] = [];
  let sparks: Spark[] = [];
  let sparksShown = false;
  let warp: Ease = { a: 0, from: 0, t: FAR };
  let tilt: Ease = { a: 0, from: 0, t: FAR };
  let hop = FAR;
  let zone = false;
  let zoneT = FAR;
  let act: Act = { ph: 'rest', t: FAR };
  let turn = 0;
  let joltAt = FAR;
  let joltA = 0;
  let heatLeft = 0;
  let slow: number[] = [];
  let lastFrame = 0;
  let warmTimer: ReturnType<typeof setTimeout> | undefined;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  const mixK = (t: number) => clamp((t - mixAt) / 420);
  const thick = (t: number) => mix(specOf(from).th, specOf(to).th, mixK(t));
  const ease = (e: Ease, t: number, ms: number) => mix(e.from, e.a, smooth(0, ms, t - e.t));
  const zoneK = (t: number) => {
    const q = smooth(0, zone ? 400 : 480, t - zoneT);
    return zone ? q : 1 - q;
  };
  const jolt = (t: number) => {
    const u = (t - joltAt) / 1000;
    return u < 0 || u > 0.4 || still
      ? 0
      : joltA * Math.exp(-u * 17) * Math.sin(Math.min(u * 62, Math.PI * 3));
  };

  // ── 망치: 미리 그린 그림 가운데 각도가 가까운 한 장을 골라 옮기고 조금 돌린다 ──
  let shown = -1;
  function drawTool(q: Pose): Vec3 {
    let b = 0;
    let best = 9;
    TOOLS.forEach((m, i) => {
      const d = Math.abs(m.lift - q.lift) + Math.abs(m.roll - q.roll) * 1.4;
      if (d < best) {
        best = d;
        b = i;
      }
    });
    const m = TOOLS[b]!;
    const { p, ax } = place(q);
    const s = project(...p);
    const im = tools[b]!;
    if (b !== shown) {
      if (shown >= 0) tools[shown]!.style.opacity = '0';
      im.style.opacity = '1';
      shown = b;
    }
    im.style.transform = `translate(${(s[0] * k).toFixed(1)}px,${(s[1] * k).toFixed(1)}px) rotate(${(angle(p, ax) - m.an).toFixed(4)}rad) scale(${((s[2] / m.s[2]) * k).toFixed(4)}) translate(${(m.x - m.s[0]).toFixed(1)}px,${(m.y - m.s[1]).toFixed(1)}px)`;
    return p;
  }
  function pose(t: number): Pose {
    const y = thick(t);
    const P = POINTS[turn % POINTS.length]!;
    const u = t - act.t;
    const rest: Pose = { ...REST, y, roll: 0 };
    const up: Pose = { pt: [P[0], Math.max(P[1], 0.14)], y, ...UP, roll: 0 };
    const lerp = (a: Pose, b: Pose, q: number): Pose => ({
      pt: [mix(a.pt[0], b.pt[0], q), mix(a.pt[1], b.pt[1], q)],
      y,
      lift: mix(a.lift, b.lift, q),
      off: mix(a.off, b.off, q),
      roll: mix(a.roll, b.roll, q),
    });
    if (act.ph === 'raise') {
      if (u < act.ms) return lerp(act.from, up, smooth(0, 1, u / act.ms) ** 0.8);
      // 응답을 기다리는 동안: 든 채로 천천히 숨 쉬듯 움직인다. 멈춘 그림으로 보이지 않게.
      const w = (u - act.ms) / 1000;
      return { ...up, lift: up.lift + 0.035 * Math.sin(w * 5) * Math.min(1, w * 3) };
    }
    if (act.ph === 'drop') {
      const q = clamp(u / DROP_MS) ** 2.4;
      return lerp(act.from, { pt: P, y, lift: 0, off: 0, roll: 0 }, q);
    }
    if (act.ph === 'hit') {
      const H = HIT[act.kind];
      const base: Pose = { pt: act.pt, y, lift: 0, off: 0, roll: 0 };
      if (u < H.hold) return { ...base, y: y - H.deep };
      const w = u - H.hold;
      const back = act.kind === 'keep' ? 0.3 : act.kind === 'down' ? 0.36 : 0;
      if (!back) return lerp(base, rest, smooth(0, 1, w / 340));
      const q = clamp(w / 160);
      const slip = act.kind === 'down';
      const bounced: Pose = {
        pt: [act.pt[0] + (slip ? 0.08 * q : 0), act.pt[1]],
        y,
        lift: back * Math.sin(q * Math.PI * 0.62),
        off: 0.08 * q,
        roll: slip ? 0.42 * Math.sin(q * Math.PI * 0.8) : 0,
      };
      return w < 160 ? bounced : lerp(bounced, rest, smooth(0, 1, (w - 160) / 260));
    }
    return act.from ? lerp(act.from, rest, smooth(0, 300, u)) : rest;
  }

  // ── 불꽃: 닿은 가장자리에서 앞쪽으로만 튀고 바닥에 튕기며 식는다 ──
  function burst(hit: HitKind, pt: Point, t: number) {
    if (still) return;
    const r = Math.random;
    for (let i = 0; i < HIT[hit].n; i++) {
      const big = r() ** 3;
      const v = (0.9 + r() ** 1.8 * 5.2) * (hit === 'great' ? 1.2 : 1) * (1 - big * 0.45);
      const a = 1.75 + (r() + r() - 1) * 1.15;
      const e = 0.08 + r() ** 2 * 0.85;
      sparks.push({
        t0: t + 12 + r() ** 2 * 35,
        a: 0,
        x: pt[0] - 0.1 + r() * 0.16,
        y: 0.06,
        z: pt[1] + 0.08 + (r() - 0.5) * 0.1,
        vx: Math.cos(a) * Math.cos(e) * v,
        vy: Math.sin(e) * v * 0.95,
        vz: Math.sin(a) * Math.cos(e) * v,
        life: 0.09 + r() ** 1.7 * 0.62 + big * 0.35,
        w: 1.5 + big * 4.2 + r() * 1.1,
        heat: 0.9 + r() * 0.45,
        drag: 1.2 + r() * 3,
      });
    }
  }
  const hot = (T: number) =>
    `rgb(${Math.round(255 * clamp(0.25 + T * 1.5))},${Math.round(255 * clamp((T - 0.2) * 0.82) ** 1.25)},${Math.round(255 * clamp((T - 0.62) * 0.85))})`;
  const sparkScale = () => Math.min(1.5, dpr) * k;
  function drawSparks(t: number) {
    const S = sparkScale();
    if (sparksShown || sparks.length) {
      X.setTransform(1, 0, 0, 1, 0, 0);
      X.clearRect(0, 0, fx.width, fx.height);
      sparksShown = false;
    }
    if (!sparks.length) return;
    X.setTransform(S, 0, 0, S, -SPARK_VIEW[0] * S, -SPARK_VIEW[1] * S);
    sparksShown = true;
    sparks = sparks.filter((s) => {
      const age = (t - s.t0) / 1000;
      if (age > s.life) return false;
      if (age <= 0) return true;
      while (s.a < age) {
        const dt = Math.min(1 / 120, age - s.a);
        if (dt < 1e-6) break;
        const d = Math.exp(-s.drag * dt);
        s.a += dt;
        s.vx *= d;
        s.vz *= d;
        s.vy = s.vy * d - 8.5 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        const floor = Math.hypot(s.x - 0.06, s.z - 0.1) < 1.05 ? 0 : -0.23;
        if (s.y < floor) {
          s.y = floor;
          s.vy = Math.abs(s.vy) * 0.36;
          s.vx *= 0.62;
          s.vz *= 0.62;
        }
      }
      const p = project(s.x, s.y, s.z);
      const q = project(s.x - s.vx * 0.026, s.y - s.vy * 0.026, s.z - s.vz * 0.026);
      const T = s.heat * (1 - (age / s.life) ** 1.3) + 0.12;
      const w = s.w * (1 - 0.55 * (age / s.life));
      const dx = p[0] - q[0];
      const dy = p[1] - q[1];
      const L = Math.hypot(dx, dy) || 1;
      const m = Math.max(w * 0.9, Math.min(L, 60));
      const ux = dx / L;
      const uy = dy / L;
      X.fillStyle = hot(T);
      X.beginPath();
      X.moveTo(p[0] + ux * w * 0.4, p[1] + uy * w * 0.4);
      X.lineTo(p[0] - uy * w * 0.5, p[1] + ux * w * 0.5);
      X.lineTo(p[0] - ux * m, p[1] - uy * m);
      X.lineTo(p[0] + uy * w * 0.5, p[1] - ux * w * 0.5);
      X.closePath();
      X.fill();
      return true;
    });
  }

  // ── 카드 ──
  const uD = new Float32Array(16);
  const uE = new Float32Array(16);
  function drawCardGl(card: CardGl, t: number, tp: Vec3) {
    heatLeft = 0;
    uD.fill(0);
    uE.fill(0);
    dents.forEach((d, i) => {
      const u = (t - d.t) / 1000;
      const T = still ? 0 : d.heat * Math.exp(-u * d.cool);
      const h = T < 0.012 ? 0 : T;
      heatLeft = Math.max(heatLeft, h);
      uD.set([d.x, d.z, d.deep * (still ? 1 : smooth(0, 0.02, u)), d.an], i * 4);
      uE.set([h, d.r + Math.min(u, 0.7) * 0.05, d.soot * smooth(0.03, 0.2, u), 0], i * 4);
    });
    const z = zoneK(t);
    const q = (t - hop) / 1000;
    const y =
      q <= 0 || q >= 0.38
        ? 0
        : q < 0.26
          ? 0.13 * Math.sin((q / 0.26) * Math.PI)
          : 0.03 * Math.sin(((q - 0.26) / 0.12) * Math.PI);
    const m = mixK(t);
    const lean = ease(tilt, t, 260);
    card.draw({
      from,
      to,
      mixK: m,
      view: VIEW,
      uMix: m >= 1 ? 9 : m * 1.55 - 0.12,
      uHeat: z * 0.62,
      uLampI: mix(1, 0.12, z),
      hit: hitAt,
      uCard: [lean * 0.3, y, 0, -0.075 + lean],
      uWarp: [ease(warp, t, 60), 0.62, 0.784, 0.18],
      uHam: [tp[0], tp[2], tp[1], still ? 0 : 1],
      uD,
      uE,
    });
  }
  // WebGL을 못 쓰면 글자 없이 미리 그린 정지 그림에 그 선수를 얹는다.
  const stills = new Map<number, HTMLImageElement>();
  function stillImage(lv: number) {
    let i = stills.get(lv);
    if (!i) {
      i = new Image();
      i.onload = kick;
      i.src = asset(`card-${two(lv)}`);
      stills.set(lv, i);
    }
    return i;
  }
  let stillFace: { key: string; img: HTMLCanvasElement } | null = null;
  function faceImage(lv: number, hotNow: boolean) {
    const key = `${lv}/${hotNow}`;
    if (stillFace?.key !== key) {
      const img = document.createElement('canvas');
      img.width = TEX_W;
      img.height = TEX_H;
      drawFace(lv, look, img.getContext('2d')!, undefined, hotNow ? '#2a0d04' : undefined);
      stillFace = { key, img };
    }
    return stillFace.img;
  }
  function drawCardStill(t: number) {
    const c = cv.getContext('2d');
    if (!c) return;
    const S = cv.width / VIEW[2];
    const q = zoneK(t);
    const lv = mixK(t) > 0.15 ? to : from;
    const im = stillImage(lv);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    if (!im.complete || !im.naturalWidth) return;
    c.setTransform(S, 0, 0, S, -VIEW[0] * S, -VIEW[1] * S);
    c.drawImage(im, -145, -150, 290, 325);
    const cos = Math.cos(-0.075);
    const sin = Math.sin(-0.075);
    const spin = (x: number, z: number) =>
      project(cos * x - sin * z, specOf(lv).th, sin * x + cos * z);
    if (q > 0) {
      c.save();
      const g = c.createRadialGradient(0, 0, 10, 0, 0, 150);
      g.addColorStop(0, `rgba(255,120,20,${0.62 * q})`);
      g.addColorStop(1, `rgba(120,20,0,${0.7 * q})`);
      c.globalCompositeOperation = 'hard-light';
      c.beginPath();
      SHAPE.forEach(([x, y], i) => {
        const p = spin(x - 0.5, (y - 0.5) * 1.36);
        c[i ? 'lineTo' : 'moveTo'](p[0], p[1]);
      });
      c.clip();
      c.fillStyle = g;
      c.fillRect(-160, -170, 330, 350);
      c.restore();
    }
    // 카드 면의 기울기를 줄마다 맞춰 얹는다(원근 때문에 위아래 폭이 다르다).
    const face = faceImage(lv, q > 0.4 && !lightInk(lv));
    const rows = 29;
    const step = TEX_H / rows;
    for (let i = 0; i < rows; i++) {
      const z = ((i + 0.5) / rows - 0.5) * 1.36;
      const O = spin(-0.5, z - (0.5 / rows) * 1.36);
      const A = spin(0.5, z - (0.5 / rows) * 1.36);
      const B = spin(-0.5, z + (0.5 / rows) * 1.36);
      c.save();
      c.transform(
        (A[0] - O[0]) / TEX_W,
        (A[1] - O[1]) / TEX_W,
        (B[0] - O[0]) / step,
        (B[1] - O[1]) / step,
        O[0],
        O[1],
      );
      c.drawImage(face, 0, i * step, TEX_W, step, 0, 0, TEX_W, step + 0.6);
      c.restore();
    }
  }

  const live = (t: number) =>
    act.ph === 'raise' ||
    act.ph === 'drop' ||
    (act.ph === 'rest' && !!act.from) ||
    (act.ph === 'hit' && t - act.t < HIT[act.kind].hold + 440) ||
    sparks.length > 0 ||
    t - mixAt < 460 ||
    t - zoneT < 520 ||
    t - joltAt < 420 ||
    t - hop < 400 ||
    t - warp.t < 300 ||
    heatLeft > 0;

  function frame() {
    raf = 0;
    if (!ready || dead || document.hidden) return;
    const t = now();
    // 느린 기기에서는 카드 해상도를 낮춘다(크기를 바꾸면 캔버스가 비므로 그리기 전에).
    if (lastFrame) {
      slow.push(t - lastFrame);
      if (slow.length > 24) {
        const mean = slow.reduce((a, b) => a + b, 0) / slow.length;
        slow = [];
        if (mean > 27 && dpr > 1) {
          dpr = Math.max(1, dpr * 0.75);
          size();
        }
      }
    }
    if (act.ph === 'hit' && t - act.t > HIT[act.kind].hold + 430) act = { ph: 'rest', t };
    if (act.ph === 'rest' && act.from && t - act.t > 300) act = { ph: 'rest', t };
    const tp = drawTool(still ? { ...REST, y: thick(t), roll: 0 } : pose(t));
    if (gl) drawCardGl(gl, t, tp);
    else drawCardStill(t);
    drawSparks(t);
    const j = jolt(t);
    o.stage.style.transform = `translate(${(cx + j * 2.2).toFixed(2)}px,${(cy + j * 5).toFixed(2)}px)`;
    o.board.style.transform = j ? `translateY(${(j * 1.6).toFixed(2)}px)` : '';
    if (!still && live(t)) {
      lastFrame = t;
      raf = requestAnimationFrame(frame);
    } else {
      lastFrame = 0;
      slow = [];
      warm();
    }
  }
  function kick() {
    if (!raf && !dead) raf = requestAnimationFrame(frame);
  }
  /** 쉬는 동안 다음에 나올 만한 단계를 미리 만들어, 치는 순간에 끊기지 않게 한다. */
  function warm() {
    clearTimeout(warmTimer);
    if (!gl || dead) return;
    const next = [to + 1, to + 2, to - 1].find((l) => l >= 0 && l <= 10 && !gl?.has(l));
    if (next === undefined) return;
    warmTimer = setTimeout(() => {
      if (!raf) gl?.prep(next, look);
      warm();
    }, 40);
  }
  function size() {
    cv.width = Math.round(VIEW[2] * k * dpr);
    cv.height = Math.round(VIEW[3] * k * dpr);
    const S = sparkScale();
    fx.width = Math.round(SPARK_VIEW[2] * S);
    fx.height = Math.round(SPARK_VIEW[3] * S);
  }
  /** 카드 자리(arena)에 맞춰 크기를 정한다. 카드와 든 망치가 그 자리를 벗어나지 않는다. */
  function layout() {
    const a = o.arena.getBoundingClientRect();
    const s = o.cam.getBoundingClientRect();
    if (!a.width || !a.height) return;
    const nk = clamp(Math.min(a.width / 330, a.height / 278), 0.4, 1.9);
    cx = a.left - s.left + a.width / 2 - (a.width > 500 ? 30 * nk : 0);
    cy = a.top - s.top + a.height / 2 - 4 * nk;
    const put = (e: HTMLElement, [x, y, w, h]: readonly number[]) =>
      Object.assign(e.style, {
        left: `${x! * k}px`,
        top: `${y! * k}px`,
        width: `${w! * k}px`,
        height: `${h! * k}px`,
      });
    if (!sized || Math.abs(nk - k) > 0.002) {
      k = nk;
      sized = true;
      size();
      put(cv, VIEW);
      put(fx, SPARK_VIEW);
      backs.forEach((b, i) => put(b, i % 2 ? [-255, -235, 535, 545] : [-700, -640, 1400, 1120]));
    }
    Object.assign(o.hit.style, {
      left: `${cx - a.left + s.left - 108 * k}px`,
      top: `${cy - a.top + s.top - 128 * k}px`,
      width: `${216 * k}px`,
      height: `${264 * k}px`,
    });
    o.stage.style.transform = `translate(${cx}px,${cy}px)`;
    kick();
  }

  /** WebGL이 없거나 도중에 끊기면 새 캔버스로 바꿔 정지 그림을 그린다. */
  function toStill() {
    if (dead) return;
    gl = null;
    kind = 'still';
    const c = cv.cloneNode() as HTMLCanvasElement;
    cv.replaceWith(c);
    cv = c;
    o.onkind(kind);
    kick();
  }
  const onVisible = () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
      lastFrame = 0;
    } else kick();
  };
  document.addEventListener('visibilitychange', onVisible);
  const watch = new ResizeObserver(layout);
  watch.observe(o.arena);

  const prep = (lv: number) => gl?.prep(lv, look);
  const later = (ms: number) =>
    new Promise<void>((done) => {
      const id = setTimeout(() => {
        timers.delete(id);
        done();
      }, ms);
      timers.add(id);
    });

  // 셰이더 컴파일이 여는 순간을 막지 않게 한 박자 뒤에 시작한다.
  setTimeout(() => {
    if (dead) return;
    gl = createCardGl(cv);
    ready = true;
    if (gl) {
      cv.addEventListener('webglcontextlost', toStill, { once: true });
      prep(to);
      o.onkind(kind);
      layout();
    } else {
      layout();
      toStill();
    }
  }, 0);

  return {
    raise(ms) {
      turn++;
      if (still) return;
      act = { ph: 'raise', t: now(), ms, from: pose(now()) };
      kick();
    },
    async drop() {
      sound.play('lift');
      if (still) return later(60);
      const t = now();
      act = { ph: 'drop', t, from: pose(t) };
      kick();
      // 닿는 순간은 타이머가 정하므로 그림이 멈춰도(가려진 화면) 결과 화면은 이어진다.
      return later(DROP_MS);
    },
    lower() {
      if (still) return;
      const t = now();
      act = { ph: 'rest', t, from: pose(t) };
      kick();
    },
    impact(r) {
      const t = now();
      const H = HIT[r.kind];
      const pt = POINTS[turn % POINTS.length]!;
      act = still ? { ph: 'rest', t: FAR } : { ph: 'hit', t, kind: r.kind, pt };
      from = r.from;
      to = r.to;
      prep(from);
      prep(to);
      mixAt = r.from === r.to || still ? FAR : t + H.hold * 0.8;
      hitAt = pt;
      const rose = r.to > r.from;
      dents = dents
        .map((d) => ({
          ...d,
          deep: d.deep * 0.6 * (rose ? 0.75 : 1),
          soot: d.soot * (rose ? 0.2 : 0.8),
        }))
        .slice(-3);
      dents.push({
        x: pt[0],
        z: pt[1],
        an: 0.55 + (turn % 3) * 0.12,
        t,
        deep: H.deep,
        heat: H.heat,
        cool: H.cool,
        r: H.r,
        soot: r.kind === 'down' ? 0.85 : 0,
      });
      if (r.kind === 'down') {
        warp = { from: warp.a, a: 1.1, t: t + H.hold };
        tilt = { from: tilt.a, a: 0.09, t: t + H.hold };
        hop = still ? FAR : t + H.hold;
      } else if (warp.a) {
        warp = { from: warp.a, a: 0, t };
        tilt = { from: tilt.a, a: 0, t };
      }
      joltAt = t + H.hold * 0.6;
      joltA = H.jolt;
      burst(r.kind, pt, t);
      sound.play(r.kind);
      kick();
    },
    card(lv, next) {
      if (next && next !== look) {
        look = next;
        stillFace = null;
        gl?.clear();
      }
      from = to = lv;
      mixAt = FAR;
      if (ready) prep(lv);
      kick();
    },
    zone(on) {
      if (on === zone) return;
      zone = on;
      zoneT = still ? FAR : now();
      o.stage.toggleAttribute('data-hot', on);
      if (on) sound.play('zone');
      kick();
    },
    sound: sound.set,
    wake: sound.wake,
    reset() {
      act = { ph: 'rest', t: FAR };
      dents = [];
      sparks = [];
      sparksShown = true;
      warp = { a: 0, from: 0, t: FAR };
      tilt = { a: 0, from: 0, t: FAR };
      hop = joltAt = FAR;
      kick();
    },
    layout,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      clearTimeout(warmTimer);
      timers.forEach((id) => clearTimeout(id));
      watch.disconnect();
      document.removeEventListener('visibilitychange', onVisible);
      gl?.destroy();
      sound.destroy();
      o.stage.replaceChildren();
    },
  };
}
