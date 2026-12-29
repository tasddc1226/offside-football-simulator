// 집중 훈련 소리. 음원 없이 Web Audio로 만든다. 쇠의 울림은 정수배가 아닌 배음이고, 결과마다 무게와 여운이 다르다.
import { texRng } from './cardTex';

export type Voice = 'lift' | 'keep' | 'up' | 'great' | 'down' | 'zone';
type Play = (c: AudioContext, o: AudioNode, t: number) => void;

function tone(
  c: AudioContext,
  o: AudioNode,
  t: number,
  f: number,
  d: number,
  v: number,
  type: OscillatorType = 'sine',
  f2 = f,
) {
  const s = c.createOscillator();
  const g = c.createGain();
  s.type = type;
  s.frequency.setValueAtTime(f, t);
  if (f2 !== f) s.frequency.exponentialRampToValueAtTime(f2, t + d);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(v, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0004, t + d);
  s.connect(g).connect(o);
  s.start(t);
  s.stop(t + d + 0.02);
}
function noise(
  c: AudioContext,
  o: AudioNode,
  t: number,
  d: number,
  v: number,
  f: number,
  q = 0.8,
  type: BiquadFilterType = 'bandpass',
  f2 = f,
) {
  const n = Math.ceil(c.sampleRate * (d + 0.05));
  const b = c.createBuffer(1, n, c.sampleRate);
  const x = b.getChannelData(0);
  const r = texRng(1 + Math.round(f + d * 1e4));
  for (let i = 0; i < n; i++) x[i] = r() * 2 - 1;
  const s = c.createBufferSource();
  const F = c.createBiquadFilter();
  const g = c.createGain();
  s.buffer = b;
  F.type = type;
  F.frequency.setValueAtTime(f, t);
  F.frequency.exponentialRampToValueAtTime(f2, t + d);
  F.Q.value = q;
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.0004, t + d);
  s.connect(F).connect(g).connect(o);
  s.start(t);
}
const ring = (c: AudioContext, o: AudioNode, t: number, f: number, d: number, v: number, n = 6) =>
  [1, 2.76, 5.4, 8.93, 1.51, 3.9]
    .slice(0, n)
    .forEach((m, i) =>
      tone(c, o, t, f * m * (1 + i * 0.003), d / (1 + i * 0.7), v / (1 + i * 0.9)),
    );

const VOICE: Record<Voice, Play> = {
  lift: (c, o, t) => noise(c, o, t, 0.12, 0.05, 500, 0.6, 'bandpass', 1500),
  keep: (c, o, t) => {
    tone(c, o, t, 150, 0.12, 0.5, 'sine', 80);
    noise(c, o, t, 0.05, 0.35, 700);
    ring(c, o, t, 410, 0.09, 0.09, 3);
  },
  up: (c, o, t) => {
    tone(c, o, t, 120, 0.2, 0.7, 'sine', 52);
    noise(c, o, t, 0.035, 0.6, 2600);
    ring(c, o, t, 620, 0.6, 0.2);
    noise(c, o, t + 0.03, 0.3, 0.05, 6000, 0.7, 'highpass');
  },
  great: (c, o, t) => {
    tone(c, o, t, 92, 0.5, 1, 'sine', 34);
    noise(c, o, t, 0.05, 0.9, 1800);
    ring(c, o, t + 0.004, 430, 1.5, 0.27);
    ring(c, o, t + 0.004, 433.5, 1.4, 0.14);
    noise(c, o, t + 0.15, 0.75, 0.09, 5200, 0.5, 'highpass');
  },
  down: (c, o, t) => {
    tone(c, o, t, 170, 0.1, 0.5, 'square', 95);
    noise(c, o, t, 0.07, 0.6, 1300);
    ring(c, o, t, 287, 0.16, 0.2, 5);
    // 카드가 튀었다가 받침에 두어 번 닿는다.
    [0.27, 0.385, 0.45].forEach((d, i) => {
      ring(c, o, t + d, 510 + i * 47, 0.07, 0.12 / (1 + i), 4);
      noise(c, o, t + d, 0.03, 0.2 / (1 + i), 2100);
    });
  },
  zone: (c, o, t) => {
    tone(c, o, t, 58, 1.6, 0.14, 'sine', 66);
    noise(c, o, t, 0.02, 0.3, 1900);
  },
};

export type TrainingSound = {
  play: (v: Voice) => void;
  /** 사용자 동작(클릭) 안에서 오디오를 깨운다. */
  wake: () => void;
  set: (on: boolean) => void;
  destroy: () => void;
};
export function createSound(on: boolean): TrainingSound {
  let enabled = on;
  let c: AudioContext | null = null;
  let out: AudioNode | null = null;
  const open = (): AudioContext => {
    if (!c) {
      c = new AudioContext();
      const gain = c.createGain();
      gain.gain.value = 0.8;
      gain.connect(c.createDynamicsCompressor()).connect(c.destination);
      out = gain;
    }
    if (c.state === 'suspended') void c.resume();
    return c;
  };
  const guard = (f: () => void) => {
    try {
      f();
    } catch {
      // 오디오를 못 쓰는 환경은 조용히 넘어간다.
    }
  };
  return {
    play: (v) => {
      if (enabled) guard(() => VOICE[v](open(), out!, open().currentTime + 0.005));
    },
    wake: () => {
      if (enabled) guard(open);
    },
    set: (v) => {
      enabled = v;
      if (!v) guard(() => void c?.suspend());
    },
    destroy: () => guard(() => void c?.close()),
  };
}
