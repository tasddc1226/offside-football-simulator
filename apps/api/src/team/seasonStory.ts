// T-11-1005 이야기로 보는 시즌 결산. 모두에게 같은 집계는 결산을 굳힌 뒤 cron이 한 번만 계산해 app_meta에 두고
// (seasonClose.ts), 결산을 열 때는 그 한 줄과 내 선수 · 내 선발만 읽는다.
import {
  STORY_KIND_MIN,
  STORY_TOP_LEVELS,
  type SeasonStory,
  type SeasonStoryTotals,
  type StoryMetric,
} from '@offside/contracts';
import type { FormationId } from '@offside/contracts/owner-team';
import { eq, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { setMeta } from '../db/repos/firsts.js';
import { careersByIds, eligibleMap, layoutOf, slotIdsOf } from '../db/repos/ownerTeams.js';
import { appMeta, type ownerTeams } from '../db/schema.js';
import type { Lang } from '../lang.js';
import { buildLineup, lineupOvr } from './sim.js';
import { slotsOf } from './view.js';

export const storyMetaKey = (season: number) => `season-story:${season}`;

export async function storyTotalsOf(db: Db, season: number): Promise<SeasonStoryTotals | null> {
  const [row] = await db
    .select({ value: appMeta.value })
    .from(appMeta)
    .where(eq(appMeta.key, storyMetaKey(season)));
  return row ? (JSON.parse(row.value) as SeasonStoryTotals) : null;
}

/** 결산과 같은 기준의 은퇴 선수(별칭 c). */
const retired = (cutoff: string) => sql`
  c.hidden = 0 and c.status = 'retired' and c.legend_score is not null and c.retired_at <= ${cutoff}`;
const retiredIn = (season: number, cutoff: string) => sql`
  coalesce(c.service_season, 0) = ${season} and ${retired(cutoff)}`;

/** 값마다 사람 수(큰 값부터) → 단계마다 그 안에 드는 가장 작은 값. 같은 값은 함께 넣거나 함께 뺀다. */
export function topCuts(rows: readonly { v: number; n: number }[], total: number) {
  return STORY_TOP_LEVELS.map((level) => {
    let seen = 0;
    let cut: number | null = null;
    for (const { v, n } of rows) {
      seen += n;
      if (v <= 0 || seen * 100 > total * level) break;
      cut = v;
    }
    return cut;
  });
}

const METRIC_SQL: Record<StoryMetric, SQL> = {
  goals: sql.raw(`json_extract(stats_json, '$.stats.goals')`),
  apps: sql.raw(`json_extract(stats_json, '$.stats.apps')`),
  trophies: sql.raw(`json_extract(stats_json, '$.stats.trophies')`),
  streak: sql.raw('best_streak'),
};

/** 은퇴 선수를 한 번에 읽는 구단주 수. 운영에서 1,000명에 0.5초쯤이라 그 사이 다른 요청이 끼어들 수 있다. */
const KIND_CHUNK = 1000;
type Kinds = Record<
  'FW' | 'MF' | 'DF' | 'GK' | 'veteran' | 'positions' | 'leagues' | 'loyal',
  number
>;

/**
 * 포지션 · 플레이 유형마다 구단주 수. 구단주마다 따로 세므로 구단주 범위로 나눠 읽고 더한다. 인덱스를 고정하지 않으면
 * 플래너가 은퇴 선수 전체를 읽어 D1이 오래 막힌다(T-11-1010과 같은 문제). 시즌 2부터라 service_season은 비지 않는다.
 */
async function kindTotals(db: Db, season: number, cutoff: string, chunk: number): Promise<Kinds> {
  const out: Kinds = {
    FW: 0,
    MF: 0,
    DF: 0,
    GK: 0,
    veteran: 0,
    positions: 0,
    leagues: 0,
    loyal: 0,
  };
  for (let after = ''; ;) {
    const owners = await db.all<{
      profile_id: string;
    }>(sql`select profile_id from owner_season_records
      where season = ${season} and profile_id > ${after} order by profile_id limit ${chunk}`);
    if (owners.length === 0) return out;
    const last = owners[owners.length - 1]!.profile_id;
    const [part] = await db.all<Record<keyof Kinds, number | null>>(sql`
      with k as materialized (
        select c.profile_id, c.pos, c.retire_age, nullif(c.main_league, '') as league,
          nullif(c.main_club, '') as club
        from owner_season_records r
        cross join careers c indexed by careers_profile_status_season_idx
        where r.season = ${season} and r.profile_id > ${after} and r.profile_id <= ${last}
          and c.profile_id = r.profile_id and c.service_season = ${season} and ${retired(cutoff)}
      )
      select sum(fw) as FW, sum(mf) as MF, sum(df) as DF, sum(gk) as GK,
        sum(age >= ${STORY_KIND_MIN.veteran}) as veteran,
        sum(fw + mf + df + gk >= ${STORY_KIND_MIN.positions}) as positions,
        sum(leagues >= ${STORY_KIND_MIN.leagues}) as leagues,
        (select count(distinct profile_id) from (
          select profile_id from k where club is not null group by profile_id, club
          having count(*) >= ${STORY_KIND_MIN.loyal})) as loyal
      from (
        select max(pos = 'FW') as fw, max(pos = 'MF') as mf, max(pos = 'DF') as df, max(pos = 'GK') as gk,
          max(coalesce(retire_age, 0)) as age, count(distinct league) as leagues
        from k group by profile_id
      )`);
    for (const key of Object.keys(out) as (keyof Kinds)[]) out[key] += Number(part?.[key] ?? 0);
    if (owners.length < chunk) return out;
    after = last;
  }
}

/** 시즌 하나의 집계를 계산해 적는다. 결산 표(구단주마다 한 줄)와 그 시즌 은퇴 선수를 한 번씩 훑는다. */
export async function closeStory(db: Db, season: number, cutoff: string, chunk = KIND_CHUNK) {
  const [sum] = await db.all<
    Record<'owners' | 'keepers' | 'retired' | 'goals' | 'apps' | 'streak', number>
  >(sql`
    select count(*) as owners, sum(retired > 0) as keepers, sum(retired) as retired,
      sum(${METRIC_SQL.goals}) as goals, sum(${METRIC_SQL.apps}) as apps,
      sum(best_streak >= ${STORY_KIND_MIN.streak}) as streak
    from owner_season_records where season = ${season}`);
  const kind = await kindTotals(db, season, cutoff, chunk);
  const owners = Number(sum?.owners ?? 0);
  const cuts = {} as SeasonStoryTotals['cuts'];
  for (const [metric, value] of Object.entries(METRIC_SQL) as [StoryMetric, SQL][])
    cuts[metric] = topCuts(
      await db.all<{ v: number; n: number }>(sql`
        select coalesce(${value}, 0) as v, count(*) as n from owner_season_records
        where season = ${season} group by v order by v desc`),
      owners,
    );
  const n = (v: number | undefined) => Number(v ?? 0);
  const totals: SeasonStoryTotals = {
    owners,
    keepers: n(sum?.keepers),
    retired: n(sum?.retired),
    goals: n(sum?.goals),
    apps: n(sum?.apps),
    positions: { FW: kind.FW, MF: kind.MF, DF: kind.DF, GK: kind.GK },
    cuts,
    kinds: {
      streak: n(sum?.streak),
      veteran: kind.veteran,
      positions: kind.positions,
      leagues: kind.leagues,
      loyal: kind.loyal,
    },
  };
  await setMeta(db, storyMetaKey(season), JSON.stringify(totals));
}

/** 내 은퇴 선수의 포지션별 수와 플레이 유형 값(구단주 인덱스로 내 선수만 읽는다). */
export async function storyMineOf(
  db: Db,
  profileId: string,
  season: number,
  cutoff: string,
  bestStreak: number,
): Promise<SeasonStory['mine']> {
  const [r] = await db.all<
    Record<'FW' | 'MF' | 'DF' | 'GK' | 'veteran' | 'leagues' | 'loyal', number | null>
  >(sql`
    with k as materialized (
      select c.pos, c.retire_age, nullif(c.main_league, '') as league, nullif(c.main_club, '') as club
      from careers c indexed by careers_profile_status_legend_idx
      where c.profile_id = ${profileId} and ${retiredIn(season, cutoff)}
    )
    select sum(pos = 'FW') as FW, sum(pos = 'MF') as MF, sum(pos = 'DF') as DF, sum(pos = 'GK') as GK,
      max(coalesce(retire_age, 0)) as veteran, count(distinct league) as leagues,
      (select max(n) from (select count(*) as n from k where club is not null group by club)) as loyal
    from k`);
  const n = (v: number | null | undefined) => Number(v ?? 0);
  const positions = { FW: n(r?.FW), MF: n(r?.MF), DF: n(r?.DF), GK: n(r?.GK) };
  return {
    positions,
    kinds: {
      streak: bestStreak,
      veteran: n(r?.veteran),
      positions: Object.values(positions).filter((v) => v > 0).length,
      leagues: n(r?.leagues),
      loyal: n(r?.loyal),
    },
  };
}

/**
 * 끝난 시즌 팀의 마지막 선발. 팀 프로필(routes/teams.ts)처럼 뒤에 팔거나 방출한 선수도 그대로 읽고 자리 실력은 지금 카드로
 * 센다. 개막 뒤 친선전용으로 고친 편성(friendly_json)은 보지 않는다.
 */
export async function storyLineupOf(
  db: Db,
  team: typeof ownerTeams.$inferSelect | null,
  lang: Lang,
): Promise<SeasonStory['lineup']> {
  if (!team || team.filled === 0) return null;
  const ids = slotIdsOf(team);
  const rows = await careersByIds(
    db,
    ids.filter((x): x is string => !!x),
  );
  const eligible = eligibleMap(rows, team.profileId, team.season, false);
  const formation = team.formation as FormationId;
  const layout = layoutOf(team);
  const lineup = buildLineup(formation, ids, eligible, layout);
  return {
    formation,
    layout,
    ovr: lineupOvr(lineup),
    slots: slotsOf(lineup, eligible, lang),
    raised: rows
      .filter((r) => eligible.get(r.id)?.raised)
      .map((r) => ({ careerId: r.id, look: r.look ?? null })),
  };
}
