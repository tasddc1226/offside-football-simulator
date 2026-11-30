/**
 * T-11-860 길드(구단주 모임) 한도 · 규칙. zod가 없는 서브패스(`@offside/contracts/guild`)라 웹 · 앱 번들과 서버가 같은 값을
 * 쓴다. 기획: docs/tracking/guild-community-plan.md(3장 길드 · 11장 결정).
 */
import type { TeamLogo } from './team-logo.js';

/** 길드 인원 상한(1차). */
export const GUILD_MAX_MEMBERS = 20;
/** 부길드장 최대 수. */
export const GUILD_MAX_OFFICERS = 2;
/** 길드 이름 길이(자). */
export const GUILD_NAME_MIN = 2;
export const GUILD_NAME_MAX = 12;
/** 소개 한 줄 길이(자). */
export const GUILD_INTRO_MAX = 40;
/** 초대 코드 길이. */
export const GUILD_CODE_LEN = 6;
/** 초대 코드 글자(헷갈리는 0 · O · 1 · I · L 뺌). */
export const GUILD_CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
/** 길드를 만들려면 끝낸(은퇴한) 커리어가 이만큼 있어야 한다. */
export const GUILD_CREATE_MIN_CAREERS = 3;
/** 한 사람이 동시에 넣어 둘 수 있는 가입 신청 수. */
export const GUILD_MAX_APPLICATIONS = 3;
/** 한 길드가 받아 둘 수 있는 대기 신청 수(넘치면 오래된 신청부터 자리를 비워야 받는다). */
export const GUILD_MAX_PENDING = 30;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** 신청은 이만큼 지나면 저절로 사라진다. */
export const GUILD_APPLICATION_MS = 7 * DAY_MS;
/** 탈퇴 뒤 다른 길드에 들어가지 못하는 시간(주간 보상 갈아타기 막기). */
export const GUILD_LEAVE_COOLDOWN_MS = 24 * HOUR_MS;
/** 추방된 사람이 같은 길드에 다시 들어가지 못하는 기간. */
export const GUILD_KICK_BAN_MS = 7 * DAY_MS;
/** 이름 · 엠블럼을 바꾸는 간격(검토 중으로 가려졌을 때는 바로 바꿀 수 있다). */
export const GUILD_RENAME_MS = 30 * DAY_MS;
/** 길드장이 이만큼 들어오지 않으면 부길드장 → 최근 접속 길드원 순으로 넘긴다. */
export const GUILD_LEADER_IDLE_MS = 14 * DAY_MS;
/** 해산한 길드 이름은 이만큼 묶어 둔다. */
export const GUILD_NAME_HOLD_MS = 30 * DAY_MS;
/** 길드원 접속 기록은 하루에 한 번만 새로 쓴다(D1 쓰기 줄이기). */
export const GUILD_SEEN_EVERY_MS = DAY_MS;
/** '최근 활동 길드원'의 기준. */
export const GUILD_ACTIVE_MS = 7 * DAY_MS;
/** 서로 다른 사람의 이름 신고가 이만큼 쌓이면 이름을 가린다(운영자 확인 전까지). */
export const GUILD_REPORT_HIDE = 3;
/** 목록 한 쪽 크기. */
export const GUILD_PAGE = 20;
/** 이름 검색어 최대 길이. */
export const GUILD_QUERY_MAX = 12;

export const GUILD_LANGS = ['ko', 'en', 'ja', 'zh'] as const;
export type GuildLang = (typeof GUILD_LANGS)[number];
/** open: 바로 가입, apply: 신청 → 길드장 · 부길드장 승인, invite: 초대 코드로만. */
export const GUILD_JOIN_MODES = ['open', 'apply', 'invite'] as const;
export type GuildJoinMode = (typeof GUILD_JOIN_MODES)[number];
export const GUILD_ROLES = ['leader', 'officer', 'member'] as const;
export type GuildRole = (typeof GUILD_ROLES)[number];

/** 길드 엠블럼 — 구단 로고 빌더와 같은 모양 · 무늬 · 색 · 글자(올린 그림은 받지 않는다, UGC 이미지 검수가 필요 없게). */
export type GuildEmblem = Omit<TeamLogo, 'img'>;

/** 이름 중복을 가리는 키 — 앞뒤 · 가운데 공백을 지우고 소문자로. */
export const guildNameKey = (name: string): string =>
  name.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

/** 사람이 넣은 초대 코드 → 정규형(대문자, 공백 · 하이픈 제거). 모양이 틀리면 null. */
export function normalizeGuildCode(raw: string): string | null {
  const code = raw.replace(/[\s-]/g, '').toUpperCase();
  if (code.length !== GUILD_CODE_LEN) return null;
  for (const ch of code) if (!GUILD_CODE_CHARS.includes(ch)) return null;
  return code;
}

/** 권한 표(기획 3.3). */
export const guildCan = {
  /** 가입 승인 · 거절. */
  review: (role: GuildRole) => role !== 'member',
  /** target을 추방할 수 있나 — 길드장은 누구든(자기 빼고), 부길드장은 길드원만. */
  kick: (role: GuildRole, target: GuildRole) =>
    role === 'leader' ? target !== 'leader' : role === 'officer' && target === 'member',
  /** 이름 · 엠블럼 · 소개 · 가입 방식. */
  edit: (role: GuildRole) => role === 'leader',
  /** 부길드장 임명 · 해임 · 길드장 넘기기. */
  appoint: (role: GuildRole) => role === 'leader',
  /** 채팅 공지 · 줄 가리기(채팅, T-11-860b). */
  moderate: (role: GuildRole) => role !== 'member',
} as const;
