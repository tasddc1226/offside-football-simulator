// T-11-1001 집중 훈련 장면은 쉬는 동안 다시 그리지 않는다. 마지막 움직임이 끝나는 시각(sceneEnd) 뒤로는 그림이 하나도 바뀌지 않아야 한다.
import { describe, expect, it } from 'vitest';
import {
  HIT,
  drop,
  impact,
  jolt,
  lift,
  lower,
  pose,
  restScene,
  sceneEnd,
  setZone,
  sparkAt,
  toolAt,
  uniforms,
} from './motion';
import { rng } from './spec';
import { CARD_SKSL } from './shader';

const frame = (s, t) => ({
  u: uniforms(s, t, toolAt(pose(s, t)).head, 1, false),
  tool: toolAt(pose(s, t)),
  jolt: jolt(s, t),
  sparks: s.sparks.map((k) => sparkAt(k, t)).filter(Boolean),
});
const same = (a, b) => {
  a.u.forEach((x, i) => expect(b.u[i]).toBeCloseTo(x, 5));
  expect(b.tool.img).toBe(a.tool.img);
  a.tool.at.forEach((x, i) => expect(b.tool.at[i]).toBeCloseTo(x, 4));
  expect(a.jolt).toBeCloseTo(0, 6);
  expect(a.sparks).toHaveLength(0);
};
const hit = (kind, from, to, over = false) =>
  impact(drop(lift(restScene(from), 0, 125), 200), 275, { kind, from, to, over }, false, rng(3));

describe('forge motion', () => {
  it.each([
    ['great', 3, 5, false],
    ['up', 3, 4, false],
    ['keep', 3, 3, false],
    ['down', 5, 4, true],
    ['down', 5, 4, false],
  ])('%s settles and then stays still', (kind, from, to, over) => {
    const s = hit(kind, from, to, over);
    const end = sceneEnd(s);
    expect(end).toBeLessThan(275 + 3200);
    same(frame(s, end), frame(s, end + 60_000));
    // 움직이는 동안에는 달라진다.
    expect(frame(s, 290).u).not.toEqual(frame(s, 290 + 60_000).u);
  });

  it('waits with the hammer up without moving until the result arrives', () => {
    const s = lift(restScene(2), 0, 125);
    expect(sceneEnd(s)).toBe(125);
    same(frame(s, 125), frame(s, 9000));
    const low = lower(s, 9000);
    expect(sceneEnd(low)).toBe(9260);
    expect(pose(low, 9260)).toEqual(pose(restScene(2), 0));
  });

  it('drops from wherever the hammer is', () => {
    const s = lift(restScene(2), 0, 125);
    const d = drop(s, 5000);
    expect(pose(d, 5000)).toEqual(pose(s, 5000));
    expect(pose(d, 5075).lift).toBe(0);
  });

  it('keeps at most four marks however long the training goes', () => {
    let s = restScene(0);
    for (let i = 0; i < 40; i++)
      s = impact(
        lift(s, i * 420, 55),
        i * 420 + 130,
        { kind: 'keep', from: 0, to: 0, over: false },
        false,
      );
    expect(s.dents).toHaveLength(4);
    expect(s.sparks.length).toBeLessThan(HIT.keep.n * 4);
  });

  it('reduced motion: no swing, sparks, shake or glow, and nothing left to animate', () => {
    const s = impact(restScene(3), 100, { kind: 'great', from: 3, to: 5, over: false }, true);
    expect(s.act.ph).toBe('rest');
    expect(s.sparks).toEqual([]);
    expect(jolt(s, 150)).toBe(0);
    expect(uniforms(s, 100, [0, 0, 0], 1, true)).toEqual(uniforms(s, 9e4, [0, 0, 0], 1, true));
  });

  it('zone turns on and off within half a second', () => {
    const on = setZone(restScene(3), 0, true, false);
    same(frame(on, 480), frame(on, 9e4));
    expect(setZone(on, 5, true, false)).toBe(on);
  });

  it('sends as many uniform values as the shader declares', () => {
    const size = { float: 1, float2: 2, float3: 3, float4: 4 };
    let n = 0;
    for (const [, t, , len] of CARD_SKSL.matchAll(/uniform (float\d?) (u\w+)(?:\[(\d)\])?;/g))
      n += size[t] * Number(len ?? 1);
    expect(uniforms(restScene(0), 0, [0, 0, 0], 1, false)).toHaveLength(n);
  });
});
