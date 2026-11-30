// T-11-860f 길드 추천 카드 실험 배정 · 닫기, 길드 계측 이벤트 허용 목록.
import { beforeEach, describe, expect, it } from 'vitest';
import { setStorage } from '@offside/game/storage';
import { funnelParams } from './funnelEvents.js';
import {
  GUILD_PROMO_ID,
  GUILD_PROMO_NEW_MS,
  dismissGuildPromo,
  guildPromoArm,
  guildPromoArmOf,
  guildPromoDismissed,
} from './guildPromo.js';

const NOW = Date.parse('2026-12-01T00:00:00.000Z');
const ON = { guildOpen: 1, guildPromo: 1 };
const owner = (
  id: string,
  ageMs = 0,
  linked: { google?: boolean; apple?: boolean } = { google: true },
) => ({
  id,
  createdAt: new Date(NOW - ageMs).toISOString(),
  linked,
});

describe('guildPromoArm', () => {
  it('길드 · 실험이 켜진 가입 3일 안 로그인 구단주만 군을 받는다', () => {
    expect(guildPromoArm(owner('p1'), ON, NOW)).toBe(guildPromoArmOf('p1'));
    expect(guildPromoArm(owner('p1', 0, { apple: true }), ON, NOW)).toBe(guildPromoArmOf('p1'));
    expect(guildPromoArm(null, ON, NOW)).toBeNull();
    expect(guildPromoArm(owner('p1'), { guildOpen: 1, guildPromo: 0 }, NOW)).toBeNull();
    expect(guildPromoArm(owner('p1'), { guildOpen: 0, guildPromo: 1 }, NOW)).toBeNull();
    expect(guildPromoArm(owner('p1', 0, {}), ON, NOW)).toBeNull();
    expect(guildPromoArm(owner('p1', GUILD_PROMO_NEW_MS + 1), ON, NOW)).toBeNull();
    expect(guildPromoArm(owner('p1', -1000), ON, NOW)).toBeNull();
  });

  it('프로필마다 고정이고 대략 반씩 나뉜다', () => {
    const arms = Array.from({ length: 2000 }, (_, i) => guildPromoArmOf(`prf_${i}`));
    const a = arms.filter((x) => x === 'a').length;
    expect(a).toBeGreaterThan(900);
    expect(a).toBeLessThan(1100);
    expect(guildPromoArmOf('prf_7')).toBe(guildPromoArmOf('prf_7'));
  });
});

describe('guildPromo 닫기', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    setStorage({
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    });
  });
  it('닫으면 기기에 남는다', () => {
    expect(guildPromoDismissed()).toBe(false);
    dismissGuildPromo();
    expect(guildPromoDismissed()).toBe(true);
  });
  it('저장소가 던져도 닫지 않은 것으로 본다', () => {
    setStorage({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(() => dismissGuildPromo()).not.toThrow();
    expect(guildPromoDismissed()).toBe(false);
  });
});

describe('길드 계측 이벤트', () => {
  it('허용한 행동만 보내고 보기 · 노출은 실행마다 한 번', () => {
    expect(funnelParams({ kind: 'guild', action: 'view' })).toEqual({
      name: 'guild_view',
      params: {},
      once: 'guild:view',
    });
    expect(funnelParams({ kind: 'guild', action: 'join' })).toEqual({
      name: 'guild_join',
      params: {},
    });
    expect(funnelParams({ kind: 'guild', action: 'hack' as never })).toBeNull();
    expect(funnelParams({ kind: 'guild_exposure', group: 'b' })).toEqual({
      name: 'guild_exposure',
      params: { exp_id: GUILD_PROMO_ID, group: 'b' },
      once: 'guild:exposure',
    });
    expect(funnelParams({ kind: 'guild_exposure', group: 'c' as never })).toBeNull();
    expect(funnelParams({ kind: 'guild_promo', action: 'click' })).toEqual({
      name: 'guild_promo_click',
      params: { exp_id: GUILD_PROMO_ID },
    });
  });
});
