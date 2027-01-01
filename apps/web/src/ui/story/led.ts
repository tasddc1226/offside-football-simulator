// T-11-1005 전광판 글자 · 경기장 그리기(캔버스). 결산 이야기 화면과 공유 이미지가 같이 쓴다. 크기 단위는 CSS px다.
import src from './story-led.woff2?url';

/** Do Hyeon(OFL, story-led-OFL.txt)에서 결산 문구 글자만 남긴 글꼴. 없는 글자(이름 · 일본어 · 중국어)는 기본 글꼴로 그린다. */
export const LED_FONT = "'Story Led','Pretendard Variable','Apple SD Gothic Neo',sans-serif";
const face = (z: number) => `800 ${z}px ${LED_FONT}`;
let font: Promise<unknown> | undefined;
export function loadLed(): Promise<unknown> {
  // 글꼴을 못 받아도 기본 글꼴로 그린다. 다음에 열 때 다시 받는다.
  return (font ??= new FontFace('Story Led', `url(${src})`, { weight: '100 900' })
    .load()
    .then((f) => document.fonts.add(f))
    .catch(() => (font = undefined)));
}

const LIT = '#ffc958';
const K = 4;
let buf: CanvasRenderingContext2D | undefined;
const scratch = () =>
  (buf ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!);
const box = (m: TextMetrics) => ({
  w: m.actualBoundingBoxRight + m.actualBoundingBoxLeft,
  h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
});

/** 글자를 칸 격자로 바꾼다. 칸마다 채워진 정도(0~1). */
function cells(text: string, cols: number, rows: number, size: number, left = false) {
  const x = scratch();
  const c = x.canvas;
  c.width = cols * K;
  c.height = rows * K;
  x.fillStyle = '#fff';
  x.font = face(size * K);
  const m = x.measureText(text);
  x.fillText(
    text,
    (left ? 0 : (c.width - box(m).w) / 2) + m.actualBoundingBoxLeft,
    (c.height + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
  );
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const out = new Float32Array(cols * rows);
  for (let i = 0; i < out.length; i++) {
    const cx = (i % cols) * K;
    const cy = ((i / cols) | 0) * K;
    let sum = 0;
    for (let y = 0; y < K; y++)
      for (let k = 0; k < K; k++) sum += d[((cy + y) * c.width + cx + k) * 4 + 3]!;
    out[i] = sum / (K * K * 255);
  }
  return out;
}
/** 칸 안에 들어가는 가장 큰 글자 크기. */
function fit(text: string, cols: number, rows: number) {
  const x = scratch();
  x.font = face(100);
  const b = box(x.measureText(text));
  return Math.min((cols - 4) / b.w, (rows - 2) / b.h) * 100;
}

/** 전광판 한 줄을 (X, Y, W, H) 안에 그린다. */
export function drawLed(
  x: CanvasRenderingContext2D,
  text: string,
  [X, Y, W, H]: readonly [number, number, number, number],
  cell: number,
) {
  const cols = Math.floor(W / cell);
  const rows = Math.floor(H / cell);
  const on = cells(text, cols, rows, fit(text, cols - 4, rows - 6));
  const ox = X + (W - cols * cell) / 2;
  const oy = Y + (H - rows * cell) / 2;
  const r = cell * 0.41;
  x.save();
  x.fillStyle = '#050608';
  x.fillRect(X, Y, W, H);
  for (const lit of [false, true]) {
    x.beginPath();
    x.fillStyle = lit ? LIT : '#1a1d21';
    on.forEach((v, i) => {
      if (v > 0.42 !== lit) return;
      const cx = ox + ((i % cols) + 0.5) * cell;
      const cy = oy + (((i / cols) | 0) + 0.5) * cell;
      x.moveTo(cx + r, cy);
      x.arc(cx, cy, r, 0, 7);
    });
    if (lit) {
      x.shadowColor = '#ff9a1acc';
      x.shadowBlur = cell * 2.2 * x.getTransform().a;
    }
    x.fill();
  }
  x.restore();
}
/** 전광판 높이: 글자가 가로로 꽉 차도 위아래가 비지 않게 줄인다. */
export function ledHeight(text: string, W: number, max: number, cell: number) {
  const cols = Math.floor(W / cell) - 4;
  const x = scratch();
  const size = fit(text, cols, Math.floor(max / cell) - 6);
  x.font = face(size);
  return Math.min(max, (box(x.measureText(text)).h + 10) * cell);
}

export function setup(cv: HTMLCanvasElement, w: number, h: number) {
  const d = Math.min(devicePixelRatio || 1, 3);
  cv.width = Math.round(w * d);
  cv.height = Math.round(h * d);
  cv.style.width = `${w}px`;
  cv.style.height = `${h}px`;
  const x = cv.getContext('2d')!;
  x.scale(d, d);
  return x;
}

/** 같은 크기면 늘 같은 그림이 나오게 하는 난수(게임 RNG와 무관한 장식). */
function noise() {
  let seed = 7;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
/** 관중석: 위로 갈수록 작고 어둡다. */
export function drawStand(x: CanvasRenderingContext2D, W: number, H: number) {
  const rnd = noise();
  x.fillStyle = '#070a10';
  x.fillRect(0, 0, W, H);
  let y = H - 10;
  let row = 8.6;
  let tier = 0;
  while (y > 0) {
    const up = 1 - y / H;
    const light = Math.max(0.05, 0.62 - up * 0.72);
    if ((up > 0.3 && tier === 0) || (up > 0.66 && tier === 1)) {
      tier++;
      x.fillStyle = '#04060a';
      x.fillRect(0, y - 20, W, 24);
      x.fillStyle = `rgba(190,215,255,${light * 0.35})`;
      x.fillRect(0, y - 21, W, 1.5);
      y -= 30;
      continue;
    }
    x.fillStyle = `rgba(120,150,190,${light * 0.12})`;
    x.fillRect(0, y + row * 0.42, W, 1);
    for (let i = -1; i < W / row + 1; i++) {
      const X = i * row + (rnd() - 0.5) * row * 0.4 + (tier % 2 ? row / 2 : 0);
      const aisle = (X - W / 2) / (W * 0.24 + up * W * 0.1);
      if (Math.abs(aisle - Math.round(aisle)) < 0.045 || rnd() < 0.1) continue;
      const h = rnd();
      const rgb =
        h < 0.13
          ? [190, 50, 75]
          : h < 0.2
            ? [226, 232, 240]
            : h < 0.24
              ? [235, 185, 80]
              : [78 + rnd() * 40, 94 + rnd() * 40, 124 + rnd() * 44];
      x.fillStyle = `rgba(${rgb.map(Math.round).join()},${light * (0.5 + rnd() * 0.5)})`;
      x.beginPath();
      x.arc(X, y, row * 0.3, 0, 7);
      x.fill();
      x.fillRect(X - row * 0.36, y + row * 0.2, row * 0.72, row * 0.42);
    }
    y -= row;
    row = Math.max(3.4, row * 0.985);
  }
  // 휴대폰 불빛
  for (let i = 0; i < 26; i++) {
    x.beginPath();
    const X = rnd() * W;
    const Y = H * (0.35 + rnd() * 0.6);
    x.fillStyle = `rgba(235,244,255,${0.35 + rnd() * 0.5})`;
    x.arc(X, Y, 0.9 + rnd() * 0.7, 0, 7);
    x.fill();
  }
}
/** 잔디: 한 점으로 모이는 줄무늬와 터치라인. */
export function drawGrass(x: CanvasRenderingContext2D, W: number, H: number, circleY = H * 0.3) {
  const rnd = noise();
  const vx = W / 2;
  const vy = -H * 0.42;
  const n = 11;
  const span = W * 2.6;
  const top = (v: number) => vx + ((v - vx) * -vy) / (H - vy);
  for (let i = 0; i < n; i++) {
    const a = vx - span / 2 + (span * i) / n;
    const b = a + span / n;
    x.fillStyle = i % 2 ? '#1d6a3e' : '#175a34';
    x.beginPath();
    x.moveTo(top(a), 0);
    x.lineTo(top(b) + 0.5, 0);
    x.lineTo(b + 0.5, H);
    x.lineTo(a, H);
    x.fill();
  }
  for (let i = 0; i < 2600; i++) {
    const Y = rnd() ** 0.7 * H;
    x.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.07)';
    x.fillRect(rnd() * W, Y, 1, 1 + (Y / H) * 3);
  }
  x.strokeStyle = 'rgba(240,248,240,.72)';
  x.lineWidth = 2.4;
  x.beginPath();
  x.moveTo(0, 17);
  x.lineTo(W, 17);
  x.stroke();
  x.beginPath();
  x.ellipse(vx, circleY, W * 0.34, H * 0.11, 0, 0, 7);
  x.stroke();
  const light = x.createRadialGradient(vx, H * 0.3, 10, vx, H * 0.3, W * 0.85);
  light.addColorStop(0, 'rgba(225,240,255,.17)');
  light.addColorStop(0.45, 'rgba(0,0,0,.08)');
  light.addColorStop(1, 'rgba(2,6,10,.72)');
  const shade = x.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(0,0,0,.35)');
  shade.addColorStop(0.12, 'rgba(0,0,0,0)');
  shade.addColorStop(0.55, 'rgba(2,8,6,.3)');
  shade.addColorStop(1, 'rgba(2,8,6,.92)');
  for (const g of [light, shade]) {
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
  }
}

/** 광고판 글자 띠: 높이 15칸, 너비는 글자만큼. */
export function adStrip(text: string) {
  const x = scratch();
  x.font = face(12);
  const t = `   ${text}   ·`;
  const w = Math.ceil(x.measureText(t).width);
  return { on: cells(t, w, 15, 12, true), w };
}
export function drawAds(
  x: CanvasRenderingContext2D,
  { on, w }: ReturnType<typeof adStrip>,
  W: number,
  Y: number,
  cell: number,
  shift = 0,
) {
  x.fillStyle = '#07090c';
  x.fillRect(0, Y, W, 15 * cell);
  x.fillStyle = '#e9f1fb';
  for (let r = 0; r < 15; r++)
    for (let c = 0; c < W / cell; c++)
      if (on[r * w + ((c + shift) % w)]! > 0.45)
        x.fillRect(c * cell, Y + r * cell, cell - 0.4, cell - 0.4);
}
