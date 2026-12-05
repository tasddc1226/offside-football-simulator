import {
  PeakProfileSchema,
  TeamLayoutSchema,
  TeamLogoSchema,
  TeamPresetsSchema,
} from '@offside/contracts';
import type {
  CardSpecial,
  TeamPlayer,
  TeamPreset,
  TeamRankItem,
  TeamRankSort,
} from '@offside/contracts';
import { anonName } from '@offside/contracts/positions';
import {
  LINEUP_SIZE,
  TEAM_OVR_GROUP_RANGE,
  TEAM_RANK_PER_PAGE,
  teamOvrGroupOf,
  type DetailPos,
  type FormationId,
  type TeamOvrGroup,
  type TeamRankGroup,
} from '@offside/contracts/owner-team';
import { DEFAULT_NATION } from '@offside/contracts/nations';
import { defaultClubIds, isAmateurClubId } from '@offside/contracts/club-names';
import {
  CARD_SPECIAL_KINDS,
  sortSpecials,
  type CardSpecialKind,
} from '@offside/contracts/card-special';
import { teamSeasonClosed } from '@offside/contracts/service-seasons';
import type { DivisionRules } from '@offside/contracts/team-division';
import {
  LEGACY_DETAIL_POSITIONS,
  FACE_ATTRS,
  dposFor,
  type PeakProfile,
  type PosGroup,
} from '@offside/contracts/positions';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from 'drizzle-orm';
import { displayBodyColumns } from '../displayBody.js';
import type { Db } from '../client.js';
import { readInChunks } from '../chunk.js';
import { runBatch } from './batch.js';
import { honorsOf } from './firsts.js';
import {
  cards,
  careerSeasons,
  marketListings,
  careers,
  cupMatches,
  friendMatches,
  ownerTeams,
  profiles,
  retiredNumbers,
  teamLikes,
  teamMatches,
} from '../schema.js';
import { accountLinkedSql } from './profiles.js';
import type { AchievementSeason } from '../../team/achievements.js';
import type { LineupCareer, PlayerRef } from '../../team/sim.js';
import type { StoredMoment } from '../../team/moments.js';
import { cardPublicName } from '../cardName.js';

// T-10-092 구단주 팀(시즌마다 한 팀)·팀 경기·라이브 랭킹.

export type OwnerTeamRow = typeof ownerTeams.$inferSelect;
export type TeamMatchRow = typeof teamMatches.$inferSelect;

/** careers.peak_profile(JSON) → 최고 시점 능력치. 이 기능 전에 은퇴한 기록이거나 모양이 틀리면 null. */
export function peakOf(json: string | null): PeakProfile | null {
  if (!json) return null;
  try {
    const p = JSON.parse(json) as Partial<PeakProfile>;
    return p.roles &&
      p.attrs &&
      LEGACY_DETAIL_POSITIONS.every((d) => Number.isFinite(p.roles![d])) &&
      FACE_ATTRS.every((k) => Number.isFinite(p.attrs![k]))
      ? (p as PeakProfile)
      : null;
  } catch {
    return null;
  }
}

/** 백필한 수치는 카드에서만 읽는다. 원본 능력치가 있으면 호출하지 않는다. */
export function estimatedAttrsOf(json: string | null): PeakProfile['attrs'] | null {
  if (!json) return null;
  try {
    const p = JSON.parse(json) as { v?: unknown; source?: unknown; attrs?: unknown };
    if (p?.v !== 1 || p.source !== 'estimated') return null;
    const attrs = PeakProfileSchema.shape.attrs.safeParse(p.attrs);
    return attrs.success ? attrs.data : null;
  } catch {
    return null;
  }
}

/** 팀 행의 선발 11자리(커리어 id, 빈 자리 null). */
export const slotIdsOf = (row: Pick<OwnerTeamRow, 'slotsJson'>): (string | null)[] =>
  JSON.parse(row.slotsJson) as (string | null)[];

/** 기존 팀(null)은 포메이션 그대로 읽고, 새 팀의 자유 배치만 덧붙인다. */
export function layoutOf(row: Pick<OwnerTeamRow, 'layoutJson'>) {
  if (!row.layoutJson) return null;
  try {
    const result = TeamLayoutSchema.safeParse(JSON.parse(row.layoutJson));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** T-11-217 팀 프리셋. 깨진 값은 빈 목록으로 읽는다. */
export function presetsOf(row: Pick<OwnerTeamRow, 'presetsJson'>): TeamPreset[] {
  if (!row.presetsJson) return [];
  try {
    const result = TeamPresetsSchema.safeParse(JSON.parse(row.presetsJson));
    return result.success ? result.data : [];
  } catch {
    return [];
  }
}

/** T-11-570 컵 명단으로 고른 프리셋(없으면 null). */
export const cupPresetOf = (row: Pick<OwnerTeamRow, 'presetsJson'>) =>
  presetsOf(row).find((p) => p.cup) ?? null;

/**
 * T-11-604 카드를 없애는 동작(카드 과제 · 판매 등록 · 방출)이 막는 선수: 선발과 컵 명단 프리셋. 컵 명단 선수가 빠지면 컵 경기에
 * 빈자리로 나가므로 선발처럼 명단에서 뺀 뒤에만 낸다.
 */
export const lockedIdsOf = (row: Pick<OwnerTeamRow, 'slotsJson' | 'presetsJson'>): Set<string> =>
  new Set([...slotIdsOf(row), ...(cupPresetOf(row)?.slots ?? [])].filter((x): x is string => !!x));

/**
 * T-11-570 컵 경기 · 예상 · 신청 · 잠금이 읽는 팀 행. 컵 명단 프리셋이 있으면 포메이션 · 선발 · 배치 · OVR을 그 프리셋 것으로
 * 바꾸고(이름 · 로고 · 감독은 팀 것), 없으면 팀 그대로다.
 */
export function cupTeamOf<T extends OwnerTeamRow>(row: T): T {
  const p = cupPresetOf(row);
  if (!p) return row;
  return {
    ...row,
    formation: p.formation,
    slotsJson: JSON.stringify(p.slots),
    layoutJson: p.layout ? JSON.stringify(p.layout) : null,
    ovr: row.cupOvr ?? p.ovr ?? row.ovr,
    filled: p.filled ?? p.slots.filter((x) => x !== null).length,
  };
}

/** T-11-217 그 시즌 내 팀의 프리셋을 통째로 바꾼다. 팀이 없으면 바뀐 행이 없다(빈 배열). T-11-570 컵 명단 OVR도 함께 적는다. */
export const setTeamPresets = (db: Db, profileId: string, season: number, presets: TeamPreset[]) =>
  db
    .update(ownerTeams)
    .set({
      presetsJson: presets.length ? JSON.stringify(presets) : null,
      cupOvr: presets.find((p) => p.cup)?.ovr ?? null,
    })
    .where(and(eq(ownerTeams.profileId, profileId), eq(ownerTeams.season, season)))
    .returning({ id: ownerTeams.id });

export function logoOf(row: Pick<OwnerTeamRow, 'logoJson'>) {
  if (!row.logoJson) return null;
  try {
    const result = TeamLogoSchema.safeParse(JSON.parse(row.logoJson));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** 경기 목록에 필요한 현재 로고만 한 번에 읽는다. 옛 경기 JSON은 바꾸지 않는다. */
export async function teamLogosByIds(db: Db, ids: readonly string[]) {
  const rows = await readInChunks(ids, (chunk) =>
    db
      .select({ id: ownerTeams.id, logoJson: ownerTeams.logoJson })
      .from(ownerTeams)
      .where(inArray(ownerTeams.id, chunk)),
  );
  return new Map(rows.map((row) => [row.id, logoOf(row)]));
}

/** T-11-228 대회 화면에 그릴 지금 팀 이름·감독·OVR·로고. 신청 때 적은 값이 아니라 경기에 쓰는 팀 그대로 보인다. */
// 대회는 128팀까지라 D1 바인딩 한도(100)를 넘는다 — 나눠 읽는다(T-11-322).
export async function liveTeamsByIds(db: Db, ids: readonly string[]) {
  const rows = await readInChunks(ids, (chunk) =>
    db
      .select({
        id: ownerTeams.id,
        season: ownerTeams.season,
        name: ownerTeams.name,
        manager: ownerTeams.manager,
        // T-11-570 컵 화면에서만 쓰므로 컵 명단 OVR을 먼저 본다.
        ovr: sql<number>`coalesce(${ownerTeams.cupOvr}, ${ownerTeams.ovr})`,
        logoJson: ownerTeams.logoJson,
      })
      .from(ownerTeams)
      .where(inArray(ownerTeams.id, chunk)),
  );
  return new Map<string, LiveTeam>(
    rows.map(({ logoJson, ...row }) => [row.id, { ...row, logo: logoOf({ logoJson }) }]),
  );
}
export type LiveTeam = Pick<OwnerTeamRow, 'id' | 'season' | 'name' | 'manager' | 'ovr'> & {
  logo: ReturnType<typeof logoOf>;
};

/**
 * T-11-372 카드가 받은 시즌 표식(JSON 배열 문자열). card_specials PK 앞자리(career_id)로 카드마다 몇 줄만 읽는다 — 카드를 고르는
 * 쿼리의 select에 넣어 목록 응답과 한 번에 싣는다(표식만 따로 부르지 않는다).
 */
export const specialsJsonOf = (careerId: AnyColumn | SQL) =>
  sql<string>`(select json_group_array(json_object('season', s.season, 'kind', s.kind, 'rank', s.rank)) from (select season, kind, rank from card_specials where career_id = ${careerId} union all select 0, 'daily', rank from daily_rank_winners where career_id = ${careerId}) s)`;

const SPECIAL_KINDS = new Set<string>(CARD_SPECIAL_KINDS);

/** specialsJsonOf 결과 → 표식 목록(띠 순서). 없거나 깨졌으면 빈 배열. */
export function parseSpecials(json: string | null | undefined): CardSpecial[] {
  if (!json) return [];
  try {
    const rows = JSON.parse(json) as { season: number; kind: string; rank: number }[];
    return sortSpecials(
      rows
        .filter((r) => SPECIAL_KINDS.has(r.kind) && r.season >= 1 && r.rank >= 1)
        .map((r) => ({ season: r.season, kind: r.kind as CardSpecialKind, rank: r.rank })),
    );
  } catch {
    return [];
  }
}

/** T-11-723 specialsJsonOf 결과 → 오늘의 랭킹 순위(1 · 2 · 3). 없으면 null. */
export function parseDaily(json: string | null | undefined): number | null {
  if (!json || !json.includes('daily')) return null;
  try {
    const rows = JSON.parse(json) as { kind: string; rank: number }[];
    const rank = rows.find((r) => r.kind === 'daily')?.rank;
    return rank && rank >= 1 && rank <= 3 ? rank : null;
  } catch {
    return null;
  }
}

/** 선발 맵에 넣는 커리어 모양(careers 행 → 팀 선수). */
type LineupRow = {
  look?: string | null;
  id: string;
  pos: PosGroup;
  nation?: string | null;
  dpos: string | null;
  peak: number | null;
  peakProfile: string | null;
  number: number | null;
  publicName: string | null;
  type?: string | null;
  foot?: string | null;
  mainLeague?: string | null;
  mainClub?: string | null;
  /** T-11-105 이 팀 구단주가 직접 키운 선수인지(SQL 비교라 0/1일 수 있다). */
  raised?: boolean | number | null;
  serviceSeason?: number | null;
  /** T-11-180 키·몸무게(옛 커리어는 NULL). */
  height?: number | null;
  weight?: number | null;
  /** T-11-373 카드 강화 단계. */
  enhance?: number | null;
  /** T-11-372 specialsJsonOf 결과(표식을 싣는 쿼리만). */
  specialsJson?: string | null;
};
export const toLineupCareer = (
  r: LineupRow,
  profile: PeakProfile | null = peakOf(r.peakProfile),
): LineupCareer & { nation: string } => ({
  id: r.id,
  pos: r.pos,
  // 대한민국·국적 기능 이전 커리어는 DB에서 NULL로 저장한다.
  nation: r.nation ?? DEFAULT_NATION,
  dpos: dposFor(r.pos, r.dpos),
  peak: r.peak ?? 0,
  roles: profile?.roles ?? null,
  number: r.number,
  publicName: r.publicName,
  type: r.type ?? null,
  foot: r.foot ?? null,
  mainLeague: r.mainLeague || null,
  mainClub: r.mainClub || null,
  raised: !!r.raised,
  season: r.serviceSeason ?? 0,
  enhance: r.enhance ?? 0,
});

/**
 * 선수 카드 공통 값(팀 화면 · 시즌 결산). 최고 OVR 능력치가 없는 옛 기록은 카드 능력치를 추정한다. 구단주 화면만의 값
 * (기준가 · 직접 키움 · 매물 등)은 부르는 쪽이 덧붙인다.
 */
export function teamPlayerCard(
  r: LineupRow & { cardAttrsJson: string | null; legendScore: number | null },
  profile: PeakProfile | null = peakOf(r.peakProfile),
  career = toLineupCareer(r, profile),
): Omit<TeamPlayer, 'cardValue' | 'raised' | 'listing'> {
  const estimated = profile ? null : estimatedAttrsOf(r.cardAttrsJson);
  return {
    careerId: r.id,
    ...(r.look ? { look: r.look } : {}),
    pos: career.pos,
    nation: career.nation,
    dpos: career.dpos,
    peak: career.peak,
    roles: career.roles,
    attrs: profile?.attrs ?? estimated,
    attrsEstimated: estimated !== null,
    number: career.number,
    publicName: career.publicName,
    legendScore: r.legendScore,
    type: career.type,
    // T-11-211 카드에 주발을 그린다(시너지 '주발 맞춤'도 이 값을 쓴다).
    ...(career.foot ? { foot: career.foot } : {}),
    // T-11-467 시너지 리그 컬러 · 클럽 동료(편성 미리보기가 서버와 같이 센다).
    ...(career.mainLeague ? { mainLeague: career.mainLeague } : {}),
    ...(career.mainClub ? { mainClub: career.mainClub } : {}),
    season: career.season,
    ...bodyOf(r),
    // T-11-373 강화한 카드만 단계를 싣는다(카드 +N 표시 · 자리 실력).
    ...(career.enhance ? { enhance: career.enhance } : {}),
    ...specialsOf(r.specialsJson),
  };
}

/** 표식이 있을 때만 싣는다(없는 카드의 응답 모양은 그대로). T-11-723 오늘의 랭킹 순위는 `daily`로 따로 싣는다. */
const specialsOf = (json: string | null | undefined) => {
  const specials = parseSpecials(json);
  const daily = parseDaily(json);
  return { ...(specials.length ? { specials } : {}), ...(daily ? { daily } : {}) };
};

/** T-11-180 카드에 싣는 키·몸무게 — 둘 다 있을 때만(체격 기능 전 커리어는 없다). */
export const bodyOf = (r: { height?: number | null; weight?: number | null }) =>
  r.height && r.weight ? { height: r.height, weight: r.weight } : {};

/** 내 팀들(시즌 순). 시즌마다 한 팀이라 몇 개 되지 않는다. */
export function listMyTeams(db: Db, profileId: string) {
  return db
    .select()
    .from(ownerTeams)
    .where(eq(ownerTeams.profileId, profileId))
    .orderBy(asc(ownerTeams.season));
}

/** T-11-344 그 구단주의 가장 최근 시즌 팀 id — (구단주, 시즌) 유니크 인덱스로 한 행만 읽는다. 팀이 없으면 null. */
export async function latestTeamIdOf(db: Db, profileId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: ownerTeams.id })
    .from(ownerTeams)
    .where(eq(ownerTeams.profileId, profileId))
    .orderBy(desc(ownerTeams.season))
    .limit(1);
  return row?.id ?? null;
}

/** 그 시즌 내 팀(없으면 빈 배열) — (구단주, 시즌) 유니크 인덱스로 한 행만 읽는다. batch에 넣을 수 있게 쿼리로 돌려준다. */
export const myTeamIn = (db: Db, profileId: string, season: number) =>
  db
    .select()
    .from(ownerTeams)
    .where(and(eq(ownerTeams.profileId, profileId), eq(ownerTeams.season, season)));

/**
 * 그 시즌에 넣을 수 있는 내 선수 카드(그 시즌까지 올라온 선수, 최고 OVR 순). 지난 시즌 선수도 몇 명이든 선발에 넣는다.
 * T-11-080부터 직접 키운 선수 + 영입한 선수 — 소유는 cards.owner_id다. 공개 이름·숨김·옛 추정 능력치·키운 사람은 careers에서 붙인다(기록이 지워졌으면 익명).
 */
function eligibleQuery(db: Db, profileId: string, only: SQL | undefined) {
  return db
    .select({
      id: cards.careerId,
      pos: cards.pos,
      nation: cards.nation,
      dpos: cards.dpos,
      peak: cards.peak,
      peakProfile: cards.peakProfile,
      cardAttrsJson: careers.cardAttrsJson,
      ...displayBodyColumns,
      number: cards.number,
      publicName: cardPublicName,
      look: careers.look,
      type: careers.type,
      foot: careers.foot,
      mainLeague: careers.mainLeague,
      mainClub: careers.mainClub,
      serviceSeason: cards.serviceSeason,
      legendScore: cards.legendScore,
      cardValue: cards.cardValue,
      locked: cards.locked,
      enhance: cards.enhance,
      raised: sql<number>`${careers.profileId} = ${profileId}`,
      listingId: marketListings.id,
      listPrice: marketListings.price,
      specialsJson: specialsJsonOf(cards.careerId),
    })
    .from(cards)
    .leftJoin(careers, eq(careers.id, cards.careerId))
    .leftJoin(
      marketListings,
      and(eq(marketListings.careerId, cards.careerId), eq(marketListings.status, 'open')),
    )
    .where(
      and(
        eq(cards.ownerId, profileId),
        only,
        // T-11-310 감독으로 분류된 카드는 선수 목록에서 빠진다.
        eq(cards.manager, false),
        sql`coalesce(${careers.hidden}, 0) = 0`,
      ),
    );
}

export function listEligibleCareers(db: Db, profileId: string, season: number, limit = 300) {
  return eligibleQuery(db, profileId, lte(cards.serviceSeason, season))
    .orderBy(desc(cards.peak))
    .limit(limit);
}

/** 내가 가진 선수 카드 한 장(라운지 공유). 없으면 빈 배열. */
export function eligibleCareer(db: Db, profileId: string, careerId: string) {
  return eligibleQuery(db, profileId, eq(cards.careerId, careerId)).limit(1);
}

/** 오늘(한국 시각) 이 구단주가 건 경기 수. sinceIso는 한국 시각 자정의 UTC ISO. */
/**
 * T-10-095 두 팀이 sinceIso 이후 치른 경기(누가 걸었든). 오늘 같은 상대에게 이미 걸었는지와 최근 재대결 횟수(레이팅 감쇠)를
 * 함께 센다. batch에 넣을 수 있게 쿼리로 돌려준다.
 */
export const meetingsSince = (db: Db, teamA: string, teamB: string, sinceIso: string) => {
  // 날짜 조건을 갈래마다 넣어야 두 갈래 모두 (away_team_id, created_at) 인덱스 범위로 찾는다.
  const leg = (home: string, away: string) =>
    and(
      eq(teamMatches.awayTeamId, away),
      gte(teamMatches.createdAt, sinceIso),
      eq(teamMatches.homeTeamId, home),
    );
  return db
    .select({ n: sql<number>`count(*)` })
    .from(teamMatches)
    .where(or(leg(teamA, teamB), leg(teamB, teamA)));
};

/**
 * 이 구단주가 sinceIso 이후 건 경기의 상대 팀(경기마다 한 줄). 오늘 경기 수·오늘 이미 건 상대(T-10-095)를 한 번에 센다 —
 * 상대 후보에서 빼는 하위 쿼리로도 쓴다.
 */
export const challengedSince = (db: Db, profileId: string, sinceIso: string) =>
  db
    .select({ teamId: teamMatches.awayTeamId })
    .from(teamMatches)
    .where(and(eq(teamMatches.profileId, profileId), gte(teamMatches.createdAt, sinceIso)));

/** challengedSince에 건 시각을 더한 목록(랭크 경기 충전을 센다). */
export const challengedAtSince = (db: Db, profileId: string, sinceIso: string) =>
  db
    .select({ teamId: teamMatches.awayTeamId, createdAt: teamMatches.createdAt })
    .from(teamMatches)
    .where(and(eq(teamMatches.profileId, profileId), gte(teamMatches.createdAt, sinceIso)));

/**
 * 여러 팀 선발의 카드를 한 번에 읽는다. 소유자는 부르는 쪽이 팀마다 확인한다(eligibleMap). 팀 업적이 보는 기록(마지막
 * 구단·A매치·영구결번)도 함께 읽어 업적 판정이 화면과 같은 선발을 쓴다(T-11-103).
 */
let clubIdByName: Map<string, string> | null = null;
/**
 * T-11-237 선수마다 커리어 중 뛴 프로 구단 id(업적 '11명 모두 같은 구단에서 뛴 적 있음'). 고교·대학·병역 시즌은 뺀다.
 * 구단 id가 없는 옛 시즌은 기본 구단 이름으로 찾는다. 이미 읽은 시즌 기록을 쓰고 남은 선발만 한 번에 읽는다.
 */
export async function proClubsOf(
  db: Db,
  ids: string[],
  loadedCareers: readonly {
    id: string;
    seasons: readonly Pick<AchievementSeason, 'club' | 'clubId' | 'mil'>[];
  }[],
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const missing = new Set(ids);
  const add = (careerId: string, season: Pick<AchievementSeason, 'club' | 'clubId'>) => {
    clubIdByName ??= defaultClubIds();
    const id = season.clubId ?? clubIdByName.get(season.club);
    if (!id || isAmateurClubId(id)) return;
    const list = out.get(careerId) ?? [];
    if (!list.includes(id)) list.push(id);
    out.set(careerId, list);
  };
  // Season achievement inputs already contain every season of these careers.
  for (const career of loadedCareers) {
    if (!missing.delete(career.id)) continue;
    for (const season of career.seasons) if (!season.mil) add(career.id, season);
  }
  if (!missing.size) return out;
  const rows = await db
    .select({
      careerId: careerSeasons.careerId,
      clubId: careerSeasons.clubId,
      club: careerSeasons.club,
    })
    .from(careerSeasons)
    .where(and(inArray(careerSeasons.careerId, [...missing]), eq(careerSeasons.mil, 0)));
  for (const row of rows) add(row.careerId, row);
  return out;
}

export async function careersByIds(db: Db, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .select({
      id: cards.careerId,
      ownerId: cards.ownerId,
      manager: cards.manager,
      enhance: cards.enhance,
      pos: cards.pos,
      nation: cards.nation,
      dpos: cards.dpos,
      peak: cards.peak,
      peakProfile: cards.peakProfile,
      cardAttrsJson: careers.cardAttrsJson,
      ...displayBodyColumns,
      legendScore: cards.legendScore,
      number: cards.number,
      publicName: cardPublicName,
      look: careers.look,
      type: careers.type,
      foot: careers.foot,
      mainLeague: careers.mainLeague,
      mainClub: careers.mainClub,
      raiserId: careers.profileId,
      serviceSeason: cards.serviceSeason,
      hidden: sql<number>`coalesce(${careers.hidden}, 0)`,
      lastClubId: careers.lastClubId,
      caps: careers.caps,
      ballon: careers.ballon,
      rn: retiredNumbers.careerId,
      specialsJson: specialsJsonOf(cards.careerId),
    })
    .from(cards)
    .leftJoin(careers, eq(careers.id, cards.careerId))
    .leftJoin(retiredNumbers, eq(retiredNumbers.careerId, cards.careerId))
    .where(inArray(cards.careerId, ids));
}
export type CareerLite = Awaited<ReturnType<typeof careersByIds>>[number];

/** 선발에 세울 수 있는지 가르는 카드 칸(careersByIds 행이나 playableCardsSql의 JSON 한 줄). */
export type PlayableCard = {
  ownerId: string | null;
  manager: boolean | number;
  serviceSeason: number;
  hidden: boolean | number;
};

/**
 * 이 카드를 그 구단주의 그 시즌 팀에 세울 수 있는가(그 시즌까지의 선수 · 숨김 아님, T-11-114). T-11-080 소유 규칙: 지금 시즌
 * 팀(open)은 지금 주인인지 확인하고, 닫힌 시즌 팀은 그 뒤 방출·이적과 상관없이 id로 읽기만 한다. T-11-310 감독이 된 카드는
 * 지금 시즌 팀에서 뛰지 않는다(닫힌 시즌 기록은 그대로 읽는다).
 */
export const playableIn = (r: PlayableCard, ownerId: string, season: number, open: boolean) =>
  (!open || (r.ownerId === ownerId && !r.manager)) && r.serviceSeason <= season && !r.hidden;

/** 그 구단주의 그 시즌 팀에 넣을 수 있는 카드만 골라 선발 맵으로(playableIn). */
export function eligibleMap(
  rows: readonly CareerLite[],
  ownerId: string,
  season: number,
  open: boolean,
) {
  const map = new Map<string, ReturnType<typeof toLineupCareer>>();
  for (const r of rows) {
    if (!playableIn(r, ownerId, season, open)) continue;
    map.set(r.id, toLineupCareer({ ...r, raised: r.raiserId === ownerId }));
  }
  return map;
}

/**
 * T-11-801 지금 시즌 팀이 경기 때 실제로 세우는 선발 수(lineupsOf → filledCount와 같은 값). 빈 자리 · 팔린 카드 · 감독이 된
 * 카드 자리는 유스가 뛰므로 세지 않는다. 저장된 owner_teams.filled는 카드가 팔려도 줄지 않아 이 값과 다를 수 있다. cards는
 * career_id → 카드(다른 팀 카드가 섞여도 된다). 선발은 늘 LINEUP_SIZE자리라(포메이션 · 배치 모두) 앞에서 그만큼만 본다.
 */
export function playableCount(
  team: Pick<OwnerTeamRow, 'profileId' | 'slotsJson'>,
  cards: ReadonlyMap<string, PlayableCard>,
  season: number,
) {
  let n = 0;
  for (const id of slotIdsOf(team).slice(0, LINEUP_SIZE)) {
    const c = id ? cards.get(id) : undefined;
    if (c && playableIn(c, team.profileId, season, true)) n++;
  }
  return n;
}

/**
 * T-11-801 팀 행 하나의 선발 카드를 PlayableCard JSON 배열로 읽는 스칼라 서브쿼리(D1 SQL 조각). slots는 owner_teams.slots_json
 * 칸(별칭 포함)이고, 카드 · 커리어는 기본키로 자리 수만큼만 찾는다. 팀 행이 없으면 '[]'.
 */
export const playableCardsSql = (slots: string) =>
  `(SELECT json_group_array(json_object('id', c.career_id, 'ownerId', c.owner_id, 'manager', c.manager,
      'serviceSeason', c.service_season, 'hidden', COALESCE(k.hidden, 0)))
    FROM cards c LEFT JOIN careers k ON k.id = c.career_id
    WHERE c.career_id IN (SELECT value FROM json_each(${slots})))`;

/** 팀 한 개(없으면 빈 배열). 구글 연결이 끊겼거나 삭제된 구단주의 팀은 없는 것으로 본다. batch에 넣을 수 있게 쿼리로 돌려준다. */
export const liveTeam = (db: Db, teamId: string) =>
  db
    .select({
      team: ownerTeams,
      ownerNickname: profiles.nickname,
      title: profiles.title,
      avatarId: profiles.avatarId,
    })
    .from(ownerTeams)
    .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
    .where(and(eq(ownerTeams.id, teamId), accountLinkedSql(), isNull(profiles.deletedAt)));

/** 랭킹·상대에 오르는 팀: 그 시즌 · 선수가 한 명 이상 · 구글 연결이 살아 있는(삭제되지 않은) 구단주. */
const rankedIn = (season: number) =>
  and(
    eq(ownerTeams.season, season),
    gt(ownerTeams.filled, 0),
    accountLinkedSql(),
    isNull(profiles.deletedAt),
  );

/** T-11-113 친선전용 편성(friendly_json)에 담는 칸. */
export type FriendlyLineup = Pick<
  OwnerTeamRow,
  'name' | 'manager' | 'formation' | 'slotsJson' | 'layoutJson' | 'logoJson' | 'filled' | 'ovr'
> &
  Partial<Pick<OwnerTeamRow, 'coachId'>>;

/**
 * T-11-113 친선전·내 팀 화면에서 쓰는 팀: 끝난 시즌 팀을 친선전용으로 고쳤으면 그 편성을 덮어 쓴다. 랭킹·팀 프로필·업적은
 * 원래 행(최종 기록)을 그대로 읽는다.
 */
export function friendlyTeamOf(row: OwnerTeamRow): OwnerTeamRow {
  if (!row.friendlyJson) return row;
  try {
    return { ...row, ...(JSON.parse(row.friendlyJson) as FriendlyLineup) };
  } catch {
    return row;
  }
}

/**
 * T-11-113 창단 멤버: 프리시즌(service_season 0)에 숨김 아닌 은퇴 선수를 남긴 구단주만 골라 돌려준다(커리어 프로필·상태·시즌
 * 인덱스). batch에 넣을 수 있게 쿼리로 돌려준다.
 */
export const foundersOf = (db: Db, profileIds: readonly string[]) =>
  db
    .selectDistinct({ profileId: sql<string>`${careers.profileId}`.as('profile_id') })
    // T-11-646 인덱스를 고정하지 않으면 플래너가 명예의 전당 인덱스로 프리시즌 은퇴 전체(약 4만 행)를 훑어 한 번에 1~2초 걸렸다.
    .from(sql`${careers} INDEXED BY careers_profile_status_season_idx`)
    .where(
      and(
        inArray(careers.profileId, [...profileIds]),
        eq(careers.status, 'retired'),
        eq(careers.serviceSeason, 0),
        eq(careers.hidden, 0),
      ),
    );

/**
 * 상대 후보: 같은 시즌 다른 구단주의 팀 중 내 팀 OVR 위·아래로 가까운 팀을 perSide개씩(시즌·OVR 인덱스). 오늘(todayStart
 * 이후) 이미 건 팀은 뺀다(T-10-095).
 */
export async function listOpponentCandidates(
  db: Db,
  profileId: string,
  season: number,
  mine: { rating: number; ovr: number },
  todayStart: string,
  perSide = 8,
) {
  const cols = { team: ownerTeams, title: profiles.title };
  const base = and(
    rankedIn(season),
    ne(ownerTeams.profileId, profileId),
    notInArray(ownerTeams.id, challengedSince(db, profileId, todayStart)),
  );
  // 레이팅이 같으면(시즌 초에는 거의 다 1000) OVR이 가까운 팀부터.
  const ovrGap = sql`abs(${ownerTeams.ovr} - ${mine.ovr})`;
  const [up, down] = await db.batch([
    db
      .select(cols)
      .from(ownerTeams)
      .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
      .where(and(base, gte(ownerTeams.rating, mine.rating)))
      .orderBy(asc(ownerTeams.rating), ovrGap)
      .limit(perSide),
    db
      .select(cols)
      .from(ownerTeams)
      .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
      .where(and(base, lt(ownerTeams.rating, mine.rating)))
      .orderBy(desc(ownerTeams.rating), ovrGap)
      .limit(perSide),
  ]);
  return [...up, ...down].map((r) => ({ ...r.team, title: r.title }));
}

/** Rank by the stored lineup total; closed seasons use the historical eligibility rule. */
const rankOrder = (
  sort: TeamRankSort,
  value: typeof ownerTeams.lineupValueOpen | typeof ownerTeams.lineupValueClosed,
) =>
  ({
    rating: [desc(ownerTeams.rating), desc(ownerTeams.ovr), asc(ownerTeams.createdAt)],
    ovr: [desc(ownerTeams.ovr), desc(ownerTeams.rating), asc(ownerTeams.createdAt)],
    value: [desc(value), desc(ownerTeams.rating), asc(ownerTeams.createdAt)],
  })[sort];

/** T-11-375 디비전 탭: 그 디비전의 레이팅 구간 [min, max). 레이팅 인덱스(season, rating)로 고른다. */
export type RatingRange = { min: number | null; max: number | null };

/**
 * T-11-864a 이번 시즌에 처음 팀을 만든 구단주(그 전 시즌 팀이 없다). (구단주, 시즌) 유니크 인덱스로 구단주마다 한 번 짚는다 —
 * 새 표 없이 owner_teams만 본다.
 */
const rookieTeam = (season: number) =>
  sql`not exists (select 1 from owner_teams prev where prev.profile_id = ${ownerTeams.profileId} and prev.season < ${season})`;

/** T-11-864a 구간 · 루키 탭 조건. OVR 구간은 (season, ovr) 인덱스로 고른다. */
export function rankGroupWhere(season: number, group: TeamRankGroup | undefined): SQL | undefined {
  if (!group) return undefined;
  if (group === 'rookie') return rookieTeam(season);
  const r = TEAM_OVR_GROUP_RANGE[group];
  return and(
    r.min != null ? gte(ownerTeams.ovr, r.min) : undefined,
    r.max != null ? lt(ownerTeams.ovr, r.max) : undefined,
  );
}

export async function listTeamRanking(
  db: Db,
  season: number,
  sort: TeamRankSort,
  page: number,
  now: string,
  range?: RatingRange,
  group?: TeamRankGroup,
  cachedTotal?: (load: () => Promise<number>) => Promise<number>,
) {
  const value = teamSeasonClosed(season, now)
    ? ownerTeams.lineupValueClosed
    : ownerTeams.lineupValueOpen;
  const where = and(
    rankedIn(season),
    range?.min != null ? gte(ownerTeams.rating, range.min) : undefined,
    range?.max != null ? lt(ownerTeams.rating, range.max) : undefined,
    rankGroupWhere(season, group),
  );
  const columns = {
    team: ownerTeams,
    value: sql<number>`${value}`.as('lineup_value'),
    title: profiles.title,
  };
  const order = [...rankOrder(sort, value), asc(ownerTeams.id)];
  // 평점·OVR순은 먼저 해당 페이지의 팀을 선택한다. 가치순은 저장된 값으로 정렬한다.
  const pageIds = db
    .select({ id: ownerTeams.id })
    .from(ownerTeams)
    .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
    .where(where)
    .orderBy(...order)
    .limit(TEAM_RANK_PER_PAGE)
    .offset((page - 1) * TEAM_RANK_PER_PAGE)
    .as('team_page');
  const pageQuery =
    sort === 'value'
      ? db
          .select(columns)
          .from(ownerTeams)
          .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
          .where(where)
          .orderBy(...order)
          .limit(TEAM_RANK_PER_PAGE)
          .offset((page - 1) * TEAM_RANK_PER_PAGE)
      : db
          .select(columns)
          .from(ownerTeams)
          .innerJoin(pageIds, eq(pageIds.id, ownerTeams.id))
          .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
          .orderBy(...order);
  const countQuery = db
    .select({ n: sql<number>`count(*)` })
    .from(ownerTeams)
    .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
    .where(where);
  const [rows, total] = cachedTotal
    ? await Promise.all([pageQuery, cachedTotal(async () => Number((await countQuery)[0]?.n ?? 0))])
    : await db
        .batch([pageQuery, countQuery])
        .then(([items, [n]]) => [items, Number(n?.n ?? 0)] as const);
  return {
    rows: rows.map((r) => ({ ...r.team, value: Number(r.value), title: r.title })),
    total,
  };
}

/**
 * T-11-375 디비전별 팀 수(랭킹에 오른 팀, 레이팅 구간 기준). 시즌 팀을 (season, rating) 인덱스로 한 번 훑는다 — 모두에게
 * 같아 엣지에 담는다.
 */
export async function countTeamsByDivision(db: Db, season: number, bounds: readonly number[]) {
  const cols = [
    sql`sum(${ownerTeams.rating} < ${bounds[0]!})`,
    ...bounds.map((b, i) =>
      i + 1 < bounds.length
        ? sql`sum(${ownerTeams.rating} >= ${b} and ${ownerTeams.rating} < ${bounds[i + 1]!})`
        : sql`sum(${ownerTeams.rating} >= ${b})`,
    ),
  ];
  const [row] = await db
    .select({ n: sql<string>`json_array(${sql.join(cols, sql`, `)})` })
    .from(ownerTeams)
    .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
    .where(rankedIn(season));
  const counts = (row ? (JSON.parse(row.n) as (number | null)[]) : []).map((n) => Number(n ?? 0));
  while (counts.length < bounds.length + 1) counts.push(0);
  return counts;
}

/** 한 페이지의 최근 전적을 한 쿼리로 읽는다. 인덱스로 팀마다 홈·원정 각 5개만 읽고 합친다. */
export async function listTeamRecentForm(db: Db, teamIds: readonly string[]) {
  const forms = new Map<string, TeamRankItem['recentForm']>();
  if (teamIds.length === 0) return forms;
  const matches = await db.all<{ teamId: string; result: TeamRankItem['recentForm'][number] }>(sql`
    WITH requested AS (SELECT value AS teamId FROM json_each(${JSON.stringify(teamIds)}))
    SELECT teamId, result FROM (
      SELECT t.teamId, m.id, m.created_at AS createdAt,
        CASE WHEN m.home_goals > m.away_goals THEN 'W' WHEN m.home_goals = m.away_goals THEN 'D' ELSE 'L' END AS result
      FROM requested t JOIN team_matches m ON m.id IN (
        SELECT id FROM team_matches WHERE home_team_id = t.teamId
        ORDER BY created_at DESC, id DESC LIMIT 5
      )
      UNION ALL
      SELECT t.teamId, m.id, m.created_at AS createdAt,
        CASE WHEN m.away_goals > m.home_goals THEN 'W' WHEN m.away_goals = m.home_goals THEN 'D' ELSE 'L' END AS result
      FROM requested t JOIN team_matches m ON m.id IN (
        SELECT id FROM team_matches WHERE away_team_id = t.teamId
        ORDER BY created_at DESC, id DESC LIMIT 5
      )
    )
    ORDER BY createdAt DESC, id DESC
  `);
  for (const match of matches) {
    const form = forms.get(match.teamId) ?? [];
    if (form.length < 5) form.push(match.result);
    forms.set(match.teamId, form);
  }
  return forms;
}

/** 모든 정렬의 마지막 기준은 생성 시각, 같으면 팀 ID다. */
const earlierTeam = (t: OwnerTeamRow) =>
  or(
    lt(ownerTeams.createdAt, t.createdAt),
    and(eq(ownerTeams.createdAt, t.createdAt), lt(ownerTeams.id, t.id)),
  );

/** 목록과 같은 기준으로 앞선 팀을 세어 내 순위를 구한다. */
async function rankBefore(
  db: Db,
  t: OwnerTeamRow,
  earlier: SQL | undefined,
): Promise<number | null> {
  if (t.filled === 0) return null;
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(ownerTeams)
    .innerJoin(profiles, eq(profiles.id, ownerTeams.profileId))
    .where(and(rankedIn(t.season), earlier));
  return Number(row?.n ?? 0) + 1;
}

/** 레이팅순 랭킹에서 t보다 앞선 팀(레이팅 · OVR · 생성 시각 · ID). */
const ratingBefore = (t: OwnerTeamRow) =>
  or(
    gt(ownerTeams.rating, t.rating),
    and(
      eq(ownerTeams.rating, t.rating),
      or(gt(ownerTeams.ovr, t.ovr), and(eq(ownerTeams.ovr, t.ovr), earlierTeam(t))),
    ),
  );

/** 레이팅 · OVR · 생성 시각 · ID 순서. */
export function ratingRankOf(db: Db, t: OwnerTeamRow): Promise<number | null> {
  return rankBefore(db, t, ratingBefore(t));
}

/**
 * T-11-864a 내 팀의 구간 순위(구간 탭 목록과 같은 레이팅순). rookie면 루키 탭 순위도 센다. 랭킹에 오르지 않은 팀(선발 0명)은
 * null. 팀이 든 구간만 세므로 쿼리는 한두 개다.
 */
export async function groupRankOf(
  db: Db,
  t: OwnerTeamRow,
  rookie: boolean,
): Promise<{ group: TeamOvrGroup; rank: number; rookie?: number } | null> {
  const group = teamOvrGroupOf(t.ovr);
  const [rank, rookieRank] = await Promise.all([
    rankBefore(db, t, and(rankGroupWhere(t.season, group), ratingBefore(t))),
    rookie
      ? rankBefore(db, t, and(rankGroupWhere(t.season, 'rookie'), ratingBefore(t)))
      : Promise.resolve(null),
  ]);
  if (rank === null) return null;
  return { group, rank, ...(rookieRank !== null ? { rookie: rookieRank } : {}) };
}

/** T-11-864a 한 탭에서의 내 순위(팀이 그 탭에 들지 않으면 null). 루키 탭은 지난 시즌 팀이 있는지 한 번 더 본다. */
export async function groupRankIn(
  db: Db,
  t: OwnerTeamRow,
  group: TeamRankGroup,
): Promise<number | null> {
  if (group === 'rookie') {
    const [prev] = await db
      .select({ id: ownerTeams.id })
      .from(ownerTeams)
      .where(and(eq(ownerTeams.profileId, t.profileId), lt(ownerTeams.season, t.season)))
      .limit(1);
    if (prev) return null;
  } else if (teamOvrGroupOf(t.ovr) !== group) return null;
  return rankBefore(db, t, and(rankGroupWhere(t.season, group), ratingBefore(t)));
}

/** T-11-864a 그 구단주의 팀들(listMyTeams) 가운데 season보다 앞선 시즌 팀이 없으면 이번 시즌 루키다. */
export const isRookieIn = (teams: readonly { season: number }[], season: number) =>
  !teams.some((t) => t.season < season);

/** T-11-441 OVR 순위(OVR순 랭킹과 같은 순서 — OVR · 레이팅 · 먼저 만든 팀). 랭킹에 오르지 않은 팀이면 null. */
export function ovrRankOf(db: Db, t: OwnerTeamRow): Promise<number | null> {
  return rankBefore(
    db,
    t,
    or(
      gt(ownerTeams.ovr, t.ovr),
      and(
        eq(ownerTeams.ovr, t.ovr),
        or(gt(ownerTeams.rating, t.rating), and(eq(ownerTeams.rating, t.rating), earlierTeam(t))),
      ),
    ),
  );
}

/** 구단 가치순과 같은 값 · 레이팅 · 생성 시각 · ID 순서로 내 순위를 센다. */
export function valueRankOf(db: Db, t: OwnerTeamRow, now: string): Promise<number | null> {
  const closed = teamSeasonClosed(t.season, now);
  const value = closed ? ownerTeams.lineupValueClosed : ownerTeams.lineupValueOpen;
  const mine = closed ? t.lineupValueClosed : t.lineupValueOpen;
  return rankBefore(
    db,
    t,
    or(
      gt(value, mine),
      and(
        eq(value, mine),
        or(gt(ownerTeams.rating, t.rating), and(eq(ownerTeams.rating, t.rating), earlierTeam(t))),
      ),
    ),
  );
}

// ───────── 좋아요 · 조회수(게시판 글과 같은 방식) ─────────

const likeOf = (teamId: string, profileId: string) =>
  and(eq(teamLikes.teamId, teamId), eq(teamLikes.profileId, profileId));

export async function isTeamLiked(db: Db, teamId: string, profileId: string): Promise<boolean> {
  const [row] = await db
    .select({ teamId: teamLikes.teamId })
    .from(teamLikes)
    .where(likeOf(teamId, profileId));
  return !!row;
}

/** 좋아요를 누르거나(like) 거둔다. 같은 batch에서 likes를 다시 세어 늘 실제 행 수와 같다(멱등). 없는 팀이면 undefined. */
export async function setTeamLike(
  db: Db,
  teamId: string,
  profileId: string,
  like: boolean,
  now: string,
): Promise<number | undefined> {
  const [, rows] = (await runBatch(db, [
    like
      ? db
          .insert(teamLikes)
          .select(
            db
              .select({
                teamId: ownerTeams.id,
                profileId: sql`${profileId}`.as('profile_id'),
                createdAt: sql`${now}`.as('created_at'),
              })
              .from(ownerTeams)
              .where(eq(ownerTeams.id, teamId)),
          )
          .onConflictDoNothing()
      : db.delete(teamLikes).where(likeOf(teamId, profileId)),
    db
      .update(ownerTeams)
      .set({
        likes: sql`(SELECT COUNT(*) FROM team_likes l WHERE l.team_id = owner_teams.id)`,
      })
      .where(eq(ownerTeams.id, teamId))
      .returning({ likes: ownerTeams.likes }),
  ])) as [unknown, { likes: number }[]];
  return rows[0]?.likes;
}

/** 조회수 +1. 없는 팀이면 false. */
export async function addTeamView(db: Db, teamId: string): Promise<boolean> {
  const res = await db
    .update(ownerTeams)
    .set({ views: sql`${ownerTeams.views} + 1` })
    .where(eq(ownerTeams.id, teamId));
  return res.meta.changes > 0;
}

export type TeamSnapshot = {
  teamId: string;
  name: string;
  owner: string;
  formation: FormationId;
  ovr: number;
  /** 이 경기로 바뀐 레이팅(T-10-095부터 남긴다). */
  ratingChange?: number;
  /** 이 경기에 반영된 시너지 id(T-11-105, 반영 시즌 경기만). */
  synergy?: string[];
  /** T-11-379 기대 득점(소수 한 자리)과 줄 힘(반올림). 이 기능 전 경기에는 없다. */
  xg?: number;
  lines?: { atk: number; mid: number; def: number; gk: number };
  /** T-11-518 선발로 뛴 은퇴 선수(커리어 id → 자리). 유스 선수 자리는 빠진다. 랭크 경기만, 이 기능 전 경기에는 없다. */
  xi?: Record<string, DetailPos>;
};
export type StoredEvent = {
  minute: number;
  side: 'home' | 'away';
  scorer: PlayerRef;
  assist: PlayerRef | null;
  /** T-11-387 득점자 자리. 이 기능 전 경기에는 없다. */
  slot?: DetailPos;
  /** T-11-760 장면 경기의 골 출처(장면 골 true · 일반 골 false). 장면 경기가 아니거나 옛 경기면 없다. */
  moment?: boolean;
};
/** T-11-387 장면 경기에서 화면에 띄운 장면(판정값은 남기지 않는다). */
export type StoredMomentView = Omit<StoredMoment, 'roll' | 'counterRoll' | 'shown' | 'goals'>;
/**
 * team_matches.detail_json. 시너지 반영 시즌 경기는 TeamSnapshot.synergy에 켜진 시너지 id를 남긴다(T-11-105). 장면 경기는
 * 띄운 장면과 고른 결과를 moments에 남긴다(T-11-387).
 */
export type MatchDetail = {
  home: TeamSnapshot;
  away: TeamSnapshot;
  events: StoredEvent[];
  moments?: StoredMomentView[];
};

/** 경기 한 판이 팀 행에 더하는 것(득실·레이팅 변화). */
type Side = {
  teamId: string;
  filled: number;
  ovr: number;
  goals: number;
  rating: number;
};

/**
 * T-11-375 경기 뒤 디비전 SQL — contracts `nextDivision`과 같은 식: max(구간, min(지금 디비전, 구간(레이팅 + guard))).
 * UPDATE의 SET 식은 모두 바뀌기 전 행을 읽으므로 `rating + delta`가 이 경기 뒤 레이팅이다.
 */
export function divisionSql(rating: SQL, rules: DivisionRules): SQL {
  const band = (offset: number) =>
    sql.join(
      rules.bounds.map((b) => sql`(${rating} >= ${b - offset})`),
      sql` + `,
    );
  return sql`max(${band(0)}, min(${ownerTeams.division}, ${band(rules.guard)}))`;
}

/** T-11-823 구단 자금 거래 기록(owner_fund_ledger.kind)에서 랭크 경기 수입. 내역 · 대조가 이 줄을 출처로 읽는다. */
export const MATCH_INCOME_KIND = 'match_income';

/** 경기 한 판을 남기고 두 팀 전적·레이팅·디비전·연승·득실(+ 다시 계산한 선발 수·OVR)을 한 batch로 고친다. 행 쓰기 3번. */
export function recordMatchStatements(
  db: Db,
  input: {
    id: string;
    profileId: string;
    home: Side;
    away: Side;
    detail: MatchDetail;
    now: string;
    /** T-11-375 디비전 경계 · 강등 보호(활성 밸런스). */
    divisions: DivisionRules;
    /** T-11-823 경기를 건 구단주가 받는 구단 자금(만 원, 중계권료 + 승리 수당). 0이면 주지 않는다. */
    income?: number;
  },
) {
  const income = Math.max(0, Math.round(input.income ?? 0));
  const raw = (sql: string, params: unknown[]) => ({ toSQL: () => ({ sql, params }) });
  const bump = (me: Side, them: Side) => {
    const won = me.goals > them.goals;
    const margin = me.goals - them.goals;
    return db
      .update(ownerTeams)
      .set({
        wins: sql`${ownerTeams.wins} + ${won ? 1 : 0}`,
        draws: sql`${ownerTeams.draws} + ${margin === 0 ? 1 : 0}`,
        losses: sql`${ownerTeams.losses} + ${margin < 0 ? 1 : 0}`,
        goalsFor: sql`${ownerTeams.goalsFor} + ${me.goals}`,
        goalsAgainst: sql`${ownerTeams.goalsAgainst} + ${them.goals}`,
        // 레이팅 변화는 읽은 값으로 셈한 차이만 더한다(동시에 치른 경기가 서로 덮어쓰지 않게).
        rating: sql`${ownerTeams.rating} + ${me.rating}`,
        division: divisionSql(sql`${ownerTeams.rating} + ${me.rating}`, input.divisions),
        streak: won ? sql`${ownerTeams.streak} + 1` : 0,
        bestStreak: won
          ? sql`max(${ownerTeams.bestStreak}, ${ownerTeams.streak} + 1)`
          : sql`${ownerTeams.bestStreak}`,
        bestMargin: sql`max(${ownerTeams.bestMargin}, ${Math.max(0, margin)})`,
        filled: me.filled,
        ovr: me.ovr,
      })
      .where(eq(ownerTeams.id, me.teamId));
  };
  return [
    db.insert(teamMatches).values({
      id: input.id,
      profileId: input.profileId,
      homeTeamId: input.home.teamId,
      awayTeamId: input.away.teamId,
      homeGoals: input.home.goals,
      awayGoals: input.away.goals,
      detailJson: JSON.stringify(input.detail),
      createdAt: input.now,
    }),
    bump(input.home, input.away),
    bump(input.away, input.home),
    // T-11-823 경기 수입. 경기 기록과 같은 batch라 같은 경기를 두 번 마감해도(기본 키 충돌) 한 번만 들어간다.
    ...(income > 0
      ? [
          raw(
            `INSERT INTO owner_funds (profile_id, balance, updated_at) VALUES (?, ?, ?)
             ON CONFLICT (profile_id) DO UPDATE SET balance = balance + excluded.balance, updated_at = excluded.updated_at`,
            [input.profileId, income, input.now],
          ),
          raw(
            `INSERT INTO owner_fund_ledger (profile_id, kind, delta, balance, ref, created_at)
             VALUES (?, '${MATCH_INCOME_KIND}', ?, (SELECT balance FROM owner_funds WHERE profile_id = ?), ?, ?)`,
            [input.profileId, income, input.profileId, input.id, input.now],
          ),
        ]
      : []),
  ];
}

const newestFirst = (a: TeamMatchRow, b: TeamMatchRow) =>
  a.createdAt < b.createdAt
    ? 1
    : a.createdAt > b.createdAt
      ? -1
      : a.id < b.id
        ? 1
        : a.id > b.id
          ? -1
          : 0;

/**
 * T-11-269 한 팀의 경기 기록 한 쪽(건 경기 + 받은 경기, 최신순). cursor는 앞 쪽 마지막 경기의 (createdAt, id)다.
 * 두 갈래를 limit+1개씩 (팀, created_at, id) 인덱스로 읽어 합친다. next는 다음 쪽이 있을 때 마지막 경기다.
 */
export async function listMatchesPage(
  db: Db,
  teamId: string,
  cursor: { createdAt: string; id: string } | null,
  limit: number,
): Promise<{ rows: TeamMatchRow[]; next: TeamMatchRow | null }> {
  const before = cursor
    ? or(
        lt(teamMatches.createdAt, cursor.createdAt),
        and(eq(teamMatches.createdAt, cursor.createdAt), lt(teamMatches.id, cursor.id)),
      )
    : undefined;
  const leg = (col: typeof teamMatches.homeTeamId | typeof teamMatches.awayTeamId) =>
    db
      .select()
      .from(teamMatches)
      .where(and(eq(col, teamId), before))
      .orderBy(desc(teamMatches.createdAt), desc(teamMatches.id))
      .limit(limit + 1);
  const [home, away] = await db.batch([leg(teamMatches.homeTeamId), leg(teamMatches.awayTeamId)]);
  const all = [...home, ...away].sort(newestFirst);
  const rows = all.slice(0, limit);
  return { rows, next: all.length > limit ? rows.at(-1)! : null };
}

/** T-11-269 시즌 통계에 쓸 한 팀의 최근 경기(건 경기 · 받은 경기 각각 limit개). 상세 JSON까지 읽는다. */
export async function listStatsMatches(db: Db, teamId: string, limit: number) {
  const cols = {
    homeTeamId: teamMatches.homeTeamId,
    homeGoals: teamMatches.homeGoals,
    awayGoals: teamMatches.awayGoals,
    detailJson: teamMatches.detailJson,
    createdAt: teamMatches.createdAt,
  };
  const leg = (col: typeof teamMatches.homeTeamId | typeof teamMatches.awayTeamId) =>
    db
      .select(cols)
      .from(teamMatches)
      .where(eq(col, teamId))
      .orderBy(desc(teamMatches.createdAt))
      .limit(limit);
  const [home, away] = await db.batch([leg(teamMatches.homeTeamId), leg(teamMatches.awayTeamId)]);
  return { rows: [...home, ...away], capped: home.length >= limit || away.length >= limit };
}

type Wdl = { w: number; d: number; l: number; gf: number; ga: number };
export type KindTotals = { friendly: Wdl; cup: Wdl };
/** 팀이 없을 때(경기 0). */
export const NO_KIND_TOTALS: KindTotals = {
  friendly: { w: 0, d: 0, l: 0, gf: 0, ga: 0 },
  cup: { w: 0, d: 0, l: 0, gf: 0, ga: 0 },
};

/**
 * T-11-358 한 팀의 친선전 · 컵 경기 전적을 SQL 합계로 센다(행을 읽어 오지 않는다). 홈 · 원정 쪽을 따로 세는 쿼리 4개를
 * batch 하나로 보낸다 — 각각 팀 id 인덱스(friend_matches_home/away_team_idx, cup_matches_home/away_team_idx)를 탄다.
 * 컵은 승부차기까지 이긴 쪽(winner_team_id)으로 승패를 매기고, 기권 경기와 아직 치르지 않은 경기는 세지 않는다.
 */
export async function otherKindTotals(db: Db, teamId: string): Promise<KindTotals> {
  const n = (expr: ReturnType<typeof sql>) => sql`coalesce(sum(${expr}), 0)`.mapWith(Number);
  const friendlyLeg = (mine: 'home' | 'away') => {
    const [gf, ga] =
      mine === 'home'
        ? [friendMatches.homeGoals, friendMatches.awayGoals]
        : [friendMatches.awayGoals, friendMatches.homeGoals];
    return db
      .select({
        w: n(sql`${gf} > ${ga}`),
        d: n(sql`${gf} = ${ga}`),
        l: n(sql`${gf} < ${ga}`),
        gf: n(sql`${gf}`),
        ga: n(sql`${ga}`),
      })
      .from(friendMatches)
      .where(eq(mine === 'home' ? friendMatches.homeTeamId : friendMatches.awayTeamId, teamId));
  };
  const cupLeg = (mine: 'home' | 'away') => {
    const [gf, ga] =
      mine === 'home'
        ? [cupMatches.homeGoals, cupMatches.awayGoals]
        : [cupMatches.awayGoals, cupMatches.homeGoals];
    return db
      .select({
        w: n(sql`${cupMatches.winnerTeamId} = ${teamId}`),
        d: n(sql`${cupMatches.winnerTeamId} is null`),
        l: n(sql`${cupMatches.winnerTeamId} <> ${teamId}`),
        gf: n(sql`${gf}`),
        ga: n(sql`${ga}`),
      })
      .from(cupMatches)
      .where(
        and(
          eq(mine === 'home' ? cupMatches.homeTeamId : cupMatches.awayTeamId, teamId),
          isNotNull(cupMatches.playedAt),
          eq(cupMatches.forfeit, 0),
        ),
      );
  };
  const [fh, fa, ch, ca] = await db.batch([
    friendlyLeg('home'),
    friendlyLeg('away'),
    cupLeg('home'),
    cupLeg('away'),
  ]);
  const zero = NO_KIND_TOTALS.cup;
  const sum = (a: Wdl = zero, b: Wdl = zero): Wdl => ({
    w: a.w + b.w,
    d: a.d + b.d,
    l: a.l + b.l,
    gf: a.gf + b.gf,
    ga: a.ga + b.ga,
  });
  return { friendly: sum(fh[0], fa[0]), cup: sum(ch[0], ca[0]) };
}

/** 경기 기록에 나온 커리어의 지금 공개 이름. */
/**
 * T-11-518 시즌 통계 선수 이름: 공개 이름이 있으면 공개 이름, 없으면 익명 표기("익명의 공격수 No.9"). 출전만 한 선수는
 * 경기 기록에 익명 표기가 없어 커리어에서 만든다. 쿼리는 publicNamesOf와 같은 수다.
 */
export async function statsNamesOf(
  db: Db,
  ids: string[],
): Promise<Map<string, { publicName: string | null; anon: string }>> {
  const rows = await readInChunks(ids, (chunk) =>
    db
      .select({
        id: careers.id,
        publicName: careers.publicName,
        pos: careers.pos,
        number: careers.shirtNumber,
      })
      .from(careers)
      .where(inArray(careers.id, chunk)),
  );
  const names = new Map(
    rows.map((r) => [r.id, { publicName: r.publicName, anon: anonName(r.pos, r.number) }]),
  );
  // T-11-548 careers 행이 지워진 카드는 카드에 붙인 이름을 쓴다(익명 표기는 경기 기록 것). 그런 선수가 있을 때만 읽는다.
  const missing = ids.filter((id) => !names.has(id));
  if (missing.length) {
    const cardNames = await readInChunks(missing, (chunk) =>
      db
        .select({ id: cards.careerId, publicName: cards.publicName })
        .from(cards)
        .where(and(inArray(cards.careerId, chunk), isNotNull(cards.publicName))),
    );
    for (const r of cardNames) names.set(r.id, { publicName: r.publicName, anon: '' });
  }
  return names;
}

/** 경기 기록에 나온 커리어의 지금 공개 이름(T-11-548 careers 행이 지워진 카드는 카드의 이름). */
export async function publicNamesOf(db: Db, ids: string[]): Promise<Map<string, string>> {
  // 경기 여러 판이면 커리어가 100명을 넘는다 — 나눠 읽는다. 한 문장에 묶으면 조각을 두 번 넣어 변수 100개를 넘으니
  // 커리어 · 카드를 따로 읽는다(T-11-555).
  const [rows, cardRows] = await Promise.all([
    readInChunks(ids, (chunk) =>
      db
        .select({ id: careers.id, publicName: careers.publicName })
        .from(careers)
        .where(and(inArray(careers.id, chunk), isNotNull(careers.publicName))),
    ),
    readInChunks(ids, (chunk) =>
      db
        .select({ id: cards.careerId, publicName: cards.publicName })
        .from(cards)
        .where(and(inArray(cards.careerId, chunk), isNotNull(cards.publicName))),
    ),
  ]);
  // careers 행이 있으면 그 이름이 우선이다(카드 이름은 careers 행이 지워진 카드에만 쓴다).
  return new Map([...cardRows, ...rows].map((r) => [r.id, r.publicName!]));
}

/**
 * 프로필 삭제 batch용(프로필은 소프트 삭제라 FK CASCADE가 돌지 않는다). 그 사람이 누른 좋아요를 지우고(수를 하나씩 빼고)
 * 팀을 지운다 — 팀 경기·팀이 받은 좋아요는 팀 FK CASCADE로 함께 지워진다.
 */
export const deleteOwnerTeamsStatements = (db: Db, profileId: string) => {
  const mine = eq(teamLikes.profileId, profileId);
  return [
    db
      .update(ownerTeams)
      .set({ likes: sql`${ownerTeams.likes} - 1` })
      .where(
        inArray(ownerTeams.id, db.select({ id: teamLikes.teamId }).from(teamLikes).where(mine)),
      ),
    db.delete(teamLikes).where(mine),
    db.delete(ownerTeams).where(eq(ownerTeams.profileId, profileId)),
  ] as const;
};

// ───────── 구단 시즌 업적 ─────────

/**
 * 그 시즌에 처음 올라와(service_season, 0 = 프리시즌) 은퇴한 내 선수(직접 키운 선수) + 영구결번 여부 + 받아 둔 시즌(리그·영예).
 * 팀 선발은 영입한 선수도 들어가므로 여기서 만들지 않고 careersByIds로 읽는다(T-11-103).
 */
export async function seasonCareersOf(db: Db, profileId: string, season: number) {
  const mine = and(
    eq(careers.profileId, profileId),
    eq(careers.status, 'retired'),
    isNotNull(careers.peak),
    eq(careers.serviceSeason, season),
    // T-11-028 업적 점수가 공개 랭킹이 되므로 공개 순위에서 뺀 기록(자동 플레이)은 세지 않는다.
    eq(careers.hidden, 0),
  );
  const [rows, seasons] = await db.batch([
    db
      .select({
        id: careers.id,
        pos: careers.pos,
        dpos: careers.dpos,
        caps: careers.caps,
        ballon: careers.ballon,
        trophies: careers.trophies,
        awards: careers.awards,
        apps: careers.apps,
        goals: careers.goals,
        assists: careers.assists,
        legendScore: careers.legendScore,
        nation: careers.nation,
        retireAge: careers.retireAge,
        retiredAt: careers.retiredAt,
        peak: careers.peak,
        itemTop: careers.itemTop,
        legacyTier: careers.legacyTier,
        rn: retiredNumbers.careerId,
      })
      .from(careers)
      .leftJoin(retiredNumbers, eq(retiredNumbers.careerId, careers.id))
      .where(mine),
    // 선수가 많아도 바인딩 수 한도에 걸리지 않게 id 목록 대신 하위 질의로 고른다.
    db
      .select({
        careerId: careerSeasons.careerId,
        league: careerSeasons.league,
        honorsJson: careerSeasons.honorsJson,
        club: careerSeasons.club,
        clubId: careerSeasons.clubId,
        goals: careerSeasons.goals,
        cs: careerSeasons.cs,
        mil: careerSeasons.mil,
        age: careerSeasons.age,
        assists: careerSeasons.assists,
      })
      .from(careerSeasons)
      .where(
        inArray(careerSeasons.careerId, db.select({ id: careers.id }).from(careers).where(mine)),
      ),
  ]);
  const byCareer = new Map<string, AchievementSeason[]>();
  for (const r of seasons) {
    const list = byCareer.get(r.careerId) ?? [];
    list.push({
      league: r.league,
      honors: honorsOf(r.honorsJson),
      club: r.club,
      clubId: r.clubId,
      goals: r.goals,
      cs: r.cs,
      mil: r.mil === 1,
      age: r.age,
      assists: r.assists,
    });
    byCareer.set(r.careerId, list);
  }
  return rows.map((r) => ({
    id: r.id,
    pos: r.pos,
    dpos: dposFor(r.pos, r.dpos),
    caps: r.caps ?? 0,
    ballon: r.ballon ?? 0,
    trophies: r.trophies ?? 0,
    awards: r.awards ?? 0,
    apps: r.apps ?? 0,
    goals: r.goals ?? 0,
    assists: r.assists ?? 0,
    legendScore: r.legendScore ?? 0,
    retiredNumber: r.rn !== null,
    nation: r.nation,
    retireAge: r.retireAge ?? 0,
    retiredAt: r.retiredAt,
    peak: r.peak ?? 0,
    ...(r.itemTop ? { itemTop: r.itemTop } : {}),
    ...(r.legacyTier ? { legacyTier: r.legacyTier } : {}),
    seasons: byCareer.get(r.id) ?? [],
  }));
}
