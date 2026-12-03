// T-11-878 영구결번 도트 액자를 그림 한 장(PNG)으로 굽는다.
// 예전에는 색마다 SVG path 하나(액자 한 장에 path 명령 약 16,000개)를 react-native-svg로 그렸다. 안드로이드는 명령마다
// 객체를 만들어 뷰가 살아 있는 동안 들고 있어서 액자 한 장이 Java 힙 약 1.4MB였고, 결번 벽에서 120장쯤 쌓이면 앱이 꺼졌다.
// 화면 픽셀 크기에 맞춰 JS에서 한 번 칠해 PNG로 만들고, 화면은 그 그림 한 장만 보여 준다.
// 겉모습은 SVG로 그릴 때와 같아야 한다. 그래서 SVG가 칠하던 순서(색마다 한 번씩, 먼저 나온 색부터 겹쳐 칠하기)와
// 가장자리 계산(픽셀을 덮는 넓이만큼 섞기), 뷰에 맞추는 배율 · 자리(뷰의 실제 픽셀 크기 기준)를 그대로 따른다.
// 칸이 화면 픽셀의 정수배면 한 칸이 한 색으로 딱 떨어진다.
import { RN_FRAME_H, RN_FRAME_W, rnFrameGrid, rnFrameKey } from '@offside/game/rnFrame';
import { encodePng, toBase64 } from '../ui/png';

/** 만든 그림(PNG data URI, 한 장 1만~2만 글자) 캐시 상한. 결번 벽에서 그려 두는 줄(화면 7개 분량)보다 넉넉해서,
 * 위아래로 오가는 동안 같은 액자를 다시 만들지 않는다(격자 만들기가 그림 한 장에서 가장 오래 걸린다). */
export const RN_FRAME_CACHE_MAX = 256;
/** 캐시가 드는 글자 수 상한(약 3MB). 세리머니처럼 큰 그림이 여러 장 쌓여도 넘지 않게 한다. */
export const RN_FRAME_CACHE_CHARS = 3_000_000;

type Grid = readonly (readonly (string | null | undefined)[])[];

const EPS = 1e-6;

/**
 * 가장자리(칸이 픽셀에 걸친 곳)를 섞는 방식. 그리던 쪽과 같은 값이 나오게 플랫폼마다 고른다.
 * - 'area': 픽셀을 덮는 넓이 그대로(iOS CoreGraphics).
 * - 'snapY': 가로는 넓이 그대로, 세로 경계는 1/4픽셀에 맞춘 뒤(반올림) 넓이를 잰다. 안드로이드 Skia가 path를 칠할 때
 *   쓰는 방식(세로 경계를 1/4픽셀로 맞추는 분석식 안티에일리어싱)이라, react-native-svg로 그리던 화면과 같은 값이 나온다.
 */
export type EdgeMode = 'area' | 'snapY';
const SNAP = 4;

/**
 * 한 축에서 화면 픽셀마다 겹치는 도트 칸 범위와 덮는 비율. 칸 c는 off + c × scale 에서 시작한다(snap이면 그 경계를
 * 1/4픽셀에 맞춘다). 픽셀 p는 칸 from[p]..to[p]와 겹치고(그림 밖이면 to < from), 칸 from[p] + k를 덮는 비율은
 * share[p × span + k]다. 칸 하나에 온전히 들어가면 whole[p]가 1이다.
 */
function spans(pixels: number, cells: number, scale: number, off: number, snap: boolean) {
  const from = new Int16Array(pixels);
  const to = new Int16Array(pixels);
  const whole = new Uint8Array(pixels);
  const span = Math.ceil(1 / scale) + 2;
  const share = new Float64Array(pixels * span);
  const edge = (c: number) =>
    snap ? Math.floor(SNAP * (off + c * scale) + 0.5) / SNAP : off + c * scale;
  for (let p = 0; p < pixels; p++) {
    // 경계를 맞추면 칸이 1/8픽셀까지 옮겨질 수 있어 앞뒤 한 칸씩 더 본다.
    const a = Math.max(0, Math.floor((p - off) / scale + EPS) - (snap ? 1 : 0));
    const b = Math.min(cells - 1, Math.ceil((p + 1 - off) / scale - EPS) - 1 + (snap ? 1 : 0));
    let first = -1;
    let last = -1;
    for (let c = a; c <= b; c++) {
      const w = Math.min(p + 1, edge(c + 1)) - Math.max(p, edge(c));
      if (w <= EPS) continue;
      if (first < 0) first = c;
      last = c;
      if (c - first < span) share[p * span + c - first] = w;
    }
    from[p] = first < 0 ? 0 : first;
    to[p] = first < 0 ? -1 : Math.min(last, first + span - 1);
    whole[p] = first >= 0 && first === last && share[p * span]! >= 1 - EPS ? 1 : 0;
  }
  return { from, to, whole, share, span };
}

/**
 * 도트 격자(cols × rows)를 W × H 픽셀 상자에 맞추는 배율과 자리. react-native-svg가 viewBox를 뷰에 맞추던 것과 같다
 * (비율을 지킨 채 상자 안에 들어가는 가장 큰 크기, 남는 쪽은 가운데 맞춤 = preserveAspectRatio xMidYMid meet).
 */
export function gridFit(cols: number, rows: number, W: number, H: number) {
  const scale = Math.min(W / cols, H / rows);
  return { scale, ox: (W - cols * scale) / 2, oy: (H - rows * scale) / 2 };
}

/**
 * 도트 격자를 가로 W × 세로 H 화면 픽셀 상자에 칠한다(RGBA, 미리 곱하지 않은 알파). 격자는 gridFit대로 놓는다.
 * 색은 격자에 처음 나온 순서대로 하나씩 겹쳐 칠한 것으로 계산한다(SVG에서 색마다 path 하나를 차례로 칠하던 것과 같다).
 * mode는 가장자리를 섞는 방식(EdgeMode).
 */
export function rasterGrid(
  grid: Grid,
  W: number,
  H: number,
  mode: EdgeMode = 'area',
): Uint8ClampedArray {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  // 색 번호(처음 나온 순서) 격자와 팔레트.
  const index = new Int16Array(rows * cols).fill(-1);
  const order = new Map<string, number>();
  const pal: number[] = [];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const c = grid[y]![x];
      if (!c) continue;
      let i = order.get(c);
      if (i === undefined) {
        i = order.size;
        order.set(c, i);
        const h = c.replace('#', '');
        pal.push(
          parseInt(h.slice(0, 2), 16),
          parseInt(h.slice(2, 4), 16),
          parseInt(h.slice(4, 6), 16),
        );
      }
      index[y * cols + x] = i;
    }

  const { scale, ox, oy } = gridFit(cols, rows, W, H);
  const X = spans(W, cols, scale, ox, false);
  const Y = spans(H, rows, scale, oy, mode === 'snapY');
  const out = new Uint8ClampedArray(W * H * 4);
  const stride = W * 4;
  /** 칸 한 줄에 온전히 들어간 픽셀 줄은 같은 칸 줄의 앞선 픽셀 줄과 같다. 그 줄을 복사한다. */
  const rowOf = new Int32Array(rows).fill(-1);
  // 한 픽셀에 걸친 색별 넓이(색 번호 오름차순으로 모은다). 칸이 픽셀보다 작을 때도 넉넉하게.
  const ci = new Int16Array(64);
  const cw = new Float64Array(64);

  for (let py = 0; py < H; py++) {
    const y0 = Y.from[py]!;
    const y1 = Y.to[py]!;
    const o = py * stride;
    if (Y.whole[py]) {
      const done = rowOf[y0]!;
      if (done >= 0) {
        out.copyWithin(o, done * stride, done * stride + stride);
        continue;
      }
      rowOf[y0] = py;
    }
    for (let px = 0; px < W; px++) {
      const x0 = X.from[px]!;
      const x1 = X.to[px]!;
      const at = o + px * 4;
      if (Y.whole[py] && X.whole[px]) {
        const i = index[y0 * cols + x0]!;
        if (i < 0) continue;
        out[at] = pal[i * 3]!;
        out[at + 1] = pal[i * 3 + 1]!;
        out[at + 2] = pal[i * 3 + 2]!;
        out[at + 3] = 255;
        continue;
      }
      // 걸친 칸마다 덮는 넓이를 색별로 모은다.
      let n = 0;
      for (let cy = y0; cy <= y1; cy++) {
        const wy = Y.share[py * Y.span + cy - y0]!;
        if (wy <= 0) continue;
        for (let cx = x0; cx <= x1; cx++) {
          const i = index[cy * cols + cx]!;
          if (i < 0) continue;
          const wx = X.share[px * X.span + cx - x0]!;
          if (wx <= 0) continue;
          const w = wx * wy;
          let k = 0;
          while (k < n && ci[k]! < i) k++;
          if (k < n && ci[k] === i) cw[k] = cw[k]! + w;
          else if (n < 64) {
            for (let m = n; m > k; m--) {
              ci[m] = ci[m - 1]!;
              cw[m] = cw[m - 1]!;
            }
            ci[k] = i;
            cw[k] = w;
            n++;
          }
        }
      }
      if (!n) continue;
      // 먼저 나온 색부터 겹쳐 칠한다(source-over, 미리 곱한 알파).
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let k = 0; k < n; k++) {
        const w = cw[k]! > 1 ? 1 : cw[k]!;
        const i = ci[k]! * 3;
        const inv = 1 - w;
        r = pal[i]! * w + r * inv;
        g = pal[i + 1]! * w + g * inv;
        b = pal[i + 2]! * w + b * inv;
        a = w + a * inv;
      }
      if (a >= 1 - EPS) {
        out[at] = r;
        out[at + 1] = g;
        out[at + 2] = b;
        out[at + 3] = 255;
      } else {
        out[at] = r / a;
        out[at + 1] = g / a;
        out[at + 2] = b / a;
        out[at + 3] = a * 255;
      }
    }
  }
  return out;
}

/**
 * 액자를 폭 width로 놓을 때의 뷰 크기(dp). react-native-svg의 Svg가 width · height를 정수로 잘라(parseInt) 뷰 크기를
 * 잡던 것과 같게 한다. 폭 40이면 높이 53.33이 아니라 53이고, 그림은 그 상자 안에 비율을 지켜 가운데에 놓인다.
 */
export function rnFrameBox(width: number) {
  return { width: Math.trunc(width), height: Math.trunc((width * RN_FRAME_H) / RN_FRAME_W) };
}

/**
 * 뷰(dp)가 차지할 화면 픽셀 수(어림). 실제 크기는 레이아웃이 픽셀 격자에 맞추면서 1픽셀 달라질 수 있어, 화면은
 * 레이아웃이 끝난 뒤의 실제 크기로 다시 맞춘다(RnFrame).
 */
export function rnFramePixels(box: { width: number; height: number }, pixelRatio: number) {
  return {
    w: Math.max(1, Math.round(box.width * pixelRatio)),
    h: Math.max(1, Math.round(box.height * pixelRatio)),
  };
}

const cache = new Map<string, string>();
let chars = 0;

/**
 * 결번 액자 그림(PNG data URI). w × h는 액자 뷰의 화면 픽셀 크기다. 같은 구단 · 번호 · 크기는 한 번만 만든다.
 * 캐시는 최근에 쓴 순서로 RN_FRAME_CACHE_MAX장 · RN_FRAME_CACHE_CHARS 글자까지만 둔다.
 */
export function rnFrameImage(
  clubId: string | null | undefined,
  number: number,
  w: number,
  h: number,
  mode: EdgeMode = 'area',
): string {
  const id = `${rnFrameKey(clubId, number)}|${w}x${h}|${mode}`;
  let uri = cache.get(id);
  if (uri !== undefined) {
    cache.delete(id);
    cache.set(id, uri);
    return uri;
  }
  uri = `data:image/png;base64,${toBase64(encodePng(rasterGrid(rnFrameGrid(clubId, number), w, h, mode), w, h))}`;
  cache.set(id, uri);
  chars += uri.length;
  while (cache.size > 1 && (cache.size > RN_FRAME_CACHE_MAX || chars > RN_FRAME_CACHE_CHARS)) {
    const oldest = cache.keys().next().value!;
    chars -= cache.get(oldest)!.length;
    cache.delete(oldest);
  }
  return uri;
}

/** 테스트용: 캐시에 든 그림 수와 글자 수. */
export const rnFrameCacheStats = () => ({ size: cache.size, chars });
/** 테스트용: 캐시 비우기. */
export function rnFrameCacheClear() {
  cache.clear();
  chars = 0;
}
