// T-11-128 구단주 시즌 결산과 휘장. 시즌이 끝나면(프리시즌은 첫 시즌 개막, 시즌은 마감) 서버가 그 시각까지의 기록을
// 한 번 굳히고(owner_season_records) 휘장을 영구히 남긴다(owner_honors). 굳힌 뒤에는 계산식이 바뀌어도 다시 세지 않는다.
import { z } from 'zod';
import { CARD_TIERS } from './card-tier.js';
import { CareerPosSchema } from './careers.js';
import { OWNER_TIERS } from './owner-tier.js';
import { IsoUtcSchema } from './primitives.js';
import { LINEUP_SIZE } from './owner-team.js';
import {
  CardSpecialSchema,
  FormationIdSchema,
  TeamLayoutSchema,
  TeamPlayerSchema,
  TeamSeasonSchema,
  TeamSlotSchema,
} from './teams.js';

/** 휘장 종류. 순위 휘장은 band(1위 · 상위 10 · …)로, 보유 휘장은 value(개수)로 단계를 나눈다. */
export const HONOR_KINDS = [
  'pioneer',
  'achievements',
  'team',
  'hof',
  'retired-number',
  'wall-of-honor',
  'first',
  // T-11-375 시즌 마감 디비전(value = 디비전 index, 프로 II 이상).
  'division',
] as const;
export const HonorKindSchema = z.enum(HONOR_KINDS);
export type HonorKind = z.infer<typeof HonorKindSchema>;

/** 순위 휘장의 단계 — 순위가 이 값 안이면 그 단계(작은 값이 위). */
export const HONOR_BANDS = {
  achievements: [1, 10, 100],
  team: [1, 10, 50],
  hof: [1, 10, 100],
} as const satisfies Partial<Record<HonorKind, readonly number[]>>;
export type RankedHonorKind = keyof typeof HONOR_BANDS;

export const OwnerHonorSchema = z.strictObject({
  season: TeamSeasonSchema,
  kind: HonorKindSchema,
  /** 순위 휘장의 단계(1 · 10 · 50 · 100). 보유 휘장은 null. */
  band: z.number().int().min(1).nullable(),
  /** 순위 휘장의 실제 순위. */
  rank: z.number().int().min(1).nullable(),
  /** 보유 휘장의 개수(결번 · 명예의 벽 · 최초 기록). */
  value: z.number().int().min(0).nullable(),
  grantedAt: IsoUtcSchema,
});
export type OwnerHonor = z.infer<typeof OwnerHonorSchema>;

const RankSchema = z.number().int().min(1).nullable();
const CountSchema = z.number().int().min(0);

/** 결산 화면 · 공유 카드용 시즌 기록 — 마감 전 은퇴한 그 시즌 선수들의 통산 합과 카드 등급별 수. */
export const SeasonRecapStatsSchema = z.strictObject({
  apps: CountSchema,
  goals: CountSchema,
  assists: CountSchema,
  trophies: CountSchema,
  caps: CountSchema,
  ballon: CountSchema,
  /** 카드 등급별 선수 수(card-tier.ts). */
  tiers: z.record(z.enum(CARD_TIERS), CountSchema),
  /** 가장 많이 넣은 선수. */
  scorer: z
    .strictObject({
      careerId: z.string(),
      name: z.string().nullable(),
      pos: CareerPosSchema,
      goals: CountSchema,
    })
    .nullable(),
});
export type SeasonRecapStats = z.infer<typeof SeasonRecapStatsSchema>;

/** 결산 단체사진 · 카드 흐름에 싣는 선수 수(레전드 점수 순). */
export const RECAP_SQUAD_MAX = 30;
/** T-11-372 시즌 특별 카드 줄 상한(베스트 11 + 개인상 3). */
export const SEASON_BEST_MAX = 14;

/** 그 시즌에 키워 마감 전에 은퇴한 선수(카드 + 도트 유니폼용 마지막 구단). */
export const RecapSquadMemberSchema = z.strictObject({
  card: TeamPlayerSchema,
  lastClub: z.string().nullable(),
  lastClubId: z.string().nullable(),
  /** T-11-191 도트 선수 꾸미기 코드. 꾸미지 않았거나 배포 전 결산이면 없다. */
  look: z.string().nullable().optional(),
});
export type RecapSquadMember = z.infer<typeof RecapSquadMemberSchema>;

/** T-11-1005 이야기로 보는 결산(시즌 2부터). 집계는 시즌이 끝난 뒤 한 번만 계산해 둔 값이다(team/seasonStory.ts). */
export const SEASON_STORY_FIRST_SEASON = 2;
/** 상위 몇 % 안인지 말할 때 쓰는 단계. */
export const STORY_TOP_LEVELS = [1, 2, 3, 5, 10, 15, 20, 25, 30, 40, 50] as const;
export const STORY_METRICS = ['goals', 'apps', 'trophies', 'streak'] as const;
export type StoryMetric = (typeof STORY_METRICS)[number];
/**
 * 플레이 유형과 기준. streak: 랭크전 최다 연승 · veteran: 은퇴 나이 · positions: 은퇴시킨 포지션 수 · leagues: 대표 리그 수 ·
 * loyal: 대표 구단이 같은 선수 수가 이 값 이상이다.
 */
export const STORY_KIND_MIN = {
  streak: 5,
  veteran: 45,
  positions: 4,
  leagues: 5,
  loyal: 3,
} as const;
export const STORY_KINDS = ['streak', 'veteran', 'positions', 'leagues', 'loyal'] as const;
export type StoryKind = (typeof STORY_KINDS)[number];

const byPos = z.strictObject({
  FW: CountSchema,
  MF: CountSchema,
  DF: CountSchema,
  GK: CountSchema,
});
/** 그 시즌 모든 구단주의 집계(누구에게나 같은 값). */
export const SeasonStoryTotalsSchema = z.strictObject({
  /** 결산이 있는 구단주 · 선수를 은퇴시킨 구단주. */
  owners: CountSchema,
  keepers: CountSchema,
  retired: CountSchema,
  goals: CountSchema,
  apps: CountSchema,
  /** 그 포지션 선수를 은퇴시킨 구단주 수. */
  positions: byPos,
  /** STORY_TOP_LEVELS 단계마다 그 안에 드는 가장 작은 값. 그 단계에 드는 값이 없으면 null. */
  cuts: z.record(
    z.enum(STORY_METRICS),
    z.array(CountSchema.nullable()).length(STORY_TOP_LEVELS.length),
  ),
  /** 플레이 유형 기준을 채운 구단주 수. */
  kinds: z.record(z.enum(STORY_KINDS), CountSchema),
});
export type SeasonStoryTotals = z.infer<typeof SeasonStoryTotalsSchema>;

/** 이야기 결산에만 쓰는 값. */
export const SeasonStorySchema = z.strictObject({
  totals: SeasonStoryTotalsSchema,
  /** 내 은퇴 선수의 포지션별 수 · 플레이 유형 값(STORY_KIND_MIN과 견준다). */
  mine: z.strictObject({
    positions: byPos,
    kinds: z.record(z.enum(STORY_KINDS), CountSchema),
  }),
  /** 그 시즌 팀의 마지막 선발 명단. 팀이 없었으면 null. */
  lineup: z
    .strictObject({
      formation: FormationIdSchema,
      layout: TeamLayoutSchema.nullable(),
      ovr: z.number().int(),
      slots: z.array(TeamSlotSchema).length(LINEUP_SIZE),
      /** 선발 가운데 직접 키운 선수와 얼굴(꾸미기 코드). */
      raised: z.array(z.strictObject({ careerId: z.string(), look: z.string().nullable() })),
    })
    .nullable(),
});
export type SeasonStory = z.infer<typeof SeasonStorySchema>;

export const SeasonRecapSchema = z.strictObject({
  season: TeamSeasonSchema,
  /** 이 시각까지의 기록이다(프리시즌은 첫 시즌 개막). */
  cutoff: IsoUtcSchema,
  closedAt: IsoUtcSchema,
  /** 그 시즌에 키운 선수 · 마감 전에 은퇴한 선수. */
  players: CountSchema,
  retired: CountSchema,
  /** 마감 전 은퇴한 선수 가운데 레전드 점수가 가장 높은 선수. */
  best: z
    .strictObject({
      careerId: z.string(),
      name: z.string().nullable(),
      pos: CareerPosSchema,
      lastClub: z.string().nullable(),
      score: CountSchema,
      /** 최고 OVR(카드 등급 색). */
      peak: z.number().int().nullable(),
      /** 선수 카드(팀 화면 카드와 같은 모양). 구버전 응답에는 없다. */
      card: TeamPlayerSchema.nullable().optional(),
    })
    .nullable(),
  /** 그 시즌 명예의 전당(마감 전 은퇴) 안에서 내 선수의 가장 높은 순위. */
  hofRank: RankSchema,
  hofRanked: CountSchema,
  retiredNumbers: CountSchema,
  wallOfHonor: CountSchema,
  firsts: CountSchema,
  team: z
    .strictObject({
      name: z.string(),
      rating: z.number().int(),
      rank: RankSchema,
      ranked: CountSchema,
      wins: CountSchema,
      draws: CountSchema,
      losses: CountSchema,
      goalsFor: CountSchema,
      /** 실점 · 가장 크게 이긴 점수 차. 기록 묶음이 없던 결산이면 null. */
      goalsAgainst: CountSchema.nullable(),
      bestMargin: CountSchema.nullable(),
      bestStreak: CountSchema,
    })
    .nullable(),
  achievements: z
    .strictObject({
      score: CountSchema,
      done: CountSchema,
      rank: RankSchema,
      ranked: CountSchema,
    })
    .nullable(),
  /** 기록 묶음. 굳히기 전 결산이면 null. */
  stats: SeasonRecapStatsSchema.nullable(),
  /** 키운 선수들(레전드 점수 순, RECAP_SQUAD_MAX명까지). 구버전 응답에는 없다. */
  squad: z.array(RecapSquadMemberSchema).max(RECAP_SQUAD_MAX).optional(),
  /**
   * T-11-372 그 시즌 특별 카드(베스트 11 · 개인상, 모든 구단주). 표식이 없는 시즌(프리시즌)이나 배포 전 결산이면 빈 배열 · 없음.
   * 같은 카드가 여러 표식을 받으면 표식마다 한 줄이다.
   */
  seasonBest: z
    .array(
      z.strictObject({ special: CardSpecialSchema, card: TeamPlayerSchema, mine: z.boolean() }),
    )
    .max(SEASON_BEST_MAX)
    .optional(),
  /** T-11-1005 이야기 결산. 시즌 2 전이거나 집계가 끝나기 전이면 없다. */
  story: SeasonStorySchema.optional(),
});
export type SeasonRecap = z.infer<typeof SeasonRecapSchema>;

export const SeasonRecapResponseSchema = z.strictObject({
  season: TeamSeasonSchema,
  /** pending: 아직 끝나지 않았거나 서버가 굳히는 중 · none: 그 시즌 기록이 없다 · ready: 결산이 있다. */
  status: z.enum(['pending', 'none', 'ready']),
  recap: SeasonRecapSchema.nullable(),
  honors: z.array(OwnerHonorSchema),
});
export type SeasonRecapResponse = z.infer<typeof SeasonRecapResponseSchema>;

/** 결산을 볼 수 있는 시즌 목록과 내 휘장 전부(시즌 기록 보관함 · 트로피장). */
export const OwnerHonorsResponseSchema = z.strictObject({
  /** 끝난 시즌(오래된 순). 결산을 굳히는 중인 시즌도 들어 있다. */
  seasons: z.array(TeamSeasonSchema),
  honors: z.array(OwnerHonorSchema),
});
export type OwnerHonorsResponse = z.infer<typeof OwnerHonorsResponseSchema>;

/** 프로필 · 댓글 · 채팅에 붙는 티어(그 시즌과 함께). 티어 규칙은 zod 없는 owner-tier.ts. */
export const OwnerTierSchema = z.enum(OWNER_TIERS);
export const OwnerTierTagSchema = z.strictObject({
  tier: OwnerTierSchema,
  season: TeamSeasonSchema,
});
export type OwnerTierTag = z.infer<typeof OwnerTierTagSchema>;
