import { describe, expect, it } from 'vitest';
import { hasMainNav, isTabRoot, NAV_TABS, navTab, parentScreen } from './mainNavigation';

describe('하단 메뉴(T-11-1016)', () => {
  it('네 칸이 순서대로 있다', () => {
    expect(NAV_TABS).toEqual(['home', 'career', 'owner', 'hof']);
  });
  it('게임 · 내 팀에서도 같은 메뉴가 보인다', () => {
    expect(navTab('game')).toBe('career');
    expect(navTab('team')).toBe('owner');
    expect(hasMainNav('game') && hasMainNav('team')).toBe(true);
  });
  it('한 가지 일에 집중하는 흐름에는 메뉴가 없다', () => {
    for (const s of [
      'create',
      'retired',
      'chat',
      'tour',
      'daily',
      'dailyResult',
      'shared',
    ] as const)
      expect(hasMainNav(s)).toBe(false);
  });
  it('탭의 첫 화면만 뒤로 버튼이 없고, 나머지는 그 탭으로 돌아간다', () => {
    for (const s of ['home', 'game', 'owner', 'hof'] as const) expect(isTabRoot(s)).toBe(true);
    for (const s of ['settings', 'board', 'market', 'team', 'legend', 'create', 'chat'] as const)
      expect(isTabRoot(s)).toBe(false);
    expect(parentScreen('market')).toBe('owner');
    expect(parentScreen('legend')).toBe('hof');
    expect(parentScreen('settings')).toBe('home');
    expect(parentScreen('create')).toBe('home');
  });
  it('남의 명예관은 기록실 탭이 켜진다', () => {
    expect(navTab('honors')).toBe('owner');
    expect(navTab('honors', true)).toBe('hof');
  });
});
