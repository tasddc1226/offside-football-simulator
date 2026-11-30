import type { GuildMember } from '@offside/contracts';
import { describe, expect, it } from 'vitest';
import { setLocale } from '@offside/contracts/i18n';
import { en } from './i18n/en/index.js';
import { ja } from './i18n/ja/index.js';
import { zh } from './i18n/zh/index.js';
import { guildCreateBlockText, guildDateTime, guildRanked, guildSystemText } from './guildView.js';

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

describe('guildDateTime', () => {
  it('화면 언어 형식으로 그린다(영어 · 일본어 · 번체 중국어에 한국어가 남지 않는다)', () => {
    const at = '2026-12-14T12:00:00.000Z'; // 어느 시간대여도 14일
    try {
      expect(guildDateTime(at)).toMatch(/12월 14일/);
      for (const [lang, dict] of [
        ['en', en],
        ['ja', ja],
        ['zh', zh],
      ] as const) {
        setLocale(lang, dict);
        const text = guildDateTime(at);
        expect(text, lang).not.toMatch(/[가-힣]/);
        expect(text, lang).toMatch(/14/);
      }
    } finally {
      setLocale('ko');
    }
  });
});
