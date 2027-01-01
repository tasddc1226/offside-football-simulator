/* global vi, beforeEach, afterEach, describe, it, expect */
// 시트 아래 버튼: 두 번 누르기 막기(T-11-990)와 광고가 쉬는 동안의 잠금(T-11-998)이 같이 도는지. 실제 Sheet · RewardBtn ·
// 시트 컨트롤러를 쓰고, 렌더러 없이 컴포넌트 함수를 불러 Btn에 넘어가는 값을 본다(실제 화면은 확인하지 않는다).
const f = vi.hoisted(() => ({
  pause: { left: 0, ready: {} },
  store: { sheetState: {}, appState: { G: null }, prefs: { motionOK: true } },
  host: { buzz: () => {}, dismissSheet: () => {}, sheet: null },
}));
vi.mock('react', () => ({
  useEffect: (fn) => fn(),
  // 열고 닫는 방식(anim)만 쓰는 상태다. 이미 열린 시트로 두어 렌더 중 갱신을 피한다.
  useState: (init) => [{ ...init, open: true }, () => {}],
}));
vi.mock('react/jsx-runtime', () => {
  const jsx = (type, props) => ({ type, props });
  return { jsx, jsxs: jsx, Fragment: 'Fragment' };
});
vi.mock('react/jsx-dev-runtime', () => ({
  jsxDEV: (type, props) => ({ type, props }),
  Fragment: 'Fragment',
}));
vi.mock('react-native', () => ({
  Keyboard: {},
  Modal: 'Modal',
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  View: 'View',
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock('valtio', () => ({ useSnapshot: (s) => ({ ...s }) }));
vi.mock('../store', () => f.store);
vi.mock('../game/host', () => f.host);
vi.mock('../theme/useColors', () => ({ useColors: () => ({}) }));
vi.mock('../sheets/SheetBody', () => ({ SheetBody: 'SheetBody' }));
vi.mock('../components/Coachmark', () => ({ CoachLayer: 'CoachLayer', Coachmark: 'Coachmark' }));
vi.mock('../platform/playSignals', () => ({ countTouch: () => {} }));
vi.mock('./sideInsets', () => ({ useSideInsets: () => ({}) }));
vi.mock('../platform/adFree', () => ({ adFree: {}, adsOff: () => false }));
vi.mock('../platform/rewarded', () => ({ rewardUnit: (p) => p, rewardOffer: () => 'ad' }));
vi.mock('../platform/rewardPause', () => ({ rewardPause: f.pause, noteLocked: () => {} }));
vi.mock('./Btn', () => ({ Btn: 'Btn' }));
vi.mock('./Txt', () => ({ Txt: 'Txt' }));

import {
  createSheetController,
  HOLD_MS,
  initialSheetState,
} from '@offside/app-core/sheet-controller';
import { RewardBtn } from './RewardBtn';
import { Sheet } from './Sheet';

/** 화면에 나온 Btn들의 값. RewardBtn은 풀어서 본다. */
function buttons() {
  const out = [];
  const walk = (n) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n?.props) return;
    if (n.type === RewardBtn) return walk(RewardBtn(n.props));
    if (n.type === 'Btn') out.push(n.props);
    walk(n.props.children);
  };
  walk(Sheet());
  return out;
}
/** 꺼진 버튼은 눌리지 않는다(Btn의 Pressable disabled와 같게). */
const press = (i) => {
  const b = buttons()[i];
  if (!b.disabled) b.onPress();
};

const bonus = vi.fn();
const next = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  bonus.mockClear();
  next.mockClear();
  Object.assign(f.pause, { left: 0, ready: {} });
  Object.assign(f.store.sheetState, initialSheetState());
  f.host.sheet = createSheetController(f.store.sheetState, {
    tick: async () => {},
    painted: async () => {},
    motionOK: () => false,
  });
  f.host.sheet.showSheet({ kind: 'season' }, [
    { label: '보너스', reward: 'season', fn: bonus },
    { label: '이적 시장으로 →', fn: next },
  ]);
});
afterEach(() => vi.useRealTimers());

describe('시즌 결산 시트 버튼', () => {
  it('장면이 막 바뀐 동안의 둘째 탭은 광고 버튼도 다음 버튼도 누르지 않는다', () => {
    f.host.sheet.hold();
    press(0);
    press(1);
    expect(bonus).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    vi.advanceTimersByTime(HOLD_MS);
    press(0);
    press(1);
    expect(bonus).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledTimes(1);
  });
  it('광고가 쉬는 동안 광고 버튼만 잠기고, 쉼이 끝나면 다시 눌린다', () => {
    press(0);
    f.pause.left = 92;
    expect(buttons()[0]).toMatchObject({ disabled: true, badge: '1:32 남음' });
    press(0);
    expect(bonus).toHaveBeenCalledTimes(1);
    press(1);
    expect(next).toHaveBeenCalledTimes(1);
    f.pause.left = 0;
    press(0);
    expect(bonus).toHaveBeenCalledTimes(2);
  });
  it('광고를 부르는 중에는 광고 버튼을 끈다', () => {
    f.store.sheetState.busy = true;
    expect(buttons()[0].disabled).toBe(true);
    f.store.sheetState.busy = false;
    expect(buttons()[0].disabled).toBe(false);
  });
});
