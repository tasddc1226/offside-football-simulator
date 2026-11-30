// ───────── T-11-860f 길드 추천 카드 노출 실험(기본 꺼짐, 웹 · 앱 공용) ─────────
// 가입 3일 안의 로그인 구단주를 프로필 해시로 반씩 나눠 A군 홈에만 길드 추천 카드를 보인다. B군은 카드 없이 같은 계측만 남긴다
// (가입 여부와 상관없이 A군 전체 vs B군 전체를 비교, ITT). 길드 메뉴는 둘 다 열려 있다. 기획 docs/tracking/guild-community-plan.md 2.2.
import { storage } from '@offside/game/storage';
import { GUILD_PROMO_ID } from './funnelEvents.js';
import { fnv1a } from './retireExperiment.js';

/** 실험 이름(funnelEvents.ts에 둔다). 다음 실험은 이름을 바꿔 배정을 새로 섞는다. 계측의 exp_id로도 보낸다. */
export { GUILD_PROMO_ID };
/** 가입 뒤 이만큼 안의 구단주만 실험에 든다. */
export const GUILD_PROMO_NEW_MS = 3 * 24 * 60 * 60 * 1000;
/** 카드를 닫았다는 기기 표시(다시 보이지 않는다). */
export const GUILD_PROMO_DISMISS_KEY = 'ft_guild_promo_off';

export type GuildPromoArm = 'a' | 'b';

/** 군 해시. 프로필마다 50:50으로 고정이다(웹 · 앱 같은 값). */
export const guildPromoArmOf = (profileId: string): GuildPromoArm =>
  fnv1a(`${GUILD_PROMO_ID}:arm:${profileId}`) % 2 === 0 ? 'a' : 'b';

/**
 * 실험 배정. 길드가 열려 있고(guildOpen) 실험이 켜져 있고(guildPromo) 로그인 구단주이며 프로필을 만든 지 3일 안이면 군을,
 * 아니면 null(실험 밖, 카드 · 계측 없음)을 돌려준다.
 */
export function guildPromoArm(
  profile: { id: string; createdAt: string; linked: { google?: unknown; apple?: unknown } } | null,
  values: { guildOpen?: number; guildPromo?: number },
  now: number,
): GuildPromoArm | null {
  if (!profile || !(values.guildOpen! >= 1) || !(values.guildPromo! >= 1)) return null;
  if (!profile.linked.google && !profile.linked.apple) return null;
  const age = now - Date.parse(profile.createdAt);
  if (!(age >= 0 && age <= GUILD_PROMO_NEW_MS)) return null;
  return guildPromoArmOf(profile.id);
}

/** 이 기기에서 카드를 닫았나. 저장소를 못 읽으면 닫지 않은 것으로 본다. */
export function guildPromoDismissed(): boolean {
  try {
    return storage().getItem(GUILD_PROMO_DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

/** 카드를 닫는다(이 기기에서 다시 보이지 않는다). */
export function dismissGuildPromo(): void {
  try {
    storage().setItem(GUILD_PROMO_DISMISS_KEY, '1');
  } catch {
    // 저장소를 못 쓰면 이번 화면에서만 닫힌다.
  }
}
