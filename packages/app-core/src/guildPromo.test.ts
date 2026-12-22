// T-11-860f 길드 추천 카드 실험 배정 · 닫기, 길드 계측 이벤트 허용 목록.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setStorage } from '@offside/game/storage';
import type { GuildCard } from './api/guild.js';
import { funnelParams, guildWelcomeFailReason, guildWelcomeRetryable } from './funnelEvents.js';
import {
  GUILD_PROMO_ID,
  GUILD_PROMO_NEW_MS,
  GUILD_WELCOME_DAILY,
  GUILD_WELCOME_MAX_DAYS,
  GUILD_WELCOME_NEXT_MS,
  GUILD_WELCOME_SNOOZE_MS,
  dismissGuildPromo,
  fetchWelcomeGuild,
  guildWelcomeCapAllows,
  guildWelcomeMode,
  noteGuildWelcomeShown,
  snoozeGuildWelcome,
  welcomeGuildsOf,
  guildHomeCard,
  guildPromoArm,
  guildPromoArmOf,
  guildPromoDismissed,
  guildWelcomeEligible,
  openGuildWelcomeNext,
  takeGuildWelcomeNext,
} from './guildPromo.js';

const fetchGuilds = vi.hoisted(() => vi.fn());
vi.mock('./api/guild.js', () => ({ fetchGuilds }));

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

// ───────── T-11-981 추천 길드 한 곳 + 바로 가입 + 노출 제한 ─────────

const guild = (id: string, over: Partial<GuildCard> = {}): GuildCard => ({
  id,
  name: id,
  emblem: { shape: 's', pattern: 'plain', text: 'FC', bg: '#1c4a35', fg: '#f0b437' },
  intro: '',
  lang: 'ko',
  joinMode: 'open',
  welcomeNew: true,
  members: 5,
  max: 20,
  active: 3,
  ...over,
});
const list = (items: GuildCard[], open = true) => ({
  ok: true,
  data: { open, items, more: false },
});

describe('guildWelcomeMode', () => {
  it('0 끔 · 1 옛 카드 · 2 바로 가입 카드', () => {
    expect(guildWelcomeMode({})).toBe(0);
    expect(guildWelcomeMode({ guildWelcome: 0 })).toBe(0);
    expect(guildWelcomeMode({ guildWelcome: 1 })).toBe(1);
    expect(guildWelcomeMode({ guildWelcome: 2 })).toBe(2);
  });
});

describe('추천 길드 고르기', () => {
  beforeEach(() => fetchGuilds.mockReset());

  it('바로 가입 · 신규 환영 · 빈자리 · 가려지지 않은 길드만 목록 순서대로 남긴다', () => {
    const items = [
      guild('apply', { joinMode: 'apply' }),
      guild('invite', { joinMode: 'invite' }),
      guild('plain', { welcomeNew: false }),
      guild('full', { members: 20 }),
      guild('hidden', { name: null }),
      guild('a'),
      guild('b'),
    ];
    expect(welcomeGuildsOf(items).map((g) => g.id)).toEqual(['a', 'b']);
  });

  it('내 언어의 신규 환영 첫 쪽에서 첫 길드를 고른다(요청 한 번)', async () => {
    fetchGuilds.mockResolvedValueOnce(list([guild('apply', { joinMode: 'apply' }), guild('ja1')]));
    expect((await fetchWelcomeGuild('ja'))?.id).toBe('ja1');
    expect(fetchGuilds.mock.calls).toEqual([[{ lang: 'ja', welcome: true }]]);
  });

  it('내 언어에 없으면 모든 언어에서 한 번 더 찾고, 거기도 없으면 null', async () => {
    fetchGuilds
      .mockResolvedValueOnce(list([guild('full', { members: 20 })]))
      .mockResolvedValueOnce(list([guild('en1', { lang: 'en' })]));
    expect((await fetchWelcomeGuild('ko'))?.id).toBe('en1');
    expect(fetchGuilds.mock.calls).toEqual([
      [{ lang: 'ko', welcome: true }],
      [{ lang: undefined, welcome: true }],
    ]);
    fetchGuilds.mockReset();
    fetchGuilds.mockResolvedValue(list([]));
    expect(await fetchWelcomeGuild('ko')).toBeNull();
    expect(fetchGuilds).toHaveBeenCalledTimes(2);
  });

  it('실패하거나 길드가 닫혀 있으면 더 묻지 않고 null', async () => {
    fetchGuilds.mockResolvedValueOnce({ ok: false, error: { message: 'x' } });
    expect(await fetchWelcomeGuild('ko')).toBeNull();
    fetchGuilds.mockResolvedValueOnce(list([guild('a')], false));
    expect(await fetchWelcomeGuild('ko')).toBeNull();
    expect(fetchGuilds).toHaveBeenCalledTimes(2);
  });
});

describe('신규 환영 카드 노출 제한', () => {
  const DAY = 24 * 60 * 60 * 1000;
  // 기기 시각 기준 하루라 로컬 정오로 잡는다(시간대와 상관없이 같은 날).
  const T0 = new Date(2026, 11, 22, 12).getTime();
  beforeEach(() => {
    const mem = new Map<string, string>();
    setStorage({
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => void mem.set(k, v),
    });
  });

  it('하루 세 번까지만 보이고, 그날 처음 보일 때만 노출 계측을 보낸다', () => {
    expect(guildWelcomeCapAllows(T0)).toBe(true);
    expect(noteGuildWelcomeShown(T0)).toBe(true);
    for (let i = 1; i < GUILD_WELCOME_DAILY; i++) {
      expect(guildWelcomeCapAllows(T0 + i)).toBe(true);
      expect(noteGuildWelcomeShown(T0 + i)).toBe(false);
    }
    expect(guildWelcomeCapAllows(T0 + 1000)).toBe(false);
    // 다음 날 다시 보이고 계측도 다시 한 번.
    expect(guildWelcomeCapAllows(T0 + DAY)).toBe(true);
    expect(noteGuildWelcomeShown(T0 + DAY)).toBe(true);
  });

  it('닫으면 3일 숨기고 그 뒤 다시 보인다', () => {
    noteGuildWelcomeShown(T0);
    snoozeGuildWelcome(T0);
    expect(guildWelcomeCapAllows(T0 + 1)).toBe(false);
    expect(guildWelcomeCapAllows(T0 + GUILD_WELCOME_SNOOZE_MS - 1)).toBe(false);
    expect(guildWelcomeCapAllows(T0 + GUILD_WELCOME_SNOOZE_MS)).toBe(true);
  });

  it('보인 날이 7일이면 그만 보인다(마지막 날은 세 번까지 그대로)', () => {
    for (let d = 0; d < GUILD_WELCOME_MAX_DAYS; d++) {
      expect(guildWelcomeCapAllows(T0 + d * DAY)).toBe(true);
      noteGuildWelcomeShown(T0 + d * DAY);
    }
    expect(guildWelcomeCapAllows(T0 + (GUILD_WELCOME_MAX_DAYS - 1) * DAY + 1)).toBe(true);
    expect(guildWelcomeCapAllows(T0 + GUILD_WELCOME_MAX_DAYS * DAY)).toBe(false);
    expect(guildWelcomeCapAllows(T0 + 30 * DAY)).toBe(false);
  });

  it('저장값이 깨졌거나 저장소를 못 써도 보이고, 이번 실행 동안은 제한과 하루 한 번 계측이 지켜진다', () => {
    setStorage({
      getItem: () => '{"day":3,"n":"x"',
      setItem: () => {
        throw new Error('quota');
      },
    });
    expect(guildWelcomeCapAllows(T0)).toBe(true);
    expect(noteGuildWelcomeShown(T0)).toBe(true);
    for (let i = 1; i < GUILD_WELCOME_DAILY; i++) expect(noteGuildWelcomeShown(T0 + i)).toBe(false);
    expect(guildWelcomeCapAllows(T0 + 1000)).toBe(false);
    expect(() => snoozeGuildWelcome(T0)).not.toThrow();
    expect(guildWelcomeCapAllows(T0 + 2 * 24 * 60 * 60 * 1000)).toBe(false);
    // 저장이 다시 되면 기기 기록으로 돌아간다.
    const mem = new Map<string, string>();
    setStorage({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) });
    snoozeGuildWelcome(T0);
    expect(mem.has('ft_guild_welcome_cap')).toBe(true);
  });
});

describe('바로 가입 계측', () => {
  it('성공은 guild_welcome_join, 실패는 사유를 허용 목록으로 접어 guild_welcome_join_fail', () => {
    expect(funnelParams({ kind: 'guild', action: 'welcome_join' })).toEqual({
      name: 'guild_welcome_join',
      params: {},
    });
    expect(funnelParams({ kind: 'guild_welcome_fail', reason: 'GUILD_FULL' })).toEqual({
      name: 'guild_welcome_join_fail',
      params: { reason: 'full' },
    });
    expect(guildWelcomeFailReason('GUILD_COOLDOWN')).toBe('cooldown');
    expect(guildWelcomeFailReason('GUILD_BANNED')).toBe('banned');
    expect(guildWelcomeFailReason('GUILD_JOINED')).toBe('joined');
    expect(guildWelcomeFailReason('GOOGLE_LOGIN_REQUIRED')).toBe('login');
    expect(guildWelcomeFailReason('GUILD_NOT_FOUND')).toBe('gone');
    expect(guildWelcomeFailReason('applied')).toBe('applied');
    expect(guildWelcomeFailReason('NETWORK_ERROR')).toBe('network');
    expect(guildWelcomeFailReason('toString')).toBe('other');
    expect(guildWelcomeFailReason(undefined)).toBe('other');
    // 다시 눌러도 같은 실패는 버튼을 잠근다(같은 실패 계측이 반복되지 않게).
    expect(guildWelcomeRetryable('NETWORK_ERROR')).toBe(true);
    expect(guildWelcomeRetryable('SOMETHING_NEW')).toBe(true);
    expect(guildWelcomeRetryable('GUILD_FULL')).toBe(false);
    expect(guildWelcomeRetryable('GUILD_COOLDOWN')).toBe(false);
  });
});
