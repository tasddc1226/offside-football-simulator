import { teamSeasonAt } from '@offside/contracts/service-seasons';
import type { Context } from 'hono';
import type { Db } from '../db/client.js';
import { edgeCached } from '../edgeCache.js';
import type { AppEnv } from '../env.js';
import { activeBalanceQuery, rankGroupsOpenFrom } from '../db/repos/balance.js';
import { groupRankOf, isRookieIn, listMyTeams } from '../db/repos/ownerTeams.js';

/**
 * T-11-864a 홈 '구간 n위' 줄. 지금 시즌 내 팀의 OVR 구간 순위와 루키 순위를 센다. 출석 조회(홈이 이미 부르는 요청)에 실어
 * 새 요청을 만들지 않는다. 밸런스 · 내 팀 목록을 한 batch로 읽고, 팀이 있을 때만 순위를 센다(구간 · 루키 각 count 한 번).
 * 순위 count는 구간 안 팀 수만큼 훑으므로 구단주마다 5분 엣지 캐시에 담는다(공개 경로가 아닌 내부 키, 순위가 있을 때만 담아
 * 팀을 막 만든 구단주는 바로 보인다). 홈 메모(5분)와 같은 만큼만 늦다.
 */
export const HOME_TEAM_GROUP_TTL = 300;
export async function homeTeamGroup(c: Context<AppEnv>, db: Db, profileId: string, now: string) {
  const season = teamSeasonAt(now);
  if (season === null) return null;
  let found = false;
  const r = await edgeCached(
    c,
    `/_private/home-team-group/${season}/${encodeURIComponent(profileId)}`,
    HOME_TEAM_GROUP_TTL,
    async () => {
      const v = await countHomeTeamGroup(db, profileId, season);
      found = v !== null;
      return v;
    },
    () => found,
  );
  return r;
}

async function countHomeTeamGroup(db: Db, profileId: string, season: number) {
  const [teams, [balance]] = await db.batch([listMyTeams(db, profileId), activeBalanceQuery(db)]);
  if (!rankGroupsOpenFrom(balance)) return null;
  const team = teams.find((t) => t.season === season);
  if (!team) return null;
  const r = await groupRankOf(db, team, isRookieIn(teams, season));
  return r ? { season, ...r } : null;
}
