import { afterEach, describe, expect, it } from 'vitest';
import {
  passEntryOpen,
  passRewardBetween,
  passSaleOpen,
  passSaleSeason,
  passSeasonFor,
  passRewardTotal,
  passTierOf,
  SEASON_PASS_TIERS,
  SEASON_PASS_TIERS_S3,
  tiersFor,
} from './season-pass-rules';
import { applySeasonSchedule, closeSeasonSchedule } from './service-seasons';

describe('T-11-511 시즌 패스 규칙', () => {
  afterEach(() => applySeasonSchedule([]));

  it('은퇴 수로 열린 단계 수(1단계는 사면 바로 열린다)', () => {
    for (const season of [2, 3]) {
      expect(passTierOf(0, season)).toBe(1);
      expect(passTierOf(4, season)).toBe(4);
      expect(passTierOf(25, season)).toBe(11);
      expect(passTierOf(50, season)).toBe(SEASON_PASS_TIERS.length);
    }
  });

  it('(from, to] 단계 보상을 합친다', () => {
    expect(passRewardBetween(0, 4, 2)).toEqual({ reroll: 20, boost: 13, scout: 3 });
    expect(passRewardBetween(4, 4, 2)).toEqual({});
  });

  it('T-11-854 시즌 3부터 11단계 스카우트권 3 → 4장, 나머지 단계 · 필요 은퇴 수는 같다', () => {
    expect(tiersFor(2)).toBe(SEASON_PASS_TIERS);
    expect(tiersFor(3)).toBe(SEASON_PASS_TIERS_S3);
    expect(tiersFor(4)).toBe(SEASON_PASS_TIERS_S3);
    expect(SEASON_PASS_TIERS_S3.map((t) => t.need)).toEqual(SEASON_PASS_TIERS.map((t) => t.need));
    SEASON_PASS_TIERS_S3.forEach((t, i) =>
      expect(t.reward).toEqual(
        t.tier === 11 ? { scout: 4, boost: 10, rename: 1 } : SEASON_PASS_TIERS[i]!.reward,
      ),
    );
    expect(passRewardBetween(10, 11, 2)).toEqual({ scout: 3, boost: 10, rename: 1 });
    expect(passRewardBetween(10, 11, 3)).toEqual({ scout: 4, boost: 10, rename: 1 });
    expect(passRewardTotal(2)).toEqual({ reroll: 59, boost: 65, scout: 14, rename: 2 });
    expect(passRewardTotal(3)).toEqual({ reroll: 59, boost: 65, scout: 15, rename: 2 });
  });

  it('T-11-854 시즌 2 마감이 확정되면(잠금) 개막 시각에 시즌 3 패스를 팔기 시작한다', () => {
    applySeasonSchedule([
      {
        id: 1,
        startsAt: '2026-10-05T15:00:00.000Z',
        endsAt: '2026-10-30T15:00:00.000Z',
        retireAt: 45,
      },
      { id: 2, startsAt: '2026-10-30T15:00:00.000Z', endsAt: null, retireAt: 46 },
    ]);
    // 마감이 정해지기 전(게이지 잠금 전)에는 시즌 2를 판다.
    expect(passSaleSeason('2026-12-20T00:00:00.000Z')).toBe(2);
    // 12-24 잠금 때 서버가 시즌 2 마감 · 시즌 3 개막(12-26 00:00 KST)을 일정에 적는다.
    applySeasonSchedule(closeSeasonSchedule(2, '2026-12-25T15:00:00.000Z', true));
    expect(passSaleSeason('2026-12-24T00:00:00.000Z')).toBe(2);
    expect(passSaleSeason('2026-12-25T14:59:59.000Z')).toBe(2);
    expect(passSaleSeason('2026-12-25T15:00:00.000Z')).toBe(3);
    expect(passEntryOpen('2026-12-25T15:00:00.000Z', true)).toBe(true);
    // 시즌 2 패스를 가진 구단주가 마감 전에 한 번 더 사면 시즌 3 패스가 되고, 시즌 3 단계표를 따른다.
    expect(passSeasonFor('2026-12-24T00:00:00.000Z', [2])).toBe(3);
    expect(passSeasonFor('2026-12-26T00:00:00.000Z', [2])).toBe(3);
    expect(passSeasonFor('2026-12-26T00:00:00.000Z', [3])).toBe(4);
  });

  it('진행 중인 시즌을 팔고, 시즌 사이면 다음 시즌, 이미 가졌으면 그다음 시즌', () => {
    applySeasonSchedule([
      {
        id: 1,
        startsAt: '2026-10-05T15:00:00.000Z',
        endsAt: '2026-10-30T15:00:00.000Z',
        retireAt: 45,
      },
      { id: 2, startsAt: '2026-11-01T15:00:00.000Z', endsAt: null, retireAt: 46 },
    ]);
    // 시즌 1에는 팔지 않고, 그동안 화면 · 지급 기준은 시즌 2다.
    expect(passSaleOpen('2026-10-20T00:00:00.000Z')).toBe(false);
    expect(passSaleSeason('2026-10-20T00:00:00.000Z')).toBe(2);
    expect(passSaleOpen('2026-10-31T00:00:00.000Z')).toBe(true);
    expect(passSaleSeason('2026-10-31T00:00:00.000Z')).toBe(2);
    expect(passSeasonFor('2026-11-05T00:00:00.000Z', [2])).toBe(3);
  });

  it('T-11-519 패스 입구는 출시 뒤에도 시즌 2 일정이 들어와 개막해야 보인다', () => {
    // 시즌 2 일정을 아직 받지 못했으면 시즌 1이 이어지는 것으로 보고 숨긴다.
    expect(passEntryOpen('2026-11-05T00:00:00.000Z', true)).toBe(false);
    applySeasonSchedule([
      {
        id: 1,
        startsAt: '2026-10-05T15:00:00.000Z',
        endsAt: '2026-10-30T15:00:00.000Z',
        retireAt: 45,
      },
      { id: 2, startsAt: '2026-10-30T15:00:00.000Z', endsAt: null, retireAt: 46 },
    ]);
    expect(passEntryOpen('2026-10-30T14:59:59.000Z', true)).toBe(false);
    expect(passEntryOpen('2026-10-30T15:00:00.000Z', true)).toBe(true);
    expect(passEntryOpen('2026-10-30T15:00:00.000Z', false)).toBe(false);
  });
});
