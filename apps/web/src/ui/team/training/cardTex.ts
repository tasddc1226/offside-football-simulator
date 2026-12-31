// 집중 훈련 카드의 재질 지도. 단계마다 색 · 높이 · 거칠기 석 장을 2D 캔버스로 그리고, 결과 법선은 셰이더(cardGl.ts)가 만든다.
// 열한 단계는 재질 · 마감 · 두께 · 홈 · 각인으로만 다르다. 여기에 그 선수의 그림 · 최고 OVR · 포지션 · 국기 · 이름을 새긴다.

/** 카드 윤곽(0~1). 라커룸 선수 카드의 방패 모양과 같다. */
export const SHAPE: readonly (readonly [number, number])[] = [
  [0, 0.115],
  [0.156, 0.115],
  [0.24, 0.046],
  [0.5, 0],
  [0.76, 0.046],
  [0.844, 0.115],
  [1, 0.115],
  [0.99, 0.8],
  [0.896, 0.893],
  [0.5, 1],
  [0.104, 0.893],
  [0.01, 0.8],
];

/** 그림은 640×870 좌표로 그리고 0.8배로 굽는다. */
export const TEX_W = 640;
export const TEX_H = 870;
const K = 0.8;

/** 새길 내용. art는 합성한 선수 그림(없으면 그림 자리만 비운다). */
export type CardLook = {
  ovr: number;
  pos: string;
  name: string;
  flag: string;
  art: HTMLCanvasElement | null;
};

/** 단계 색(강화 효과 색과 같은 계열). */
const STAGE = [
  '',
  '#35d68a',
  '#58bdff',
  '#ff6a2b',
  '#9a6bff',
  '#ffd76a',
  '#f2c84b',
  '#ff3b4e',
  '#4d7bff',
  '#ffd21f',
  '#fff1a8',
];

export type StageSpec = {
  base: string;
  ink: string;
  rough: number;
  metal: number;
  /** 두께 · 모서리 깎임(카드 가로가 1). */
  th: number;
  bev: number;
  /** 결: 가로 배율, 세로 배율, 세기, 각도. */
  g: readonly [number, number, number, number];
  /** 글자: 칠 · 새김 · 돋움. */
  txt: 'paint' | 'cut' | 'raise';
};
/** 단계(0~10)별 재질. */
export const SPEC: readonly StageSpec[] = [
  // 해진 종이
  {
    base: '#b9ad92',
    ink: '#2c2a24',
    rough: 0.97,
    metal: 0,
    th: 0.012,
    bev: 0,
    g: [9, 12, 0.5, 0.2],
    txt: 'paint',
  },
  // 흑피가 남은 쇠판
  {
    base: '#4a4642',
    ink: '#d9cfb6',
    rough: 0.86,
    metal: 0.55,
    th: 0.03,
    bev: 0.003,
    g: [14, 18, 0.95, 0],
    txt: 'paint',
  },
  // 거칠게 간 쇠판
  {
    base: '#8b8f91',
    ink: '#1a1917',
    rough: 0.6,
    metal: 1,
    th: 0.036,
    bev: 0.004,
    g: [60, 1.6, 0.8, 0.72],
    txt: 'paint',
  },
  // 깎아 낸 쇠판
  {
    base: '#a2a5a5',
    ink: '#171614',
    rough: 0.47,
    metal: 1,
    th: 0.045,
    bev: 0.007,
    g: [26, 26, 0.12, 0],
    txt: 'cut',
  },
  // 두드린 테
  {
    base: '#b0b2b2',
    ink: '#151412',
    rough: 0.42,
    metal: 1,
    th: 0.052,
    bev: 0.009,
    g: [70, 1.2, 0.22, 0],
    txt: 'cut',
  },
  // 결을 세운 쇠
  {
    base: '#c0c2c1',
    ink: '#141210',
    rough: 0.34,
    metal: 1,
    th: 0.058,
    bev: 0.01,
    g: [80, 0.8, 0.26, 0],
    txt: 'cut',
  },
  // 열로 물들인 단
  {
    base: '#a9adae',
    ink: '#131210',
    rough: 0.3,
    metal: 1,
    th: 0.07,
    bev: 0.013,
    g: [0.8, 80, 0.26, 0],
    txt: 'cut',
  },
  // 빗줄 깎기
  {
    base: '#83878a',
    ink: '#f0eadb',
    rough: 0.36,
    metal: 1,
    th: 0.08,
    bev: 0.015,
    g: [0.8, 80, 0.2, 0],
    txt: 'cut',
  },
  // 마름모 깎기
  {
    base: '#565c62',
    ink: '#f0eadb',
    rough: 0.3,
    metal: 1,
    th: 0.09,
    bev: 0.017,
    g: [80, 0.8, 0.16, 0],
    txt: 'cut',
  },
  // 검은 쇠와 돋운 글자
  {
    base: '#211f1e',
    ink: '#ddd3ba',
    rough: 0.34,
    metal: 1,
    th: 0.104,
    bev: 0.019,
    g: [30, 30, 0.12, 0],
    txt: 'raise',
  },
  // 구슬 무늬 연마
  {
    base: '#f0cf82',
    ink: '#14110c',
    rough: 0.2,
    metal: 1,
    th: 0.135,
    bev: 0.024,
    g: [40, 40, 0.05, 0],
    txt: 'cut',
  },
];
export const specOf = (lv: number) => SPEC[lv] ?? SPEC[0]!;
/** 밝은 글자로 새기는 단계(+1 · +7 · +8 · +9). 달아올라도 흰 글자로 남긴다(앱과 같다). */
export const lightInk = (lv: number) => specOf(lv).ink > '#8';

/** 그림 전용 난수(같은 단계는 늘 같은 긁힘). 게임 난수와 상관없다. */
export const texRng = (seed: number) => {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

type Ctx = CanvasRenderingContext2D;
const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};
/** read: 픽셀을 다시 읽을 캔버스(CPU에 둔다). */
const ctxOf = (c: HTMLCanvasElement, read = false): Ctx =>
  c.getContext('2d', { willReadFrequently: read })!;
/** 높이(-1~1) · 거칠기와 금속을 지도 색으로. */
const heightInk = (v: number) => `rgb(${Math.round(128 + v * 127)},0,0)`;
const roughInk = (r: number, m: number, art = 0) =>
  `rgb(${Math.round(r * 255)},${Math.round(m * 255)},${art})`;

const shapePath = (g: Ctx, inset = 0) => {
  const kx = (TEX_W - inset * 2) / TEX_W;
  const ky = (TEX_H - inset * 2) / TEX_H;
  SHAPE.forEach(([x, y], i) =>
    g[i ? 'lineTo' : 'moveTo'](
      TEX_W / 2 + (x - 0.5) * TEX_W * kx,
      TEX_H / 2 + (y - 0.5) * TEX_H * ky,
    ),
  );
  g.closePath();
};

const DISPLAY = "'Barlow Condensed','Arial Narrow',sans-serif";
const BODY =
  "'Pretendard Variable',Pretendard,'Apple SD Gothic Neo','Noto Sans KR','Noto Sans JP','Noto Sans TC',system-ui,sans-serif";
/** 이름 줄: 카드 안쪽 폭과 가장 작은 글자. */
const NAME_W = 470;
const NAME_MIN = 30;
/** 선수 그림 자리: 시제품 기준 너비 392, 아래 끝 549. 오른쪽은 가장 넓은 테(60) 안쪽까지만 쓴다. */
const ART = { w: 392, x: 184, bottom: 549, right: 576, gap: 12, min: 0.66 };

export type FaceLayout = {
  left: number;
  nameFont: string;
  name: string;
  /** 선수 그림의 왼쪽 위 · 크기(그림이 없으면 null). */
  art: { x: number; y: number; w: number; h: number } | null;
};

/** 그림의 줄마다 가장 왼쪽 · 전체에서 가장 오른쪽 불투명 픽셀(0~1 비율). 카드마다 한 번만 센다. */
type ArtEdge = { rows: Float32Array; right: number };
const edges = new WeakMap<HTMLCanvasElement, ArtEdge>();
function artEdge(art: HTMLCanvasElement): ArtEdge {
  const hit = edges.get(art);
  if (hit) return hit;
  const w = 120;
  const h = Math.round((w * art.height) / art.width);
  const g = ctxOf(canvas(w, h), true);
  g.drawImage(art, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const rows = new Float32Array(h).fill(1);
  let right = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3]! < 24) continue;
      rows[y] = Math.min(rows[y]!, x / w);
      right = Math.max(right, (x + 1) / w);
    }
  const out = { rows, right: right || 1 };
  edges.set(art, out);
  return out;
}

let measure: Ctx | null = null;
/** 글자와 그림 자리. 머리 · 유니폼이 숫자 · 포지션 · 국기에 닿으면 그림을 오른쪽으로 옮기고, 그래도 닿으면 줄인다. */
export function faceLayout(lv: number, look: CardLook): FaceLayout {
  const g = (measure ??= ctxOf(canvas(8, 8)));
  const left = lv >= 8 ? 80 : 70;
  const wide = (font: string, s: string) => {
    g.font = font;
    return g.measureText(s).width;
  };
  let size = 56;
  while (size > NAME_MIN && wide(`700 ${size}px ${BODY}`, look.name) > NAME_W) size -= 2;
  const nameFont = `700 ${size}px ${BODY}`;
  let chars = [...look.name];
  let name = look.name;
  while (chars.length > 1 && wide(nameFont, name) > NAME_W) {
    chars = chars.slice(0, -1);
    name = `${chars.join('').trimEnd()}…`;
  }
  let art: FaceLayout['art'] = null;
  if (look.art) {
    const edge = artEdge(look.art);
    const boxes: [number, number, number][] = [
      [180, 304, left + wide(`800 162px ${DISPLAY}`, String(look.ovr))],
      [312, 366, left + 6 + wide(`700 58px ${DISPLAY}`, look.pos)],
      ...(look.flag ? ([[376, 432, left + 62]] as [number, number, number][]) : []),
    ];
    const ratio = look.art.height / look.art.width;
    for (let k = 1; ; k -= 0.02) {
      const w = ART.w * k;
      const h = w * ratio;
      const y = ART.bottom - h;
      const x = Math.max(ART.x, ART.right - edge.right * w);
      art = { x, y, w, h };
      const touch = boxes.some(([top, bottom, r]) => {
        for (let row = 0; row < edge.rows.length; row++) {
          const at = y + (row / edge.rows.length) * h;
          if (at < top || at > bottom || edge.rows[row]! >= 1) continue;
          if (x + edge.rows[row]! * w < r + ART.gap) return true;
        }
        return false;
      });
      if (!touch || k <= ART.min) break;
    }
  }
  return { left, nameFont, name, art };
}

/** 색 지도에 새기는 내용(그림 · 숫자 · 포지션 · 국기 · 이름)만 그린다. 정지 그림 모드는 이것만 카드 위에 얹는다. */
export function drawFace(
  lv: number,
  look: CardLook,
  a: Ctx,
  maps?: { h: Ctx; m: Ctx },
  ink = specOf(lv).ink,
): void {
  const S = specOf(lv);
  const at = faceLayout(lv, look);
  if (look.art && at.art) {
    const { x, y, w, h } = at.art;
    const sheet = canvas(w, h);
    const p = ctxOf(sheet, lv === 0);
    p.imageSmoothingQuality = 'high';
    p.drawImage(look.art, 0, 0, sheet.width, sheet.height);
    if (lv === 0) halftone(p, sheet.width, sheet.height, ink);
    a.drawImage(sheet, x, y);
    if (maps) {
      const sil = (c: string) => {
        const q = canvas(w, h);
        const k = ctxOf(q);
        k.drawImage(look.art!, 0, 0, q.width, q.height);
        k.globalCompositeOperation = 'source-in';
        k.fillStyle = c;
        k.fillRect(0, 0, q.width, q.height);
        return q;
      };
      const raise = [0, 0, 0.04, 0.1, 0.14, 0.18, 0.2, 0.22, 0.25, 0.3, 0.34][lv] ?? 0;
      if (lv) maps.h.drawImage(sil(heightInk(raise)), x, y);
      // 파란 채널에 그림 자리를 적어 두면 셰이더가 카드가 달아오를 때도 얼굴을 식은 채로 둔다.
      maps.m.drawImage(sil(roughInk(lv ? 0.46 : 0.95, 0, 255)), x, y);
    }
  }
  const deep = S.txt === 'cut' ? -0.45 - lv * 0.05 : S.txt === 'raise' ? 0.75 : null;
  const [tr, tm] = S.txt === 'raise' ? [0.15, 1] : [S.txt === 'cut' ? 0.62 : 0.9, 0];
  // 밝은 글자는 달아오른 쇠와 같은 색이 되어 안 읽힌다. 선수처럼 파란 채널에 적어 식은 채로 둔다.
  const cool = lightInk(lv) ? 225 : 0;
  const text = (s: string, x: number, y: number, font: string, al: CanvasTextAlign, k = 1) => {
    const put = (g: Ctx, c: string) => {
      g.fillStyle = c;
      g.font = font;
      g.textAlign = al;
      g.textBaseline = 'alphabetic';
      g.fillText(s, x, y);
    };
    put(a, ink);
    if (!maps) return;
    if (deep !== null) put(maps.h, heightInk(deep * k));
    put(maps.m, roughInk(tr!, tm!, cool));
  };
  text(String(look.ovr), at.left, 298, `800 162px ${DISPLAY}`, 'left');
  text(look.pos, at.left + 6, 360, `700 58px ${DISPLAY}`, 'left', 0.7);
  if (look.flag) {
    a.fillStyle = ink;
    a.font = `46px ${BODY}`;
    a.textAlign = 'left';
    a.textBaseline = 'alphabetic';
    a.fillText(look.flag, at.left + 4, 420);
    if (maps) {
      // 국기도 달아오를 때 색을 지킨다.
      maps.m.fillStyle = roughInk(0.5, 0, 235);
      maps.m.fillRect(at.left + 5, 382, 52, 42);
    }
  }
  text(at.name, TEX_W / 2, 668, at.nameFont, 'center', 0.8);
}

/** 종이 단계의 선수는 망점 인쇄로 옮긴다. */
function halftone(p: Ctx, w: number, h: number, ink: string) {
  const img = p.getImageData(0, 0, w, h);
  const d = img.data;
  const n = parseInt(ink.slice(1), 16);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (!d[i + 3]) continue;
      const l = (d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11) / 255;
      const u = (x * 0.88 + y * 0.48) / 5.4;
      const v = (y * 0.88 - x * 0.48) / 5.4;
      const dot = 0.5 + 0.25 * (Math.cos(u * 6.283) + Math.cos(v * 6.283));
      d[i] = n >> 16;
      d[i + 1] = (n >> 8) & 255;
      d[i + 2] = n & 255;
      d[i + 3] = d[i + 3]! * (l < 0.16 + 0.72 * (1 - dot) ? 0.92 : 0);
    }
  p.putImageData(img, 0, 0);
}

/** 단계 하나의 지도 석 장 [색, 높이, 거칠기 · 금속 · 그림 자리]. look이 null이면 아무것도 새기지 않은 카드(정지 그림을 구울 때). */
export function makeCardMaps(lv: number, look: CardLook | null): HTMLCanvasElement[] {
  const S = specOf(lv);
  const col = STAGE[lv] ?? '';
  const r = texRng(97 + lv * 13);
  const sheets = [0, 1, 2].map(() => canvas(TEX_W * K, TEX_H * K));
  const [a, h, m] = sheets.map((c) => {
    const g = ctxOf(c);
    g.scale(K, K);
    return g;
  }) as [Ctx, Ctx, Ctx];
  /** 세 지도에 같은 모양을 한 번에: 색, 높이(-1~1), 거칠기, 금속. null이면 그 지도는 건너뛴다. */
  const each = (
    color: string,
    height: number | null,
    rough: number | null,
    metal: number,
    draw: (g: Ctx) => void,
  ) => {
    const inks: [Ctx, string | null][] = [
      [a, color],
      [h, height === null ? null : heightInk(height)],
      [m, rough === null ? null : roughInk(rough, metal)],
    ];
    for (const [g, c] of inks) {
      if (!c) continue;
      g.fillStyle = g.strokeStyle = c;
      draw(g);
    }
  };
  const line = (
    inset: number,
    w: number,
    c: string,
    he: number | null,
    ro: number | null,
    me = 1,
  ) =>
    each(c, he, ro, me, (g) => {
      g.lineWidth = w;
      g.beginPath();
      shapePath(g, inset);
      g.stroke();
    });
  const rim = (w: number, c: string, he: number, ro: number) =>
    each(c, he, ro, 1, (g) => {
      g.save();
      g.beginPath();
      shapePath(g);
      g.clip();
      g.lineWidth = w * 2;
      g.beginPath();
      shapePath(g);
      g.stroke();
      g.restore();
    });
  /** 테 안쪽(w0~w1)에만 그린다. */
  const inRim = (g: Ctx, w0: number, w1: number, f: () => void) => {
    g.save();
    g.beginPath();
    shapePath(g, w0);
    shapePath(g, w1);
    g.clip('evenodd');
    f();
    g.restore();
  };
  const slant = (depth: number, w: number, gap: number, w1: number, dirs: readonly number[]) =>
    inRim(h, 5, w1, () => {
      h.strokeStyle = heightInk(depth);
      h.lineWidth = w;
      for (let i = -TEX_H; i < TEX_W + TEX_H; i += gap)
        for (const d of dirs) {
          h.beginPath();
          h.moveTo(i, 0);
          h.lineTo(i + TEX_H * d, TEX_H);
          h.stroke();
        }
    });

  each(S.base, 0, S.rough, S.metal, (g) => g.fillRect(0, 0, TEX_W, TEX_H));
  switch (lv) {
    case 0:
      line(26, 3, S.ink, null, null);
      break;
    case 1:
      for (let i = 0; i < 900; i++) {
        const pit = r() < 0.45;
        const x = r() * TEX_W;
        const y = r() * TEX_H;
        const q = pit ? 1 + r() * 2.5 : 6 + r() ** 3 * 46;
        const d = a.createRadialGradient(x, y, 0, x, y, q);
        const c = r() > 0.5 ? '24,21,20' : '128,76,44';
        d.addColorStop(0, `rgba(${c},${pit ? 0.5 : 0.1})`);
        d.addColorStop(1, `rgba(${c},0)`);
        a.fillStyle = d;
        a.fillRect(x - q, y - q, q * 2, q * 2);
        if (pit) {
          h.fillStyle = heightInk(-0.3 * r());
          h.beginPath();
          h.arc(x, y, q * 0.8, 0, 7);
          h.fill();
        }
      }
      line(24, 2.5, '#241f1c', -0.25, 0.9, 0.4);
      break;
    case 2:
      line(27, 4, '#3b3d3e', -0.35, 0.7);
      break;
    case 3:
      h.lineWidth = 3;
      for (let i = 0; i < 74; i++) {
        h.strokeStyle = heightInk(i % 2 ? 0.16 : -0.2);
        h.beginPath();
        h.arc(-240, 1010, 330 + i * 14, 0, 7);
        h.stroke();
      }
      line(33, 13, '#5c5f60', -0.75, 0.62);
      break;
    case 4:
      rim(46, '#a4a7a8', 0.05, 0.36);
      inRim(h, 0, 46, () => {
        for (let i = 0; i < 620; i++) {
          const x = r() * TEX_W;
          const y = r() * TEX_H;
          const q = 13 + r() * 13;
          const d = h.createRadialGradient(x, y, 1, x, y, q);
          d.addColorStop(0, heightInk(-0.55));
          d.addColorStop(0.8, heightInk(-0.05));
          d.addColorStop(1, 'rgba(150,0,0,0)');
          h.fillStyle = d;
          h.beginPath();
          h.arc(x, y, q, 0, 7);
          h.fill();
        }
      });
      line(48, 5, '#4d5051', -0.7, 0.6);
      break;
    case 5:
      line(30, 5, '#4b4c4b', -0.55, 0.6);
      line(40, 6, col, -0.3, 0.36, 0);
      break;
    case 6:
      rim(42, '#c99c46', 0.62, 0.17);
      line(43, 6, '#4a3d20', -0.5, 0.6);
      break;
    case 7:
      rim(50, '#93403a', 0.45, 0.3);
      slant(-0.25, 7, 19, 44, [0.62]);
      line(52, 7, '#2b2322', -0.65, 0.6);
      break;
    case 8:
      rim(58, '#4a62a6', 0.5, 0.26);
      slant(-0.35, 6, 22, 46, [0.62, -0.62]);
      line(52, 4, '#b9c4e2', 0.5, 0.14);
      line(61, 7, '#1c2027', -0.75, 0.6);
      break;
    case 9:
      rim(34, '#d9d1bf', 0.7, 0.15);
      line(35, 7, '#0f0e0d', -0.5, 0.7);
      rim(3.5, S.base, 0, 0.3);
      line(50, 8, col, -0.2, 0.34, 0);
      break;
    case 10:
      h.lineWidth = 2.4;
      for (let y = 0; y < 27; y++)
        for (let x = 0; x < 20; x++) {
          const X = x * 34 + (y % 2) * 17;
          const Y = y * 34;
          const d = h.createRadialGradient(X, Y, 1, X, Y, 24);
          d.addColorStop(0, heightInk(-0.14));
          d.addColorStop(1, heightInk(0.1));
          h.fillStyle = d;
          h.beginPath();
          h.arc(X, Y, 24, 0, 7);
          h.fill();
          for (const [q, v] of [
            [7, 0.05],
            [13, -0.09],
            [19, 0.03],
          ] as const) {
            h.strokeStyle = heightInk(v);
            h.beginPath();
            h.arc(X, Y, q, 0, 7);
            h.stroke();
          }
        }
      rim(60, '#17130d', 0.35, 0.24);
      rim(32, '#fff3c4', 0.95, 0.1);
      line(32, 5, '#0b0907', -0.1, 0.7);
      line(61, 6, '#fff3c4', 0.8, 0.1);
      break;
  }
  // 긁힘은 낮은 단계일수록 많다. 선수 아래에 깔아 얼굴을 지나지 않게 한다.
  for (let i = 0; i < ([5, 26, 30, 18, 14, 11, 8, 7, 6, 5, 2][lv] ?? 0); i++) {
    const x = r() * TEX_W;
    const y = r() * TEX_H;
    const an = -0.5 + r() * 1.1 + (r() > 0.8 ? 1.6 : 0);
    const n = 14 + r() ** 3 * 200;
    h.strokeStyle = heightInk(-0.08 - r() * 0.25);
    h.lineWidth = 0.6 + r() ** 2 * 1.6;
    h.beginPath();
    h.moveTo(x, y);
    h.quadraticCurveTo(
      x + Math.cos(an) * n * 0.5 + r() * 7,
      y + Math.sin(an) * n * 0.5,
      x + Math.cos(an) * n,
      y + Math.sin(an) * n,
    );
    h.stroke();
  }
  if (look) drawFace(lv, look, a, { h, m });
  // 단계 수만큼 찍은 자국. 단계 색은 여기와 테두리 한 곳에만 쓴다.
  for (let i = 0; i < 10; i++) {
    const x = TEX_W / 2 + (i - 4.5) * 31;
    const y = 722;
    if (i >= lv) {
      a.strokeStyle = `${S.ink}88`;
      a.lineWidth = 2;
      a.beginPath();
      a.arc(x, y, 7, 0, 7);
      a.stroke();
      continue;
    }
    const X = x + (r() - 0.5) * 2.4;
    const Y = y + (r() - 0.5) * 2.4;
    const g = h.createRadialGradient(X, Y, 1, X, Y, 12);
    g.addColorStop(0, heightInk(-1));
    g.addColorStop(0.72, heightInk(-0.8));
    g.addColorStop(0.9, heightInk(0.25));
    g.addColorStop(1, heightInk(0));
    h.fillStyle = g;
    h.beginPath();
    h.arc(X, Y, 12, 0, 7);
    h.fill();
    a.fillStyle = lv === 10 ? '#14110c' : col;
    a.beginPath();
    a.arc(X, Y, 9, 0, 7);
    a.fill();
    m.fillStyle = roughInk(0.4, 0, 215);
    m.beginPath();
    m.arc(X, Y, 9, 0, 7);
    m.fill();
  }
  // 종이는 가장자리가 해졌다.
  if (!lv)
    for (let i = 0; i < 150; i++) {
      const e = Math.floor(r() * 12);
      const p0 = SHAPE[e]!;
      const p1 = SHAPE[(e + 1) % 12]!;
      const u = r() < 0.55 ? r() ** 3 * 0.3 : r();
      const k = 1 - r() ** 3 * 0.035;
      a.fillStyle = `rgba(232,224,205,${0.25 + r() * 0.5})`;
      a.beginPath();
      a.ellipse(
        TEX_W / 2 + (p0[0] + (p1[0] - p0[0]) * u - 0.5) * TEX_W * k,
        TEX_H / 2 + (p0[1] + (p1[1] - p0[1]) * u - 0.5) * TEX_H * k,
        2 + r() * 7,
        1 + r() * 4,
        r() * 3,
        0,
        7,
      );
      a.fill();
    }
  return sheets;
}
