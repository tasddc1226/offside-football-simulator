// T-11-878 결번 액자를 그림 한 장으로 굽는 계산. SVG로 그릴 때와 같은 색 · 같은 가장자리가 나와야 하고 캐시는 상한을 지킨다.
import { beforeEach, describe, expect, it } from 'vitest';
import { unzlibSync } from '../vendor/fflate';
import { RN_FRAME_H, RN_FRAME_W, rnFrameGrid, rnFramePaths } from '@offside/game/rnFrame';
import {
  RN_FRAME_CACHE_CHARS,
  RN_FRAME_CACHE_MAX,
  gridFit,
  rasterGrid,
  rnFrameBox,
  rnFrameCacheClear,
  rnFrameCacheStats,
  rnFrameImage,
  rnFramePixels,
} from './rnFrameImage';

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const at = (px, w, x, y) => [...px.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];

/** SVG path(색마다 하나, M x y h w v1 h-w z 조각)를 칸 격자로 되돌린다. 뒤에 나온 색이 위. */
function gridFromPaths(paths) {
  const g = Array.from({ length: RN_FRAME_H }, () => Array(RN_FRAME_W).fill(null));
  for (const p of paths)
    for (const m of p.d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g))
      for (let x = +m[1]; x < +m[1] + +m[3]; x++) g[+m[2]][x] = p.fill;
  return g;
}

/** PNG data URI → { w, h, rgba }(필터 0만). */
function decode(uri) {
  const b = Buffer.from(uri.split(',')[1], 'base64');
  const w = b.readUInt32BE(16);
  const h = b.readUInt32BE(20);
  let i = 33;
  const idat = [];
  while (i < b.length) {
    const len = b.readUInt32BE(i);
    if (b.toString('latin1', i + 4, i + 8) === 'IDAT') idat.push(b.subarray(i + 8, i + 8 + len));
    i += 12 + len;
  }
  const raw = unzlibSync(Buffer.concat(idat));
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    expect(raw[y * (w * 4 + 1)]).toBe(0);
    rgba.set(raw.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1)), y * w * 4);
  }
  return { w, h, rgba };
}

beforeEach(() => rnFrameCacheClear());

describe('rasterGrid', () => {
  it('SVG path와 같은 그림이다: 격자가 path가 칠하던 칸 · 색과 같다', () => {
    for (const [club, n] of [
      [null, 10],
      ['nope', 7],
      [null, 99],
      [null, 0],
    ])
      expect(rnFrameGrid(club, n)).toEqual(gridFromPaths(rnFramePaths(club, n)));
  });

  it('정수배(1칸 = 3픽셀)면 칸마다 한 색으로 딱 떨어지고 반투명 픽셀이 없다', () => {
    const grid = rnFrameGrid(null, 10);
    const k = 3;
    const W = RN_FRAME_W * k;
    const px = rasterGrid(grid, W, RN_FRAME_H * k);
    for (let y = 0; y < RN_FRAME_H; y++)
      for (let x = 0; x < RN_FRAME_W; x++) {
        const want = grid[y][x] ? [...hex(grid[y][x]), 255] : [0, 0, 0, 0];
        for (const [dx, dy] of [
          [0, 0],
          [k - 1, 0],
          [0, k - 1],
          [k - 1, k - 1],
        ])
          expect(at(px, W, x * k + dx, y * k + dy)).toEqual(want);
      }
  });

  it('소수배면 칸 안쪽은 제 색, 두 색 경계는 먼저 나온 색 위에 나중 색을 넓이만큼 겹친 값이다', () => {
    // 2×2칸: 왼쪽 빨강(먼저), 오른쪽 파랑. 1칸 = 1.5픽셀 → 3×3픽셀. 가운데 열은 빨강 0.5, 파랑 0.5.
    const row = ['#ff0000', '#0000ff'];
    const px = rasterGrid([row, row], 3, 3);
    for (const y of [0, 1, 2]) {
      expect(at(px, 3, 0, y)).toEqual([255, 0, 0, 255]);
      expect(at(px, 3, 2, y)).toEqual([0, 0, 255, 255]);
      // SVG처럼 차례로 칠하면: 빨강 50% → 그 위에 파랑 50% = 색 (63.75, 0, 127.5) · 덮임 0.75(미리 곱한 값).
      expect(at(px, 3, 1, y)).toEqual([85, 0, 170, 191]);
    }
  });

  it('뷰와 비율이 다르면 SVG처럼 비율을 지켜 가운데에 놓는다(남는 쪽 가장자리는 덮인 만큼만)', () => {
    expect(gridFit(66, 88, 174, 231)).toEqual({ scale: 2.625, ox: 0.375, oy: 0 });
    const fit = gridFit(66, 88, 173, 231);
    expect(fit.scale).toBeCloseTo(173 / 66, 9);
    expect(fit.ox).toBe(0);
    expect(fit.oy).toBeCloseTo((231 - (88 * 173) / 66) / 2, 9);
    // 1칸을 3×2 상자에: 1칸 = 2픽셀, 왼쪽으로 0.5픽셀 들어온다.
    const px = rasterGrid([['#ff0000']], 3, 2);
    expect(at(px, 3, 0, 0)).toEqual([255, 0, 0, 128]);
    expect(at(px, 3, 1, 1)).toEqual([255, 0, 0, 255]);
    expect(at(px, 3, 2, 0)).toEqual([255, 0, 0, 128]);
  });

  it('같은 색이 맞닿은 곳은 이음매가 없다(한 path 안에서는 넓이를 더한다)', () => {
    const row = ['#336699', '#336699'];
    const px = rasterGrid([row, row], 5, 5);
    for (let y = 0; y < 5; y++)
      for (let x = 0; x < 5; x++) expect(at(px, 5, x, y)).toEqual([0x33, 0x66, 0x99, 255]);
  });

  it("안드로이드 방식('snapY')은 세로 경계만 1/4픽셀에 맞추고 가로는 넓이 그대로 섞는다", () => {
    // 3×3칸을 4×4픽셀에: 1칸 = 1.33픽셀. 첫 칸 경계 1.33은 세로로만 1.25가 된다.
    const grid = [
      ['#ff0000', null, null],
      [null, null, null],
      [null, null, null],
    ];
    const area = rasterGrid(grid, 4, 4, 'area');
    const snap = rasterGrid(grid, 4, 4, 'snapY');
    // 가로로 걸친 픽셀(1, 0): 두 방식 모두 넓이 0.33 → 알파 85.
    expect(at(area, 4, 1, 0)).toEqual([255, 0, 0, 85]);
    expect(at(snap, 4, 1, 0)).toEqual([255, 0, 0, 85]);
    // 세로로 걸친 픽셀(0, 1): 넓이 그대로면 0.33(85), 경계를 1.25로 맞추면 0.25(64).
    expect(at(area, 4, 0, 1)).toEqual([255, 0, 0, 85]);
    expect(at(snap, 4, 0, 1)).toEqual([255, 0, 0, 64]);
    expect(at(snap, 4, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(at(snap, 4, 0, 2)).toEqual([0, 0, 0, 0]);
    // 2.625배(안드로이드 420dpi): 경계 23.625는 23.75가 된다 → 위 칸 0.75, 아래 칸 0.25.
    const col = Array.from({ length: 88 }, (_, y) => [y < 9 ? '#ff0000' : '#0000ff']);
    const px = rasterGrid(col, 3, 231, 'snapY');
    // 가운데 픽셀 열(가로는 2.625 중 한가운데라 온전히 덮인다). 빨강 0.75 위에 파랑 0.25.
    const [r, g, b, a] = at(px, 3, 1, 23);
    expect([g, a]).toEqual([0, Math.round((1 - 0.25 * 0.75) * 255)]);
    expect(r / b).toBeCloseTo((0.75 * 0.75) / 0.25, 1);
    // 정수배는 두 방식이 같다.
    const g10 = rnFrameGrid(null, 10);
    expect([...rasterGrid(g10, 198, 264, 'snapY')]).toEqual([...rasterGrid(g10, 198, 264, 'area')]);
  });

  it('칸이 픽셀보다 작아도(작은 화면 배율) 넓이대로 섞는다', () => {
    const row = ['#ffffff', '#000000', '#ffffff', '#000000'];
    // 4×2칸을 2×1픽셀에: 픽셀마다 흰 칸 2개(0.5) 위에 검은 칸 2개(0.5).
    const px = rasterGrid([row, row], 2, 1);
    expect(at(px, 2, 0, 0)).toEqual([85, 85, 85, 191]);
  });
});

describe('rnFrameImage', () => {
  it('뷰의 화면 픽셀 크기로 PNG를 만든다(폭 66 · 배율 3 → 198×264)', () => {
    // 뷰 크기는 Svg처럼 소수점 아래를 버린다: 폭 40이면 40 × 53(53.33이 아니다).
    expect(rnFrameBox(66)).toEqual({ width: 66, height: 88 });
    expect(rnFrameBox(198)).toEqual({ width: 198, height: 264 });
    expect(rnFrameBox(40)).toEqual({ width: 40, height: 53 });
    expect(rnFramePixels(rnFrameBox(66), 3)).toEqual({ w: 198, h: 264 });
    expect(rnFramePixels(rnFrameBox(66), 2.625)).toEqual({ w: 173, h: 231 });
    expect(rnFramePixels(rnFrameBox(40), 3)).toEqual({ w: 120, h: 159 });
    expect(rnFramePixels(rnFrameBox(198), 2)).toEqual({ w: 396, h: 528 });
    // 40 × 53 상자(120 × 159픽셀)에서는 높이에 맞춰 줄고 가로 가운데에 놓인다.
    const fit = gridFit(66, 88, 120, 159);
    expect(fit.scale).toBeCloseTo(159 / 88, 9);
    expect(fit.ox).toBeCloseTo(0.375, 9);
    const uri = rnFrameImage(null, 10, 198, 264);
    expect(uri.startsWith('data:image/png;base64,')).toBe(true);
    const png = decode(uri);
    expect([png.w, png.h]).toEqual([198, 264]);
    expect([...png.rgba]).toEqual([...rasterGrid(rnFrameGrid(null, 10), 198, 264)]);
  });

  it('같은 액자 · 같은 크기는 다시 만들지 않고, 크기가 다르면 따로 만든다', () => {
    const a = rnFrameImage(null, 10, 198, 264);
    expect(rnFrameImage(null, 10, 198, 264)).toBe(a);
    expect(rnFrameCacheStats().size).toBe(1);
    expect(rnFrameImage(null, 10, 174, 231)).not.toBe(a);
    expect(rnFrameImage(null, 11, 198, 264)).not.toBe(a);
    expect(rnFrameCacheStats().size).toBe(3);
  });

  it('캐시는 상한을 넘지 않고 오래 안 쓴 그림부터 버린다', () => {
    const first = rnFrameImage(null, 0, 66, 88);
    for (let n = 1; n < 100; n++) {
      rnFrameImage(null, n, 66, 88);
      // 0번은 계속 써서 남긴다.
      if (n % 10 === 0) rnFrameImage(null, 0, 66, 88);
    }
    for (let w = 67; w < 67 + RN_FRAME_CACHE_MAX; w++) {
      rnFrameImage(null, 1, w, 88);
      if (w % 10 === 0) rnFrameImage(null, 0, 66, 88);
    }
    const s = rnFrameCacheStats();
    expect(s.size).toBe(RN_FRAME_CACHE_MAX);
    expect(s.chars).toBeLessThanOrEqual(RN_FRAME_CACHE_CHARS);
    expect(rnFrameImage(null, 0, 66, 88)).toBe(first);
    expect(rnFrameCacheStats().size).toBe(RN_FRAME_CACHE_MAX);
  });

  it('큰 그림이 쌓여도 글자 수 상한 안에 머문다', () => {
    for (let n = 0; n < 60; n++) rnFrameImage(null, n, 693, 924);
    const s = rnFrameCacheStats();
    expect(s.chars).toBeLessThanOrEqual(RN_FRAME_CACHE_CHARS);
    expect(s.size).toBeGreaterThan(0);
    expect(s.size).toBeLessThan(60);
  });
});
