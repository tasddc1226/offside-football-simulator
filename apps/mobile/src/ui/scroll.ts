// T-11-005 지금 화면의 세로 스크롤. 웹은 창(window) 하나를 스크롤하지만 앱은 화면마다 ScrollView가 있다 — Screen이
// 자기 ScrollView를 여기 등록하고, 진행 액션(맨 위로)·뒤로 가기(떠난 자리로)가 이걸로 옮긴다.
import { Keyboard, TextInput, type ScrollView, type View } from 'react-native';

let view: ScrollView | null = null;
let y = 0;
let h = 0;

export function registerScroll(v: ScrollView | null) {
  view = v;
  if (v) y = 0;
}
const listeners = new Set<() => void>();
export function noteScrollY(next: number) {
  y = next;
  listeners.forEach((fn) => fn());
}
/** 스크롤할 때마다 부른다(T-11-162 순위표가 화면에 들어오는지 보기). 해제 함수를 돌려준다. */
export function onScrolled(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
export const scrollY = () => y;
/** 스크롤 창 높이(탭바·하단 바를 뺀 보이는 높이). */
export const noteViewH = (next: number) => void (h = next);
export const viewH = () => h;
export function scrollTo(next: number, animated = false) {
  view?.scrollTo({ y: next, animated });
}

// T-11-406 뒤로 가기로 돌아온 화면은 ScrollView가 새로 붙고 내용이 늦게 차서(조회) 바로 옮기면 맨 위에 남았다. 목표를
// 들고 있다가 내용 높이가 닿으면(Screen onContentSizeChange) 옮긴다. 손으로 끌거나 4초가 지나면 버린다.
let back: { y: number; until: number } | null = null;
export function scrollBackTo(next: number) {
  back = next > 0 ? { y: next, until: Date.now() + 4000 } : null;
  scrollTo(next);
}
export function noteContentH(contentH: number) {
  if (!back) return;
  if (Date.now() > back.until) return void (back = null);
  if (contentH - h < back.y - 2) return;
  const target = back.y;
  back = null;
  view?.scrollTo({ y: target, animated: false });
}
export const dropScrollBack = () => void (back = null);
/** 화면 안의 한 칸이 스크롤 창 안에 보이는 비율(0~1)을 잰다(T-11-162). */
export function measureShown(target: View | null, cb: (share: number) => void) {
  const viewport = view?.getNativeScrollRef();
  if (!target || !viewport) return;
  viewport.measureInWindow((_vx, vy, _vw, vh) =>
    target.measureInWindow((_x, ty, _w, th) => {
      const bottom = vy + (h || vh);
      if (th > 0) cb(Math.max(0, Math.min(ty + th, bottom) - Math.max(ty, vy)) / th);
    }),
  );
}
/** 화면 안의 한 칸이 스크롤 내용 안에서 시작하는 y를 잰다(T-11-878 보이는 줄만 그리는 목록). */
export function measureContentTop(target: View | null, cb: (top: number) => void) {
  const viewport = view?.getNativeScrollRef();
  if (!target || !viewport) return;
  target.measureLayout(
    viewport,
    (_x, top) => cb(top),
    () => {},
  );
}
/** 화면 안의 한 칸이 위쪽에 보이게 내린다(T-11-152 후보 화면 → 리롤권 상점). */
export function scrollToView(target: View | null, animated = false) {
  const scroll = view;
  const viewport = scroll?.getNativeScrollRef();
  if (!scroll || !target || !viewport) return;
  target.measureLayout(
    viewport,
    (_x, top) => scroll.scrollTo({ y: Math.max(0, top - 16), animated }),
    () => {},
  );
}

/** 스크롤 창에서 대상 행을 가운데에 놓는다. 창과 행을 같은 좌표계에서 잰다. */
export function centerView(target: View | null, animated = false) {
  const scroll = view;
  const viewport = scroll?.getNativeScrollRef();
  if (!scroll || !target || !viewport) return;
  viewport.measureInWindow((_x, viewportTop, _w, viewportHeight) => {
    target.measureInWindow((_tx, targetTop, _tw, targetHeight) => {
      if (view !== scroll) return;
      const visibleHeight = h || viewportHeight;
      scroll.scrollTo({
        y: Math.max(0, y + targetTop - viewportTop - (visibleHeight - targetHeight) / 2),
        animated,
      });
    });
  });
}

/** 키보드에 가려진 입력칸만 드러낸다. 여러 줄 입력은 iOS 자동 inset만으로 부족할 수 있다. */
export function revealFocusedInput() {
  const scroll = view;
  const input = TextInput.State.currentlyFocusedInput();
  const viewport = scroll?.getNativeScrollRef();
  const keyboard = Keyboard.metrics();
  if (!scroll || !input || !viewport || !keyboard) return;
  // 다른 Modal의 검색칸이면 이 스크롤의 자식이 아니므로 움직이지 않는다.
  input.measureLayout(
    viewport,
    (_x, top, _w, height) => {
      scroll.getNativeScrollRef()?.measureInWindow((_sx, sy, _sw, sh) => {
        if (view !== scroll || TextInput.State.currentlyFocusedInput() !== input) return;
        const visible = Keyboard.metrics();
        if (!visible) return;
        const bottom = Math.min(sy + sh, visible.screenY) - 12;
        const hidden = sy + top - y + height - bottom;
        if (hidden > 0) scroll.scrollTo({ y: y + hidden, animated: false });
      });
    },
    () => {},
  );
}
