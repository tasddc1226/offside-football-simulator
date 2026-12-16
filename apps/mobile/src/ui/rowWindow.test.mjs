// T-11-878 보이는 줄만 고르는 계산. 전체 높이(빈 칸 + 그린 줄)는 다 그렸을 때와 같아야 한다.
import { describe, expect, it } from 'vitest';
import { growRange, rowSpacers, rowWindow } from './rowWindow';

const base = { count: 33, heights: [], est: 170, gap: 8, top: 300, viewH: 700, over: 700 };
/** 빈 칸과 그린 줄을 레이아웃처럼 쌓은 전체 높이. */
function total(o, w) {
  const h = (i) => o.heights[i] ?? o.est;
  let sum = 0;
  let kids = 0;
  if (w.before > 0) {
    sum += w.before;
    kids++;
  }
  for (let i = w.from; i < w.to; i++) {
    sum += h(i);
    kids++;
  }
  if (w.after > 0) {
    sum += w.after;
    kids++;
  }
  return sum + o.gap * (kids - 1);
}
const full = (o) => {
  let sum = 0;
  for (let i = 0; i < o.count; i++) sum += o.heights[i] ?? o.est;
  return sum + o.gap * (o.count - 1);
};

describe('rowWindow', () => {
  it('맨 위에서는 첫 화면과 아래 여유만 그린다(99장 구단 = 3열 33줄)', () => {
    const w = rowWindow({ ...base, scrollY: 0 });
    expect(w.from).toBe(0);
    expect(w.before).toBe(0);
    // 창 0~1400 가운데 목록은 300부터: 1100 / 178 → 7줄.
    expect(w.to).toBe(7);
    expect(w.after).toBeGreaterThan(0);
  });

  it('어디로 스크롤해도 전체 높이는 다 그렸을 때와 같다', () => {
    for (const heights of [[], [171, 169, undefined, 180], Array(33).fill(173.5)])
      for (let y = 0; y <= 7000; y += 137) {
        const o = { ...base, heights, scrollY: y };
        expect(total(o, rowWindow(o))).toBeCloseTo(full(o), 6);
      }
  });

  it('가운데에서는 화면에 걸친 줄과 위아래 여유만 그리고 그 밖은 빈 칸이다', () => {
    const w = rowWindow({ ...base, scrollY: 3000 });
    // 보이는 범위(여유 포함) 2300~4400 → 목록 기준 2000~4100.
    expect(w.from).toBe(11);
    expect(w.to).toBe(24);
    expect(w.before).toBe(11 * 178 - 8);
    expect(w.to - w.from).toBeLessThan(base.count / 2);
  });

  it('화면에 걸친 줄은 빠짐없이 그린다', () => {
    for (let y = 0; y <= 6000; y += 53) {
      const w = rowWindow({ ...base, scrollY: y });
      for (let i = 0; i < base.count; i++) {
        const a = base.top + i * 178;
        const seen = a + 170 > y && a < y + base.viewH;
        if (seen) expect(i >= w.from && i < w.to).toBe(true);
      }
    }
  });

  it('목록이 화면 밖이어도 가까운 한 줄은 그린다', () => {
    const below = rowWindow({ ...base, top: 9000, scrollY: 0 });
    expect([below.from, below.to]).toEqual([0, 1]);
    const above = rowWindow({ ...base, top: 0, scrollY: 20000 });
    expect([above.from, above.to]).toEqual([32, 33]);
    expect(above.after).toBe(0);
  });

  it('줄이 없으면 아무것도 그리지 않는다', () => {
    expect(rowWindow({ ...base, count: 0, scrollY: 0 })).toEqual({
      from: 0,
      to: 0,
      before: 0,
      after: 0,
    });
  });
});

describe('rowSpacers', () => {
  it('rowWindow가 고른 범위에서는 rowWindow의 빈 칸과 같다', () => {
    for (const heights of [[], [171, 169, undefined, 180]])
      for (let y = 0; y <= 7000; y += 211) {
        const o = { ...base, heights, scrollY: y };
        const w = rowWindow(o);
        const s = rowSpacers({ ...o, from: w.from, to: w.to });
        expect(s.before).toBeCloseTo(w.before, 6);
        expect(s.after).toBeCloseTo(w.after, 6);
      }
  });

  it('어느 범위를 그려도 전체 높이는 다 그렸을 때와 같다', () => {
    const o = { ...base, heights: [171, 169, undefined, 180] };
    for (const [from, to] of [
      [0, 1],
      [0, 33],
      [5, 9],
      [32, 33],
    ])
      expect(total(o, { from, to, ...rowSpacers({ ...o, from, to }) })).toBeCloseTo(full(o), 6);
  });
});

describe('growRange', () => {
  const want = { from: 4, to: 30 };
  const must = { from: 14, to: 19 };

  it('처음이나 멀리 건너뛴 뒤에는 화면에 있어야 하는 줄만 먼저 그린다', () => {
    expect(growRange({ from: 0, to: 0 }, must, want, 2)).toEqual(must);
    expect(growRange({ from: 60, to: 70 }, must, want, 2)).toEqual(must);
    // 미리 그릴 범위 안에 남아 있어도 화면과 떨어져 있으면 사이를 한꺼번에 채우지 않는다.
    expect(growRange({ from: 4, to: 8 }, must, want, 2)).toEqual(must);
  });

  it('이어진 줄은 남기고 양쪽으로 조금씩 넓혀 미리 그릴 범위에서 멈춘다', () => {
    let r = growRange({ from: 0, to: 0 }, must, want, 2);
    const seen = [r];
    for (let i = 0; i < 20; i++) {
      const next = growRange(r, must, want, 2);
      expect(next.from).toBeGreaterThanOrEqual(r.from - 2);
      expect(next.to).toBeLessThanOrEqual(r.to + 2);
      expect(next.from).toBeLessThanOrEqual(must.from);
      expect(next.to).toBeGreaterThanOrEqual(must.to);
      r = next;
      seen.push(r);
    }
    expect(r).toEqual(want);
    expect(seen[1]).toEqual({ from: 12, to: 21 });
  });

  it('스크롤해서 화면이 옮겨 가면 새로 보이는 줄은 바로 넣고 범위를 벗어난 줄은 뺀다', () => {
    const r = growRange({ from: 4, to: 30 }, { from: 28, to: 33 }, { from: 18, to: 44 }, 2);
    expect(r).toEqual({ from: 18, to: 35 });
  });

  it('미리 그릴 범위가 화면 범위와 같으면 그대로다', () => {
    expect(growRange(must, must, must, 2)).toEqual(must);
  });
});
