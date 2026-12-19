// T-11-860 길드 화면 규칙(웹 · 앱 공용). 서버를 부르지 않는 순수 함수만 둔다.
import type {
  GuildCard,
  GuildLastRank,
  GuildMember,
  GuildMeResponse,
  GuildPatchBody,
  GuildRankingItem,
} from '@offside/contracts';
import type { ChatSystem } from '@offside/contracts/chat';
import {
  GUILD_CREATE_MIN_CAREERS,
  GUILD_LEVEL_XP,
  GUILD_STAGE_REWARDS,
  guildCan,
  guildLaunchRule,
  guildWeekEnd,
  guildWeekOf,
  guildWeekShift,
  sameGuildEmblem,
  type GuildMission,
  type GuildEmblem,
  type GuildJoinMode,
  type GuildLang,
  type GuildRole,
} from '@offside/contracts/guild';
import { intlLocale } from '@offside/contracts/i18n';
import { defaultTeamLogo } from '@offside/contracts/team-logo';
import { attendanceText as A } from './i18n/ko/attendance.js';
import { guildText as L } from './i18n/ko/guild.js';

export const guildRoleLabel = (role: GuildRole): string =>
  role === 'leader' ? L.roleLeader : role === 'officer' ? L.roleOfficer : L.roleMember;

export const guildModeLabel = (mode: GuildJoinMode): string =>
  mode === 'open' ? L.modeOpen : mode === 'apply' ? L.modeApply : L.modeInvite;

/**
 * T-11-972 길드 정보 저장에 보낼 값. 이름 · 엠블럼은 30일에 한 번이라 정말 바뀌었고 지금 바꿀 수 있을 때만 싣는다 — 가입 방식 ·
 * 소개 · 언어는 언제든 저장된다.
 */
export function guildPatchOf(
  g: Pick<NonNullable<GuildMeResponse['guild']>, 'name' | 'emblem' | 'renameAt'>,
  v: {
    name: string;
    intro: string;
    lang: GuildLang;
    joinMode: GuildJoinMode;
    welcomeNew: boolean;
    emblem: GuildEmblem;
  },
): GuildPatchBody {
  const { name, emblem, ...rest } = v;
  return {
    ...rest,
    ...(!g.renameAt && name !== g.name ? { name } : {}),
    ...(!g.renameAt && !sameGuildEmblem(emblem, g.emblem) ? { emblem } : {}),
  };
}

/**
 * 사용자 화면 날짜 · 시각 — 화면 언어 형식, 기기 시간대(예: '12월 14일 (월) 04:00', 'Mon, Dec 14, 04:00').
 * 운영 도구용 kstDateTime(ko-KR 고정)을 쓰지 않는다.
 */
export const guildDateTime = (iso: string): string =>
  new Date(iso).toLocaleString(intlLocale(), {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

/**
 * T-11-860i 이번 주 기여 규칙 한 줄. 오픈 첫 주(밸런스 guildLaunchWeek · guildLaunchJoinBy)면 가입 마감 안내, 아니면 기본 규칙.
 * values는 기기가 받아 둔 밸런스 값(latestBalance().values)이다.
 */
export function guildMissionRule(
  week: string,
  values: { guildLaunchWeek?: number; guildLaunchJoinBy?: number },
): string {
  const r = guildLaunchRule(values);
  return r && r.week === week ? L.missionLaunch({ at: guildDateTime(r.joinBy) }) : L.missionNotYet;
}

/** 가려진 이름은 '이름 검토 중인 길드'. */
export const guildName = (g: Pick<GuildCard, 'name'>): string => g.name ?? L.hiddenName;

/** 길드를 만들 수 없는 이유 문장(만들 수 있으면 null). */
export function guildCreateBlockText(
  block: GuildMeResponse['createBlock'],
  cooldownUntil?: string | null,
): string | null {
  switch (block) {
    case null:
      return null;
    case 'login':
      return L.blockLogin;
    case 'team':
      return L.blockTeam;
    case 'careers':
      return L.blockCareers({ n: GUILD_CREATE_MIN_CAREERS });
    case 'joined':
      return L.blockJoined;
    case 'cooldown':
      // T-11-861 찾기 탭처럼 언제 풀리는지 같이 알린다.
      return cooldownUntil
        ? L.blockCooldownUntil({ at: guildDateTime(cooldownUntil) })
        : L.blockCooldown;
  }
}

/** 채팅 알림 줄 문장. 이름이 없으면 '구단주'. */
export function guildSystemText(s: ChatSystem): string {
  if (s.kind === 'mission') return L.sysMission({ stage: s.stage });
  const name = s.name ?? L.ownerFallback;
  if (s.kind === 'join') return L.sysJoin({ name });
  if (s.kind === 'leave') return L.sysLeave({ name });
  if (s.player)
    return s.tier === 'icon'
      ? L.sysRetireIcon({ name, player: s.player })
      : L.sysRetireLegend({ name, player: s.player });
  return s.tier === 'icon' ? L.sysRetireIconAnon({ name }) : L.sysRetireLegendAnon({ name });
}

export const GUILD_SORTS = ['ovr', 'rating', 'joined', 'seen'] as const;
export type GuildSort = (typeof GUILD_SORTS)[number];
export const guildSortLabel = (s: GuildSort): string =>
  s === 'ovr'
    ? L.sortOvr
    : s === 'rating'
      ? L.sortRating
      : s === 'joined'
        ? L.sortJoined
        : L.sortSeen;

const HOUR = 3_600_000;
const SEEN_LONG_DAYS = 30;
/**
 * T-11-926 길드원 마지막 접속 문장('1시간 안 접속' · '5시간 전 접속' · '3일 전 접속' · '30일 넘게 접속 안 함').
 * 서버가 시 단위로 내린 값이라 2시간 안은 '1시간 안'으로 묶는다. seenAt이 없는 옛 응답은 7일 미접속일 때만 그 문장을 낸다.
 */
export function guildSeenText(
  m: Pick<GuildMember, 'seenAt' | 'active'>,
  now: number = Date.now(),
): string | null {
  if (!m.seenAt) return m.active ? null : L.inactive;
  const hours = Math.max(0, Math.floor((now - Date.parse(m.seenAt)) / HOUR));
  if (hours < 2) return L.seenRecent;
  if (hours < 24) return L.seenHours({ n: hours });
  const days = Math.floor(hours / 24);
  return days < SEEN_LONG_DAYS ? L.seenDays({ n: days }) : L.seenLong({ n: SEEN_LONG_DAYS });
}

/** 가입 심사 목록. 구버전 캐시에 없는 정보는 알 수 없으므로 비활동으로 표시하지 않는다. */
export function guildApplicant(p: GuildMeResponse['pending'][number], index: number) {
  const name = p.name?.trim() || p.team?.name || L.applicant({ n: index + 1 });
  return {
    name,
    club: p.team === null ? L.noTeam : p.team?.name === name ? null : p.team?.name,
    seen: p.seenAt ? guildSeenText({ seenAt: p.seenAt, active: true }) : null,
    applied: L.appliedAt({ at: guildDateTime(p.at) }),
  };
}

/**
 * T-11-927 자리 정리 대상 — 서버가 오래 접속하지 않았다고 표시한(idle) 길드원 가운데 나를 빼고 내 역할로 내보낼 수 있는 사람
 * (추방과 같은 권한 표). idle이 없는 응답(밸런스 guildTidyOpen 0 · 옛 캐시)이면 빈 목록이라 띠가 뜨지 않는다.
 */
export const guildTidyTargets = (
  members: readonly GuildMember[],
  myKey: string,
  role: GuildRole,
): GuildMember[] =>
  members.filter((m) => m.idle === true && m.key !== myKey && guildCan.kick(role, m.role));

/** T-11-927 자리 정리 뒤 문장 — 보낸 수와 실제로 나간 수로 고른다. */
export function guildTidyDoneText(asked: number, removed: number): string {
  if (removed <= 0) return L.tidyNone;
  return removed < asked ? L.tidyPartial({ n: removed }) : L.tidyDone({ n: removed });
}

/**
 * 길드 안 순위. 팀 OVR · 랭크 점수 순이면 이번 시즌 팀이 있는 사람만 순위를 매기고(같으면 같은 순위), 팀이 없는 사람은
 * 순위 없이 이름 순으로 아래에 둔다(0점으로 망신 주지 않는다). 가입 순 · 최근 접속 순이면 순위를 매기지 않는다.
 */
export function guildRanked(
  members: readonly GuildMember[],
  sort: GuildSort,
): { member: GuildMember; rank: number | null }[] {
  const nameOf = (m: GuildMember) => m.name ?? '';
  if (sort === 'seen')
    // 최근 접속 순(접속 기록이 없는 옛 응답은 아래로). 순위는 매기지 않는다.
    return [...members]
      .sort(
        (a, b) =>
          (b.seenAt ?? '').localeCompare(a.seenAt ?? '') || nameOf(a).localeCompare(nameOf(b)),
      )
      .map((member) => ({ member, rank: null }));
  if (sort === 'joined')
    return [...members]
      .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))
      .map((member) => ({ member, rank: null }));
  const value = (m: GuildMember) => (sort === 'ovr' ? m.team?.ovr : m.team?.rating) ?? null;
  const withTeam = members.filter((m) => value(m) !== null);
  const without = members
    .filter((m) => value(m) === null)
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  withTeam.sort((a, b) => value(b)! - value(a)! || nameOf(a).localeCompare(nameOf(b)));
  let rank = 0;
  let prev: number | null = null;
  const ranked = withTeam.map((member, i) => {
    const v = value(member)!;
    if (v !== prev) rank = i + 1;
    prev = v;
    return { member, rank };
  });
  return [...ranked, ...without.map((member) => ({ member, rank: null }))];
}

/** 새 길드 엠블럼의 처음 값(이름 앞 두 글자). */
export const guildDefaultEmblem = (name: string): GuildEmblem => {
  const { shape, pattern, text, bg, fg } = defaultTeamLogo(name || 'GD');
  return { shape, pattern, text, bg, fg };
};

// ───────── T-11-860e 주간 미션 ─────────

const MISSION_TEXT = {
  seasons: () => [L.missionSeasons, L.missionSeasonsDesc],
  retire: () => [L.missionRetire, L.missionRetireDesc],
  legend: () => [L.missionLegend, L.missionLegendDesc],
  positions: () => [L.missionPositions, L.missionPositionsDesc],
} satisfies Record<GuildMission, () => [string, string]>;
/** 미션 이름 · 세는 법. */
export const guildMissionText = (m: GuildMission) => {
  const [name, desc] = MISSION_TEXT[m]();
  return { name, desc };
};

/** 아이템 묶음 문장(예: '프리미엄 스카우트권 1장 · 리롤권 2장'). */
export const guildRewardItems = (r: { scout: number; reroll: number }): string =>
  [r.scout ? A.scout({ n: r.scout }) : null, r.reroll ? A.reroll({ n: r.reroll }) : null]
    .filter(Boolean)
    .join(' · ');

/** 단계마다 누적 보상 문장(밸런스 상한 전 기본값). */
export const guildStageRewardLines = (): string[] =>
  [1, 2, 3].map((stage) =>
    L.missionRewardOf({ stage, items: guildRewardItems(GUILD_STAGE_REWARDS[stage]!) }),
  );

/** 진행 막대 비율(3단계 목표 기준, 0~1). */
export const guildMissionRatio = (progress: number, targets: readonly number[]) =>
  Math.min(1, progress / Math.max(1, targets[2] ?? 1));

// ───────── T-11-929 길드 레벨 · 주간 길드 순위 ─────────

/** 이름 옆 레벨 표시('Lv.3'). 응답에 level이 없으면(밸런스 guildLevel 0 · 옛 서버) null이라 그리지 않는다. */
export const guildLevelTag = (g: Pick<GuildCard, 'level'>): string | null =>
  g.level === undefined ? null : L.level({ n: g.level });

/**
 * 정보 탭 경험치 막대. level · xp가 없으면 null(화면이 카드를 그리지 않는다). ratio는 지금 레벨 시작값부터 다음 레벨까지의
 * 비율(0~1), 최고 레벨이면 1.
 */
export function guildLevelView(g: {
  level?: number | undefined;
  xp?: number | undefined;
  xpNext?: number | null | undefined;
}): { tag: string; ratio: number; text: string } | null {
  if (g.level === undefined || g.xp === undefined) return null;
  const tag = L.level({ n: g.level });
  const next = g.xpNext ?? null;
  if (next === null) return { tag, ratio: 1, text: L.levelMax };
  const floor = GUILD_LEVEL_XP[g.level - 1] ?? 0;
  const ratio = Math.min(1, Math.max(0, (g.xp - floor) / Math.max(1, next - floor)));
  return { tag, ratio, text: L.levelXp({ n: Math.max(0, next - g.xp) }) };
}

/**
 * 정보 탭 지난주 순위 한 줄. 순위 탭이 열려 있지 않거나(rankOpen 없음, guildLevel만 켠 동안) lastRank가 응답에 없으면(키가 꺼짐)
 * null, null이면 순위에 들지 않았다는 문장.
 */
export function guildLastRankText(
  g: {
    lastRank?: GuildLastRank | null | undefined;
  },
  rankOpen: boolean | undefined,
): string | null {
  if (!rankOpen || g.lastRank === undefined) return null;
  return g.lastRank ? L.rankMine({ rank: g.lastRank.rank }) : L.rankMineNone;
}

/** 순위 한 줄의 부가 정보('3명 참여 · 2단계'). 0단계면 단계를 빼고 참여 인원만. */
export const guildRankMeta = (r: Pick<GuildRankingItem, 'active' | 'stage'>): string =>
  r.stage > 0
    ? L.rankMeta({ people: r.active, stage: r.stage })
    : L.rankMetaPeople({ people: r.active });

/** 아직 정산한 주가 없을 때 문장. 첫 순위가 나오는 때는 이번 주 마감(다음 주 시작) 시각을 기기 시간대로 그린다. */
export const guildRankEmptyText = (now: number = Date.now()): string =>
  L.rankEmpty({ at: guildDateTime(guildWeekEnd(guildWeekOf(now))) });

/**
 * 순위 탭 제목. 서버는 지난주가 아직 정산 전이면 그 전 주 표를 주므로, 표의 주가 지난주가 아니면 '지난주' 대신 주 시작 날짜로
 * 쓴다(주 키는 KST 월요일 날짜라 UTC로 그려 날짜가 밀리지 않게 한다).
 */
export function guildRankTitle(week: string | null | undefined, now: number = Date.now()): string {
  if (!week || week === guildWeekShift(guildWeekOf(now), -1)) return L.rankTitle;
  const from = new Date(`${week}T00:00:00.000Z`).toLocaleDateString(intlLocale(), {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return L.rankTitleWeek({ from });
}
