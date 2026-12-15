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

// ───────── T-11-950 새 구단주 신규 환영 길드 추천(기본 꺼짐, 웹 · 앱 공용) ─────────
// 12-15 운영: 길드 대부분이 바로 가입 · 신규 환영인데 새 구단주는 4%만 가입했다. 길드에 없고 첫 구단주 팀을 만든 지
// guildWelcomeDays(기본 7)일 안인 구단주 홈에 같은 카드를 보이고, 누르면 찾기 화면을 '신규 환영만'으로 연다.

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 신규 환영 추천 대상인가. firstTeamAt은 /v1/friends/pending?welcome=1이 길드원이 아닐 때만 싣는 첫 구단주 팀 시각이다
 * (undefined: 묻지 않음 · 길드원 · 실패, null: 팀 없음 → 둘 다 대상 아님).
 */
export function guildWelcomeEligible(
  firstTeamAt: string | null | undefined,
  values: { guildOpen?: number; guildWelcome?: number; guildWelcomeDays?: number },
  now: number,
): boolean {
  if (!firstTeamAt || !(values.guildOpen! >= 1) || !(values.guildWelcome! >= 1)) return false;
  const days = values.guildWelcomeDays! >= 1 ? values.guildWelcomeDays! : 7;
  const age = now - Date.parse(firstTeamAt);
  return age >= 0 && age <= days * DAY_MS;
}

/**
 * 홈 카드 종류. 실험(guildPromo) 대상이면 실험이 정하고(A군 'promo', B군 카드 없음), 실험 밖이면 신규 환영 대상일 때 'welcome'.
 * 실험 B군에 카드를 보이면 비교가 깨지므로 실험이 먼저다.
 */
export function guildHomeCard(
  arm: GuildPromoArm | null,
  welcome: boolean,
): 'promo' | 'welcome' | null {
  if (arm) return arm === 'a' ? 'promo' : null;
  return welcome ? 'welcome' : null;
}

/** 홈 카드를 누른 뒤 찾기 화면이 그려질 때까지 기다리는 상한(길드 상태를 늦게 받아도 놓치지 않게 넉넉히). */
export const GUILD_WELCOME_NEXT_MS = 60_000;
let welcomeAt = 0;
/** 다음에 여는 길드 찾기 화면을 '신규 환영만'으로 시작한다(홈 카드가 길드 화면으로 옮기기 직전에 부른다). */
export function openGuildWelcomeNext(now = Date.now()): void {
  welcomeAt = now;
}
/**
 * 찾기 화면이 처음 그려질 때 읽는다. 카드를 누른 지 GUILD_WELCOME_NEXT_MS 안이면 참이고, 이번 그리기가 끝난 뒤(다음 틱) 지운다.
 * 같은 그리기 안에서 두 번 불려도(React StrictMode의 초기값 함수) 같은 값을 준다.
 */
export function takeGuildWelcomeNext(now = Date.now()): boolean {
  const on = welcomeAt > 0 && now - welcomeAt >= 0 && now - welcomeAt <= GUILD_WELCOME_NEXT_MS;
  if (on) setTimeout(() => (welcomeAt = 0), 0);
  return on;
}
