// T-11-1001 카드 재질 지도. 단계마다 색 · 높이 · 거칠기 지도 석 장을 Skia CPU 표면에 그린다(GPU 표면은 스레드를 넘기기 까다롭다).
// 장식은 붙이지 않는다. 열한 단계는 재질 · 마감 · 두께 · 홈 · 각인으로만 다르고, 법선과 결은 셰이더(shader.ts)가 만든다.
import {
  AlphaType,
  BlendMode,
  ClipOp,
  ColorType,
  FillType,
  FilterMode,
  MipmapMode,
  PaintStyle,
  TextAlign,
  TileMode,
  type SkCanvas,
  type SkFont,
  type SkImage,
  type Skia,
} from '@shopify/react-native-skia';
import { MAP, SHAPE, SPEC, STAGE, rng } from './spec';

type SkiaApi = typeof Skia;
export type ForgeWho = {
  ovr: number;
  pos: string;
  name: string;
  /** 국기 이모지. */
  flag: string;
  avatar: SkImage | null;
};
export type CardMaps = readonly [albedo: SkImage, height: SkImage, surface: SkImage];
/** 숫자 서체(Barlow Condensed)로 만든 글꼴. 못 받았으면 null이고 시스템 서체로 그린다. */
export type ForgeFonts = { ovr: SkFont | null; pos: SkFont | null };

const { W, H, k: K } = MAP;
/** 0일 때 글자 · 선수가 놓이는 자리(640 x 870 좌표). */
const ART = { x: 184, y: 206, w: 392 };
const HALFTONE = `uniform shader img;uniform float3 ink;
half4 main(float2 p){half4 c=img.eval(p);float a=max(c.a,.001);float l=dot(float3(c.rgb)/a,float3(.3,.59,.11));
float2 q=float2(p.x*.88+p.y*.48,p.y*.88-p.x*.48)/5.4*6.2832;float d=.5+.25*(cos(q.x)+cos(q.y));
float o=l<.16+.72*(1.-d)?c.a*.92:0.;return half4(half3(ink)*half(o),half(o));}`;

export function makeCardMaps(
  Skia: SkiaApi,
  lv: number,
  who: ForgeWho,
  fonts: ForgeFonts,
): CardMaps | null {
  const S = SPEC[lv]!;
  const col = STAGE[lv]!;
  const r = rng(97 + lv * 13);
  const surfaces = [0, 1, 2].map(() => Skia.Surface.Make(MAP.w, MAP.h));
  if (surfaces.some((s) => !s)) return null;
  const [a, h, m] = surfaces.map((s) => {
    const c = s!.getCanvas();
    c.scale(K, K);
    return c;
  }) as [SkCanvas, SkCanvas, SkCanvas];

  const color = (c: string) => Skia.Color(c);
  const hv = (v: number) => `rgb(${Math.round(128 + v * 127)},0,0)`;
  const rm = (rough: number, metal: number, p = 0) =>
    `rgb(${Math.round(rough * 255)},${Math.round(metal * 255)},${p})`;
  const fill = (c: string) => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setColor(color(c));
    return p;
  };
  const stroke = (c: string, w: number) => {
    const p = fill(c);
    p.setStyle(PaintStyle.Stroke);
    p.setStrokeWidth(w);
    return p;
  };
  const radial = (x: number, y: number, q: number, stops: [number, string][]) => {
    const p = fill('#fff');
    p.setShader(
      Skia.Shader.MakeRadialGradient(
        { x, y },
        q,
        stops.map((s) => color(s[1])),
        stops.map((s) => s[0]),
        TileMode.Clamp,
      ),
    );
    return p;
  };
  const shield = (...insets: number[]) => {
    const b = Skia.PathBuilder.Make();
    for (const ins of insets) {
      const kx = (W - ins * 2) / W;
      const ky = (H - ins * 2) / H;
      SHAPE.forEach(([x, y], i) => {
        const X = W / 2 + (x - 0.5) * W * kx;
        const Y = H / 2 + (y - 0.5) * H * ky;
        if (i) b.lineTo(X, Y);
        else b.moveTo(X, Y);
      });
      b.close();
    }
    if (insets.length > 1) b.setFillType(FillType.EvenOdd);
    return b.build();
  };
  const seg = (
    c: SkCanvas,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    col: string,
    w: number,
  ) => c.drawLine(x0, y0, x1, y1, stroke(col, w));
  /** 세 지도에 같은 모양을 한 번에: 색, 높이(-1~1), 거칠기, 금속. */
  const each = (
    c: string,
    height: number | null,
    rough: number | null,
    metal: number,
    draw: (g: SkCanvas, c: string) => void,
    cool = 0,
  ) => {
    draw(a, c);
    if (height !== null) draw(h, hv(height));
    if (rough !== null) draw(m, rm(rough, metal, cool));
  };
  const full = Skia.XYWHRect(0, 0, W, H);
  const line = (
    ins: number,
    w: number,
    c: string,
    he: number | null,
    ro: number | null,
    me = 0,
  ) => {
    const p = shield(ins);
    each(c, he, ro, me, (g, q) => g.drawPath(p, stroke(q, w)));
  };
  const outer = shield(0);
  const rim = (w: number, c: string, he: number, ro: number) =>
    each(c, he, ro, 1, (g, q) => {
      g.save();
      g.clipPath(outer, ClipOp.Intersect, true);
      g.drawPath(outer, stroke(q, w * 2));
      g.restore();
    });
  const inRim = (w0: number, w1: number, f: () => void) => {
    h.save();
    h.clipPath(shield(w0, w1), ClipOp.Intersect, true);
    f();
    h.restore();
  };

  each(S.base, 0, S.rough, S.metal, (g, q) => g.drawRect(full, fill(q)));
  if (lv === 0) line(26, 3, S.ink, null, null);
  if (lv === 1) {
    for (let i = 0; i < 900; i++) {
      const e = r() < 0.45;
      const x = r() * W;
      const y = r() * H;
      const q = e ? 1 + r() * 2.5 : 6 + r() ** 3 * 46;
      const c = r() > 0.5 ? '24,21,20' : '128,76,44';
      const al = e ? 0.5 : 0.1;
      a.drawCircle(
        x,
        y,
        q,
        radial(x, y, q, [
          [0, `rgba(${c},${al})`],
          [1, `rgba(${c},0)`],
        ]),
      );
      if (e) h.drawCircle(x, y, q * 0.8, fill(hv(-0.3 * r())));
    }
    line(24, 2.5, '#241f1c', -0.25, 0.9, 0.4);
  }
  if (lv === 2) line(27, 4, '#3b3d3e', -0.35, 0.7, 1);
  if (lv === 3) {
    for (let i = 0; i < 74; i++)
      h.drawCircle(-240, 1010, 330 + i * 14, stroke(hv(i % 2 ? 0.16 : -0.2), 3));
    line(33, 13, '#5c5f60', -0.75, 0.62, 1);
  }
  if (lv === 4) {
    rim(46, '#a4a7a8', 0.05, 0.36);
    inRim(0, 46, () => {
      for (let i = 0; i < 620; i++) {
        const x = r() * W;
        const y = r() * H;
        const q = 13 + r() * 13;
        h.drawCircle(
          x,
          y,
          q,
          radial(x, y, q, [
            [0, hv(-0.55)],
            [0.8, hv(-0.05)],
            [1, 'rgba(150,0,0,0)'],
          ]),
        );
      }
    });
    line(48, 5, '#4d5051', -0.7, 0.6, 1);
  }
  if (lv === 5) {
    line(30, 5, '#4b4c4b', -0.55, 0.6, 1);
    line(40, 6, col, -0.3, 0.36);
  }
  if (lv === 6) {
    rim(42, '#c99c46', 0.62, 0.17);
    line(43, 6, '#4a3d20', -0.5, 0.6, 1);
  }
  if (lv === 7) {
    rim(50, '#93403a', 0.45, 0.3);
    inRim(5, 44, () => {
      for (let i = -H; i < W + H; i += 19) seg(h, i, 0, i + H * 0.62, H, hv(-0.25), 7);
    });
    line(52, 7, '#2b2322', -0.65, 0.6, 1);
  }
  if (lv === 8) {
    rim(58, '#4a62a6', 0.5, 0.26);
    inRim(5, 46, () => {
      for (let i = -H; i < W + H; i += 22)
        for (const d of [0.62, -0.62]) seg(h, i, 0, i + H * d, H, hv(-0.35), 6);
    });
    line(52, 4, '#b9c4e2', 0.5, 0.14, 1);
    line(61, 7, '#1c2027', -0.75, 0.6, 1);
  }
  if (lv === 9) {
    rim(34, '#d9d1bf', 0.7, 0.15);
    line(35, 7, '#0f0e0d', -0.5, 0.7, 1);
    line(50, 8, col, -0.2, 0.34);
  }
  if (lv === 10) {
    for (let y = 0; y < 27; y++)
      for (let x = 0; x < 20; x++) {
        const X = x * 34 + (y % 2) * 17;
        const Y = y * 34;
        h.drawCircle(
          X,
          Y,
          24,
          radial(X, Y, 24, [
            [0, hv(-0.14)],
            [1, hv(0.1)],
          ]),
        );
        for (const [q, v] of [
          [7, 0.05],
          [13, -0.09],
          [19, 0.03],
        ] as const)
          h.drawCircle(X, Y, q, stroke(hv(v), 2.4));
      }
    rim(60, '#17130d', 0.35, 0.24);
    rim(32, '#fff3c4', 0.95, 0.1);
    line(32, 5, '#0b0907', -0.1, 0.7, 1);
    line(61, 6, '#fff3c4', 0.8, 0.1, 1);
  }
  // 긁힘은 낮은 단계일수록 많다. 선수 아래에 깔아 얼굴을 지나지 않게 한다.
  const scratches = [5, 26, 30, 18, 14, 11, 8, 7, 6, 5, 2][lv]!;
  for (let i = 0; i < scratches; i++) {
    const x = r() * W;
    const y = r() * H;
    const an = -0.5 + r() * 1.1 + (r() > 0.8 ? 1.6 : 0);
    const n = 14 + r() ** 3 * 200;
    const p = stroke(hv(-0.08 - r() * 0.25), 0.6 + r() ** 2 * 1.6);
    const b = Skia.PathBuilder.Make();
    b.moveTo(x, y);
    b.quadTo(
      x + Math.cos(an) * n * 0.5 + r() * 7,
      y + Math.sin(an) * n * 0.5,
      x + Math.cos(an) * n,
      y + Math.sin(an) * n,
    );
    h.drawPath(b.build(), p);
  }
  // 선수: 게임의 도트 선수 그대로. 파란 채널에 자리를 적어 두면 셰이더가 달아오를 때도 얼굴을 식은 채로 둔다.
  const img = who.avatar;
  if (img) {
    const src = Skia.XYWHRect(0, 0, img.width(), img.height());
    const dst = Skia.XYWHRect(ART.x, ART.y, ART.w, (ART.w * img.height()) / img.width());
    const put = (g: SkCanvas, tint?: string) => {
      const p = fill('#fff');
      if (tint) p.setColorFilter(Skia.ColorFilter.MakeBlend(color(tint), BlendMode.SrcIn));
      g.drawImageRectOptions(img, src, dst, FilterMode.Linear, MipmapMode.None, p);
    };
    const tone = lv === 0 ? Skia.RuntimeEffect.Make(HALFTONE) : null;
    if (tone) {
      const mtx = Skia.Matrix();
      mtx.translate(ART.x, ART.y);
      mtx.scale(ART.w / img.width(), ART.w / img.width());
      const ink = color(S.ink);
      const p = fill('#fff');
      p.setShader(
        tone.makeShaderWithChildren(
          [ink[0]!, ink[1]!, ink[2]!],
          [
            img.makeShaderOptions(
              TileMode.Decal,
              TileMode.Decal,
              FilterMode.Linear,
              MipmapMode.None,
              mtx,
            ),
          ],
        ),
      );
      a.drawRect(dst, p);
    } else put(a);
    if (lv) put(h, hv([0, 0, 0.04, 0.1, 0.14, 0.18, 0.2, 0.22, 0.25, 0.3, 0.34][lv]!));
    put(m, rm(lv ? 0.46 : 0.95, 0, 255));
  }
  // 글자
  const de = S.txt === 'cut' ? -0.45 - lv * 0.05 : S.txt === 'raise' ? 0.75 : null;
  const tr: [number, number] = S.txt === 'raise' ? [0.15, 1] : [S.txt === 'cut' ? 0.62 : 0.9, 0];
  // 밝은 글자는 달아오른 쇠와 같은 색이 되어 안 읽힌다. 선수처럼 식은 채로 둬서 달아올라도 흰 글자로 남긴다.
  const cool = S.ink > '#8' ? 225 : 0;
  const L = lv >= 8 ? 80 : 70;
  /** 시스템 서체 한 줄(한글 · 한자 · 가나 · 이모지). 너비를 넘으면 글자를 줄인다. */
  const para = (s: string, size: number, c: string, width: number, align: TextAlign) => {
    const make = (n: number) => {
      const p = Skia.ParagraphBuilder.Make({ textAlign: align, maxLines: 1 })
        .pushStyle({ color: color(c), fontSize: n, fontStyle: { weight: 700 } })
        .addText(s)
        .build();
      p.layout(4000);
      return p.getLongestLine();
    };
    const n = Math.min(size, (size * width) / Math.max(1, make(size)));
    const p = Skia.ParagraphBuilder.Make({ textAlign: align, maxLines: 1 })
      .pushStyle({ color: color(c), fontSize: n, fontStyle: { weight: 700 } })
      .addText(s)
      .build();
    p.layout(width + 4);
    return p;
  };
  const text = (font: SkFont | null, s: string, x: number, y: number, size: number, k = 1) =>
    each(
      S.ink,
      de === null ? null : de * k,
      tr[0],
      tr[1],
      (g, q) => {
        if (font) g.drawText(s, x, y, fill(q), font);
        else {
          const p = para(s, size, q, 200, TextAlign.Left);
          p.paint(g, x, y - size * 0.95);
        }
      },
      cool,
    );
  text(fonts.ovr, String(who.ovr), L, 298, 130);
  text(fonts.pos, who.pos, L + 6, 360, 50, 0.7);
  if (who.name)
    each(
      S.ink,
      de === null ? null : de * 0.8,
      tr[0],
      tr[1],
      (g, q) => {
        const p = para(who.name, 56, q, 470, TextAlign.Center);
        p.paint(g, W / 2 - 237, 668 - p.getHeight() * 0.78);
      },
      cool,
    );
  if (who.flag) {
    const p = para(who.flag, 46, '#ffffff', 90, TextAlign.Left);
    p.paint(a, L + 4, 374);
    // 국기도 칠한 자리라 달아올라도 색이 남게 파란 채널에 적는다(글자 상자보다 조금 작게).
    m.drawRect(
      Skia.XYWHRect(L + 6, 384, Math.min(56, p.getLongestLine() - 2), 36),
      fill(rm(0.5, 0, 235)),
    );
  }
  // 단계 수만큼 찍은 자국. 단계 색은 여기와 테두리 한 곳에만 쓴다.
  for (let i = 0; i < 10; i++) {
    const x = W / 2 + (i - 4.5) * 31;
    const y = 722;
    if (i >= lv) {
      a.drawCircle(x, y, 7, stroke(`${S.ink}88`, 2));
      continue;
    }
    const X = x + (r() - 0.5) * 2.4;
    const Y = y + (r() - 0.5) * 2.4;
    h.drawCircle(
      X,
      Y,
      12,
      radial(X, Y, 12, [
        [0, hv(-1)],
        [0.72, hv(-0.8)],
        [0.9, hv(0.25)],
        [1, hv(0)],
      ]),
    );
    a.drawCircle(X, Y, 9, fill(lv === 10 ? '#14110c' : col));
    m.drawCircle(X, Y, 9, fill(rm(0.4, 0, 215)));
  }
  if (!lv)
    for (let i = 0; i < 150; i++) {
      const e = (r() * 12) | 0;
      const p0 = SHAPE[e]!;
      const p1 = SHAPE[(e + 1) % 12]!;
      const u = r() < 0.55 ? r() ** 3 * 0.3 : r();
      const k = 1 - r() ** 3 * 0.035;
      const p = fill(`rgba(232,224,205,${(0.25 + r() * 0.5).toFixed(3)})`);
      const x = W / 2 + (p0[0] + (p1[0] - p0[0]) * u - 0.5) * W * k;
      const y = H / 2 + (p0[1] + (p1[1] - p0[1]) * u - 0.5) * H * k;
      const rx = 2 + r() * 7;
      const ry = 1 + r() * 4;
      a.save();
      a.rotate((r() * 3 * 180) / Math.PI, x, y);
      a.drawOval(Skia.XYWHRect(x - rx, y - ry, rx * 2, ry * 2), p);
      a.restore();
    }
  const out = surfaces.map((s) => {
    s!.flush();
    const i = s!.makeImageSnapshot();
    s!.dispose();
    return i;
  });
  return [out[0]!, out[1]!, out[2]!];
}

/** 결 · 얼룩에 쓰는 잡음(256 x 256, 고운 것 · 중간 · 굵은 것). 이어 붙여도 이음매가 없다. */
export function makeNoise(Skia: SkiaApi): SkImage | null {
  const n = 256;
  const px = new Uint8Array(n * n * 4).fill(255);
  const r = rng(5);
  const seeds = [0, 1, 2].map(() => Float32Array.from({ length: n * n }, r));
  [1, 2, 9].forEach((rad, c) => {
    let src = seeds[c]!;
    for (const step of [1, n]) {
      // 가로 · 세로로 한 번씩, 지나는 합을 이어 가며 흐린다(픽셀마다 다시 더하지 않는다).
      const out = new Float32Array(n * n);
      const other = step === 1 ? n : 1;
      for (let row = 0; row < n; row++) {
        const o = row * other;
        let sum = 0;
        for (let j = -rad; j <= rad; j++) sum += src[o + ((j + n) % n) * step]!;
        for (let i = 0; i < n; i++) {
          out[o + i * step] = sum;
          sum += src[o + ((i + rad + 1) % n) * step]! - src[o + ((i - rad + n) % n) * step]!;
        }
      }
      src = out;
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < src.length; i++) {
      const v = src[i]!;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    for (let i = 0; i < src.length; i++) px[i * 4 + c] = ((src[i]! - lo) / (hi - lo)) * 255;
  });
  return Skia.Image.MakeImage(
    { width: n, height: n, alphaType: AlphaType.Opaque, colorType: ColorType.RGBA_8888 },
    Skia.Data.fromBytes(px),
    n * 4,
  );
}
