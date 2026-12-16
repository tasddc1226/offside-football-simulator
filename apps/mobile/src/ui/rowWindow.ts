// T-11-878 긴 목록에서 화면에 보이는 줄만 고르는 계산(순수). 앱은 화면마다 ScrollView 하나를 쓰고 그 안에 목록이
// 들어 있어서(FlatList를 겹쳐 넣을 수 없다), 스크롤 위치로 보이는 줄을 직접 고르고 나머지는 같은 높이의 빈 칸으로 둔다.

export type RowWindow = {
  /** 그릴 첫 줄. */
  from: number;
  /** 그릴 마지막 줄 다음. */
  to: number;
  /** 위쪽 빈 칸 높이(그리지 않는 줄과 그 사이 간격). 없으면 0. */
  before: number;
  /** 아래쪽 빈 칸 높이. 없으면 0. */
  after: number;
};

/**
 * 스크롤 창(scrollY ~ scrollY + viewH)에 위아래 over만큼 여유를 둔 범위와 겹치는 줄을 고른다.
 * heights[i]는 잰 줄 높이(아직 안 쟀으면 undefined → est), top은 목록이 스크롤 내용 안에서 시작하는 y.
 * 창과 겹치는 줄이 없어도(목록이 화면 밖) 가장 가까운 한 줄은 그린다(높이를 재고, 돌아왔을 때 빈 화면이 아니게).
 */
export function rowWindow(o: {
  count: number;
  heights: ArrayLike<number | undefined>;
  est: number;
  gap: number;
  top: number;
  scrollY: number;
  viewH: number;
  over: number;
}): RowWindow {
  const { count, heights, est, gap } = o;
  if (count <= 0) return { from: 0, to: 0, before: 0, after: 0 };
  const lo = o.scrollY - o.over - o.top;
  const hi = o.scrollY + o.viewH + o.over - o.top;
  const h = (i: number) => heights[i] ?? est;
  let y = 0;
  let from = -1;
  let to = -1;
  let before = 0;
  let total = 0;
  for (let i = 0; i < count; i++) {
    const end = y + h(i);
    if (from < 0 && end > lo) {
      from = i;
      before = y;
    }
    if (to < 0 && y >= hi) to = i;
    y = end + gap;
    total = end;
  }
  if (from < 0) {
    // 목록이 창보다 위에 있다: 마지막 줄만.
    from = count - 1;
    before = total - h(from);
  }
  if (to < 0) to = count;
  if (to <= from) {
    // 목록이 창보다 아래에 있다: 첫 줄만.
    from = 0;
    before = 0;
    to = 1;
  }
  let shown = 0;
  for (let i = from; i < to; i++) shown += h(i) + gap;
  const after = to < count ? total - before - shown : 0;
  // 빈 칸도 목록의 한 자식이라 앞뒤 간격(gap)은 레이아웃이 넣는다. 빈 칸 높이에서는 그 간격을 뺀다.
  return { from, to, before: from > 0 ? before - gap : 0, after: Math.max(0, after) };
}

/** from ~ to 줄만 그릴 때 위아래 빈 칸 높이(rowWindow의 before · after와 같은 규칙). */
export function rowSpacers(o: {
  count: number;
  heights: ArrayLike<number | undefined>;
  est: number;
  gap: number;
  from: number;
  to: number;
}): { before: number; after: number } {
  const h = (i: number) => o.heights[i] ?? o.est;
  let before = 0;
  for (let i = 0; i < o.from; i++) before += h(i) + o.gap;
  let after = 0;
  for (let i = o.to; i < o.count; i++) after += h(i) + o.gap;
  return { before: Math.max(0, before - o.gap), after: Math.max(0, after - o.gap) };
}

/**
 * 한 번에 다 그리지 않고 나눠 그릴 때의 다음 범위. must(지금 화면에 꼭 있어야 하는 줄)는 바로 넣고, 이미 그린 줄 가운데
 * want(미리 그려 둘 범위) 안에 있는 것은 남기며, 그 밖으로는 양쪽으로 step줄씩만 넓힌다. 결과는 늘 이어진 한 구간이다.
 */
export function growRange(
  cur: { from: number; to: number },
  must: { from: number; to: number },
  want: { from: number; to: number },
  step: number,
): { from: number; to: number } {
  const from = Math.max(cur.from, want.from);
  const to = Math.min(cur.to, want.to);
  // 남길 줄이 없거나 must와 떨어져 있으면(사이를 한꺼번에 그리게 되므로) must부터 새로 시작한다.
  const keep = to > from && from <= must.to + step && to >= must.from - step;
  const base = keep
    ? { from: Math.min(from, must.from), to: Math.max(to, must.to) }
    : { from: must.from, to: must.to };
  return {
    from: Math.max(want.from, Math.min(base.from, must.from) - (keep ? step : 0)),
    to: Math.min(want.to, Math.max(base.to, must.to) + (keep ? step : 0)),
  };
}
