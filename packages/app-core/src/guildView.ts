// T-11-860 길드 화면 규칙(웹 · 앱 공용). 서버를 부르지 않는 순수 함수만 둔다.
import type { GuildCard, GuildMember, GuildMeResponse } from '@offside/contracts';
import type { ChatSystem } from '@offside/contracts/chat';
import {
  GUILD_CREATE_MIN_CAREERS,
  GUILD_STAGE_REWARDS,
  guildLaunchRule,
  type GuildMission,
  type GuildEmblem,
  type GuildJoinMode,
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

export const GUILD_SORTS = ['ovr', 'rating', 'joined'] as const;
export type GuildSort = (typeof GUILD_SORTS)[number];
export const guildSortLabel = (s: GuildSort): string =>
  s === 'ovr' ? L.sortOvr : s === 'rating' ? L.sortRating : L.sortJoined;

/**
 * 길드 안 순위. 팀 OVR · 랭크 점수 순이면 이번 시즌 팀이 있는 사람만 순위를 매기고(같으면 같은 순위), 팀이 없는 사람은
 * 순위 없이 이름 순으로 아래에 둔다(0점으로 망신 주지 않는다). 가입 순이면 순위를 매기지 않는다.
 */
export function guildRanked(
  members: readonly GuildMember[],
  sort: GuildSort,
): { member: GuildMember; rank: number | null }[] {
  const nameOf = (m: GuildMember) => m.name ?? '';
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
