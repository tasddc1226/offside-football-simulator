// T-11-901 새 구단주 임대 선수. 첫 팀을 만든 뒤 rookieLoanDays일 동안 랭크 · 친선 경기의 빈 선발 자리를 rookieLoanOvr로 채운다.
// 기간은 서버의 owner_teams.created_at으로만 센다(화면이 보낸 값 · 기기 시각을 믿지 않는다).
import { YOUTH_OVR, rookieLoanOf } from '@offside/contracts/owner-team';
import { inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { ownerTeams } from '../db/schema.js';

export type RookieLoan = { until: string; ovr: number };
type LoanRules = { rookieLoanOvr: number; rookieLoanDays: number };

/** 꺼져 있으면(실력이 유스 선수 이하 · 0일) DB를 부르지 않는다. */
export const rookieLoanOn = (b: LoanRules) => b.rookieLoanOvr > YOUTH_OVR && b.rookieLoanDays > 0;

/**
 * 구단주마다 임대 선수(기간 안일 때만). (profile_id, season) 유니크 인덱스로 구단주별 가장 이른 팀 생성 시각을 한 번에 찾는다.
 */
export async function rookieLoansOf(
  db: Db,
  profileIds: readonly string[],
  b: LoanRules,
  now: string,
): Promise<Map<string, RookieLoan>> {
  const out = new Map<string, RookieLoan>();
  const ids = [...new Set(profileIds)];
  if (!rookieLoanOn(b) || ids.length === 0) return out;
  const rows = await db
    .select({ id: ownerTeams.profileId, at: sql<string | null>`min(${ownerTeams.createdAt})` })
    .from(ownerTeams)
    .where(inArray(ownerTeams.profileId, ids))
    .groupBy(ownerTeams.profileId);
  for (const r of rows) {
    const loan = rookieLoanOf(r.at, b.rookieLoanDays, b.rookieLoanOvr, now);
    if (loan) out.set(r.id, loan);
  }
  return out;
}

/** lineupsOf의 loan 옵션(두 팀 구단주의 임대 선수 실력). */
export const loanFill = (
  loans: ReadonlyMap<string, RookieLoan>,
  home: { profileId: string },
  away: { profileId: string },
) => ({ home: loans.get(home.profileId)?.ovr, away: loans.get(away.profileId)?.ovr });
