import { afterEach, describe, expect, it, vi } from 'vitest';
import { dailyCanonical, replayDaily, type DailyJournal } from './daily.js';
import { legendScore } from './legend.js';
import { createRng } from './rng.js';
import { dailySpecOf, playDaily } from './__fixtures__/play-daily.js';

// T-11-989 기기와 서버의 Math.log · Math.cos는 마지막 자리가 다를 수 있다(규격이 정확한 값을 정하지 않는다). 상대 전력이 그 함수로
// 나오므로, 전력을 해시하거나 시드로 쓸 때 마지막 자리가 결과를 바꾸면 정상 판이 재현되지 않아 거절된다.
// 여기서는 '기기' 쪽 두 함수의 마지막 자리를 일부러 흔들어 기록하고, 흔들지 않은 '서버'에서 재현한다.

const CAREERS = 24;

/** x에서 표현할 수 있는 바로 옆 실수(dir = 1 위, -1 아래). */
function ulp(x: number, dir: 1 | -1): number {
  if (!Number.isFinite(x) || x === 0) return x;
  const f = new Float64Array([x]);
  const b = new BigInt64Array(f.buffer);
  b[0]! += BigInt(x > 0 ? dir : -dir);
  return f[0]!;
}

/** Math.log · Math.cos 결과를 호출마다 -1 · 0 · +1 ulp 흔든다(게임 RNG와 따로인 난수). */
function shakeMath(seed: number) {
  const next = createRng(seed).next;
  let shaken = 0;
  for (const fn of ['log', 'cos'] as const) {
    const real = Math[fn];
    vi.spyOn(Math, fn).mockImplementation((x) => {
      const k = Math.floor(next() * 3) - 1;
      if (k) shaken++;
      return k ? ulp(real(x), k as 1 | -1) : real(x);
    });
  }
  return () => shaken;
}

afterEach(() => void vi.restoreAllMocks());

describe('기기와 서버의 Math 마지막 자리 차이', () => {
  it(`마지막 자리를 흔들어 기록한 ${CAREERS}판이 흔들지 않은 재현과 모두 같다`, () => {
    const off: string[] = [];
    let moved = 0;
    for (let n = 0; n < CAREERS; n++) {
      // 득점 선두 마크 이벤트가 있는 수비수(i % 4 === 2)에서 가장 잘 번지므로 절반을 수비수로 둔다.
      const i = n % 2 ? n : n * 2 + 2;
      const spec = dailySpecOf(i);
      const shaken = shakeMath(0xf10a + n);
      const rec = playDaily(spec, 0x51ed + i * 31);
      vi.restoreAllMocks();
      expect(shaken()).toBeGreaterThan(0);
      const rep = replayDaily(spec, JSON.parse(JSON.stringify(rec.run.j)) as DailyJournal);
      if (!rep.ok) {
        off.push(`${i} ${spec.player.pos} op ${rep.at}: ${rep.error}`);
        continue;
      }
      if (rec.run.s.season.rivals.some((v, k) => v !== rep.s.season.rivals[k])) moved++;
      if (dailyCanonical(rep.s, rep.rng) !== dailyCanonical(rec.run.s, rec.rng))
        off.push(
          `${i} ${spec.player.pos} score ${legendScore(rec.run.s)} vs ${legendScore(rep.s)}`,
        );
    }
    // 시험이 실제로 상대 전력의 마지막 자리를 흔들었는지(안 흔들렸으면 이 시험은 아무것도 보지 못한다).
    expect(moved).toBeGreaterThan(0);
    expect(off).toEqual([]);
  }, 60_000);
});
