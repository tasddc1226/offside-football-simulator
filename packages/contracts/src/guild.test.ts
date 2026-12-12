import { describe, expect, it } from 'vitest';
import { BALANCE_SPEC } from './balance-spec.js';
import { GUILD_IDLE_DAYS, guildLaunchExempt, guildLaunchRule, guildWeekStart } from './guild.js';
import { GuildTidyBodySchema } from './guild-api.js';

// T-11-860i 길드 오픈 첫 주 예외(밸런스 guildLaunchWeek · guildLaunchJoinBy).
describe('guildLaunchRule', () => {
  it('KST 날짜 · 시각을 주 키와 UTC 마감으로 바꾼다', () => {
    expect(guildLaunchRule({ guildLaunchWeek: 20261207, guildLaunchJoinBy: 2026121004 })).toEqual({
      week: '2026-12-07',
      joinBy: '2026-12-09T19:00:00.000Z',
    });
    expect(guildWeekStart('2026-12-07')).toBe('2026-12-06T19:00:00.000Z');
  });

  it('비었거나 맞지 않으면 예외가 없다', () => {
    expect(guildLaunchRule({})).toBeNull();
    expect(guildLaunchRule({ guildLaunchWeek: 0, guildLaunchJoinBy: 0 })).toBeNull();
    expect(guildLaunchRule({ guildLaunchWeek: 20261208, guildLaunchJoinBy: 0 })).toBeNull();
    expect(guildLaunchRule({ guildLaunchWeek: 0, guildLaunchJoinBy: 2026121004 })).toBeNull();
    // 월요일이 아니다(12-08은 화요일).
    expect(
      guildLaunchRule({ guildLaunchWeek: 20261208, guildLaunchJoinBy: 2026121004 }),
    ).toBeNull();
    // 마감이 그 주 밖이다(시작 전 · 다음 주).
    expect(
      guildLaunchRule({ guildLaunchWeek: 20261207, guildLaunchJoinBy: 2026120704 }),
    ).toBeNull();
    expect(
      guildLaunchRule({ guildLaunchWeek: 20261207, guildLaunchJoinBy: 2026121405 }),
    ).toBeNull();
    // 시각이 24시 이상.
    expect(
      guildLaunchRule({ guildLaunchWeek: 20261207, guildLaunchJoinBy: 2026120924 }),
    ).toBeNull();
  });
});

describe('guildLaunchExempt', () => {
  const rule = guildLaunchRule({ guildLaunchWeek: 20261207, guildLaunchJoinBy: 2026121004 });
  const now = '2026-12-12T03:00:00.000Z'; // 12-12 12:00 KST, 첫 주 안

  it('12-10 04:00 KST 직전 가입은 인정, 직후는 아니다', () => {
    expect(guildLaunchExempt(rule, '2026-12-09T18:59:59.999Z', now)).toBe(true);
    expect(guildLaunchExempt(rule, '2026-12-09T19:00:00.000Z', now)).toBe(false);
  });

  it('첫 주가 지나면 예외가 없다', () => {
    expect(guildLaunchExempt(rule, '2026-12-08T03:00:00.000Z', '2026-12-13T19:00:00.000Z')).toBe(
      false,
    );
  });

  it('규칙이 없으면 예외가 없다', () => {
    expect(guildLaunchExempt(null, '2026-12-08T03:00:00.000Z', now)).toBe(false);
  });
});

// T-11-927 자리 정리 요청 · 밸런스 기본값.
describe('GuildTidyBodySchema', () => {
  const key = (i: number) => i.toString(16).padStart(16, '0');
  it('1~19개 키를 받고 겹친 키는 하나로 줄인다', () => {
    expect(GuildTidyBodySchema.parse({ keys: [key(1), key(1), key(2)] })).toEqual({
      keys: [key(1), key(2)],
    });
    expect(
      GuildTidyBodySchema.safeParse({ keys: Array.from({ length: 19 }, (_, i) => key(i)) }).success,
    ).toBe(true);
  });
  it('키 0개 · 20개 · 모양이 틀린 키는 받지 않는다', () => {
    expect(GuildTidyBodySchema.safeParse({ keys: [] }).success).toBe(false);
    expect(
      GuildTidyBodySchema.safeParse({ keys: Array.from({ length: 20 }, (_, i) => key(i)) }).success,
    ).toBe(false);
    expect(GuildTidyBodySchema.safeParse({ keys: ['nope'] }).success).toBe(false);
  });
  it('guildTidyOpen은 기본 0(꺼짐)이다', () => {
    expect(BALANCE_SPEC.guildTidyOpen.def).toBe(0);
    expect(GUILD_IDLE_DAYS).toBe(14);
  });
});
