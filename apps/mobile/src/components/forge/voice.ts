// T-11-1001 집중 훈련 소리 설계. 쇠의 울림은 정수배가 아닌 배음이고, 결과마다 무게와 여운이 다르다. 샘플을 쓰지 않는다.
// 앱은 이 설계로 만든 WAV(assets/sfx/forge-*.wav)만 싣는다. voice.test.mjs가 파일과 설계가 같은지 본다(화면 코드는 import하지 않는다).
import { rng } from './spec';

export const FORGE_RATE = 24000;
export type ForgeVoice = 'lift' | 'keep' | 'up' | 'great' | 'nick' | 'down' | 'zone';

type Wave = 'sine' | 'square';
class Mix {
  out: Float32Array;
  constructor(sec: number) {
    this.out = new Float32Array(Math.ceil(sec * FORGE_RATE));
  }
  private env(i: number, d: number, v: number, a: number) {
    const t = i / FORGE_RATE;
    return t < a ? (v * t) / a : v * (0.0004 / v) ** ((t - a) / (d - a));
  }
  tone(t: number, f: number, d: number, v: number, type: Wave = 'sine', f2 = f) {
    const at = Math.round(t * FORGE_RATE);
    let ph = 0;
    for (let i = 0; i < d * FORGE_RATE && at + i < this.out.length; i++) {
      ph += (f * (f2 / f) ** (i / (d * FORGE_RATE))) / FORGE_RATE;
      const w = type === 'sine' ? Math.sin(2 * Math.PI * ph) : ph % 1 < 0.5 ? 1 : -1;
      this.out[at + i]! += w * this.env(i, d, v, 0.002);
    }
  }
  /** 걸러 낸 잡음(대역 통과 · 고역 통과). */
  noise(t: number, d: number, v: number, f: number, q = 0.8, high = false, f2 = f) {
    const at = Math.round(t * FORGE_RATE);
    const r = rng(1 + Math.round(f + d * 1e4));
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    for (let i = 0; i < d * FORGE_RATE && at + i < this.out.length; i++) {
      const w = (2 * Math.PI * f * (f2 / f) ** (i / (d * FORGE_RATE))) / FORGE_RATE;
      const al = Math.sin(w) / (2 * q);
      const c = Math.cos(w);
      const x = r() * 2 - 1;
      const n = high ? ((1 + c) / 2) * x - (1 + c) * x1 + ((1 + c) / 2) * x2 : al * x - al * x2;
      const y = (n + 2 * c * y1 - (1 - al) * y2) / (1 + al);
      [x2, x1, y2, y1] = [x1, x, y1, y];
      this.out[at + i]! += y * this.env(i, d, v, 0.0005);
    }
  }
  ring(t: number, f: number, d: number, v: number, n = 6) {
    [1, 2.76, 5.4, 8.93, 1.51, 3.9].slice(0, n).forEach((m, i) => {
      if (f * m < FORGE_RATE / 2)
        this.tone(t, f * m * (1 + i * 0.003), d / (1 + i * 0.7), v / (1 + i * 0.9));
    });
  }
}
const nick = (m: Mix) => {
  m.tone(0, 170, 0.1, 0.5, 'square', 95);
  m.noise(0, 0.07, 0.6, 1300);
  m.ring(0, 287, 0.16, 0.2, 5);
};
const DESIGN: Record<ForgeVoice, readonly [sec: number, draw: (m: Mix) => void]> = {
  lift: [0.14, (m) => m.noise(0, 0.12, 0.05, 500, 0.6, false, 1500)],
  keep: [
    0.16,
    (m) => {
      m.tone(0, 150, 0.12, 0.5, 'sine', 80);
      m.noise(0, 0.05, 0.35, 700);
      m.ring(0, 410, 0.09, 0.09, 3);
    },
  ],
  up: [
    0.65,
    (m) => {
      m.tone(0, 120, 0.2, 0.7, 'sine', 52);
      m.noise(0, 0.035, 0.6, 2600);
      m.ring(0, 620, 0.6, 0.2);
      m.noise(0.03, 0.3, 0.05, 6000, 0.7, true);
    },
  ],
  great: [
    1.5,
    (m) => {
      m.tone(0, 92, 0.5, 1, 'sine', 34);
      m.noise(0, 0.05, 0.9, 1800);
      m.ring(0.004, 430, 1.45, 0.27);
      m.ring(0.004, 433.5, 1.4, 0.14);
      m.noise(0.15, 0.75, 0.09, 5200, 0.5, true);
    },
  ],
  nick: [0.2, nick],
  down: [
    0.6,
    (m) => {
      nick(m);
      [0.27, 0.385, 0.45].forEach((d, i) => {
        m.ring(d, 510 + i * 47, 0.07, 0.12 / (1 + i), 4);
        m.noise(d, 0.03, 0.2 / (1 + i), 2100);
      });
    },
  ],
  zone: [
    1.5,
    (m) => {
      m.tone(0, 58, 1.45, 0.14, 'sine', 66);
      m.noise(0, 0.02, 0.3, 1900);
    },
  ],
};
export const FORGE_VOICES = Object.keys(DESIGN) as ForgeVoice[];

/** 소리 하나(모노). 큰 소리는 찌그러지지 않게 부드럽게 누른다. */
export function renderVoice(id: ForgeVoice): Float32Array {
  const [sec, draw] = DESIGN[id];
  const m = new Mix(sec);
  draw(m);
  return m.out.map((x) => Math.tanh(x * 0.8) * 0.9);
}
