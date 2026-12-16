// T-11-864a 팀 랭킹 구간 · 루키 탭과 '구간 n위' 한 줄(웹 · 앱 공통). 열림 여부는 밸런스 rankGroupsOpen(기기에 받아 둔 활성 밸런스)이고,
// 순위 값은 서버(GET /v1/owner-team groupRank · GET /v1/attendance teamGroup)가 센다. 보상은 없다.
import { TEAM_RANK_GROUPS, type TeamRankGroup } from '@offside/contracts/owner-team';
import { latestBalance } from '@offside/game/balance';
import { teamRankGroupText as L } from './i18n/ko/teamRankGroup.js';
import { num } from './teamText.js';

export { TEAM_RANK_GROUPS, type TeamRankGroup };

/** 구간 · 루키 탭을 보일지(운영 도구에서 끌 수 있다). */
export const rankGroupsOpen = (values = latestBalance().values): boolean =>
  values.rankGroupsOpen >= 1;

/** 탭 글자(짧게). */
export const rankGroupTab = (g: TeamRankGroup): string => L[g];

/** 문장 안 구간 이름. */
export const rankGroupName = (g: TeamRankGroup): string =>
  g === 'rookie' ? L.rookieName : L.ovrName({ band: L[g] });

/** 빈 탭 문구. */
export const rankGroupEmpty = (g: TeamRankGroup): string =>
  g === 'rookie' ? L.emptyRookie : L.emptyGroup;

export type GroupRank = { group: TeamRankGroup; rank: number; rookie?: number | undefined };

/** '구간 n위' 한 줄(루키면 뒤에 루키 순위). 순위가 없으면 null. */
export function groupRankLine(r: GroupRank | null | undefined): string | null {
  if (!r) return null;
  const head =
    r.group === 'rookie'
      ? L.rookieRank({ rank: num(r.rank) })
      : L.groupRank({ band: L[r.group], rank: num(r.rank) });
  return r.rookie && r.group !== 'rookie'
    ? `${head} · ${L.rookieRank({ rank: num(r.rookie) })}`
    : head;
}

/** 홈 줄을 누르면 열 탭: 루키면 루키 탭(신규에게 더 가까운 순위), 아니면 내 구간. */
export const groupRankTab = (r: GroupRank): TeamRankGroup => (r.rookie ? 'rookie' : r.group);

/** 기록실 팀 랭킹을 그 탭으로 여는 상태(웹 appState.hof · 앱 기록실 상태에 넣는다). */
export const groupRankHof = (r: GroupRank, season: number | null) => ({
  tab: 'teams' as const,
  team: null,
  season,
  teamSort: 'rating' as const,
  teamGroup: groupRankTab(r),
});
