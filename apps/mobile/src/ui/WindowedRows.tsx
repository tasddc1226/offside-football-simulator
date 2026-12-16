// T-11-878 화면에 보이는 줄만 그리는 목록. 화면의 ScrollView(Screen) 안에 그대로 놓는다. 보이지 않는 줄은 같은 높이의
// 빈 칸 하나로 바꿔 전체 높이 · 스크롤 위치는 그대로 두고, 뷰 수와 메모리만 줄인다. 줄 높이는 그린 줄에서 잰다.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Dimensions, View, type ViewStyle } from 'react-native';
import { growRange, rowSpacers, rowWindow } from './rowWindow';
import { measureContentTop, onScrolled, scrollY, viewH } from './scroll';

/** 목록 종류별로 마지막에 잰 줄 높이. 다시 열었을 때 첫 그림부터 전체 높이가 맞는다. */
const lastHeight = new Map<string, number>();
/** 목록이 스크롤 내용 안에서 시작하는 위치를 다시 재는 간격(ms). 위쪽 내용(광고 등)이 늦게 차도 따라간다. */
const REMEASURE = 400;
/** 화면 위아래로 미리 그려 두는 분량(화면 높이의 배수). 그리는 줄 수는 목록 길이와 상관없이 화면 7개 분량을 넘지 않는다. */
const OVER_WANT = 3;
/** 지금 바로 있어야 하는 분량. 멀리 건너뛰었을 때는 이만큼만 먼저 그리고, 나머지는 STEP줄씩 나눠 채운다
 * (한꺼번에 그리면 그동안 스크롤을 따라가지 못해 빈칸이 오래 보인다). */
const OVER_MUST = 0.25;
const STEP = 2;

export function WindowedRows<T>({
  rows,
  rowKey,
  renderRow,
  gap,
  estimate,
  sizeKey,
  rowStyle,
  style,
}: {
  rows: readonly T[];
  rowKey: (row: T, index: number) => string | number;
  renderRow: (row: T, index: number) => ReactNode;
  /** 줄 사이 간격(px). */
  gap: number;
  /** 줄 높이를 재기 전에 쓰는 어림값(px). */
  estimate: number;
  /** 줄 높이가 같은 목록끼리 같은 값(잰 높이를 기억하는 키). */
  sizeKey: string;
  rowStyle?: ViewStyle;
  style?: ViewStyle;
}) {
  const root = useRef<View>(null);
  const heights = useRef<(number | undefined)[]>([]);
  const top = useRef<number | null>(null);
  const measuredAt = useRef(0);
  const [, setTick] = useState(0);
  const range = useRef({ from: 0, to: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const est = lastHeight.get(sizeKey) ?? estimate;
  const latest = useRef({ rows, est, gap });
  latest.current = { rows, est, gap };

  /** 지금 스크롤 위치에서 그릴 범위를 한 걸음 옮긴다. 더 넓힐 것이 남았는지 돌려준다. */
  const step = useCallback(() => {
    const o = latest.current;
    const h = viewH() || Dimensions.get('window').height;
    const at = {
      count: o.rows.length,
      heights: heights.current,
      est: o.est,
      gap: o.gap,
      // 위치를 재기 전에는 목록이 지금 스크롤 위치에서 시작한다고 본다(첫 화면 분량만 그린다).
      top: top.current ?? scrollY(),
      scrollY: scrollY(),
      viewH: h,
    };
    const want = rowWindow({ ...at, over: h * OVER_WANT });
    const must = rowWindow({ ...at, over: h * OVER_MUST });
    const next = growRange(range.current, must, want, STEP);
    const moved = next.from !== range.current.from || next.to !== range.current.to;
    range.current = next;
    return { moved, more: next.from !== want.from || next.to !== want.to };
  }, []);

  const refresh = useCallback(() => setTick((n) => n + 1), []);
  /** 범위를 한 걸음 옮기고, 바뀌었으면 다시 그린다. */
  const advance = useCallback(() => {
    if (step().moved) refresh();
  }, [refresh, step]);
  // 그린 뒤마다 다음 틱에 한 걸음 더 간다. 더 넓힐 것이 없으면 다시 그리지 않으므로 거기서 멈춘다.
  // 틱을 나누는 동안 스크롤 이벤트가 끼어들 수 있어, 빠르게 넘겨도 화면에 보이는 줄이 먼저 그려진다.
  useEffect(() => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      advance();
    }, 0);
  });
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // 줄 수가 줄었거나 아직 아무것도 고르지 않았으면 그리기 전에 맞춘다(한 프레임 비지 않게).
  if (range.current.to > rows.length || range.current.to <= range.current.from) step();
  const win = {
    ...range.current,
    ...rowSpacers({ count: rows.length, heights: heights.current, est, gap, ...range.current }),
  };

  const measure = useCallback(() => {
    measuredAt.current = Date.now();
    measureContentTop(root.current, (y) => {
      if (top.current !== null && Math.abs(top.current - y) < 1) return;
      top.current = y;
      advance();
    });
  }, [advance]);

  useEffect(
    () =>
      onScrolled(() => {
        if (Date.now() - measuredAt.current > REMEASURE) measure();
        advance();
      }),
    [advance, measure],
  );

  const note = (index: number, h: number) => {
    const prev = heights.current[index];
    if (prev !== undefined && Math.abs(prev - h) < 0.5) return;
    heights.current[index] = h;
    if (h > 0) lastHeight.set(sizeKey, h);
    refresh();
  };

  return (
    <View ref={root} onLayout={measure} style={[{ gap }, style]}>
      {win.before > 0 ? <View style={{ height: win.before }} /> : null}
      {rows.slice(win.from, win.to).map((row, i) => {
        const index = win.from + i;
        return (
          <View
            key={rowKey(row, index)}
            style={rowStyle}
            onLayout={(e) => note(index, e.nativeEvent.layout.height)}
          >
            {renderRow(row, index)}
          </View>
        );
      })}
      {win.after > 0 ? <View style={{ height: win.after }} /> : null}
    </View>
  );
}
