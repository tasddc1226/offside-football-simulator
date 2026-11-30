import type { GuildMember } from '@offside/contracts';
import { describe, expect, it } from 'vitest';
import {
  guildCreateBlockText,
  guildMissionRatio,
  guildMissionText,
  guildRanked,
  guildRewardItems,
  guildStageRewardLines,
  guildSystemText,
} from './guildView.js';

const member = (key: string, name: string, ovr: number | null, joinedAt: string): GuildMember => ({
  key,
  name,
  role: 'member',
  joinedAt,
  active: true,
  tier: null,
  team:
    ovr === null ? null : { id: `t${key}`, name: `${name} FC`, logo: null, ovr, rating: ovr * 10 },
  profileTeamId: null,
});

describe('T-11-860 길드 화면 규칙', () => {
  const ms = [
    member('a', '다', 80, '2026-12-01T00:00:00.000Z'),
    member('b', '가', null, '2026-11-01T00:00:00.000Z'),
    member('c', '나', 85, '2026-12-02T00:00:00.000Z'),
    member('d', '라', 80, '2026-12-03T00:00:00.000Z'),
  ];

  it('팀이 있는 사람만 순위를 매기고(같으면 같은 순위), 팀이 없으면 순위 없이 아래에', () => {
    expect(guildRanked(ms, 'ovr').map((r) => [r.member.key, r.rank])).toEqual([
      ['c', 1],
      ['a', 2],
      ['d', 2],
      ['b', null],
    ]);
    expect(guildRanked(ms, 'joined').map((r) => [r.member.key, r.rank])).toEqual([
      ['b', null],
      ['a', null],
      ['c', null],
      ['d', null],
    ]);
  });

  it('알림 줄 · 만들기 막힘 문장', () => {
    expect(guildSystemText({ kind: 'join', name: '가' })).toBe('가님이 길드에 들어왔어요');
    expect(guildSystemText({ kind: 'leave', name: null })).toBe('구단주님이 길드를 떠났어요');
    expect(guildSystemText({ kind: 'retire', name: '가', player: '손', tier: 'icon' })).toBe(
      '가님의 손 선수가 아이콘으로 은퇴했어요',
    );
    expect(guildSystemText({ kind: 'retire', name: '가', player: null, tier: 'legend' })).toBe(
      '가님의 선수가 레전드로 은퇴했어요',
    );
    expect(guildCreateBlockText(null)).toBeNull();
    expect(guildCreateBlockText('careers')).toContain('3개');
  });
});

describe('길드 주간 미션 문구 (T-11-860e)', () => {
  it('보상 묶음 · 단계 보상 · 진행 비율', () => {
    expect(guildRewardItems({ scout: 1, reroll: 2 })).toBe('프리미엄 스카우트권 1장 · 리롤권 2장');
    expect(guildRewardItems({ scout: 0, reroll: 1 })).toBe('리롤권 1장');
    expect(guildStageRewardLines()).toEqual([
      '1단계 보상: 프리미엄 스카우트권 1장',
      '2단계 보상: 프리미엄 스카우트권 1장 · 리롤권 1장',
      '3단계 보상: 프리미엄 스카우트권 1장 · 리롤권 2장',
    ]);
    expect(guildMissionRatio(30, [10, 20, 40])).toBe(0.75);
    expect(guildMissionRatio(99, [10, 20, 40])).toBe(1);
    expect(guildMissionText('legend').name).toBe('레전드 은퇴');
    expect(guildSystemText({ kind: 'mission', stage: 2 })).toContain('2단계');
  });
});
