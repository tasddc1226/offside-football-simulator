/**
 * T-10-092 구단주 팀(팀 슬롯). zod가 없는 서브패스(`@offside/contracts/owner-team`)라 웹이 값으로 가져와도
 * 번들에 zod가 들어가지 않는다 — 서버의 팀 OVR·경기 시뮬레이션과 웹의 편성 미리보기가 같은 규칙을 쓴다.
 *
 * 팀은 구글 로그인한 구단주만 시즌마다 한 팀씩 만든다(원작처럼 시즌마다 새 팀). 선수는 그 구단주의 은퇴한 커리어 중
 * 그 시즌에 처음 올라온 선수만 넣고, 빈 자리는 유스 선수(고정 OVR)가 채운다 — 은퇴 선수가 11명이 안 되는 구단주도
 * 한 명만 넣으면 경기할 수 있다.
 */

import {
  BASE_DETAIL,
  expandDetailRoles,
  DETAIL_GROUP,
  type DetailPos,
  type PeakProfile,
  type PosGroup,
} from './positions.js';
import { enhanceOvr } from './card-enhance.js';
import type { TeamSynergy } from './team-synergy.js';

export * from './team-synergy.js';
export * from './match-report.js';

/** 팀 이름 길이(앞뒤 공백 제외). */
export const TEAM_NAME_MIN = 2;
export const TEAM_NAME_MAX = 12;
/** 감독 이름 길이(앞뒤 공백 제외). */
export const MANAGER_NAME_MIN = 2;
export const MANAGER_NAME_MAX = 10;
/** 팀 레이팅 — 새 팀은 TEAM_RATING_START에서 시작해 경기마다 엘로 방식으로 오르내린다(두 팀 합은 그대로). */
export const TEAM_RATING_START = 1000;
export const TEAM_RATING_K = 32;
/** 라이브 랭킹(팀 랭킹) 한 페이지의 팀 수. */
export const TEAM_RANK_PER_PAGE = 20;

/**
 * T-11-864a 팀 랭킹 구간 탭. ovr0 = 팀 OVR 90 미만, ovr90 = 90~94, ovr95 = 95~99, ovr100 = 100 이상(강화 반영 저장 OVR),
 * rookie = 이번 시즌에 처음 팀을 만든 구단주(지난 시즌 팀이 없다). 레이팅(RP)순에만 붙고 디비전 탭과 같이 쓰지 않는다.
 * 보상은 없다(보이는 순위만 나눈다).
 */
export const TEAM_RANK_GROUPS = ['rookie', 'ovr0', 'ovr90', 'ovr95', 'ovr100'] as const;
export type TeamRankGroup = (typeof TEAM_RANK_GROUPS)[number];
export type TeamOvrGroup = Exclude<TeamRankGroup, 'rookie'>;
/** OVR 구간의 [min, max) — null은 끝이 없다. */
export const TEAM_OVR_GROUP_RANGE: Record<
  TeamOvrGroup,
  { min: number | null; max: number | null }
> = {
  ovr0: { min: null, max: 90 },
  ovr90: { min: 90, max: 95 },
  ovr95: { min: 95, max: 100 },
  ovr100: { min: 100, max: null },
};
/** 팀 OVR이 드는 구간. */
export const teamOvrGroupOf = (ovr: number): TeamOvrGroup =>
  ovr >= 100 ? 'ovr100' : ovr >= 95 ? 'ovr95' : ovr >= 90 ? 'ovr90' : 'ovr0';

// T-10-095 공정한 팀 경쟁 — 한 팀만 골라 되풀이해 이기며 레이팅을 쌓지 못하게 한다. 같은 상대에게는 한국 시각 하루에
// 한 번만 건다(서버가 상대 후보에서 빼고, 다시 걸면 거절한다).
/** 같은 두 팀이 이 기간(일) 안에 다시 만나면 레이팅 변화를 줄인다(누가 걸었든 센다). */
export const TEAM_REPEAT_WINDOW_DAYS = 7;
/** 다시 만날 때마다 레이팅 변화에 곱하는 값과 그 하한 — 1번째 재대결 ×0.5, 2번째부터 ×0.25. */
export const TEAM_REPEAT_FACTOR = 0.5;
export const TEAM_REPEAT_FLOOR = 0.25;
/**
 * 경기를 건 쪽(홈)의 이점을 레이팅 점수로 — 같은 전력이면 홈 기대 점수가 약 0.528(경기 시뮬레이션 2만 판)이라 기대 승률에
 * 이만큼 얹는다. 없으면 건 쪽이 기대보다 자주 이겨 경기를 많이 거는 팀의 레이팅이 부푼다.
 */
export const TEAM_HOME_ADV_RATING = 20;

/** 최근 TEAM_REPEAT_WINDOW_DAYS일 동안 두 팀이 이미 치른 경기 수 → 레이팅 변화 배율. */
export const repeatFactor = (meetings: number): number =>
  Math.max(TEAM_REPEAT_FLOOR, TEAM_REPEAT_FACTOR ** meetings);

/** 한 팀 쪽 경기 결과(승 1 · 무 0.5 · 패 0). */
export const matchScore = (goalsFor: number, goalsAgainst: number): 0 | 0.5 | 1 =>
  goalsFor > goalsAgainst ? 1 : goalsFor < goalsAgainst ? 0 : 0.5;

/**
 * 경기 한 판의 레이팅 변화(away는 부호만 반대라 두 팀 합은 그대로). score = home(경기를 건 팀) 결과(승 1 · 무 0.5 · 패 0).
 * 강한 팀이 약한 팀을 이기면 조금, 약한 팀이 이기면 많이 오른다. 기대 승률에는 홈 이점(TEAM_HOME_ADV_RATING)을 넣고,
 * 최근에 만난 상대면 repeatFactor만큼 줄인다.
 */
export function ratingChange(
  home: number,
  away: number,
  score: 0 | 0.5 | 1,
  meetings = 0,
): { home: number; away: number } {
  const expected = 1 / (1 + 10 ** ((away - home - TEAM_HOME_ADV_RATING) / 400));
  const delta = Math.round(TEAM_RATING_K * (score - expected) * repeatFactor(meetings));
  return { home: delta, away: -delta };
}

// T-11-510 랭크 점수(RP) 사다리(docs/tracking/ranked-ladder-s2-design.md). 시즌 2부터 owner_teams.rating은 엘로 레이팅이
// 아니라 RP다. 이기면 확실히 오르고, 디비전(T-11-375)이 높을수록 질 때 감점이 커서 같은 디비전끼리 반반이면 위로는 제자리다.
/** RP 사다리를 쓰기 시작하는 서비스 시즌(그 전 시즌 팀은 엘로 레이팅으로 남는다). */
export const RANK_LADDER_FROM_SEASON = 2;
export const usesRankLadder = (season: number): boolean => season >= RANK_LADDER_FROM_SEASON;
/** T-11-510 자동 매칭에서 한 경기마다 다른 상대를 다시 찾을 수 있는 횟수. */
/**
 * T-11-702 다른 상대 찾기는 하루(한국 시간) 5번이다. 앱은 보상형 광고를 보고(광고 제거 구매자는 광고 없이), 웹은 바로 찾는다.
 * 횟수는 기기에서 세고, 서버는 한 경기의 pick을 이 값까지만 받는다.
 */
export const RANK_REPICKS_DAILY = 5;
export const RANK_WIN = 20;
export const RANK_DRAW = 3;
/** 디비전마다(아마추어 → 마스터) 질 때 기본 감점. */
export const RANK_LOSS_BY_DIVISION = [14, 14, 15, 16, 18, 19, 20, 22] as const;
/** 상대 보정: (상대 RP − 내 RP) ÷ RANK_EDGE_DIV를 ±RANK_EDGE_MAX로 자른 값. */
export const RANK_EDGE_DIV = 25;
export const RANK_EDGE_MAX = 8;
/**
 * T-11-701 RP가 낮은 상대에게 질 때 더 깎는 몫의 상한. 1위 근처 팀은 상대가 모두 RP가 낮아 이기면 +12 · 지면 −30이 되어
 * 승률 71%가 넘어야 제자리였다(11-11 문의). 높은 상대에게 졌을 때 덜 깎는 몫은 RANK_EDGE_MAX 그대로다.
 * T-11-830 8 → 4로 줄인 뒤에도 마스터는 +12 · −26(제자리 승률 69%)이라 최상위권은 랭크를 돌리면 손해라는 건의(11-23)가
 * 들어와 0으로 둔다. 낮은 상대에게 져도 디비전 기본 감점만 깎는다(마스터 −22, 제자리 승률 65%).
 */
export const RANK_LOSS_EDGE_MAX = 0;

/** 도전을 받은 쪽이 비기거나 질 때 깎이는 몫(시즌 2까지는 패배도 이 값). */
export const RANK_DEFENDER_CUT = 0.5;
/**
 * T-11-807 도전받은 쪽이 질 때 감점 배율을 밸런스 키(rankDefLoss)로 쓰기 시작하는 서비스 시즌. 시즌 2 재채점(29,758경기)에서
 * 받은 쪽 패배가 절반이라 마스터에서도 승률 44% 언저리면 RP가 쌓여, 상위 20팀 평균 승률이 46%였다.
 */
export const RANK_DEFENDER_LOSS_FROM_SEASON = 3;
/** 그 시즌 도전받은 쪽 패배 감점 배율. 시즌 2까지는 절반 그대로다. */
export const rankDefenderLoss = (season: number, balanceValue: number): number =>
  season >= RANK_DEFENDER_LOSS_FROM_SEASON ? balanceValue : RANK_DEFENDER_CUT;

/**
 * 한 팀 쪽 RP 변화. division = 경기 전 내 디비전, defender = 도전을 받은 쪽(깎일 때만 줄인다: 무승부는 절반, 패배는
 * defenderLoss배). 0 아래로는 내려가지 않는다. 두 팀 합은 지켜지지 않는다.
 */
export function rankPoints(
  me: number,
  opp: number,
  score: 0 | 0.5 | 1,
  division: number,
  defender = false,
  defenderLoss: number = RANK_DEFENDER_CUT,
): number {
  const c = Math.max(-RANK_EDGE_MAX, Math.min(RANK_EDGE_MAX, (opp - me) / RANK_EDGE_DIV));
  const loss =
    RANK_LOSS_BY_DIVISION[Math.min(RANK_LOSS_BY_DIVISION.length - 1, Math.max(0, division))]!;
  const raw =
    score === 1
      ? RANK_WIN + c
      : score === 0.5
        ? RANK_DRAW + c / 2
        : -(loss - Math.max(-RANK_LOSS_EDGE_MAX, c));
  const cut = score === 0 ? defenderLoss : RANK_DEFENDER_CUT;
  return Math.max(-me, Math.round(defender && raw < 0 ? raw * cut : raw)) || 0;
}

/** 빈 자리를 채우는 유스 선수의 OVR. */
export const YOUTH_OVR = 50;
export const YOUTH_NAME = '유스 선수';
/** T-11-901 임대 선수 자리의 익명 표기(경기 기록에 저장되는 값). */
export const LOAN_NAME = '임대 선수'; // i18n-ignore 저장값

/**
 * T-11-901 새 구단주 임대 선수. 첫 팀(가장 이른 owner_teams.created_at)을 만든 뒤 days일 안이고 ovr이 유스 선수보다 높으면
 * 랭크 · 친선 경기의 빈 선발 자리를 그 실력으로 채운다. 기간 · 실력은 늘 서버가 이 값으로 센다(화면 값을 믿지 않는다).
 */
export function rookieLoanOf(
  firstTeamAt: string | null | undefined,
  days: number,
  ovr: number,
  now: string,
): { until: string; ovr: number } | undefined {
  if (!firstTeamAt || !(days > 0) || !(ovr > YOUTH_OVR)) return undefined;
  const start = Date.parse(firstTeamAt);
  if (!Number.isFinite(start)) return undefined;
  const until = new Date(start + days * 86_400_000).toISOString();
  return now < until ? { until, ovr: Math.round(ovr) } : undefined;
}
/** 구단주 한 명이 한국 시각 하루(자정 기준)에 치를 수 있는 경기 수. */
export const TEAM_MATCHES_PER_DAY = 10;
/** 하루 경기를 다 치른 뒤 1경기가 더 열리는 간격(분). BALANCE_SPEC.teamMatchRechargeMin.def와 같다. */
export const TEAM_MATCH_RECHARGE_MIN = 180;
/**
 * T-11-823 랭크 경기 수입(만 원): 경기를 건 구단주가 받는 중계권료 + 이겼을 때 승리 수당. 받은 쪽은 받지 않는다.
 * 금액은 활성 밸런스(rankMatchIncome · rankWinIncome)에서 온다.
 */
export const rankMatchIncome = (
  won: boolean,
  rules: { rankMatchIncome: number; rankWinIncome: number },
): number =>
  Math.max(0, Math.round(rules.rankMatchIncome)) +
  (won ? Math.max(0, Math.round(rules.rankWinIncome)) : 0);
/**
 * 오늘 남은 랭크 경기와 다음 충전 시각. 하루 경기를 다 치른 순간부터 간격마다 1경기씩 쌓이고, 자정에 처음으로 돌아간다. 따로
 * 저장하지 않고 오늘 건 경기 시각으로 센다. 자정 전에 더 열리지 않으면 nextAt은 null이다. 간격이 0이면 충전하지 않는다.
 */
export function teamMatchAllowance(
  playedAt: readonly string[],
  now: string,
  dayStart: string,
  rechargeMin: number,
): { left: number; nextAt: string | null } {
  const used = playedAt.length;
  if (used < TEAM_MATCHES_PER_DAY) return { left: TEAM_MATCHES_PER_DAY - used, nextAt: null };
  if (rechargeMin <= 0) return { left: 0, nextAt: null };
  const ms = playedAt.map((t) => Date.parse(t)).sort((a, b) => a - b);
  const from = ms[TEAM_MATCHES_PER_DAY - 1]!;
  const gap = rechargeMin * 60_000;
  const earned = Math.max(0, Math.floor((Date.parse(now) - from) / gap));
  const next = from + (earned + 1) * gap;
  return {
    left: Math.max(0, TEAM_MATCHES_PER_DAY + earned - used),
    nextAt: next < Date.parse(dayStart) + 86_400_000 ? new Date(next).toISOString() : null,
  };
}
/** 한 팀의 선발 인원. */
export const LINEUP_SIZE = 11;
/** 팀 시즌보다 앞 시즌 카드면 지난 시즌 선수(T-11-114). 시즌을 모르는 옛 응답은 그 시즌 선수로 본다. */
export const isWildcardSeason = (cardSeason: number | null | undefined, teamSeason: number) =>
  (cardSeason ?? teamSeason) < teamSeason;
/**
 * 지난 시즌 선수 급여 예산(T-11-376)은 없앴다 — 선발에는 시즌과 상관없이 내 선수를 몇 명이든 넣는다. 옛 앱은 팀 응답의
 * pastSalaryBudget(없으면 80)으로 편성을 막으므로, 서버는 급여 합(카드당 최대 20 × 11명)이 닿지 않는 이 값을 보낸다.
 */
export const LEGACY_NO_SALARY_BUDGET = 999;

// T-11-098 친구 · 친선전. 친선전은 레이팅·전적·업적에 들어가지 않고 친구끼리 상대 전적만 남긴다.
/** 친구(보낸·받은 신청 포함) 상한. */
export const FRIENDS_MAX = 50;
/** 구단주 한 명이 한국 시각 하루에 걸 수 있는 친선전 수(랭크 경기와 따로 센다). */
export const FRIENDLY_MATCHES_PER_DAY = 10;
/** T-11-269 시즌 통계에 세는 최근 랭크 경기 상한(건 경기 · 받은 경기 각각). */
export const TEAM_STATS_MATCHES_MAX = 2000;

// T-11-171 친구 초대 이벤트. 아직 은퇴 선수가 없는 구단주가 친구 코드(초대 링크)로 친구 신청을 하면 초대로 기록하고, 그
// 구단주가 선수 커리어를 은퇴까지 마치면 두 사람 모두 리롤권과 프리미엄 스카우트권을 받는다(초대한 쪽은 INVITE_REWARD_MAX명까지).
/** 초대가 성공하면 두 사람이 각각 받는 리롤권 장수(T-11-244 2 → 3). */
export const INVITE_REROLLS = 3;
/** T-11-244 초대가 성공하면 두 사람이 각각 받는 프리미엄 스카우트권 장수. */
export const INVITE_SCOUTS = 1;
/** 초대한 사람이 리롤권을 받는 성공 초대 수 상한(그 뒤 성공은 초대받은 사람만 받는다). */
export const INVITE_REWARD_MAX = 10;

// T-11-834 크리스마스 이벤트 기간 판정(`@offside/contracts/xmas-dates`가 다시 내보낸다). 초대 보상 상수와 같은 곳에 두어 웹에서
// 친구 문구 · 홈 카드 입구가 이미 받는 이 청크에 함께 실린다(따로 두면 청크가 하나 늘어 첫 화면 번들의 청크 목록이 커진다).
export const XMAS_DATES = {
  /** 12/19(토) 00:00 KST. */
  startAt: '2026-12-18T15:00:00.000Z',
  /** 트리는 12/25까지 센다(12/26 00:00 KST에 마감). 받기는 이벤트가 끝날 때까지 된다. */
  treeEndAt: '2026-12-25T15:00:00.000Z',
  /** 1/4(월)까지(1/5 00:00 KST에 끝). */
  endAt: '2027-01-04T15:00:00.000Z',
} as const;

export type XmasPhase = 'before' | 'open' | 'ended';

/** 지금 이벤트 단계. off(밸런스 xmasEvent 0)면 기간이어도 닫는다. */
export function xmasPhase(nowMs: number, off = false): XmasPhase {
  if (off || nowMs >= Date.parse(XMAS_DATES.endAt)) return 'ended';
  return nowMs >= Date.parse(XMAS_DATES.startAt) ? 'open' : 'before';
}

/** 기간 중 친구 초대 보상 배수. */
export const XMAS_INVITE_MULT = 2;

/** 그 시각의 친구 초대 보상 배수(이벤트 기간이면 2, 아니면 1). */
export const xmasInviteMult = (nowMs: number, off = false) =>
  xmasPhase(nowMs, off) === 'open' ? XMAS_INVITE_MULT : 1;
export {
  FRIEND_CODE_CHARS,
  FRIEND_CODE_LENGTH,
  FRIEND_CODE_RE,
  FRIEND_INVITE_PARAM,
  normalizeFriendCode,
} from './friend-code.js';

// 세부 포지션(T-10-091)은 커리어의 dpos와 같은 정의를 쓴다.
export {
  DETAIL_GROUP,
  DETAIL_LABEL,
  anonName,
  type DetailPos,
  type PeakProfile,
  type PosGroup,
} from './positions.js';

export const FORMATION_IDS = ['4-3-3', '4-4-2', '3-5-2'] as const;
export type FormationId = (typeof FORMATION_IDS)[number];

/** 포메이션의 11자리. 순서는 골키퍼 → 수비 → 미드필더 → 공격, 줄 안에서는 왼쪽부터다. */
export const FORMATIONS: Record<FormationId, readonly DetailPos[]> = {
  '4-3-3': ['GK', 'FB', 'CB', 'CB', 'FB', 'DM', 'CM', 'AM', 'W', 'ST', 'W'],
  '4-4-2': ['GK', 'FB', 'CB', 'CB', 'FB', 'W', 'CM', 'CM', 'W', 'ST', 'ST'],
  '3-5-2': ['GK', 'CB', 'CB', 'CB', 'FB', 'DM', 'AM', 'CM', 'FB', 'ST', 'ST'],
};

/** 그라운드에 그릴 줄마다의 인원(골키퍼 줄부터). 합은 11. */
export const FORMATION_ROWS: Record<FormationId, readonly number[]> = {
  '4-3-3': [1, 4, 3, 3],
  '4-4-2': [1, 4, 4, 2],
  '3-5-2': [1, 3, 5, 2],
};

/** 자유 편성 좌표(공격이 위, 가로·세로 0~100)와 그 자리의 경기 포지션. */
export type TeamPosition = { x: number; y: number; slot: DetailPos };
export type TeamLayout = readonly TeamPosition[];

/** 옛 팀은 저장된 포메이션으로 좌표를 만든다. */
export function presetLayout(formation: FormationId): TeamPosition[] {
  const rows = FORMATION_ROWS[formation];
  let at = 0;
  return rows.flatMap((count) =>
    Array.from({ length: count }, (_, col) => {
      const slot = FORMATIONS[formation][at++]!;
      const x = (100 * (col + 1)) / (count + 1);
      return {
        x:
          slot === 'FB' || slot === 'W'
            ? col < count / 2
              ? 18
              : 82
            : slot === 'CB'
              ? Math.max(30, Math.min(70, x))
              : x,
        y: { GK: 91, FB: 75, CB: 75, DM: 62, CM: 49, AM: 37, W: 25, ST: 16 }[BASE_DETAIL[slot]],
        slot,
      };
    }),
  );
}

/** 옮긴 필드 위치를 경기 포지션으로 해석한다. 골키퍼는 첫 자리 하나로 유지한다. */
export function legacyPositionRole(x: number, y: number, index: number): DetailPos {
  if (index === 0) return 'GK';
  const wide = x < 28 || x > 72;
  if (y < 28) return wide ? 'W' : 'ST';
  if (y < 43) return 'AM';
  if (y < 56) return 'CM';
  if (y < 67) return 'DM';
  return wide ? 'FB' : 'CB';
}

/** Coordinate roles for new edits. Existing saved layouts retain their recorded slots until saved. */
export function positionRole(x: number, y: number, index: number): DetailPos {
  if (index === 0) return 'GK';
  // Keep the preset midfield at x=25/75 central; side lanes sit at x=18/82.
  const wide = y < 28 || y >= 67 ? x < 28 || x > 72 : x < 24 || x > 76;
  if (wide) {
    if (y < 43) return x < 50 ? 'LW' : 'RW';
    if (y < 56) return x < 50 ? 'LM' : 'RM';
    if (y < 67) return x < 50 ? 'LWB' : 'RWB';
    return x < 50 ? 'LB' : 'RB';
  }
  if (y < 20) return 'ST';
  if (y < 28) return 'CF';
  if (y < 34) return 'SS';
  if (y < 43) return 'AM';
  if (y < 56) return 'CM';
  if (y < 67) return 'DM';
  return y >= 79 ? 'SW' : 'CB';
}
export const positionedLayout = (layout: TeamLayout): TeamPosition[] =>
  layout.map((p, i) => ({ ...p, slot: positionRole(p.x, p.y, i) }));

/**
 * T-11-216 시즌 1 배치 프리셋. 저장 · 응답의 formation은 옛 앱도 아는 세 값(base)으로 두고, 모양은 자유 배치(layout)로
 * 저장한다 — 자리마다의 포지션은 positionRole로 정해져 손으로 끌어 놓은 배치와 같다(경기 규칙은 그대로). 배치가 프리셋과
 * 꼭 같으면 shapeOf가 그 이름을 돌려준다.
 */
/** T-11-217 팀 프리셋 수 · 이름 길이 상한. */
export const TEAM_PRESET_MAX = 5;
export const TEAM_PRESET_NAME_MAX = 12;

type ShapePoint = readonly [x: number, y: number];
// 카드가 덜 겹치게 줄 사이를 넓히고, 위아래로 가까운 자리는 옆으로 비켜 둔다. 첫 점은 골키퍼.
const GK: ShapePoint = [50, 91];
const BACK4: readonly ShapePoint[] = [
  [15, 74],
  [37, 77],
  [63, 77],
  [85, 74],
];
const SHAPES = {
  '4-2-3-1': {
    base: '4-3-3',
    points: [GK, ...BACK4, [36, 57], [64, 57], [16, 38], [50, 40], [84, 38], [50, 17]],
  },
  '4-1-4-1': {
    base: '4-3-3',
    points: [GK, ...BACK4, [50, 59], [15, 46], [35, 44], [65, 44], [85, 46], [50, 18]],
  },
  '4-3-3 F9': {
    base: '4-3-3',
    points: [GK, ...BACK4, [30, 47], [50, 59], [70, 47], [16, 26], [50, 24], [84, 26]],
  },
  '4-4-1-1': {
    base: '4-4-2',
    points: [GK, ...BACK4, [15, 50], [37, 52], [63, 52], [85, 50], [50, 32], [50, 13]],
  },
  '3-4-3': {
    base: '3-5-2',
    points: [
      GK,
      [30, 75],
      [50, 77],
      [70, 75],
      [13, 60],
      [38, 52],
      [62, 52],
      [87, 60],
      [16, 26],
      [50, 16],
      [84, 26],
    ],
  },
  '5-3-2': {
    base: '3-5-2',
    points: [
      [50, 93],
      [12, 62],
      [30, 73],
      [50, 80],
      [70, 73],
      [88, 62],
      [28, 46],
      [50, 52],
      [72, 46],
      [38, 18],
      [62, 18],
    ],
  },
} as const satisfies Record<string, { base: FormationId; points: readonly ShapePoint[] }>;
export type ShapeId = keyof typeof SHAPES;
export const SHAPE_IDS = Object.keys(SHAPES) as ShapeId[];
/** 프리셋이 저장할 formation(옛 앱이 아는 값). */
export const shapeBase = (id: ShapeId): FormationId => SHAPES[id].base;
/** 프리셋 배치(골키퍼 + 필드 10명). */
export const shapeLayout = (id: ShapeId): TeamPosition[] =>
  SHAPES[id].points.map(([x, y], i) => ({
    x,
    y,
    slot: positionRole(x, y, i),
  }));
/** 배치가 프리셋과 꼭 같으면 그 이름, 아니면 저장된 formation(옮긴 배치 · 기본 포메이션). */
/** 배치가 정확히 맞는 프리셋. 손으로 옮겼으면 null. */
export function matchShape(layout: TeamLayout | null | undefined): ShapeId | null {
  if (!layout) return null;
  return (
    SHAPE_IDS.find((k) =>
      shapeLayout(k).every((p, i) => p.x === layout[i]?.x && p.y === layout[i]?.y),
    ) ?? null
  );
}

export function shapeOf(formation: FormationId, layout: TeamLayout | null | undefined): string {
  return matchShape(layout) ?? formation;
}

/**
 * 최고 시점 능력치(PeakProfile)가 없는 선수(이 기능 전에 은퇴한 선수)가 그 자리에서 내는 비율. 세부 포지션이
 * 같으면 1.0, 세부 포지션을 모르고(null) 같은 계열이면 0.95, 같은 계열의 다른 세부 포지션이면 0.9, 필드
 * 플레이어끼리 다른 계열이면 0.75, 골키퍼 ↔ 필드는 0.3.
 */
export function fit(slot: DetailPos, pos: PosGroup, dpos?: DetailPos | null): number {
  const group = DETAIL_GROUP[slot];
  if (group === pos) {
    if (dpos == null) return 0.95;
    return BASE_DETAIL[dpos] === BASE_DETAIL[slot] ? 1 : 0.9;
  }
  return group === 'GK' || pos === 'GK' ? 0.3 : 0.75;
}

/** 자리 실력을 정하는 선수 정보. roles가 있으면(최고 시점 능력치) 그 자리 역할의 실력을 그대로 쓴다. */
export type SlotPlayer = {
  peak: number;
  pos: PosGroup;
  dpos?: DetailPos | null;
  roles?: PeakProfile['roles'] | null;
  /** 유형 id(T-11-237 타겟맨 스트라이커 자리 보정). 구버전 응답에는 없다. */
  type?: string | null | undefined;
  /** T-11-373 카드 강화 단계(0~5). 자리 실력에 강화 OVR을 더한다. 구버전 응답에는 없다. */
  enhance?: number | null | undefined;
};

/**
 * T-11-197 자리 실력이 최고 OVR(주 포지션 실력)을 넘을 수 있는 폭. 주 포지션보다 다른 자리가 더 맞는 선수(예: 수미가
 * 더 높은 박스 투 박스)가 손해를 보지 않게 하되, 풀백이 센터백 자리에서 센터백보다 크게 앞서지 않게 묶는다. 서버도
 * 은퇴 기록의 자리별 실력을 이 폭까지만 받는다(apps/api plausibility boundProfile).
 */
export const SLOT_OVER_PEAK = 2;

/**
 * 그 자리에서의 실력. 최고 시점 능력치가 있으면 그 자리 역할의 실력(최고 OVR + SLOT_OVER_PEAK까지) — 발 빠른 센터백은
 * 풀백 자리에서도 잘 뛰고, 슈팅형 스트라이커는 윙어 자리에서 떨어진다. 없으면 최고 OVR × 적합도(반올림).
 */
export const slotRating = (slot: DetailPos, p: SlotPlayer): number =>
  baseSlotRating(slot, p) + enhanceOvr(p.enhance);

/** 강화 OVR을 빼고 본 자리 실력. */
function baseSlotRating(slot: DetailPos, p: SlotPlayer): number {
  if (!p.roles) return Math.round(p.peak * fit(slot, p.pos, p.dpos));
  const role = p.roles[slot] ?? p.roles[BASE_DETAIL[slot]];
  // T-11-237 타겟맨 유형은 최고 OVR을 스트라이커·타겟맨 역할 중 높은 쪽으로 잰다(T-11-229). 자리별 실력의 ST는 스트라이커
  // 역할로만 저장돼 헤딩·몸싸움으로 키운 타겟맨이 스트라이커 자리에서도 최고 OVR보다 낮게 뛰었다 — 스트라이커 자리는 최고 OVR 아래로 내리지 않는다.
  const own =
    p.type === 'target' && BASE_DETAIL[slot] === 'ST'
      ? Math.max(role, p.peak)
      : // T-11-383 윙어 유형은 좌·우 미드필더 자리에서 중앙 미드필더 · 윙어 역할 중 높은 쪽으로 뛴다. 선수 커리어 OVR(T-11-236
        // wingerRole)과 같은 규칙인데 팀 자리만 중앙 미드필더 역할로 재서 측면 미드필더 윙어가 제자리에서 크게 떨어졌다.
        p.type === 'winger' && (slot === 'LM' || slot === 'RM')
        ? Math.max(role, p.roles.W)
        : role;
  return Math.min(own, p.peak + SLOT_OVER_PEAK);
}

/**
 * 그 자리 적합도(보여 주기) — 자리별 실력이 있으면 최고 OVR 대비 비율(소수 둘째 자리, 주 포지션보다 맞으면 1을 넘는다), 없으면 적합도 규칙.
 * rating은 slotRating 값(강화 OVR 포함)을 받고, 적합도는 강화 OVR을 빼고 잰다.
 */
export const slotFit = (slot: DetailPos, p: SlotPlayer, rating = slotRating(slot, p)): number =>
  p.roles && p.peak > 0
    ? Math.round(((rating - enhanceOvr(p.enhance)) / p.peak) * 100) / 100
    : fit(slot, p.pos, p.dpos);

/** 팀의 세 줄. */
export const LINES = ['atk', 'mid', 'def'] as const;
export type Line = (typeof LINES)[number];
export type LineStrength = Record<Line, number> & { gk: number };

/**
 * 자리마다 공격·중원·수비에 보태는 몫(합 1, 골키퍼는 골문만). 풀백은 수비 중심에 측면 공격 가담, 수비형
 * 미드필더는 중원과 수비 반반, 윙어는 공격 중심에 중원 가담.
 */
export const SLOT_LINES: Record<Exclude<DetailPos, 'GK'>, Record<Line, number>> = expandDetailRoles(
  {
    GK: { atk: 0, mid: 0, def: 0 },
    ST: { atk: 0.9, mid: 0.1, def: 0 },
    W: { atk: 0.65, mid: 0.3, def: 0.05 },
    AM: { atk: 0.4, mid: 0.55, def: 0.05 },
    CM: { atk: 0.15, mid: 0.65, def: 0.2 },
    DM: { atk: 0.05, mid: 0.5, def: 0.45 },
    FB: { atk: 0.2, mid: 0.3, def: 0.5 },
    CB: { atk: 0, mid: 0.05, def: 0.95 },
  },
);
/**
 * 줄마다 기준 인원(필드 10명의 몫 합과 같은 10). 한 줄에 몫이 기준보다 많으면 그 줄이 LINE_PRESENCE_K점씩 세지고,
 * 합이 늘 10이라 다른 줄은 그만큼 약해진다 — 포메이션을 바꾸면 공격·중원·수비 무게가 옮겨 간다.
 */
export const LINE_BASE: Record<Line, number> = { atk: 3.25, mid: 2.85, def: 3.9 };
export const LINE_PRESENCE_K = 4;
/**
 * T-11-874 서비스 시즌 3부터 쓰는 줄마다의 인원 보정. 한 자리에 한 명을 세울 때 팀이 얻는 힘이 자리마다 비슷하도록 줄마다
 * 크기(k)를 다르게 둔다. 인원이 기준에서 범위(range)보다 더 벗어나면 세 줄의 보정을 같은 비율로 줄인다.
 * 시즌 2까지의 팀 · 경기는 LINE_PRESENCE_K로 센다.
 */
export const LINE_PRESENCE_S3_SEASON = 3;
export const LINE_PRESENCE_S3: Record<Line, { k: number; range: number }> = {
  atk: { k: 3, range: 1.2 },
  mid: { k: 6, range: 0.7 },
  def: { k: 4, range: 1.6 },
};

/** 줄마다의 인원 몫(w) → 그 서비스 시즌의 인원 보정. */
function linePresence(w: Record<Line, number>, season: number): Record<Line, number> {
  const over = (l: Line) => w[l] - LINE_BASE[l];
  if (season < LINE_PRESENCE_S3_SEASON)
    return {
      atk: LINE_PRESENCE_K * over('atk'),
      mid: LINE_PRESENCE_K * over('mid'),
      def: LINE_PRESENCE_K * over('def'),
    };
  const scale = Math.max(1, ...LINES.map((l) => Math.abs(over(l)) / LINE_PRESENCE_S3[l].range));
  const at = (l: Line) => (LINE_PRESENCE_S3[l].k * over(l)) / scale;
  return { atk: at('atk'), mid: at('mid'), def: at('def') };
}

/**
 * 11자리 실력 → 공격·중원·수비(몫 가중 평균 + 인원 보정)와 골키퍼. 빈 자리는 유스 선수로 센다. synergy를 주면(T-11-105)
 * 자리 실력에 주발 보정을, 줄 힘에 듀오·팀 색깔 보정을 더한다. season은 그 팀 · 경기의 서비스 시즌(T-11-874 인원 보정).
 */
export function lineStrength(
  formation: readonly DetailPos[],
  ratings: readonly (number | null)[],
  synergy: Pick<TeamSynergy, 'foot' | 'lines'> | null,
  season: number,
): LineStrength {
  const sum: Record<Line, number> = { atk: 0, mid: 0, def: 0 };
  const w: Record<Line, number> = { atk: 0, mid: 0, def: 0 };
  let gk = YOUTH_OVR;
  formation.forEach((slot, i) => {
    const r = (ratings[i] ?? YOUTH_OVR) + (synergy?.foot[i] ?? 0);
    if (slot === 'GK') {
      gk = r;
      return;
    }
    for (const l of LINES) {
      const share = SLOT_LINES[slot][l];
      sum[l] += share * r;
      w[l] += share;
    }
  });
  const presence = linePresence(w, season);
  const line = (l: Line) => (w[l] ? sum[l] / w[l] : YOUTH_OVR) + presence[l];
  const b = synergy?.lines;
  return {
    atk: line('atk') + (b?.atk ?? 0),
    mid: line('mid') + (b?.mid ?? 0),
    def: line('def') + (b?.def ?? 0),
    gk: gk + (b?.gk ?? 0),
  };
}

/** 팀 OVR = 11자리 실력의 평균(반올림). 빈 자리는 유스 선수(YOUTH_OVR)로 센다. */
export function teamOvr(ratings: readonly (number | null)[]): number {
  let sum = 0;
  for (let i = 0; i < LINEUP_SIZE; i++) sum += ratings[i] ?? YOUTH_OVR;
  return Math.round(sum / LINEUP_SIZE);
}

// T-11-028 시즌 업적 점수·등급. 업적은 선수·팀·구단주·감독(감독 시뮬레이션이 열리면 공개) 넷으로 나뉘고, 달성한 업적의
// 점수 합이 그 시즌 구단주 등급이 된다. 시즌마다 처음부터 다시 쌓으므로 등급도 시즌마다 새로 오른다.
export const ACH_CATEGORIES = ['player', 'team', 'owner', 'manager'] as const;
export type AchCategory = (typeof ACH_CATEGORIES)[number];
/**
 * 시즌 등급(오름차순 min = 그 등급에 필요한 점수). 프리시즌 구단주 297명의 점수(2026-10-01)로 잡았다 — 중앙값 실버,
 * 상위 25% 골드, 상위 5% 플래티넘, 상위 1% 다이아. 레전드는 팀·구단주 업적까지 시즌 내내 채워야 닿는다.
 */
export const ACH_GRADES = [
  { id: 'rookie', name: '루키', min: 0 },
  { id: 'bronze', name: '브론즈', min: 200 },
  { id: 'silver', name: '실버', min: 500 },
  { id: 'gold', name: '골드', min: 1000 },
  { id: 'platinum', name: '플래티넘', min: 1600 },
  { id: 'diamond', name: '다이아', min: 2400 },
  { id: 'legend', name: '레전드', min: 3500 },
] as const;
export type AchGrade = (typeof ACH_GRADES)[number];

/** 점수의 등급과 다음 등급(맨 위면 null). */
export function achGradeOf(score: number): { grade: AchGrade; next: AchGrade | null } {
  let i = 0;
  while (i + 1 < ACH_GRADES.length && score >= ACH_GRADES[i + 1]!.min) i++;
  return { grade: ACH_GRADES[i]!, next: ACH_GRADES[i + 1] ?? null };
}

/**
 * T-11-489 이 시즌부터 등급을 업적 점수가 아니라 구단주 랭킹 상위 비율로 정한다. 점수 기준은 업적이 늘고 보상 상한이
 * 풀릴수록 위로 쏠린다. 시즌 1까지(프리시즌 포함)는 점수 기준 그대로 둔다(굳힌 티어를 바꾸지 않는다).
 */
export const ACH_TIER_FROM_SEASON = 2;
/**
 * 등급마다 들어가는 상위 비율(%, 그 등급 이상 누적). 시즌 1 마감 분포(로그인 구단주 8,047명: 레전드 2.4% · 다이아까지
 * 8.1% · 플래티넘까지 20.7% · 골드까지 41.5% · 실버까지 70.8% · 브론즈까지 88.2%)에 맞췄다. 루키는 나머지와 점수 0.
 */
export const ACH_GRADE_TOP = {
  bronze: 90,
  silver: 70,
  gold: 40,
  platinum: 20,
  diamond: 8,
  legend: 2,
} as const satisfies Record<Exclude<AchGrade['id'], 'rookie'>, number>;

/** 그 시즌 등급이 상위 비율 기준인가. */
export const achTierByRank = (season: number): boolean => season >= ACH_TIER_FROM_SEASON;

/** 그 등급에 드는 마지막 순위(랭킹 인원 ranked명 중 상위 비율, 적어도 1위). 루키는 끝까지. */
export function achGradeCutoff(id: AchGrade['id'], ranked: number): number {
  if (id === 'rookie') return Math.max(1, ranked);
  return Math.max(1, Math.floor((ranked * ACH_GRADE_TOP[id]) / 100));
}

/** 구단주의 시즌 업적 자리 — 점수, 랭킹 순위(점수 0이면 null), 랭킹에 오른 구단주 수. */
export type AchStanding = { season: number; score: number; rank: number | null; ranked: number };

/**
 * 시즌 등급과 다음 등급. 상위 비율 시즌이면 nextRank = 다음 등급에 들려면 올라야 하는 순위(맨 위면 null), 점수 시즌이면
 * null(다음 등급은 next.min점).
 */
export function achGradeAt(s: AchStanding): {
  grade: AchGrade;
  next: AchGrade | null;
  nextRank: number | null;
} {
  if (!achTierByRank(s.season)) return { ...achGradeOf(s.score), nextRank: null };
  let i = 0;
  if (s.rank !== null && s.score > 0)
    while (i + 1 < ACH_GRADES.length && s.rank <= achGradeCutoff(ACH_GRADES[i + 1]!.id, s.ranked))
      i++;
  const next = ACH_GRADES[i + 1] ?? null;
  return { grade: ACH_GRADES[i]!, next, nextRank: next ? achGradeCutoff(next.id, s.ranked) : null };
}

/**
 * T-11-357 업적 달성 보상(아이템만 · 확률·가격은 그대로). 업적(단계 업적은 단계마다)의 점수로 난이도를 나눈다 —
 * 40점 미만은 없음, 40~79점은 잠재력 강화권 1장, 80~149점은 2장, 150~249점은 강화권 3장 + 프리미엄 스카우트권 1장,
 * 250점 이상은 강화권 3장 + 스카우트권 2장. 시즌마다 업적이 처음부터 다시 쌓이므로 보상도 시즌마다 업적·단계당 한 번이다
 * (서버 gift_claims 'ach:<시즌>:<업적>[:<단계>]'). 시즌 상한은 없다(10-21 해제). 시즌 1 운영 표본(무작위 600명)에서
 * 강화권 중앙값 11장 · 상위 10% 36장, 스카우트권은 13%가 받는다.
 */
export const ACH_REWARD_TIERS: readonly { min: number; boost: number; scout: number }[] = [
  { min: 250, boost: 3, scout: 2 },
  { min: 150, boost: 3, scout: 1 },
  { min: 80, boost: 2, scout: 0 },
  { min: 40, boost: 1, scout: 0 },
];
/** 보상이 있는 가장 낮은 업적 점수. */
export const ACH_REWARD_MIN = ACH_REWARD_TIERS[ACH_REWARD_TIERS.length - 1]!.min;
export type AchReward = { boost: number; scout: number };
/** 한 업적(단계)의 점수로 정하는 보상. 없으면 null. */
export function achRewardOf(points: number): AchReward | null {
  const t = ACH_REWARD_TIERS.find((x) => points >= x.min);
  return t ? { boost: t.boost, scout: t.scout } : null;
}
/**
 * T-11-541 시즌 2부터 쓰는 업적 보상 표. 시즌이 25일에서 30~60일로 길어져 같은 표면 보상이 시즌 길이만큼 늘어난다.
 * 문턱을 올려(50 · 100 · 160 · 240점) 업적 하나(단계 하나)의 보상을 조금 줄였다. 시즌 1 업적 보상(ACH_SEASON_GIFT)과
 * 이미 받은 보상은 예전 표(ACH_REWARD_TIERS) 그대로다.
 */
export const ACH_REWARD_TIERS_V2: readonly { min: number; boost: number; scout: number }[] = [
  { min: 240, boost: 3, scout: 1 },
  { min: 150, boost: 2, scout: 1 },
  { min: 100, boost: 2, scout: 0 },
  { min: 40, boost: 1, scout: 0 },
];
export const ACH_REWARD_V2_FROM_SEASON = 2;
/**
 * T-11-541 끝없는 단계(정해 둔 단계 뒤로 이어지는 단계) 한 칸의 보상. 점수는 사다리 마지막 점수를 그대로 주지만 보상은
 * 강화권 1장으로 묶어, 오래 뛸수록 보상이 끝없이 커지지 않게 한다.
 */
export const ACH_ENDLESS_STEP_REWARD: AchReward = { boost: 1, scout: 0 };
/**
 * T-11-832 이 시즌부터 끝없는 단계는 한 칸 걸러 보상을 준다(첫 칸 · 셋째 칸 · …). 시즌 2(32일) 27일째 단계 보상 칸 최고
 * 128칸으로, 오래 뛰는 최상위권의 강화권이 끝없이 늘었다. 정해 둔 단계 보상은 그대로다.
 */
export const ACH_ENDLESS_SPARSE_FROM_SEASON = 3;
/** 끝없는 단계 n칸째(1부터)의 보상. 시즌 3부터 짝수 칸은 없다. */
export const achEndlessRewardAt = (season: number, n: number): AchReward | null =>
  season >= ACH_ENDLESS_SPARSE_FROM_SEASON && n % 2 === 0 ? null : ACH_ENDLESS_STEP_REWARD;
/** 그 시즌의 업적(단계) 보상. 시즌 2부터 새 표, 그 앞은 예전 표. */
export function achRewardAt(season: number, points: number): AchReward | null {
  if (season < ACH_REWARD_V2_FROM_SEASON) return achRewardOf(points);
  const t = ACH_REWARD_TIERS_V2.find((x) => points >= x.min);
  return t ? { boost: t.boost, scout: t.scout } : null;
}
/**
 * T-11-541 이 시즌부터 단계 업적에 끝이 없다 — 정해 둔 마지막 단계 뒤로도 다음 목표가 계속 이어진다(api
 * team/achievements.ts stepsOf). 시즌 1까지는 마감된 점수 · 시즌 1 업적 보상 장수가 바뀌지 않게 정해 둔 단계에서 멈춘다.
 */
export const ACH_ENDLESS_FROM_SEASON = 2;
/**
 * T-11-541 이 시즌부터 업적이 다양해진다 — 한 시즌의 위업 · 커리어의 모양 · 경기 장면 같은 새 업적과 업적마다 다른
 * 단계 점수(쌓기 업적은 완만하게, 어려운 위업은 짧고 가파르게). 시즌 1 업적 · 점수 · 보상은 그대로다.
 */
export const ACH_VARIETY_FROM_SEASON = 2;

/**
 * T-11-541 시즌 점수 보너스 — 업적 점수가 every점을 넘을 때마다(1,500 · 3,000 · …, 끝없이) 잠재력 강화권 boost장과
 * 리롤권 reroll장을 주고, scoutEvery번째 보너스마다(6,000 · 12,000 · …) 프리미엄 스카우트권 1장을 더한다. 단계 보상
 * (ACH_REWARD_TIERS_V2)과 따로 준다. 시즌 1(25일) 마감 분포는 로그인 구단주 8,539명 중 1,000점 이상 41% · 상위 10%
 * 2,280점 · 최고 9,740점이다. 시즌 2는 30~60일로 길고 업적도 늘어 점수가 오르므로, 처음 잡은 1,000점마다에서
 * 1,500점마다 · 스카우트권은 네 번째마다로 줄여 45일 시즌 추정(중앙값 1번 · 상위 10% 1~2번 · 최고 5~6번)을 시즌 1
 * 단계 보상과 비슷한 폭에 맞췄다. 서버 gift_claims 'ach:<시즌>:score:<k>'로 시즌마다 보너스당 한 번이다.
 */
export const ACH_SCORE_BONUS = {
  fromSeason: 2,
  every: 1500,
  boost: 1,
  reroll: 2,
  scoutEvery: 4,
} as const;
/**
 * T-11-832 시즌 3부터 점수 보너스 간격을 1,500 → 2,000점으로 넓힌다(스카우트권은 그대로 네 번째마다 → 8,000점마다).
 * 시즌 2 27일째(32일 시즌) 최고 13,830점이 보너스 9번으로, 45일 시즌 추정 최고 5~6번을 넘었다. 같은 점수면 6번이 된다.
 */
export const ACH_SCORE_BONUS_V3 = { fromSeason: 3, every: 2000 } as const;
/** 그 시즌의 점수 보너스 간격. 시즌을 모르면 예전 간격. */
export const achScoreBonusEvery = (season?: number): number =>
  season !== undefined && season >= ACH_SCORE_BONUS_V3.fromSeason
    ? ACH_SCORE_BONUS_V3.every
    : ACH_SCORE_BONUS.every;
export type AchBonusReward = { boost: number; scout: number; reroll: number };
/** k번째(1부터) 점수 보너스의 아이템. */
export function achScoreBonusOf(k: number): AchBonusReward {
  const b = ACH_SCORE_BONUS;
  return { boost: b.boost, reroll: b.reroll, scout: k % b.scoutEvery === 0 ? 1 : 0 };
}
/** 점수로 닿은 보너스 수. */
export const achScoreBonusCount = (score: number, season?: number): number =>
  Math.max(0, Math.floor(score / achScoreBonusEvery(season)));

/**
 * 업적 보상을 처음 주는 시즌. 시즌 중에는 경제를 바꾸지 않으므로 그 앞 시즌(시즌 1)에는 주지도 표시하지도 않는다 — 개막
 * 전에 배포해도 시즌 1 달성에는 주지 않고, 시즌 2는 첫 달성부터(개막 뒤 배포면 그 사이 달성도 다음에 셀 때) 준다.
 */
export const ACH_REWARD_FIRST_SEASON = 2;
/**
 * T-11-386 시즌 1 업적 보상 — 시즌 1에 달성한 업적을 시즌 2 보상 표(achRewardOf)로 세어 시즌 2 동안 홈 선물
 * 카드의 받기 버튼으로 한 번 준다. 시즌 1 기록은 마감 뒤 바뀌지 않아 처음 셀 때 장수를 적어 두고 그 값으로 준다.
 */
export const ACH_SEASON_GIFT = {
  id: 'ach-season-1',
  season: ACH_REWARD_FIRST_SEASON - 1,
  openSeason: ACH_REWARD_FIRST_SEASON,
} as const;

/**
 * T-11-487 시즌 1 기록 보상 — 시즌 1 명예의 전당 기록(마감 시각 기준)으로 시즌 2 동안 홈 선물 카드에서 한 번 준다.
 * T-11-813부터 매 시즌 같은 표로 준다(recordSeasonGiftFor).
 * 로그인한 구단주만 받는다. 세 갈래를 더하며, 레전드 점수 · 발롱도르는 맞는 칸 하나만 받는다. 컵은 대회마다 단계 보상을
 * 이미 줘서 더하지 않는다(2026-10-25 사용자 결정). 장수 기준: 컵 우승 15 · 3 · 3, BEST 11 10 · 2 · 2, 컵 4강 7 · 1 · 1.
 */
export const RECORD_SEASON_GIFT = { id: 'rec-season-1', season: 1, openSeason: 2 } as const;
/** T-11-813 시즌 기록 보상 id 앞부분. 시즌 N 기록은 'rec-season-N'(시즌 1은 RECORD_SEASON_GIFT.id와 같다). */
export const RECORD_GIFT_PREFIX = 'rec-season-';
/**
 * T-11-813 시즌 기록 보상을 시즌 1만이 아니라 매 시즌으로(2026-11-22 운영자 결정, 레전드 점수 개선 C안). 지금 시즌(openSeason)
 * 동안 지난 시즌 기록으로 한 번 준다. 상위권이 오래 키운 레전드 · 아이콘이 시즌마다 아이템으로 돌아오게 한다(구단 자금은 주지 않는다).
 * 시즌 1(프리시즌 다음 첫 시즌) 전에는 없다.
 */
export const recordSeasonGiftFor = (openSeason: number | null) =>
  openSeason !== null && openSeason >= 2
    ? ({
        id: `${RECORD_GIFT_PREFIX}${openSeason - 1}`,
        season: openSeason - 1,
        openSeason,
      } as const)
    : null;

/**
 * T-11-517 광고 제거 구매 감사 선물 — 클럽 멤버십에 광고 제거가 들어가면서, 그 전에 광고 제거를 산 구단주(서버 구매 기록이
 * 프로필에 묶인 것, 환불 · 시험 구매 제외)에게 홈 선물 칸에서 한 번 준다(2026-10-26 사용자 결정). before 뒤에 산 구매는 세지 않는다.
 */
export const AD_FREE_THANKS_GIFT = {
  id: 'adfree-thanks-1',
  before: '2026-11-01T00:00:00.000Z',
  boost: 5,
  scout: 0,
  reroll: 5,
} as const;

/**
 * T-11-664 업데이트 감사 선물 — 급여 폐지 · 강화 유료화 안내 공지(2026-11-08)와 함께 로그인한 구단주에게 프리미엄 스카우트권
 * 5장을 홈 선물 칸에서 한 번 준다(2026-11-08 사용자 결정). from 이상 until 미만(11-08 00:00 ~ 11-09 24:00 KST)에만 보인다.
 * 기간이 짧아 홈 선물 칸에서 다른 선물보다 먼저 보여 준다.
 */
export const UPDATE_THANKS_GIFT = {
  id: 'update-thanks-1108',
  from: '2026-11-07T15:00:00.000Z',
  until: '2026-11-09T15:00:00.000Z',
  boost: 0,
  scout: 5,
  reroll: 0,
} as const;
export type RecordReward = { reroll: number; scout: number; boost: number };
/** 명예의 전당 순위(구단주의 가장 높은 선수, 시즌 결산 hof_rank와 같은 순서) 단계. 10-25 1000위 레전드 점수 약 2,245. */
export const RECORD_HOF_TIERS: readonly ({ maxRank: number } & RecordReward)[] = [
  { maxRank: 1, reroll: 15, scout: 3, boost: 3 },
  { maxRank: 10, reroll: 10, scout: 2, boost: 2 },
  { maxRank: 100, reroll: 7, scout: 1, boost: 1 },
  { maxRank: 500, reroll: 5, scout: 1, boost: 0 },
  { maxRank: 1000, reroll: 3, scout: 0, boost: 0 },
];
/** 레전드 점수: 아이콘(1,800점 이상) 수, 아이콘이 없으면 레전드(1,100점 이상) 보유. 위에서부터 맞는 칸 하나. */
export const RECORD_LEGEND_TIERS: readonly ({ icons: number; legends: number } & RecordReward)[] = [
  { icons: 5, legends: 0, reroll: 0, scout: 1, boost: 3 },
  { icons: 1, legends: 0, reroll: 0, scout: 0, boost: 2 },
  { icons: 0, legends: 1, reroll: 0, scout: 0, boost: 1 },
];
/** 발롱도르를 받은 선수 수(수상 횟수가 아니다 — 시즌 1 수상 선수가 1만 4천 명으로 흔하다). */
export const RECORD_BALLON_TIERS: readonly ({ players: number } & RecordReward)[] = [
  { players: 5, reroll: 7, scout: 1, boost: 1 },
  { players: 2, reroll: 5, scout: 0, boost: 1 },
  { players: 1, reroll: 3, scout: 0, boost: 0 },
];
/** 보상을 셀 시즌 기록. hofRank는 명예의 전당 선수가 없으면 null. legends는 아이콘을 뺀 레전드가 아니라 1,100점 이상 전부. */
export type SeasonRecordFacts = {
  hofRank: number | null;
  icons: number;
  legends: number;
  ballonPlayers: number;
};
const NONE: RecordReward = { reroll: 0, scout: 0, boost: 0 };
const pick = ({ reroll, scout, boost }: RecordReward): RecordReward => ({ reroll, scout, boost });
/** 갈래별 보상과 합. */
export function seasonRecordRewardOf(f: SeasonRecordFacts) {
  const hof = RECORD_HOF_TIERS.find((t) => f.hofRank !== null && f.hofRank <= t.maxRank);
  const legend = RECORD_LEGEND_TIERS.find((t) =>
    t.icons > 0 ? f.icons >= t.icons : f.legends >= t.legends,
  );
  const ballon = RECORD_BALLON_TIERS.find((t) => f.ballonPlayers >= t.players);
  const parts = {
    hof: hof ? pick(hof) : NONE,
    legend: legend ? pick(legend) : NONE,
    ballon: ballon ? pick(ballon) : NONE,
  };
  const total = (k: keyof RecordReward) => parts.hof[k] + parts.legend[k] + parts.ballon[k];
  return {
    parts,
    total: { reroll: total('reroll'), scout: total('scout'), boost: total('boost') },
  };
}

/** 업적 랭킹 한 페이지의 구단주 수. */
export const ACH_RANK_PER_PAGE = 20;

/** 한 경기 골 수 분포를 끊는 자리(그 이상은 마지막 칸에 모은다). 서버 경기 시뮬레이션의 골 상한과 같다. */
export const MATCH_MAX_GOALS = 9;

function goalDist(lambda: number): number[] {
  const out: number[] = [];
  let p = Math.exp(-lambda);
  let left = 1;
  for (let k = 0; k < MATCH_MAX_GOALS; k++) {
    out.push(p);
    left -= p;
    p *= lambda / (k + 1);
  }
  out.push(Math.max(0, left));
  return out;
}

/**
 * T-11-405 두 팀 기대 득점으로 90분 승 · 무 · 패 확률(포아송). 서버의 경기 전 예상과 T-11-760 결과 화면의 '경기 전 예상'이
 * 같은 계산을 쓴다.
 */
export function oddsOfXg(homeXg: number, awayXg: number) {
  const h = goalDist(homeXg);
  const a = goalDist(awayXg);
  let win = 0;
  let draw = 0;
  for (let i = 0; i < h.length; i++)
    for (let j = 0; j < a.length; j++) {
      const p = h[i]! * a[j]!;
      if (i > j) win += p;
      else if (i === j) draw += p;
    }
  return { win, draw, loss: Math.max(0, 1 - win - draw) };
}
/** 승 · 패 확률을 정수 %로 반올림하고 합이 100이 되게 무승부로 맞춘다. */
export function oddsPercent(o: { win: number; loss: number }) {
  const win = Math.round(o.win * 100);
  const loss = Math.round(o.loss * 100);
  return { win, draw: Math.max(0, 100 - win - loss), loss };
}
