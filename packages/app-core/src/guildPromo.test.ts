// T-11-860f 길드 추천 카드 실험 배정 · 닫기, 길드 계측 이벤트 허용 목록.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setStorage } from '@offside/game/storage';
import { funnelParams } from './funnelEvents.js';
import {
  GUILD_PROMO_ID,
  GUILD_PROMO_NEW_MS,
  GUILD_WELCOME_NEXT_MS,
  dismissGuildPromo,
  guildHomeCard,
  guildPromoArm,
  guildPromoArmOf,
  guildPromoDismissed,
  guildWelcomeEligible,
  openGuildWelcomeNext,
  takeGuildWelcomeNext,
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

// T-11-950 새 구단주 신규 환영 길드 추천.
describe('guildWelcomeEligible', () => {
  const W = { guildOpen: 1, guildWelcome: 1, guildWelcomeDays: 7 };
  const at = (ageMs: number) => new Date(NOW - ageMs).toISOString();
  const DAY = 24 * 60 * 60 * 1000;
  it('켜져 있고 첫 구단주 팀을 만든 지 대상 일수 안이면 참', () => {
    expect(guildWelcomeEligible(at(0), W, NOW)).toBe(true);
    expect(guildWelcomeEligible(at(7 * DAY), W, NOW)).toBe(true);
    expect(guildWelcomeEligible(at(7 * DAY + 1), W, NOW)).toBe(false);
    expect(guildWelcomeEligible(at(-1000), W, NOW)).toBe(false);
    expect(guildWelcomeEligible(at(10 * DAY), { ...W, guildWelcomeDays: 14 }, NOW)).toBe(true);
  });
  it('꺼져 있거나 팀이 없거나 묻지 않았으면(길드원) 거짓', () => {
    expect(guildWelcomeEligible(at(0), { ...W, guildWelcome: 0 }, NOW)).toBe(false);
    expect(guildWelcomeEligible(at(0), { ...W, guildOpen: 0 }, NOW)).toBe(false);
    expect(guildWelcomeEligible(null, W, NOW)).toBe(false);
    expect(guildWelcomeEligible(undefined, W, NOW)).toBe(false);
  });
});

describe('guildHomeCard', () => {
  it('실험 대상이면 실험이 정하고(B군은 신규 환영이어도 카드 없음), 실험 밖이면 신규 환영', () => {
    expect(guildHomeCard('a', false)).toBe('promo');
    expect(guildHomeCard('a', true)).toBe('promo');
    expect(guildHomeCard('b', true)).toBeNull();
    expect(guildHomeCard(null, true)).toBe('welcome');
    expect(guildHomeCard(null, false)).toBeNull();
  });
});

describe('찾기 화면 신규 환영만으로 열기', () => {
  it('카드를 누른 뒤 처음 그릴 때만 켜지고, 같은 그리기 안의 두 번째 호출도 같다', () => {
    vi.useFakeTimers();
    try {
      expect(takeGuildWelcomeNext(NOW)).toBe(false);
      openGuildWelcomeNext(NOW);
      expect(takeGuildWelcomeNext(NOW + 10)).toBe(true);
      expect(takeGuildWelcomeNext(NOW + 10)).toBe(true);
      vi.runAllTimers();
      expect(takeGuildWelcomeNext(NOW + 20)).toBe(false);
      openGuildWelcomeNext(NOW);
      expect(takeGuildWelcomeNext(NOW + GUILD_WELCOME_NEXT_MS + 1)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('신규 환영 카드 계측', () => {
  it('길드 행동 목록으로 노출 · 누름 · 닫음을 보낸다', () => {
    expect(funnelParams({ kind: 'guild', action: 'welcome_view' })).toEqual({
      name: 'guild_welcome_view',
      params: {},
    });
    expect(funnelParams({ kind: 'guild', action: 'welcome_click' })).toEqual({
      name: 'guild_welcome_click',
      params: {},
    });
    expect(funnelParams({ kind: 'guild', action: 'welcome_dismiss' })?.name).toBe(
      'guild_welcome_dismiss',
    );
  });
});
