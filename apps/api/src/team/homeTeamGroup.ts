import { teamSeasonAt } from '@offside/contracts/service-seasons';
import type { Db } from '../db/client.js';
import { activeBalanceQuery, rankGroupsOpenFrom } from '../db/repos/balance.js';
import { groupRankOf, isRookieIn, listMyTeams } from '../db/repos/ownerTeams.js';

/**
 * T-11-864a 홈 '구간 n위' 줄. 지금 시즌 내 팀의 OVR 구간 순위와 루키 순위를 센다. 출석 조회(홈이 이미 부르는 요청)에 실어
 * 새 요청을 만들지 않는다. 밸런스 · 내 팀 목록을 한 batch로 읽고, 팀이 있을 때만 순위를 센다(구간 · 루키 각 count 한 번).
 */
export async function homeTeamGroup(db: Db, profileId: string, now: string) {
  const season = teamSeasonAt(now);
  if (season === null) return null;
  const [teams, [balance]] = await db.batch([listMyTeams(db, profileId), activeBalanceQuery(db)]);
  if (!rankGroupsOpenFrom(balance)) return null;
  const team = teams.find((t) => t.season === season);
  if (!team) return null;
  const r = await groupRankOf(db, team, isRookieIn(teams, season));
  return r ? { season, ...r } : null;
}
