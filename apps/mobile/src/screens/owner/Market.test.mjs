/* global vi, beforeEach, afterEach, describe, it, expect */
// T-11-1013 '내 거래'의 판매 내리기 — 실제 Market · useMarketData · 공용 API를 실행하고 서버만 fetch로 흉내 낸다. React 렌더러
// 없이 훅만 흉내 내 요소 트리를 본다(ScoutShop.test.mjs와 같은 방식). 실제 RN 터치 · 레이아웃은 확인하지 않는다.
const h = vi.hoisted(() => ({ slots: [], i: 0, effects: [], toast: vi.fn() }));
vi.mock('react', () => {
  const slot = (init) => {
    const k = h.i++;
    if (!(k in h.slots)) h.slots[k] = init();
    return h.slots[k];
  };
  const changed = (a, b) => !a || !b || a.some((v, n) => !Object.is(v, b[n]));
  const useMemo = (make, deps) => {
    const s = slot(() => ({}));
    if (changed(s.deps, deps)) Object.assign(s, { deps, value: make() });
    return s.value;
  };
  return {
    useState: (init) => {
      const s = slot(() => ({ value: typeof init === 'function' ? init() : init }));
      return [s.value, (v) => (s.value = typeof v === 'function' ? v(s.value) : v)];
    },
    useRef: (init) => slot(() => ({ current: init })),
    useMemo,
    useCallback: (fn, deps) => useMemo(() => fn, deps),
    useEffect: (run, deps) => {
      const s = slot(() => ({}));
      if (changed(s.deps, deps)) h.effects.push(run);
      s.deps = deps;
    },
  };
});
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock('valtio', () => ({ useSnapshot: (s) => s }));
vi.mock('@offside/game/hof-store', () => ({ localCareerNames: () => new Map() }));
vi.mock('../../components/loungeShare', () => ({ shareToLounge: vi.fn() }));
vi.mock('../../components/ShareIcon', () => ({ ShareIcon: 'ShareIcon' }));
vi.mock('../../components/PlayerCard', () => ({ PlayerCard: 'PlayerCard' }));
vi.mock('../../store', () => ({ prefs: { motionOK: false } }));
vi.mock('../../game/nav', () => ({
  go: vi.fn(),
  takeFocus: () => false,
  takeMarketListing: () => null,
}));
vi.mock('../../game/host', () => ({ toast: h.toast }));
vi.mock('../../platform/notificationDestination', () => ({
  notificationDestination: { market: true },
}));
vi.mock('../../platform/pushAsk', () => ({ askPushAfter: vi.fn() }));
vi.mock('../../theme/useColors', () => ({ useColors: () => ({}) }));
vi.mock('../../theme/type', () => ({ DISPLAY: {}, rem: (n) => n }));
vi.mock('../../ui/scroll', () => ({ measureShown: vi.fn(), scrollToView: vi.fn() }));
vi.mock('../../ui/refresh', () => ({ useOnPull: vi.fn() }));
vi.mock('../../ui/Skeleton', () => ({ Skeleton: 'Skeleton' }));
vi.mock('../../ui/seasonOptions', () => ({ seasonOptions: () => [] }));
vi.mock('../../ui', () => ({
  ActionBar: 'ActionBar',
  Btn: 'Btn',
  GroundFigure: 'GroundFigure',
  Press: 'Press',
  Screen: 'Screen',
  Tabs: 'Tabs',
  Topbar: 'Topbar',
  Txt: 'Txt',
}));
vi.mock('../settings/parts', () => ({ SelectField: 'SelectField' }));
vi.mock('./LoginButtons', () => ({ LoginButtons: 'LoginButtons' }));
vi.mock('./MarketChart', () => ({ MarketChart: 'MarketChart', MarketIndex: 'MarketIndex' }));
vi.mock('./MarketFind', () => ({ MarketFind: 'MarketFind' }));
vi.mock('./MarketParts', () => ({
  toneColor: () => '',
  MiniCard: 'MiniCard',
  MarketSheet: 'MarketSheet',
  Line: 'Line',
  PctSlider: 'PctSlider',
  SubFilters: 'SubFilters',
  FindRow: 'FindRow',
  AttrStrip: 'AttrStrip',
  FilterChip: 'FilterChip',
  Check: 'Check',
  LiveStrip: 'LiveStrip',
  StyleTag: 'StyleTag',
  small: {},
  tiny: {},
}));

import { clearApiCache } from '@offside/app-core/api/client';
import { notificationDestination } from '../../platform/notificationDestination';
import Market from './Market';

const SOLD = '이미 팔렸거나 내린 선수예요.';
const json = (body, status = 200) => Response.json(body, { status });
const sold = () =>
  json({ error: { code: 'CONFLICT', message: SOLD, details: { reason: 'LISTING_GONE' } } }, 409);
const done = () => new Response(null, { status: 204 });

let open, requests, answers, holds;
/** 상태가 바뀐 뒤의 화면. 이번 렌더에서 생긴 effect까지 돌린다. */
function render() {
  h.i = 0;
  const tree = Market();
  for (const run of h.effects.splice(0)) run();
  return tree;
}
function findAll(node, pred, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) for (const n of node) findAll(n, pred, out);
  else {
    if (pred(node)) out.push(node);
    findAll(node.props?.children, pred, out);
  }
  return out;
}
const buttons = () =>
  findAll(render(), (n) => String(n.props?.testID).startsWith('market-unlist-')).map((n) => ({
    id: n.props.testID.slice('market-unlist-'.length),
    ...n.props,
  }));
const enabled = () => buttons().flatMap((b) => (b.disabled ? [] : [b.id]));
const button = (id) => buttons().find((b) => b.id === id);
const count = (line) => requests.filter((r) => r === line).length;

beforeEach(async () => {
  Object.assign(h, { slots: [], i: 0, effects: [] });
  h.toast.mockClear();
  clearApiCache();
  notificationDestination.market = true;
  open = ['a', 'b', 'c'];
  requests = [];
  answers = [];
  holds = [];
  vi.stubGlobal('fetch', async (url, init) => {
    const path = new URL(url).pathname;
    requests.push(`${init.method} ${path}`);
    if (init.method === 'DELETE') {
      const answer = answers.shift() ?? sold;
      const res = answer();
      open = open.filter((id) => !path.endsWith(`/${id}`));
      return res;
    }
    const listings = open.map((id) => ({
      id,
      price: 100_000,
      createdAt: '2026-12-31T00:00:00.000Z',
      card: { careerId: id, pos: 'FW', dpos: 'ST', peak: 80, number: 9, publicName: id },
    }));
    await holds.shift();
    return json({
      data: { balance: 0, clubValue: 0, boughtToday: 0, listings, trades: [], rules: {} },
    });
  });
  render();
  await vi.waitFor(() => expect(enabled()).toEqual(['a', 'b', 'c']));
  requests.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe('내 거래 판매 내리기', () => {
  it('다시 그리기 전에 두 번 눌러도 한 번만 보낸다', async () => {
    answers = [done];
    const a = button('a');
    a.onPress();
    a.onPress();
    await vi.waitFor(() => expect(enabled()).toEqual(['b', 'c']));
    await vi.waitFor(() => expect(buttons()).toHaveLength(2));
    expect(count('DELETE /v1/market/listings/a')).toBe(1);
  });

  it('새 목록이 늦어도 내린 매물은 잠그고, 늦게 온 앞 응답이 줄을 되살리지 않는다', async () => {
    answers = [done, done];
    const release = [];
    holds = [0, 1].map((n) => new Promise((resolve) => (release[n] = resolve)));
    button('a').onPress();
    await vi.waitFor(() => expect(enabled()).toEqual(['b', 'c']));
    expect(buttons()).toHaveLength(3);
    button('a').onPress();
    button('b').onPress();
    await vi.waitFor(() => expect(enabled()).toEqual(['c']));
    release[1]();
    await vi.waitFor(() => expect(buttons().map((b) => b.id)).toEqual(['c']));
    release[0]();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(buttons().map((b) => b.id)).toEqual(['c']);
    expect(requests).toEqual([
      'DELETE /v1/market/listings/a',
      'GET /v1/market/me',
      'DELETE /v1/market/listings/b',
      'GET /v1/market/me',
    ]);
  });

  it('팔린 매물은 안내를 보이고 내 거래만 다시 받아 그 줄을 치운다', async () => {
    answers = [sold];
    button('a').onPress();
    await vi.waitFor(() => expect(enabled()).toEqual(['b', 'c']));
    await vi.waitFor(() => expect(buttons()).toHaveLength(2));
    expect(h.toast.mock.calls).toEqual([[SOLD]]);
    expect(requests).toEqual(['DELETE /v1/market/listings/a', 'GET /v1/market/me']);
  });

  it('연결 오류면 알리고 같은 매물을 다시 내릴 수 있다', async () => {
    answers = [
      () => {
        throw new TypeError('offline');
      },
      done,
    ];
    button('a').onPress();
    await vi.waitFor(() => expect(h.toast).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(enabled()).toEqual(['a', 'b', 'c']));
    button('a').onPress();
    await vi.waitFor(() => expect(buttons()).toHaveLength(2));
    expect(count('DELETE /v1/market/listings/a')).toBe(2);
  });
});
