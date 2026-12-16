import { z } from 'zod';
import { CareerIdParamSchema, CareerPosSchema, DetailPosSchema } from './careers.js';
import {
  MANAGER3_ATTRS,
  MANAGER3_LICENSES,
  MANAGER3_SEASONS_MAX,
  MANAGER_ENDINGS,
  MANAGER_ENGINES,
  MANAGER_GRADES,
  MANAGER_SPECIALS,
  MANAGER_SPECIALS_MAX,
  MANAGER_STYLES,
  MASTERY_GRADES,
} from './manager-rules.js';
import { IsoUtcSchema } from './primitives.js';

// T-11-310 감독 커리어 API. 규칙 값은 zod 없는 `./manager-rules.ts`에 있다.

export const ManagerCareerIdSchema = z.string().regex(/^mgr_[0-9a-f-]{36}$/);

const grade = z.enum(MASTERY_GRADES);
export const ManagerMasterySchema = z.strictObject({
  '4-3-3': grade,
  '4-4-2': grade,
  '3-5-2': grade,
});

/** 감독 커리어 시작값의 재료(서버가 은퇴 기록으로 채운다, manager-rules ManagerOrigin). */
export const ManagerOriginSchema = z.strictObject({
  pos: CareerPosSchema,
  dpos: DetailPosSchema.nullable(),
  seasons: z.number().int().min(0),
  apps: z.number().int().min(0),
  clubs: z.number().int().min(0),
  trophies: z.number().int().min(0),
  caps: z.number().int().min(0),
  peak: z.number().int().min(0),
  legendScore: z.number().int().min(0),
  retireAge: z.number().int().nullable(),
  nation: z.string().nullable(),
});

const small = z.number().int().min(0).max(200);
const attr = z.number().int().min(0).max(100);

/** T-11-648 감독 커리어 3 결과에만 있는 값(감독 카드 화면). */
export const Manager3ResultExtraSchema = z.strictObject({
  attrs: z.strictObject(
    Object.fromEntries(MANAGER3_ATTRS.map((k) => [k, attr])) as Record<
      (typeof MANAGER3_ATTRS)[number],
      typeof attr
    >,
  ),
  license: z.enum(MANAGER3_LICENSES),
  rep: attr,
  awards: small,
  youthStars: small,
});
export type Manager3ResultExtra = z.infer<typeof Manager3ResultExtraSchema>;

/**
 * T-11-961 감독 커리어 한 시즌 기록(감독 카드의 시즌 기록). club이 null이면 쉰 시즌이다. club은 저장용 한국어 이름이라 그릴 때 tn()을
 * 거친다. league는 contracts club-names LEAGUE_BASE id.
 */
export const ManagerSeasonLogSchema = z.strictObject({
  n: z.number().int().min(1).max(MANAGER3_SEASONS_MAX),
  club: z.string().max(40).nullable(),
  league: z.string().max(8).nullable(),
  rank: z.number().int().min(0).max(40),
  teams: z.number().int().min(0).max(40),
  w: z.number().int().min(0).max(100),
  d: z.number().int().min(0).max(100),
  l: z.number().int().min(0).max(100),
  title: z.boolean(),
  cup: z.boolean(),
  promoted: z.boolean(),
  relegated: z.boolean(),
  sacked: z.boolean(),
});
export type ManagerSeasonLog = z.infer<typeof ManagerSeasonLogSchema>;

/** 끝낸 감독 커리어의 결과(기기가 보낸다). 감독 칸 효과는 숙련 · 성향 · 특기만 쓴다. */
export const ManagerResultSchema = z.strictObject({
  mastery: ManagerMasterySchema,
  style: z.enum(MANAGER_STYLES),
  specials: z
    .array(z.enum(MANAGER_SPECIALS))
    .max(MANAGER_SPECIALS_MAX)
    .refine((a) => new Set(a).size === a.length, 'duplicate special'),
  grade: z.enum(MANAGER_GRADES),
  ending: z.enum(MANAGER_ENDINGS),
  /** 감독 커리어 2는 MANAGER_SEASONS_MAX까지(서버가 엔진별로 다시 본다), 3은 MANAGER3_SEASONS_MAX까지. */
  seasons: z.number().int().min(1).max(MANAGER3_SEASONS_MAX),
  /** 리그 우승 · 컵 우승 · 승격 · 경질 횟수, 거친 구단 수. */
  titles: small,
  cups: small,
  promotions: small,
  sacked: small,
  clubs: z
    .number()
    .int()
    .min(1)
    .max(MANAGER3_SEASONS_MAX + 2),
  /** 이끈 가장 높은 리그 id(contracts club-names LEAGUE_BASE). */
  topLeague: z.string().max(8),
  wins: z.number().int().min(0).max(1000),
  draws: z.number().int().min(0).max(1000),
  losses: z.number().int().min(0).max(1000),
  v3: Manager3ResultExtraSchema.optional(),
  /** T-11-961 시즌 기록. 이 필드가 생기기 전에 끝낸 카드 · 옛 앱이 보낸 결과에는 없다. */
  history: z.array(ManagerSeasonLogSchema).max(MANAGER3_SEASONS_MAX).optional(),
});
export type ManagerResult = z.infer<typeof ManagerResultSchema>;

/** 감독 커리어 한 건. active는 진행 중, done은 감독 카드. 포기한 커리어는 목록에 오지 않는다. */
export const ManagerCareerSchema = z.strictObject({
  id: ManagerCareerIdSchema,
  careerId: CareerIdParamSchema,
  status: z.enum(['active', 'done']),
  /** 감독 커리어 엔진(2 옛 방식 · 3 감독 키우기). 옛 행은 2. */
  engine: z.union([z.literal(MANAGER_ENGINES[0]), z.literal(MANAGER_ENGINES[1])]),
  /** 기기가 감독 커리어를 처음 만들 때 쓰는 시드. */
  seed: z.number().int().min(0),
  origin: ManagerOriginSchema,
  result: ManagerResultSchema.nullable(),
  /** 선수 카드 표시(공개 이름 · 등번호 · 꾸미기). 이름을 공개하지 않았으면 null. */
  publicName: z.string().nullable(),
  number: z.number().int().nullable(),
  look: z.string().nullable().optional(),
  startedAt: IsoUtcSchema,
  finishedAt: IsoUtcSchema.nullable(),
  /** T-11-345 끝낸 감독을 경질하면 받을 구단 자금(만 원). 직접 키운 선수만 방출처럼 받고, 영입한 카드는 0. 목록에만 온다. */
  releaseValue: z.number().int().min(0).optional(),
});
export type ManagerCareer = z.infer<typeof ManagerCareerSchema>;

/** 감독 커리어를 시작할 수 있는 내 카드(감독이 아닌 지금 가진 카드). 확인 창이 잃는 것을 미리 보여 준다. */
export const ManagerCandidateSchema = z.strictObject({
  careerId: CareerIdParamSchema,
  publicName: z.string().nullable(),
  number: z.number().int().nullable(),
  pos: CareerPosSchema,
  dpos: DetailPosSchema.nullable(),
  peak: z.number().int(),
  look: z.string().nullable().optional(),
  season: z.number().int().min(0),
  /** 기준가(만 원). 지금 시즌 선발에 들어 있으면 구단 가치에서 이만큼 빠진다. 옛 기록은 null. */
  cardValue: z.number().int().nullable(),
  inLineup: z.boolean(),
  listed: z.boolean(),
});
export type ManagerCandidate = z.infer<typeof ManagerCandidateSchema>;

export const ManagersResponseSchema = z.strictObject({
  active: ManagerCareerSchema.nullable(),
  managers: z.array(ManagerCareerSchema),
  candidates: z.array(ManagerCandidateSchema),
  /** 지금 시즌 팀 감독 칸에 앉은 감독(팀이 없거나 비었으면 null). */
  coachId: CareerIdParamSchema.nullable(),
  /** 지금 시즌 팀이 있는지(감독 칸은 팀이 있어야 쓴다). */
  hasTeam: z.boolean(),
  /**
   * T-11-886 감독 성향 바꾸기(구단 자금). `?style=1`을 붙인 클라이언트에게, 운영에서 열었을 때만 온다(옛 클라이언트의 엄격한
   * 스키마를 깨지 않게). price · balance는 만 원.
   */
  styleShop: z
    .strictObject({ price: z.number().int().min(0), balance: z.number().int() })
    .optional(),
});
export type ManagersResponse = z.infer<typeof ManagersResponseSchema>;

export const StartManagerBodySchema = z.strictObject({
  careerId: CareerIdParamSchema,
  /** T-11-648 3이면 감독 커리어 3. 옛 클라이언트는 보내지 않는다(2). */
  engine: z.literal(3).optional(),
});
export type StartManagerBody = z.infer<typeof StartManagerBodySchema>;

export const ManagerCareerResponseSchema = z.strictObject({ career: ManagerCareerSchema });
export type ManagerCareerResponse = z.infer<typeof ManagerCareerResponseSchema>;

/** T-11-345 끝낸 감독 경질 결과: 받은 자금 · 남은 잔액(만 원). */
export const ReleaseManagerResponseSchema = z.strictObject({
  amount: z.number().int().min(0),
  balance: z.number().int(),
});
export type ReleaseManagerResponse = z.infer<typeof ReleaseManagerResponseSchema>;

/**
 * T-11-886 끝낸 감독 카드의 성향 바꾸기. from은 화면에서 본 지금 성향(그 사이 바뀌었으면 409), price는 화면에서 본 가격(그 사이
 * 바뀌었으면 409 PRICE_CHANGED).
 */
export const ChangeManagerStyleBodySchema = z.strictObject({
  from: z.enum(MANAGER_STYLES),
  to: z.enum(MANAGER_STYLES),
  price: z.number().int().min(0),
});
export type ChangeManagerStyleBody = z.infer<typeof ChangeManagerStyleBodySchema>;
export const ChangeManagerStyleResponseSchema = z.strictObject({
  career: ManagerCareerSchema,
  /** 낸 뒤 구단 자금(만 원). */
  balance: z.number().int(),
});
export type ChangeManagerStyleResponse = z.infer<typeof ChangeManagerStyleResponseSchema>;

export const FinishManagerBodySchema = z.strictObject({ result: ManagerResultSchema });
export type FinishManagerBody = z.infer<typeof FinishManagerBodySchema>;

/** 팀 감독 칸에 든 감독(팀 화면 · 경기 상세). */
export const TeamCoachSchema = z.strictObject({
  careerId: CareerIdParamSchema,
  publicName: z.string().nullable(),
  number: z.number().int().nullable(),
  pos: CareerPosSchema,
  look: z.string().nullable().optional(),
  mastery: ManagerMasterySchema,
  style: z.enum(MANAGER_STYLES),
  specials: z.array(z.enum(MANAGER_SPECIALS)).max(MANAGER_SPECIALS_MAX),
  grade: z.enum(MANAGER_GRADES),
  ending: z.enum(MANAGER_ENDINGS),
});
export type TeamCoach = z.infer<typeof TeamCoachSchema>;

/** T-11-648 후보 이력서: 그 카드로 감독을 시작하면 쓰일 시작값의 재료(열 때만 부른다). */
export const ManagerPreviewResponseSchema = z.strictObject({ origin: ManagerOriginSchema });
export type ManagerPreviewResponse = z.infer<typeof ManagerPreviewResponseSchema>;
