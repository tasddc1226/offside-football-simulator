import { describe, expect, it } from 'vitest';
import { teamOvrGroupOf } from '@offside/contracts/owner-team';
import { groupRankHof, groupRankLine, groupRankTab, rankGroupsOpen } from './teamRankGroup';
import { funnelParams } from './funnelEvents';

describe('T-11-864a 구간 · 루키 랭킹', () => {
  it('팀 OVR을 90 미만 · 90~94 · 95~99 · 100+ 구간으로 나눈다', () => {
    expect([89, 90, 94, 95, 99, 100, 108].map(teamOvrGroupOf)).toEqual([
      'ovr0',
      'ovr90',
      'ovr90',
      'ovr95',
      'ovr95',
      'ovr100',
      'ovr100',
    ]);
  });

  it('구간 순위 한 줄과 루키 순위를 붙이고, 순위가 없으면 null', () => {
    expect(groupRankLine({ group: 'ovr90', rank: 12 })).toBe('OVR 90~94 구간 12위');
    expect(groupRankLine({ group: 'ovr0', rank: 1234, rookie: 3 })).toBe(
      'OVR 90 미만 구간 1,234위 · 루키 3위',
    );
    expect(groupRankLine(undefined)).toBeNull();
  });

  it('루키면 루키 탭을, 아니면 내 구간 탭을 연다', () => {
    expect(groupRankTab({ group: 'ovr95', rank: 2, rookie: 1 })).toBe('rookie');
    expect(groupRankHof({ group: 'ovr95', rank: 2 }, 3)).toEqual({
      tab: 'teams',
      team: null,
      season: 3,
      teamSort: 'rating',
      teamGroup: 'ovr95',
    });
  });

  it('밸런스 rankGroupsOpen 0이면 닫힌다', () => {
    expect(rankGroupsOpen({ rankGroupsOpen: 1 } as never)).toBe(true);
    expect(rankGroupsOpen({ rankGroupsOpen: 0 } as never)).toBe(false);
  });

  it('GA4: 탭 보기는 탭마다 한 번, 줄 누름은 곳과 함께 보낸다', () => {
    expect(funnelParams({ kind: 'rank_group', group: 'rookie', from: 'tab' })).toEqual({
      name: 'rank_group_view',
      params: { group: 'rookie' },
      once: 'rank_group:rookie',
    });
    expect(funnelParams({ kind: 'rank_group', group: 'ovr90', from: 'home' })).toEqual({
      name: 'group_rank_click',
      params: { group: 'ovr90', place: 'home' },
    });
    expect(funnelParams({ kind: 'rank_group', group: 'x' as never, from: 'tab' })).toBeNull();
  });
});
