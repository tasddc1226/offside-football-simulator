// T-11-864b 가입 3일 안 홈 '오늘 할 3가지' 카드의 단계. 출석 조회(GET /v1/attendance)에 실어 보내 홈에 요청을 더하지 않는다.
// 가입 3일이 지난 계정은 아무것도 조회하지 않는다. 3일 안이면 프로필로 시작하는 인덱스(careers_profile_status_season_idx ·
// owner_teams_profile_season_unique(지금 시즌) · team_matches_profile_created_idx)로 한 행씩만 본다.
import type { Attendance } from '@offside/contracts';
import { teamSeasonAt } from '@offside/contracts/service-seasons';
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { activeBalanceQuery, onboardingOpenFrom } from '../db/repos/balance.js';
import { careers, ownerTeams, teamMatches } from '../db/schema.js';

export const ONBOARDING_DAYS = 3;

export type Onboarding = NonNullable<Attendance['onboarding']>;

/** 안내가 끝나는 시각(가입 + 3일). */
export const onboardingUntil = (createdAt: string) =>
  new Date(Date.parse(createdAt) + ONBOARDING_DAYS * 86_400_000).toISOString();

export async function onboardingOf(
  db: Db,
  profile: { id: string; createdAt: string },
  now: string,
): Promise<Onboarding | undefined> {
  const until = onboardingUntil(profile.createdAt);
  // 가입 시각보다 앞선 now(시계가 어긋난 경우)는 안내하지 않는다.
  if (!(now < until) || now < profile.createdAt) return undefined;
  // 밸런스로 껐으면 단계 조회를 하지 않는다(부하를 줄이려고 끄는 경우).
  const [bal] = await activeBalanceQuery(db);
  if (!onboardingOpenFrom(bal)) return undefined;
  // 팀 단계는 지금 시즌 팀으로 본다(랭크 경기는 지금 시즌 팀이 있어야 한다). 휴식기면 어느 시즌이든.
  const season = teamSeasonAt(now);
  const one = { one: sql<number>`1` };
  const [retire, team, ranked] = await db.batch([
    db
      .select(one)
      .from(careers)
      .where(and(eq(careers.profileId, profile.id), eq(careers.status, 'retired')))
      .limit(1),
    db
      .select(one)
      .from(ownerTeams)
      .where(
        season === null
          ? eq(ownerTeams.profileId, profile.id)
          : and(eq(ownerTeams.profileId, profile.id), eq(ownerTeams.season, season)),
      )
      .limit(1),
    db.select(one).from(teamMatches).where(eq(teamMatches.profileId, profile.id)).limit(1),
  ]);
  return { until, retire: retire.length > 0, team: team.length > 0, ranked: ranked.length > 0 };
}
