import { describe, expect, it } from 'vitest';
import { BALANCE_SPEC } from './balance-spec.js';
import {
  GUILD_IDLE_DAYS,
  GUILD_MISSIONS,
  guildBaseMembers,
  guildLaunchExempt,
  guildLaunchRule,
  guildLevelOf,
  guildMissionCap,
  guildMissionTargets,
  guildRankOrder,
  guildWeekScore,
  guildWeekStart,
  guildWeekXp,
  guildXpNext,
} from './guild.js';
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

// T-11-928 길드 레벨 · 주간 길드 순위.
describe('길드 레벨 · 주간 점수', () => {
  it('레벨은 누적 경험치 경계에서 오르고 Lv10이 끝이다', () => {
    expect(guildLevelOf(0)).toBe(1);
    expect(guildLevelOf(29)).toBe(1);
    expect(guildLevelOf(30)).toBe(2);
    expect(guildLevelOf(79)).toBe(2);
    expect(guildLevelOf(80)).toBe(3);
    expect(guildLevelOf(349)).toBe(5);
    expect(guildLevelOf(350)).toBe(6);
    expect(guildLevelOf(1299)).toBe(9);
    expect(guildLevelOf(1300)).toBe(10);
    expect(guildLevelOf(99_999)).toBe(10);
    expect(guildXpNext(0)).toBe(30);
    expect(guildXpNext(30)).toBe(80);
    expect(guildXpNext(1299)).toBe(1300);
    expect(guildXpNext(1300)).toBeNull();
  });

  it('주간 경험치는 10 × 단계 + 참여 인원(10명까지), 주 최대 40', () => {
    expect(guildWeekXp(0, 0)).toBe(0);
    expect(guildWeekXp(0, 1)).toBe(1);
    expect(guildWeekXp(1, 1)).toBe(11);
    expect(guildWeekXp(2, 3)).toBe(23);
    expect(guildWeekXp(3, 10)).toBe(40);
    expect(guildWeekXp(3, 18)).toBe(40);
  });

  /** n명이 저마다 상한까지 채운(참여 n명) 주의 점수. */
  const full = (mission: (typeof GUILD_MISSIONS)[number], n: number, active = n) => {
    const targets = guildMissionTargets(mission, n);
    const progress = Math.min(targets[2], guildMissionCap(targets) * Math.min(n, active));
    return guildWeekScore({ progress, target: targets[2], active, baseMembers: n });
  };

  it('미션 4종 × 인원별 최고점: 1명 200~230, 3명 600~690, 5 · 10명 1000, 20명은 10명 참여 + 3단계로 1000', () => {
    expect(full('seasons', 1)).toBe(200);
    expect(full('retire', 1)).toBe(200);
    expect(full('legend', 1)).toBe(230);
    expect(full('positions', 1)).toBe(230);
    expect(full('seasons', 3)).toBe(600);
    expect(full('retire', 3)).toBe(600);
    expect(full('legend', 3)).toBe(690);
    expect(full('positions', 3)).toBe(690);
    for (const m of GUILD_MISSIONS) {
      expect(full(m, 5)).toBe(1000);
      expect(full(m, 10)).toBe(1000);
      expect(full(m, 20, 10)).toBe(1000);
      // 20명 길드에 5명만 움직이면 참여 분모 10의 절반.
      expect(full(m, 20, 5)).toBe(600 + 200);
    }
  });

  it('진행은 3단계 목표에서, 참여는 분모(5~10명)에서 멈춘다', () => {
    expect(guildWeekScore({ progress: 9999, target: 300, active: 99, baseMembers: 3 })).toBe(1000);
    expect(guildWeekScore({ progress: 0, target: 300, active: 0, baseMembers: 20 })).toBe(0);
    // 분모는 목표를 굳힐 때의 인원 — 18명이면 10, 7명이면 7.
    expect(guildWeekScore({ progress: 0, target: 1, active: 5, baseMembers: 18 })).toBe(200);
    expect(guildWeekScore({ progress: 0, target: 1, active: 5, baseMembers: 7 })).toBe(285);
    expect(guildWeekScore({ progress: 1, target: 3, active: 0, baseMembers: 5 })).toBe(200);
  });

  it('순위는 표준 순위(1 · 1 · 3)이고 해산 · 숨김 · 0점은 0(순위 없음)이다', () => {
    expect(
      guildRankOrder([
        { score: 600, ranked: true },
        { score: 1000, ranked: true },
        { score: 1000, ranked: true },
        { score: 900, ranked: false },
        { score: 0, ranked: true },
        { score: 200, ranked: true },
      ]),
    ).toEqual([3, 1, 1, 0, 0, 4]);
    expect(guildRankOrder([])).toEqual([]);
  });

  it('옛 주의 목표 인원 역산: 은퇴 미션은 정확히, 레전드는 마감 인원에 가까운 값', () => {
    for (let m = 5; m <= 20; m++)
      expect(guildBaseMembers('retire', guildMissionTargets('retire', m)[2], m + 2)).toBe(m);
    // 레전드 3단계 6은 7 · 8명이 같다 — 마감 9명이면 8.
    expect(guildMissionTargets('legend', 7)[2]).toBe(6);
    expect(guildMissionTargets('legend', 8)[2]).toBe(6);
    expect(guildBaseMembers('legend', 6, 9)).toBe(8);
    expect(guildBaseMembers('legend', 6, 3)).toBe(7);
    // 1~5명은 5명 목표.
    expect(guildBaseMembers('seasons', 300, 2)).toBe(5);
    // 맞는 인원이 없으면 마감 인원을 5~20으로 묶는다.
    expect(guildBaseMembers('seasons', 7, 30)).toBe(20);
  });
});
