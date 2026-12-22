import { opsOf } from '../db/client.js';
import { logErrorText } from '../logError.js';
import { overloadCause, recordOverload } from '../status/pressure.js';
// T-11-028 구단주 한 명의 시즌 업적을 계산하고 점수를 적는다. 업적 화면(GET)·은퇴·팀 저장·팀 경기 뒤와 매일 cron이
// 같은 길로 센다.
import type { FormationId } from '@offside/contracts/owner-team';
import { detailPosInSeason } from '@offside/contracts/positions';
import {
  retireAtOf,
  teamSeasonAt,
  seasonById,
  teamSeasonEndsAt,
} from '@offside/contracts/service-seasons';
import type { Db } from '../db/client.js';
import {
  LINEUP_SIZE,
  ACH_REWARD_FIRST_SEASON,
  ACH_REWARD_MIN,
  ACH_ENDLESS_FROM_SEASON,
  ACH_SCORE_BONUS,
  ACH_SEASON_GIFT,
  ACH_VARIETY_FROM_SEASON,
  achScoreBonusCount,
  achScoreBonusEvery,
  achScoreBonusOf,
  usesRankLadder,
  type AchBonusReward,
  type AchReward,
} from '@offside/contracts/owner-team';
import type { ClubAchievementGroup } from '@offside/contracts';
import {
  achievementClaimsOf,
  achievementRowOf,
  claimAchievementRewards,
  ownerActivityIn,
  saveAchievementScore,
  staleAchievementOwners,
} from '../db/repos/ownerAchievements.js';
import {
  careersByIds,
  eligibleMap,
  layoutOf,
  myTeamIn,
  proClubsOf,
  seasonCareersOf,
  slotIdsOf,
} from '../db/repos/ownerTeams.js';
import { saveSeasonGift, seasonGiftRowOf } from '../db/repos/iap.js';
import { getProfile, hasAccount } from '../db/repos/profiles.js';
import { enhanceActivityIn, enhanceRules } from '../db/repos/cardEnhance.js';
import { seasonManagersOf } from '../db/repos/managers.js';
import {
  achRewardSteps,
  achievementScore,
  clubAchievements,
  teamKeptOf,
  withAchRewards,
  type TeamKept,
} from './achievements.js';
import { buildLineup } from './sim.js';
import { cupBestOf } from './cup.js';
import { kstDay } from '../time.js';

/** 적어 둔 팀 업적 기록(team_kept). 없거나 깨졌으면 빈 기록. */
function keptOf(json: string | null | undefined): TeamKept {
  if (!json) return {};
  try {
    return JSON.parse(json) as TeamKept;
  } catch {
    return {};
  }
}

async function enhanceAchInput(
  db: Db,
  profileId: string,
  season: number,
  open: boolean,
  asOf?: string,
) {
  const from = seasonById(season)?.startsAt;
  if (season < ACH_VARIETY_FROM_SEASON || !from) return null;
  const stats = await enhanceActivityIn(db, profileId, from, teamSeasonEndsAt(season), asOf);
  if (stats.tries > 0) return stats;
  return open && (await enhanceRules(db)).open ? stats : null;
}

/**
 * 그 시즌 업적을 계산한다(적지는 않는다). T-11-128 asOf가 있으면 그 시각까지 은퇴한 선수·누른 좋아요·건 경기로만
 * 센다 — 시즌 결산이 마감 시각 기준 점수를 다시 셀 때 쓴다.
 */
export async function computeOwnerAchievements(
  db: Db,
  owner: { id: string; nickname: string | null },
  season: number,
  now: string,
  asOf?: string,
) {
  const [allCareers, [seasonTeam], prev, allManagers] = await Promise.all([
    seasonCareersOf(db, owner.id, season),
    myTeamIn(db, owner.id, season),
    achievementRowOf(db, owner.id, season),
    seasonManagersOf(db, owner.id, season),
  ]);
  const managers = asOf ? allManagers.filter((m) => m.finishedAt <= asOf) : allManagers;
  const careersIn = asOf
    ? allCareers.filter((c) => c.retiredAt !== null && c.retiredAt <= asOf)
    : allCareers;
  const open = season === teamSeasonAt(now);
  // T-11-113 시즌이 끝난 뒤 친선전용으로 처음 만든 팀(최종 기록은 빈 팀)은 그 시즌 팀으로 치지 않는다.
  const end = teamSeasonEndsAt(season);
  const team = seasonTeam && !(end && seasonTeam.createdAt >= end) ? seasonTeam : undefined;
  const ids = team ? slotIdsOf(team).filter((id): id is string => id !== null) : [];
  const [activity, slotRows, cupBest] = await Promise.all([
    ownerActivityIn(db, owner.id, season, team?.id ?? null, asOf),
    careersByIds(db, ids),
    team ? cupBestOf(db, owner.id, team.id) : null,
  ]);
  // T-11-103 선발은 화면과 같이 카드로 판정한다 — 영입한 선수도 들어가고, 지금 시즌은 지금 가진 선수만(eligibleMap).
  const eligible = eligibleMap(slotRows, owner.id, season, open);
  const byId = new Map(slotRows.filter((r) => eligible.has(r.id)).map((r) => [r.id, r]));
  const kept = keptOf(prev?.teamKept);
  const lineup = team
    ? buildLineup(team.formation as FormationId, slotIdsOf(team), eligible, layoutOf(team))
    : [];
  const starters = lineup.flatMap((slot) => (slot.careerId ? [slot.careerId] : []));
  // Only the unearned eleven-teammates achievement depends on these histories.
  const teammatesEarned = (kept?.['team-mates'] ?? 0) > 0;
  const clubs =
    starters.length === LINEUP_SIZE && !teammatesEarned
      ? await proClubsOf(db, starters, allCareers)
      : null;
  const slots = lineup.map((s) => {
    const r = s.careerId ? byId.get(s.careerId) : undefined;
    return {
      careerId: r ? s.careerId : null,
      fit: s.fit,
      lastClubId: r?.lastClubId ?? null,
      clubIds: (s.careerId && clubs?.get(s.careerId)) || [],
      ballon: r?.ballon ?? 0,
      nation: r?.nation ?? null,
      peak: r?.peak ?? 0,
      caps: r?.caps ?? 0,
      retiredNumber: !!r?.rn,
    };
  });
  // 팀이 없는 지금 시즌은 빈 팀으로 판정해 팀 업적을 목표로 보인다. 지난 시즌에 팀이 없었으면 팀 업적을 감춘다.
  const teamInput = team
    ? {
        slots,
        wins: team.wins,
        bestStreak: team.bestStreak,
        bestMargin: team.bestMargin,
        goalsFor: team.goalsFor,
        rating: team.rating,
        likes: team.likes,
        cupBest,
        coach: !!team.coachId,
        draws: team.draws,
        losses: team.losses,
        goalsAgainst: team.goalsAgainst,
        cleanWins: activity.cleanWins,
        bigWins: activity.bigWins,
        topScore: activity.topScore,
      }
    : open
      ? { slots: [], wins: 0, bestStreak: 0, bestMargin: 0, goalsFor: 0, rating: 0, likes: 0 }
      : null;
  // T-11-373 카드 강화 업적: 다양해진 시즌부터, 강화가 열려 있거나 그 시즌에 시도한 기록이 있을 때만 보인다.
  const enhance = await enhanceAchInput(db, owner.id, season, open, asOf);
  const groups = clubAchievements({
    careers: careersIn,
    managers,
    team: teamInput,
    owner: {
      retireDays: new Set(careersIn.flatMap((c) => (c.retiredAt ? [kstDay(c.retiredAt)] : [])))
        .size,
      matchDays: activity.matchDays,
      likesGiven: activity.likesGiven,
      nickname: !!owner.nickname,
    },
    detail: detailPosInSeason(season),
    retireAt: retireAtOf(season),
    kept,
    ladder: usesRankLadder(season),
    endless: season >= ACH_ENDLESS_FROM_SEASON,
    varied: season >= ACH_VARIETY_FROM_SEASON,
    ...(enhance ? { enhance } : {}),
  });
  return { groups, prev, players: careersIn.length };
}

/**
 * 그 시즌 업적을 계산해 점수를 적고 업적·점수 행을 돌려준다. touch면 점수가 그대로여도 갱신 시각을 남긴다
 * (saveAchievementScore).
 */
export async function refreshOwnerAchievements(
  db: Db,
  owner: { id: string; nickname: string | null },
  season: number,
  now: string,
  touch: boolean,
) {
  const { groups, prev, players } = await computeOwnerAchievements(db, owner, season, now);
  const kept = teamKeptOf(groups);
  const row = await saveAchievementScore(
    db,
    prev,
    { profileId: owner.id, season },
    {
      ...achievementScore(groups),
      players,
      teamKept: Object.keys(kept).length ? JSON.stringify(kept) : null,
    },
    now,
    touch,
  );
  // T-11-357 지금 시즌이면 새로 달성한 업적의 보상을 준다(지난 시즌은 보상이 끝났다). 보상을 주기 전 시즌은 표시도 없다.
  let shown = groups;
  let bonus: AchBonusView | null = null;
  if (season === teamSeasonAt(now) && season >= ACH_REWARD_FIRST_SEASON) {
    const settled = await settleSeasonRewards(db, owner.id, season, groups, now);
    shown = withAchRewards(groups, settled.got, season);
    bonus = settled.bonus;
  }
  return { groups: shown, row, players, bonus };
}

/** T-11-541 점수 보너스 한 칸 — k번째(1부터) 보너스, key는 'score:<k>'(업적 id와 겹치지 않는다). */
export type AchBonusStep = { key: string; k: number } & AchBonusReward;

/** T-11-541 그 시즌 점수로 닿은 점수 보너스(ACH_SCORE_BONUS). 보너스를 주기 전 시즌은 빈 목록. */
export function achBonusSteps(season: number, score: number): AchBonusStep[] {
  if (season < ACH_SCORE_BONUS.fromSeason) return [];
  return Array.from({ length: achScoreBonusCount(score, season) }, (_, i) => ({
    key: `score:${i + 1}`,
    k: i + 1,
    ...achScoreBonusOf(i + 1),
  }));
}

/** T-11-541 업적 화면의 점수 보너스 — 다음 보너스 점수 · 그 아이템 · 이 시즌에 받은 보너스 합. */
export type AchBonusView = {
  next: number;
  /** T-11-832 그 시즌 보너스 간격(화면 안내 문구). */
  every: number;
  reward: AchBonusReward;
  got: AchBonusReward;
};

/**
 * T-11-357 업적 달성 보상을 맞춘다 — 받은 기록에 없는 달성 업적·단계에 보상을 주고, 업적별로 이 시즌에 받은 보상을
 * 돌려준다. ACH_REWARD_FIRST_SEASON 앞 시즌은 주지 않는다. 보상 칸이 없으면 읽지 않는다.
 * T-11-541 점수 보너스(achBonusSteps)도 같은 받은 기록 · 같은 batch로 한 번만 준다(bonus는 보너스 시즌만).
 */
export async function settleSeasonRewards(
  db: Db,
  profileId: string,
  season: number,
  groups: readonly ClubAchievementGroup[],
  now: string,
  withBonus = true,
): Promise<{ got: Map<string, AchReward>; bonus: AchBonusView | null }> {
  const steps = season < ACH_REWARD_FIRST_SEASON ? [] : achRewardSteps(groups, season);
  const score = achievementScore(groups).score;
  const bonusOn = withBonus && season >= ACH_SCORE_BONUS.fromSeason;
  const bonusSteps = bonusOn ? achBonusSteps(season, score) : [];
  const got = new Map<string, AchReward>();
  const bonusGot: AchBonusReward = { boost: 0, scout: 0, reroll: 0 };
  const all = [...steps, ...bonusSteps];
  if (all.length) {
    const claims = await achievementClaimsOf(db, profileId, season);
    const fresh = all.filter((s) => !claims.has(s.key));
    const granted = new Set(
      fresh.length ? await claimAchievementRewards(db, profileId, season, fresh, now) : [],
    );
    const mine = (key: string) => claims.has(key) || granted.has(key);
    for (const s of steps) {
      if (!mine(s.key)) continue;
      const g = got.get(s.id) ?? { boost: 0, scout: 0 };
      got.set(s.id, { boost: g.boost + s.boost, scout: g.scout + s.scout });
    }
    for (const s of bonusSteps) {
      if (!mine(s.key)) continue;
      bonusGot.boost += s.boost;
      bonusGot.scout += s.scout;
      bonusGot.reroll += s.reroll;
    }
  }
  const k = achScoreBonusCount(score, season) + 1;
  const every = achScoreBonusEvery(season);
  const bonus = bonusOn
    ? { next: k * every, every, reward: achScoreBonusOf(k), got: bonusGot }
    : null;
  return { got, bonus };
}

/** 단계 보상만 맞춘다(settleSeasonRewards에서 점수 보너스를 뺀 것). */
export async function settleAchievementRewards(
  db: Db,
  profileId: string,
  season: number,
  groups: readonly ClubAchievementGroup[],
  now: string,
): Promise<Map<string, AchReward>> {
  return (await settleSeasonRewards(db, profileId, season, groups, now, false)).got;
}

/**
 * T-11-386 달성한 시즌 1 업적으로 받을 업적 보상 합. 시즌 1 업적은 시즌 1 보상 표(T-11-541 시즌 2부터 바뀐 표가 아니라
 * 예전 표)로 센다 — 이미 적어 둔 장수와 처음 세는 장수가 같게.
 */
export function seasonGiftAmount(groups: readonly ClubAchievementGroup[]): AchReward {
  const sum = { boost: 0, scout: 0 };
  for (const s of achRewardSteps(groups, ACH_SEASON_GIFT.season)) {
    sum.boost += s.boost;
    sum.scout += s.scout;
  }
  return sum;
}

/**
 * T-11-386 받을 수 있는 시즌 1 업적 보상(ACH_SEASON_GIFT). 시즌 2 동안 · 아직 받지 않았고 1장 이상일 때만. 장수는 처음
 * 물을 때 시즌 1 업적을 마감 시각 기준으로 한 번 세어 업적 행에 적고, 다음부터는 그 값을 읽는다.
 * 점수가 강화권 문턱보다 낮으면 보상 칸이 있을 수 없어 세지 않는다.
 */
export async function seasonAchGiftOf(
  db: Db,
  owner: { id: string; nickname: string | null },
  now: string,
): Promise<AchReward | null> {
  const g = ACH_SEASON_GIFT;
  if (teamSeasonAt(now) !== g.openSeason) return null;
  const row = await seasonGiftRowOf(db, owner.id, g.season, g.id);
  if (!row || row.claimed || row.score < ACH_REWARD_MIN) return null;
  let r: AchReward;
  if (row.boost !== null && row.scout !== null) r = { boost: row.boost, scout: row.scout };
  else {
    // 시즌 결산(seasonClose)과 같은 마감 시각 기준 — 마감 뒤 은퇴한 시즌 1 출신 선수 등은 세지 않아 언제 물어도 같다.
    const cutoff = teamSeasonEndsAt(g.season) ?? now;
    const { groups } = await computeOwnerAchievements(db, owner, g.season, cutoff, cutoff);
    r = seasonGiftAmount(groups);
    await saveSeasonGift(db, owner.id, g.season, r);
  }
  return r.boost + r.scout > 0 ? r : null;
}

/**
 * 은퇴·팀 저장·팀 경기 뒤에 점수를 다시 센다(응답 뒤 waitUntil). 로그인 수단이 없는 프로필은 구단주가 아니라 건너뛴다.
 * 실패해도 응답에는 영향이 없다 — 다음 업적 화면이나 cron이 다시 센다.
 */
export async function refreshAfterChange(db: Db, profileId: string, season: number | null) {
  if (season === null) return;
  try {
    const profile = await getProfile(db, profileId);
    if (!profile || !hasAccount(profile) || profile.deletedAt) return;
    await refreshOwnerAchievements(db, profile, season, new Date().toISOString(), true);
  } catch (error) {
    const cause = overloadCause(logErrorText(error, 2000));
    const ops = opsOf(db);
    if (cause && ops !== db)
      await recordOverload(ops.$client, 'background', 'achievement-refresh', cause);
    throw error;
  }
}

/**
 * 매일 cron: 놓친 구단주의 점수를 다시 센다(한 번에 limit명 — 남으면 다음 날 이어서). 구단주마다 D1을 9번쯤
 * 부르므로(T-11-357 업적 보상 읽기·쓰기 포함) 한 번 호출의 하위 요청 한도(1,000) 안에 들도록 80명으로 끊는다.
 */
export async function rebuildStaleAchievements(db: Db, now: string, limit = 80) {
  const season = teamSeasonAt(now);
  if (season === null) return { season, refreshed: 0 };
  const ids = await staleAchievementOwners(db, season, limit);
  for (const id of ids) await refreshAfterChange(db, id, season);
  return { season, refreshed: ids.length };
}
