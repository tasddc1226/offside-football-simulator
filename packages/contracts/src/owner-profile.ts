// T-11-150 구단주 프로필(누구나 보는 화면)과 명예관(대표 칭호 고르기). 시즌을 넘어 쌓이는 기록 — 컵 트로피, 시즌별 업적
// 점수, 영구결번 — 을 한곳에 모은다. 남의 프로필은 팀 id로 연다(프로필 id는 내보내지 않는다).
import { z } from 'zod';
import { IsoUtcSchema, supporterField } from './primitives.js';
import { TITLE_NONE, PERMANENT_TITLES } from './owner-title.js';
import { OwnerHonorSchema, OwnerTierSchema, OwnerTierTagSchema } from './season-recap.js';
import {
  CupHonorSchema,
  LeagueHonorSchema,
  OwnerTitleSchema,
  TeamIdSchema,
  TeamLogoSchema,
  TeamSeasonSchema,
} from './teams.js';

const count = z.number().int().min(0);

/** 시즌 한 줄 — 끝난 시즌은 마감 때 굳힌 값, 지금 시즌은 지금 값. */
export const OwnerSeasonLineSchema = z.strictObject({
  season: TeamSeasonSchema,
  name: z.string(),
  /** 업적 점수(등급은 owner-team achGradeOf). 기록이 없으면 null. */
  achScore: count.nullable(),
  teamName: z.string().nullable(),
  /** 팀 레이팅 순위. 끝난 시즌은 마감 순위, 지금 시즌은 지금 순위. */
  teamRank: z.number().int().min(1).nullable(),
  closed: z.boolean(),
  /**
   * T-11-489 그 시즌 티어. 끝난 시즌은 결산을 굳힌 뒤의 티어(시즌 2부터 상위 비율), 진행 중인 시즌은 점수 기준 시즌만.
   * 없으면 null, 옛 응답에는 없다(그때는 achScore로 정한다).
   */
  tier: OwnerTierSchema.nullable().optional(),
});
export type OwnerSeasonLine = z.infer<typeof OwnerSeasonLineSchema>;

export const OwnerProfileSchema = z.strictObject({
  nickname: z.string().nullable(),
  avatarId: z.uuid().nullable().optional(),
  title: OwnerTitleSchema.nullable(),
  tier: OwnerTierTagSchema.nullable(),
  /** T-11-818 서포터 뱃지 단계(구독 중일 때만). */
  supporter: supporterField,
  /** 가장 최근 시즌 팀(감독 이름과 함께). 팀을 만든 적이 없으면 null. */
  team: z
    .strictObject({
      id: TeamIdSchema,
      name: z.string(),
      manager: z.string(),
      logo: TeamLogoSchema.nullable().optional(),
      season: TeamSeasonSchema,
      seasonName: z.string(),
    })
    .nullable(),
  /** 컵 성적(최근 대회부터). 트로피 진열장. */
  cupHonors: z.array(CupHonorSchema),
  /** T-11-640 리그 우승(최근 시즌부터). 배포 전 응답엔 없다. */
  leagueHonors: z.array(LeagueHonorSchema).optional(),
  /** 시즌별 기록(오래된 시즌부터). */
  seasons: z.array(OwnerSeasonLineSchema),
  stats: z.strictObject({
    retiredNumbers: count,
    retired: count,
    /** 시즌 팀 순위 가운데 가장 높은 순위. */
    bestTeamRank: z.number().int().min(1).nullable(),
  }),
});
export type OwnerProfile = z.infer<typeof OwnerProfileSchema>;

/**
 * T-11-944 소속 길드(남의 프로필에서 길드 이름을 누르면 그 길드 공개 화면을 연다). 길드가 없거나 신고로 가려졌거나 길드가 꺼져
 * 있으면 싣지 않는다. 옛 응답에는 없다.
 */
export const OwnerGuildBriefSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  emblem: TeamLogoSchema.omit({ img: true }),
});
export type OwnerGuildBrief = z.infer<typeof OwnerGuildBriefSchema>;

export const OwnerProfileResponseSchema = z.strictObject({
  owner: OwnerProfileSchema,
  mine: z.boolean(),
  guild: OwnerGuildBriefSchema.optional(),
});
export type OwnerProfileResponse = z.infer<typeof OwnerProfileResponseSchema>;

/** 명예관 — 지금 대표 칭호와 고를 수 있는 칭호(좋은 순). pinned: 내가 직접 고른 칭호(아니면 자동으로 가장 좋은 칭호).
 * teamId: 가장 최근 팀 — '내 구단주 프로필 보기'가 이 팀 id로 연다. */
export const OwnerTitlesResponseSchema = z.strictObject({
  title: OwnerTitleSchema.nullable(),
  titles: z.array(OwnerTitleSchema),
  pinned: z.boolean(),
  permanent: z.array(
    z.strictObject({
      id: z.enum(PERMANENT_TITLES.map((t) => t.id)),
      value: count,
      target: count,
      earnedAt: IsoUtcSchema.nullable(),
      isNew: z.boolean(),
    }),
  ),
  teamId: TeamIdSchema.nullable(),
});
export type OwnerTitlesResponse = z.infer<typeof OwnerTitlesResponseSchema>;

/** 대표 칭호 고르기. 'none'이면 달지 않는다, null이면 다시 자동(가장 좋은 칭호). */
export const PutOwnerTitleBodySchema = z.strictObject({
  title: z.union([OwnerTitleSchema, z.literal(TITLE_NONE)]).nullable(),
});
export type PutOwnerTitleBody = z.infer<typeof PutOwnerTitleBodySchema>;

export const PutOwnerTitleResponseSchema = z.strictObject({
  title: OwnerTitleSchema.nullable(),
  pinned: z.boolean(),
});
export type PutOwnerTitleResponse = z.infer<typeof PutOwnerTitleResponseSchema>;

/** Operator-only bounded backfill. Preview is the default. */
export const OwnerTitleBackfillBodySchema = z.strictObject({
  after: z.string().max(100).default(''),
  limit: z.number().int().min(1).max(50).default(25),
  dryRun: z.boolean().default(true),
});

export const OwnerTitleBackfillResponseSchema = z.strictObject({
  processed: count,
  next: z.string().nullable(),
  counts: z.record(z.string(), count),
  dryRun: z.boolean(),
});

/** Private archive: one summary read, season details remain on-demand. */
/** T-11-618 남의 명예관(읽기 전용). 프로필 응답에 없는 기록 배지와 받은 칭호만 싣는다 — 사람마다 같아 엣지에 담는다. */
export const OwnerHallVisitResponseSchema = z.strictObject({
  honors: z.array(OwnerHonorSchema),
  titles: z.array(OwnerTitleSchema),
});
export type OwnerHallVisitResponse = z.infer<typeof OwnerHallVisitResponseSchema>;

export const OwnerArchiveResponseSchema = z.strictObject({
  owner: OwnerProfileSchema,
  honors: z.array(OwnerHonorSchema),
  /** Seasons whose close job has not finished; their scores must not be presented as final. */
  pendingSeasons: z.array(TeamSeasonSchema),
});
export type OwnerArchiveResponse = z.infer<typeof OwnerArchiveResponseSchema>;
