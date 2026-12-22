// ───────── T-11-860f 길드 추천 카드 노출 실험(기본 꺼짐, 웹 · 앱 공용) ─────────
// 가입 3일 안의 로그인 구단주를 프로필 해시로 반씩 나눠 A군 홈에만 길드 추천 카드를 보인다. B군은 카드 없이 같은 계측만 남긴다
// (가입 여부와 상관없이 A군 전체 vs B군 전체를 비교, ITT). 길드 메뉴는 둘 다 열려 있다. 기획 docs/tracking/guild-community-plan.md 2.2.
import { GUILD_LANGS, type GuildLang } from '@offside/contracts/guild';
import { getLocale } from '@offside/contracts/i18n';
import { storage } from '@offside/game/storage';
import { fetchGuilds, type GuildCard } from './api/guild.js';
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
 * 신규 환영 추천 대상인가. firstTeamAt은 /v1/friends/pending이 길드원이 아닐 때만 싣는 첫 구단주 팀 시각이다
 * (undefined: 길드원 · 실패, null: 팀 없음 → 둘 다 대상 아님).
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

// ───────── T-11-981 신규 환영 카드 2차: 추천 길드 한 곳 + 바로 가입 + 노출 제한(guildWelcome 2) ─────────
// 12-15~21 운영: 카드는 1인당 21번 보였는데 6.6%만 눌렀고 7일 안 가입률은 6.7% 그대로였다. 카드가 길드 화면만 열어 가입은 거기서
// 다시 골라야 했다. 2면 카드가 바로 가입할 수 있는 신규 환영 길드 한 곳을 보이고 그 자리에서 가입시킨다. 노출은 기기에서 줄인다.

/** 신규 환영 카드 방식. 0 끔, 1 길드 찾기로 보내는 옛 카드, 2 추천 길드 + 바로 가입. */
export const guildWelcomeMode = (values: { guildWelcome?: number }): 0 | 1 | 2 =>
  values.guildWelcome! >= 2 ? 2 : values.guildWelcome! >= 1 ? 1 : 0;

/** 목록에서 카드에 올릴 길드만 순서대로 고른다: 바로 가입 · 신규 환영 · 빈자리 · 가려지지 않은 이름. */
export const welcomeGuildsOf = (items: readonly GuildCard[]): GuildCard[] =>
  items.filter(
    (g) => g.joinMode === 'open' && g.welcomeNew && g.members < g.max && g.name !== null,
  );

/**
 * 추천 길드. 찾기 화면의 '신규 환영만' 첫 쪽(최근 활동 순, 서버 엣지 캐시 · 메모 1분)을 그대로 읽어 첫 길드를 준다 — 카드에서
 * '다른 길드 보기'로 넘어가면 같은 메모를 써서 다시 부르지 않는다. 내 언어 길드가 없으면 모든 언어에서 한 번 더 찾는다.
 * 없거나 실패면 null(카드를 그리지 않는다).
 */
export async function fetchWelcomeGuild(locale: string = getLocale()): Promise<GuildCard | null> {
  const lang = (GUILD_LANGS as readonly string[]).includes(locale) ? (locale as GuildLang) : null;
  for (const l of lang ? [lang, undefined] : [undefined]) {
    const r = await fetchGuilds({ lang: l, welcome: true });
    if (!r.ok || !r.data.open) return null;
    const [first] = welcomeGuildsOf(r.data.items);
    if (first) return first;
  }
  return null;
}

/** 노출 기록(기기). day: 마지막으로 보인 날, n: 그날 보인 횟수, days: 보인 날 수, until: 닫아서 숨기는 끝 시각. */
export const GUILD_WELCOME_CAP_KEY = 'ft_guild_welcome_cap';
/** 하루에 보이는 횟수(홈을 열 때마다 한 번). */
export const GUILD_WELCOME_DAILY = 3;
/** 닫으면 숨기는 기간. */
export const GUILD_WELCOME_SNOOZE_MS = 3 * DAY_MS;
/** 보이는 날 수 상한. */
export const GUILD_WELCOME_MAX_DAYS = 7;

type WelcomeCap = { day: string; n: number; days: number; until: number };
const dayKey = (now: number) => {
  const d = new Date(now);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
const int = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0);
/** 저장소에 적지 못한 기록. 저장이 막힌 기기에서도 이번 실행 동안은 제한과 하루 한 번 계측이 지켜지게 한다. */
let unsavedCap: WelcomeCap | null = null;
function readCap(): WelcomeCap {
  if (unsavedCap) return unsavedCap;
  try {
    const raw: unknown = JSON.parse(storage().getItem(GUILD_WELCOME_CAP_KEY) || 'null');
    const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    return {
      day: typeof o.day === 'string' ? o.day : '',
      n: int(o.n),
      days: int(o.days),
      until: int(o.until),
    };
  } catch {
    return { day: '', n: 0, days: 0, until: 0 };
  }
}
function writeCap(cap: WelcomeCap): void {
  try {
    storage().setItem(GUILD_WELCOME_CAP_KEY, JSON.stringify(cap));
    unsavedCap = null;
  } catch {
    unsavedCap = cap;
  }
}

/** 지금 카드를 보여도 되는가: 닫은 지 3일 안이 아니고, 오늘 3번을 채우지 않았고, 새 날이면 보인 날이 7일 미만. */
export function guildWelcomeCapAllows(now: number): boolean {
  const cap = readCap();
  if (cap.until > now) return false;
  return cap.day === dayKey(now) ? cap.n < GUILD_WELCOME_DAILY : cap.days < GUILD_WELCOME_MAX_DAYS;
}

/** 카드가 한 번 보였다고 적는다. 오늘 처음이면 true(노출 계측은 이때만 보낸다). */
export function noteGuildWelcomeShown(now: number): boolean {
  const cap = readCap();
  const today = dayKey(now);
  const first = cap.day !== today;
  writeCap(first ? { ...cap, day: today, n: 1, days: cap.days + 1 } : { ...cap, n: cap.n + 1 });
  return first;
}

/** 카드를 닫는다(3일 뒤 다시 보일 수 있다). */
export function snoozeGuildWelcome(now: number): void {
  writeCap({ ...readCap(), until: now + GUILD_WELCOME_SNOOZE_MS });
}
