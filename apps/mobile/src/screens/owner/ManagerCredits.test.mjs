/* global vi, describe, it, expect */
// T-11-971 감독 엔딩 크레딧의 우승 · 수상 줄 — 실제 ManagerCredits와 RollLine을 실행해 그려지는 글자를 본다. React 렌더러 없이
// 훅만 흉내 내고 잎 컴포넌트는 이름만 남긴다: 실제 RN 화면 · 레이아웃 · 움직임은 확인하지 않는다.
const h = vi.hoisted(() => ({ appState: { managerCredits: null }, prefs: { motionOK: false } }));
vi.mock('react', () => ({
  useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
  useMemo: (fn) => fn(),
  useEffect: () => {},
}));
vi.mock('react-native', () => ({
  Text: 'Text',
  View: 'View',
  Animated: { View: 'AnimatedView' },
  Easing: { out: (x) => x, bezier: () => 0, ease: 0 },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
vi.mock('valtio', () => ({ useSnapshot: (x) => x }));
vi.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
vi.mock('../../components/RevealFx', () => ({ RevealGrade: 'RevealGrade' }));
vi.mock('../../components/CountUp', () => ({ CountUp: 'CountUp' }));
vi.mock('../../game/nav', () => ({ go: vi.fn(), goBack: vi.fn() }));
vi.mock('../../platform/sfx', () => ({ playSfx: vi.fn() }));
vi.mock('../../store', () => h);
vi.mock('../../theme/type', () => ({ DISPLAY: {}, rem: (n) => n * 16 }));
vi.mock('../../ui', () => ({ Btn: 'Btn' }));
vi.mock('../../ui/ClubBadge', () => ({ ClubMark: 'ClubMark' }));
vi.mock('../../ui/PixelAvatar', () => ({ PixelAvatar: 'PixelAvatar' }));
vi.mock('../../ui/Topbar', () => ({ Topbar: 'Topbar' }));
vi.mock('../retired/CreditDock', () => ({ CreditDock: 'CreditDock' }));
vi.mock('../retired/credit', () => ({
  CreditScreen: 'CreditScreen',
  Pop: 'Pop',
  Reveal: 'Reveal',
  POP: 0,
  useProgress: () => ({ interpolate: () => 0 }),
  useRevealed: () => true,
}));
vi.mock('../retired/film', () => ({
  FilmBackdrop: 'FilmBackdrop',
  FilmPill: 'FilmPill',
  FText: 'FText',
  H2: 'H2',
  Kicker: 'Kicker',
  useFilm: () => ({}),
}));

import ManagerCredits from './ManagerCredits';
import { RollLine } from '../retired/filmParts';

/** 요소 트리를 훑는다. 함수 컴포넌트는 실행해 안까지 본다. */
function walk(node, visit) {
  if (Array.isArray(node)) return node.forEach((n) => walk(n, visit));
  if (node === null || typeof node !== 'object') return visit(node);
  visit(node);
  walk(typeof node.type === 'function' ? node.type(node.props) : node.props.children, visit);
}
function textOf(node) {
  let out = '';
  walk(node, (n) => {
    if (typeof n === 'string' || typeof n === 'number') out += n;
  });
  return out;
}
function rollLines() {
  const out = [];
  walk(ManagerCredits(), (n) => {
    if (n?.type === RollLine) out.push(textOf(n));
  });
  return out;
}
const row = (n, over) => ({
  n,
  club: 'A',
  league: 'k1',
  rank: 1,
  teams: 12,
  w: 10,
  d: 5,
  l: 3,
  title: false,
  cup: false,
  promoted: false,
  relegated: false,
  sacked: false,
  ...over,
});
function open(result, over) {
  h.appState.managerCredits = {
    id: 'mgr_1',
    careerId: '00000000-0000-4000-8000-000000000051',
    name: '감독',
    nation: null,
    look: null,
    faceAge: 45,
    age: null,
    stars: [],
    pending: false,
    fresh: false,
    result: {
      mastery: { '4-3-3': 'S', '4-4-2': 'B', '3-5-2': 'C' },
      style: 'attack',
      specials: [],
      grade: 'A',
      ending: 'promoter',
      seasons: 9,
      titles: 0,
      cups: 0,
      promotions: 0,
      sacked: 0,
      clubs: 1,
      topLeague: 'k1',
      wins: 10,
      draws: 5,
      losses: 3,
      ...result,
    },
    ...over,
  };
}
const v3 = {
  attrs: Object.fromEntries(
    ['atk', 'def', 'tac', 'mgmt', 'motiv', 'youth', 'eye', 'disc', 'adapt'].map((k) => [k, 50]),
  ),
  license: 'P',
  rep: 70,
  awards: 2,
  youthStars: 0,
};

describe('감독 엔딩 크레딧 우승 · 수상 (T-11-971)', () => {
  it('횟수를 한 번만 보인다', () => {
    open({ titles: 1, promotions: 2, v3 });
    expect(rollLines()).toEqual(['리그 우승1회', '승격2회', '올해의 감독2회']);
  });

  it('시즌 기록이 있으면 시즌 번호 앞에 횟수를 붙인다', () => {
    open({ titles: 2, v3, history: [row(2, { title: true }), row(3, { title: true })] });
    expect(rollLines()).toEqual(['K리그1 우승 ×22 · 3시즌', '올해의 감독2회']);
  });
});
