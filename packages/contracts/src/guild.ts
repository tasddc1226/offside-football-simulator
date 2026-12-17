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
/**
 * T-11-927 '오래 접속하지 않은 길드원'의 기준(길드 화면 기록 · 프로필 접속 기록 모두 이만큼 지났다). 길드장 · 부길드장이 자리 정리로
 * 내보낼 수 있다. 바꾸면 공개 가이드(publicGuidePage.mjs) 네 언어의 '14일'도 같이 고친다.
 */
export const GUILD_IDLE_MS = GUILD_LEADER_IDLE_MS;
/** 화면 문구에 넣는 날 수. */
export const GUILD_IDLE_DAYS = GUILD_IDLE_MS / DAY_MS;
/** T-11-927 자리 정리로 나간 사람이 이 기간 안에 같은 길드로 돌아오면 가입일을 되살린다. 바꾸면 공개 가이드 네 언어도. */
export const GUILD_TIDY_KEEP_MS = 30 * DAY_MS;
/** T-11-927 자리 정리 한 번에 내보낼 수 있는 최대 인원(정원 − 나). */
export const GUILD_TIDY_MAX = GUILD_MAX_MEMBERS - 1;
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

/** 같은 엠블럼인지(색은 대소문자를 가리지 않는다). 길드 정보 저장이 엠블럼을 늘 실어 보내도 바뀐 것으로 치지 않게. */
export const sameGuildEmblem = (a: GuildEmblem, b: GuildEmblem): boolean =>
  a.shape === b.shape &&
  a.pattern === b.pattern &&
  a.text === b.text &&
  a.bg.toLowerCase() === b.bg.toLowerCase() &&
  a.fg.toLowerCase() === b.fg.toLowerCase();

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

// ───────── T-11-860e 주간 공동 미션 ─────────

/** 주간 미션 풀(주마다 하나를 돌린다). 집계는 이미 서버에 올라오는 시즌 업로드 · 은퇴로만 한다. */
export const GUILD_MISSIONS = ['seasons', 'retire', 'legend', 'positions'] as const;
export type GuildMission = (typeof GUILD_MISSIONS)[number];
/** 20명 길드 기준 단계 목표(1 · 2 · 3단계). 인원이 적으면 비례해서 줄인다. */
export const GUILD_MISSION_TARGETS: Record<GuildMission, readonly [number, number, number]> = {
  seasons: [300, 700, 1200],
  retire: [15, 35, 60],
  legend: [3, 8, 15],
  positions: [6, 10, 14],
};
/** 한 사람이 채울 수 있는 몫(3단계 목표의 20%) — 다섯 명 이상이 움직여야 3단계가 된다. */
export const GUILD_MISSION_PERSONAL_SHARE = 0.2;
/** 기여가 인정되려면 그 주 시작 전부터 길드원이고, 가입한 지 이만큼 지나야 한다. */
export const GUILD_MISSION_MIN_TENURE_MS = 3 * DAY_MS;
/** 지난주 보상은 이만큼(다음 주 끝까지) 받을 수 있다. */
export const GUILD_REWARD_CLAIM_MS = 7 * DAY_MS;
/** 단계별 개인 보상(누적). 실제 지급은 밸런스 상한(guildRewardScout · guildRewardReroll) 안에서. */
export const GUILD_STAGE_REWARDS: readonly { scout: number; reroll: number }[] = [
  { scout: 0, reroll: 0 },
  { scout: 1, reroll: 0 },
  { scout: 1, reroll: 1 },
  { scout: 1, reroll: 2 },
];

const WEEK_MS = 7 * DAY_MS;
/** 주 경계: 월요일 04:00 KST(= 일요일 19:00 UTC). 이만큼 더하면 경계가 UTC 자정이 된다. */
const WEEK_SHIFT_MS = 5 * HOUR_MS;
/** 미션 순서를 정하는 기준 월요일(이 주가 풀의 첫 미션). */
const MISSION_EPOCH = Date.UTC(2026, 10, 30);

/** 그 시각이 속한 주의 키(그 주 월요일 KST 날짜, YYYY-MM-DD). */
export function guildWeekOf(at: string | number): string {
  const d = new Date((typeof at === 'number' ? at : Date.parse(at)) + WEEK_SHIFT_MS);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back))
    .toISOString()
    .slice(0, 10);
}
/** 주 시작 시각(ISO UTC). */
export const guildWeekStart = (week: string) =>
  new Date(Date.parse(`${week}T00:00:00.000Z`) - WEEK_SHIFT_MS).toISOString();
/** 주 끝(다음 주 시작) 시각(ISO UTC). */
export const guildWeekEnd = (week: string) =>
  new Date(Date.parse(guildWeekStart(week)) + WEEK_MS).toISOString();
/** n주 옮긴 주 키. */
export const guildWeekShift = (week: string, n: number) =>
  new Date(Date.parse(`${week}T00:00:00.000Z`) + n * WEEK_MS).toISOString().slice(0, 10);
/**
 * T-11-860i 오픈 첫 주 예외. week = 첫 주 키(YYYY-MM-DD), joinBy = 이 시각(ISO UTC) 전에 가입한 길드원은 그 주 기여를
 * '그 주 시작 전 가입 · 3일' 규칙 없이 인정한다(서버는 그 주에 다른 길드에서 나왔거나 내보내진 사람을 뺀다).
 */
export type GuildLaunchRule = { week: string; joinBy: string };

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * 밸런스 guildLaunchWeek(KST YYYYMMDD, 월요일) · guildLaunchJoinBy(KST YYYYMMDDHH)로 예외를 만든다. 하나라도 0이거나,
 * 첫 주가 월요일이 아니거나, 마감이 그 주 밖이면 null(예외 없음).
 */
export function guildLaunchRule(v: {
  guildLaunchWeek?: number;
  guildLaunchJoinBy?: number;
}): GuildLaunchRule | null {
  const w = Math.trunc(v.guildLaunchWeek ?? 0);
  const j = Math.trunc(v.guildLaunchJoinBy ?? 0);
  if (w < 20000101 || j < 2000010100) return null;
  const week = `${Math.floor(w / 10000)}-${pad2(Math.floor(w / 100) % 100)}-${pad2(w % 100)}`;
  const day = Math.floor(j / 100);
  const iso = `${Math.floor(day / 10000)}-${pad2(Math.floor(day / 100) % 100)}-${pad2(day % 100)}T${pad2(j % 100)}:00:00+09:00`;
  const at = Date.parse(iso);
  if (Number.isNaN(at) || Number.isNaN(Date.parse(`${week}T00:00:00Z`)) || j % 100 > 23)
    return null;
  if (guildWeekOf(guildWeekStart(week)) !== week) return null;
  const joinBy = new Date(at).toISOString();
  if (joinBy <= guildWeekStart(week) || joinBy > guildWeekEnd(week)) return null;
  return { week, joinBy };
}

/** 그 주가 오픈 첫 주이고 마감 전에 가입했으면 true(다른 길드에서 옮겨 왔는지는 서버가 따로 본다). */
export const guildLaunchExempt = (
  rule: GuildLaunchRule | null,
  joinedAt: string,
  now: string,
): boolean => !!rule && guildWeekOf(now) === rule.week && joinedAt < rule.joinBy;

/** 그 주의 미션. */
export function guildMissionOf(week: string): GuildMission {
  const i = Math.round((Date.parse(`${week}T00:00:00.000Z`) - MISSION_EPOCH) / WEEK_MS);
  const n = GUILD_MISSIONS.length;
  return GUILD_MISSIONS[((i % n) + n) % n]!;
}
/** 인원에 맞춘 단계 목표(다섯 명 아래는 다섯 명으로 본다). */
export function guildMissionTargets(
  mission: GuildMission,
  members: number,
): [number, number, number] {
  const scale = Math.min(GUILD_MAX_MEMBERS, Math.max(5, members)) / GUILD_MAX_MEMBERS;
  const [a, b, c] = GUILD_MISSION_TARGETS[mission];
  return [
    Math.max(1, Math.ceil(a * scale)),
    Math.max(2, Math.ceil(b * scale)),
    Math.max(3, Math.ceil(c * scale)),
  ];
}
/** 한 사람의 기여 상한. */
export const guildMissionCap = (targets: readonly number[]) =>
  Math.max(1, Math.ceil((targets[2] ?? 0) * GUILD_MISSION_PERSONAL_SHARE));
/** 진행값으로 닿은 단계(0~3). */
export const guildMissionStage = (progress: number, targets: readonly number[]) =>
  targets.filter((t) => progress >= t).length;
/** 단계 보상(밸런스 상한 적용). */
export function guildStageReward(stage: number, caps: { scout: number; reroll: number }) {
  const r = GUILD_STAGE_REWARDS[Math.max(0, Math.min(3, stage))]!;
  return { scout: Math.min(r.scout, caps.scout), reroll: Math.min(r.reroll, caps.reroll) };
}

// ───────── T-11-928 길드 레벨 · 주간 길드 순위 ─────────
// 마감 cron이 굳힌 주간 미션 값(단계 · 진행 · 목표를 굳힐 때의 인원 · 그 주에 기록을 올린 길드원 수)만으로 계산한다.
// 기획: docs/tracking/guild-community-plan.md 3.4 · 5.5.

/** 레벨마다 필요한 누적 경험치(Lv1 = 0). 레벨은 내려가지 않는다(쌓인 xp를 깎지 않는다). */
export const GUILD_LEVEL_XP = [0, 30, 80, 150, 240, 350, 500, 700, 950, 1300] as const;
export const GUILD_LEVEL_MAX = GUILD_LEVEL_XP.length;
/** 주간 경험치: 단계마다 이만큼 + 참여 인원(이만큼까지). 주 최대 40. */
export const GUILD_WEEK_XP_PER_STAGE = 10;
export const GUILD_WEEK_XP_ACTIVE_MAX = 10;
/** 주간 점수(0~1000) = 진행 600 + 참여 400. */
export const GUILD_SCORE_PROGRESS = 600;
export const GUILD_SCORE_ACTIVE = 400;
/** 참여 점수의 분모 — 목표를 굳힐 때의 인원을 이 범위로 묶는다. */
export const GUILD_SCORE_BASE_MIN = 5;
export const GUILD_SCORE_BASE_MAX = 10;

/** 누적 경험치 → 레벨(1~10). */
export function guildLevelOf(xp: number): number {
  let lv = 1;
  for (let i = 1; i < GUILD_LEVEL_XP.length; i++) if (xp >= GUILD_LEVEL_XP[i]!) lv = i + 1;
  return lv;
}
/** 다음 레벨에 필요한 누적 경험치(최고 레벨이면 null). */
export const guildXpNext = (xp: number): number | null => GUILD_LEVEL_XP[guildLevelOf(xp)] ?? null;
/** 그 주 경험치 = 10 × 단계(0~3) + min(10, 참여 인원). */
export const guildWeekXp = (stage: number, active: number): number =>
  GUILD_WEEK_XP_PER_STAGE * Math.max(0, Math.min(3, Math.trunc(stage))) +
  Math.max(0, Math.min(GUILD_WEEK_XP_ACTIVE_MAX, Math.trunc(active)));

/**
 * 그 주 점수(0~1000, 정수). 진행 = floor(600 × min(진행, 3단계 목표) / 3단계 목표), 참여 = floor(400 × min(참여, D) / D),
 * D = 목표를 굳힐 때의 인원을 5~10으로 묶은 값(주 중 가입 · 추방이 점수를 바꾸지 않게).
 */
export function guildWeekScore(w: {
  progress: number;
  target: number;
  active: number;
  baseMembers: number;
}): number {
  const target = Math.max(1, Math.trunc(w.target));
  const d = Math.max(
    GUILD_SCORE_BASE_MIN,
    Math.min(GUILD_SCORE_BASE_MAX, Math.trunc(w.baseMembers)),
  );
  const progress = Math.max(0, Math.min(Math.trunc(w.progress), target));
  const active = Math.max(0, Math.min(Math.trunc(w.active), d));
  return (
    Math.floor((GUILD_SCORE_PROGRESS * progress) / target) +
    Math.floor((GUILD_SCORE_ACTIVE * active) / d)
  );
}

/**
 * 목표를 굳힐 때의 인원을 모르는 옛 주(T-11-928 전)의 역산. 3단계 목표가 같게 나오는 인원(5~20) 가운데 마감 인원에 가장 가까운
 * 값(같으면 작은 쪽), 없으면 마감 인원을 5~20으로 묶는다.
 */
export function guildBaseMembers(mission: GuildMission, target: number, members: number): number {
  const clamp = Math.min(GUILD_MAX_MEMBERS, Math.max(5, Math.trunc(members)));
  let best: number | null = null;
  for (let m = 5; m <= GUILD_MAX_MEMBERS; m++) {
    if (guildMissionTargets(mission, m)[2] !== target) continue;
    if (best === null || Math.abs(m - clamp) < Math.abs(best - clamp)) best = m;
  }
  return best ?? clamp;
}

/**
 * 표준 순위(1 · 1 · 3). ranked가 거짓(해산 · 숨김)이거나 0점이면 0(순위 없음)이고 나머지만 1부터 매긴다. 입력 순서대로 돌려준다.
 */
export function guildRankOrder(rows: readonly { score: number; ranked: boolean }[]): number[] {
  const sorted = rows
    .filter((r) => r.ranked && r.score > 0)
    .map((r) => r.score)
    .sort((a, b) => b - a);
  const first = new Map<number, number>();
  sorted.forEach((s, i) => first.has(s) || first.set(s, i + 1));
  return rows.map((r) => (r.ranked && r.score > 0 ? first.get(r.score)! : 0));
}
