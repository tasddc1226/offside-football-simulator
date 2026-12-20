import { z } from 'zod';
import { hasLink, hasProfanity, PUBLIC_NAME_CHARS } from './content-filter.js';
import {
  GUILD_INTRO_MAX,
  GUILD_JOIN_MODES,
  GUILD_LANGS,
  GUILD_MISSIONS,
  GUILD_NAME_MAX,
  GUILD_NAME_MIN,
  GUILD_QUERY_MAX,
  GUILD_ROLES,
  GUILD_TIDY_MAX,
} from './guild.js';
import { IsoUtcSchema } from './primitives.js';
import { OwnerTierSchema } from './season-recap.js';
import { TeamLogoSchema } from './teams.js';

// T-11-860 길드 API 요청 · 응답. 길드원은 프로필 id 대신 채팅과 같은 작성자 키(key)로 가리킨다 — 공개 길드 페이지에
// 프로필 id를 내보내지 않고, 채팅 차단 · 멘션과 같은 키로 사람을 알아본다.

const clean = (v: string) => !hasLink(v) && !hasProfanity(v);

export const GuildNameSchema = z
  .string()
  .trim()
  .min(GUILD_NAME_MIN)
  .max(GUILD_NAME_MAX)
  .refine((v) => PUBLIC_NAME_CHARS.test(v))
  .refine(clean);
export const GuildIntroSchema = z
  .string()
  .trim()
  .max(GUILD_INTRO_MAX)
  .refine((v) => !v || PUBLIC_NAME_CHARS.test(v))
  .refine(clean);
/** 엠블럼 — 구단 로고와 같은 모양이지만 그림 올리기는 받지 않는다. */
export const GuildEmblemSchema = TeamLogoSchema.omit({ img: true }).refine(
  (e) => !e.text || clean(e.text),
);
export const GuildLangSchema = z.enum(GUILD_LANGS);
export const GuildJoinModeSchema = z.enum(GUILD_JOIN_MODES);
export const GuildRoleSchema = z.enum(GUILD_ROLES);
/** 길드 id(gld_<uuid>). */
export const GuildIdSchema = z.string().regex(/^gld_[0-9a-f-]{36}$/);
/** 길드원 키(채팅 작성자 키와 같다). */
export const GuildMemberKeySchema = z.string().regex(/^[0-9a-f]{16}$/);

/** 목록 · 검색 한 줄. name이 null이면 신고로 가려진 길드다(화면은 '검토 중인 길드'로 그린다). */
export const GuildCardSchema = z.strictObject({
  id: z.string(),
  name: z.string().nullable(),
  emblem: GuildEmblemSchema,
  intro: z.string(),
  lang: GuildLangSchema,
  joinMode: GuildJoinModeSchema,
  welcomeNew: z.boolean(),
  members: z.number().int().min(0),
  max: z.number().int().min(1),
  /** 최근 7일 안에 길드 화면을 연 길드원 수. */
  active: z.number().int().min(0),
  /** T-11-928 길드 레벨(1~10). 밸런스 guildLevel이 1일 때만 싣는다(없으면 화면이 그리지 않는다). */
  level: z.number().int().min(1).optional(),
});
export type GuildCard = z.infer<typeof GuildCardSchema>;

/** `GET /v1/guilds?lang=&q=&welcome=1&page=`. open이 거짓이면(밸런스 guildOpen 0) 빈 목록이다. */
export const GuildListQuerySchema = z.strictObject({
  lang: GuildLangSchema.optional(),
  q: z.string().trim().max(GUILD_QUERY_MAX).optional(),
  welcome: z.enum(['1']).optional(),
  page: z.coerce.number().int().min(0).max(50).optional(),
});
export const GuildListResponseSchema = z.strictObject({
  open: z.boolean(),
  items: z.array(GuildCardSchema),
  more: z.boolean(),
});
export type GuildListResponse = z.infer<typeof GuildListResponseSchema>;

/** 길드원 카드(길드 안 순위의 재료). team은 이번 시즌 팀(없으면 null), profileTeamId는 구단주 프로필을 여는 가장 최근 팀. */
export const GuildMemberSchema = z.strictObject({
  key: GuildMemberKeySchema,
  /** 닉네임 → 최근 감독 이름. 둘 다 없으면 null(화면이 '구단주'로 그린다). */
  name: z.string().nullable(),
  role: GuildRoleSchema,
  joinedAt: IsoUtcSchema,
  active: z.boolean(),
  /**
   * T-11-926 마지막 접속(앱 · 웹을 연 시각과 길드 화면을 연 시각 중 늦은 쪽, 시 단위로 내림). 공개 페이지라 분까지 내지 않는다.
   * 배포 직후 옛 캐시 응답에는 없다.
   */
  seenAt: IsoUtcSchema.optional(),
  /**
   * T-11-927 오래(14일 넘게) 접속하지 않았는가. 밸런스 guildTidyOpen이 1일 때만 싣는다(없으면 자리 정리 띠를 띄우지 않는다).
   * 판정은 정리 요청 때 서버가 다시 한다.
   */
  idle: z.boolean().optional(),
  tier: OwnerTierSchema.nullable(),
  team: z
    .strictObject({
      id: z.string(),
      name: z.string(),
      logo: TeamLogoSchema.nullable(),
      ovr: z.number().int(),
      rating: z.number().int(),
    })
    .nullable(),
  profileTeamId: z.string().nullable(),
});
export type GuildMember = z.infer<typeof GuildMemberSchema>;

/** T-11-928 지난주 길드 순위(순위가 없었으면 응답에서 null). */
export const GuildLastRankSchema = z.strictObject({
  week: z.string(),
  rank: z.number().int().min(1),
  score: z.number().int().min(0).max(1000),
});
export type GuildLastRank = z.infer<typeof GuildLastRankSchema>;
/** T-11-928 길드 레벨 · 경험치 · 지난주 순위. 밸런스 guildLevel이 1일 때만 싣는다(옛 앱은 모른 채 넘어간다). */
const GuildLevelFields = {
  /** 누적 경험치. */
  xp: z.number().int().nonnegative().optional(),
  /** 다음 레벨에 필요한 누적 경험치(최고 레벨이면 null). */
  xpNext: z.number().int().positive().nullable().optional(),
  lastRank: GuildLastRankSchema.nullable().optional(),
};

/** `GET /v1/guilds/:id` 공개 길드 페이지(엣지 캐시 60초, 세션 없음). */
export const GuildPageResponseSchema = z.strictObject({
  guild: GuildCardSchema.extend({ createdAt: IsoUtcSchema, ...GuildLevelFields }),
  members: z.array(GuildMemberSchema),
});
export type GuildPageResponse = z.infer<typeof GuildPageResponseSchema>;

/** 길드를 만들 수 없는 이유 — login: 로그인 전, team: 구단주 팀 없음, careers: 끝낸 커리어 부족, joined: 이미 길드원, cooldown: 탈퇴 직후. */
export const GUILD_CREATE_BLOCKS = ['login', 'team', 'careers', 'joined', 'cooldown'] as const;

/** T-11-860e 이번 주 미션 진행. */
export const GuildMissionViewSchema = z.strictObject({
  week: z.string(),
  mission: z.enum(GUILD_MISSIONS),
  progress: z.number().int().nonnegative(),
  targets: z.tuple([z.number().int(), z.number().int(), z.number().int()]),
  stage: z.number().int().min(0).max(3),
  /** 내 이번 주 기여 · 상한. */
  mine: z.number().int().nonnegative(),
  cap: z.number().int().positive(),
  /** 내 기여가 인정되는가(그 주 시작 전부터 · 가입 3일 이상). */
  counts: z.boolean(),
  endsAt: IsoUtcSchema,
});
export type GuildMissionView = z.infer<typeof GuildMissionViewSchema>;
/** T-11-860e 받을 수 있는 지난주 보상. */
export const GuildRewardViewSchema = z.strictObject({
  week: z.string(),
  mission: z.enum(GUILD_MISSIONS),
  stage: z.number().int().min(1).max(3),
  contribution: z.number().int().positive(),
  scout: z.number().int().nonnegative(),
  reroll: z.number().int().nonnegative(),
  until: IsoUtcSchema,
});
export type GuildRewardView = z.infer<typeof GuildRewardViewSchema>;
/** `POST /v1/guilds/missions/:week/claim` 응답. */
export const GuildClaimResponseSchema = z.strictObject({
  scout: z.number().int().nonnegative(),
  reroll: z.number().int().nonnegative(),
});
export type GuildClaimResponse = z.infer<typeof GuildClaimResponseSchema>;

/** `GET /v1/guilds/me` 내 길드 상태(사람마다 달라 엣지 캐시 안 함, 웹 · 앱은 메모 1분). */
export const GuildMeResponseSchema = z.strictObject({
  open: z.boolean(),
  /** 로그인 구단주인가. 아니면 보기만 한다. */
  owner: z.boolean(),
  guild: GuildCardSchema.extend({
    role: GuildRoleSchema,
    /** 내 길드원 키(길드원 목록에서 나를 찾는다). */
    key: GuildMemberKeySchema,
    /** 초대 코드(길드원에게만). */
    code: z.string(),
    /** 이름 · 엠블럼을 다시 바꿀 수 있는 시각(지금 바꿀 수 있으면 null). */
    renameAt: IsoUtcSchema.nullable(),
    ...GuildLevelFields,
  }).nullable(),
  /** 내가 넣어 둔 가입 신청. */
  applications: z.array(
    z.strictObject({
      guildId: z.string(),
      name: z.string().nullable(),
      emblem: GuildEmblemSchema,
      at: IsoUtcSchema,
    }),
  ),
  /** 길드장 · 부길드장에게만: 우리 길드에 온 신청. */
  pending: z.array(
    z.strictObject({
      key: GuildMemberKeySchema,
      name: z.string().nullable(),
      at: IsoUtcSchema,
      // 배포 전 캐시에는 없는 심사용 정보. 이번 시즌 팀과 프로필을 열 최근 팀은 다를 수 있다.
      seenAt: IsoUtcSchema.optional(),
      team: z
        .strictObject({ name: z.string(), logo: TeamLogoSchema.nullable(), ovr: z.number().int() })
        .nullable()
        .optional(),
      profileTeamId: z.string().nullable().optional(),
    }),
  ),
  /** 탈퇴 직후 다른 길드에 못 들어가는 끝 시각. */
  cooldownUntil: IsoUtcSchema.nullable(),
  /** 길드를 만들 수 없는 이유(만들 수 있으면 null). */
  createBlock: z.enum(GUILD_CREATE_BLOCKS).nullable(),
  /** T-11-860e 이번 주 공동 미션(길드원에게만). */
  mission: GuildMissionViewSchema.nullable().optional(),
  /** T-11-860e 받을 수 있는 지난주 보상(받을 게 없으면 null). */
  reward: GuildRewardViewSchema.nullable().optional(),
  /** T-11-928 주간 길드 순위 탭을 열지(밸런스 guildLevel · guildRank가 모두 1일 때만 true로 싣는다). */
  rankOpen: z.boolean().optional(),
});
export type GuildMeResponse = z.infer<typeof GuildMeResponseSchema>;

/** T-11-928 `GET /v1/guilds/ranking` 지난주 길드 순위 한 줄(stage · active는 그 주 미션 단계 · 기록을 올린 길드원 수). */
export const GuildRankingItemSchema = z.strictObject({
  rank: z.number().int().min(1),
  score: z.number().int().min(0).max(1000),
  stage: z.number().int().min(0).max(3),
  active: z.number().int().min(0),
  guild: GuildCardSchema,
});
export type GuildRankingItem = z.infer<typeof GuildRankingItemSchema>;
/**
 * T-11-928 `GET /v1/guilds/ranking` 가장 최근에 정산한 주의 길드 순위(공개, 세션 없음, 엣지 캐시 5분). open이 거짓이면
 * (밸런스 guildOpen · guildLevel · guildRank 중 하나가 0) 빈 값이고, 아직 정산한 주가 없으면 week가 null이다.
 */
export const GuildRankingResponseSchema = z.strictObject({
  open: z.boolean(),
  week: z.string().nullable(),
  mission: z.enum(GUILD_MISSIONS).nullable(),
  items: z.array(GuildRankingItemSchema),
});
export type GuildRankingResponse = z.infer<typeof GuildRankingResponseSchema>;

/** `POST /v1/guilds` 만들기. */
export const GuildCreateBodySchema = z.strictObject({
  name: GuildNameSchema,
  emblem: GuildEmblemSchema,
  intro: GuildIntroSchema.default(''),
  lang: GuildLangSchema,
  joinMode: GuildJoinModeSchema.default('open'),
  welcomeNew: z.boolean().default(false),
});
export type GuildCreateBody = z.input<typeof GuildCreateBodySchema>;
/** `PATCH /v1/guilds/:id` 길드장만. 이름 · 엠블럼은 30일에 한 번(가려진 이름은 바로), 소개 · 언어 · 가입 방식은 언제든. */
export const GuildPatchBodySchema = z
  .strictObject({
    name: GuildNameSchema.optional(),
    emblem: GuildEmblemSchema.optional(),
    intro: GuildIntroSchema.optional(),
    lang: GuildLangSchema.optional(),
    joinMode: GuildJoinModeSchema.optional(),
    welcomeNew: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0);
export type GuildPatchBody = z.input<typeof GuildPatchBodySchema>;
export const GuildIdResponseSchema = z.strictObject({ id: z.string() });
export type GuildIdResponse = z.infer<typeof GuildIdResponseSchema>;

/** `POST /v1/guilds/:id/join` — open이면 바로 가입(joined), apply면 신청(applied). */
export const GuildJoinResponseSchema = z.strictObject({
  state: z.enum(['joined', 'applied']),
  id: z.string(),
});
export type GuildJoinResponse = z.infer<typeof GuildJoinResponseSchema>;
/** `POST /v1/guilds/join-by-code` 초대 코드(가입 방식과 상관없이 바로 가입). */
export const GuildCodeBodySchema = z.strictObject({ code: z.string().trim().min(4).max(12) });
/** T-11-927 `POST /v1/guilds/:id/members/tidy` 오래 접속하지 않은 길드원 내보내기(길드장 · 부길드장, 재가입 제한 없음). */
export const GuildTidyBodySchema = z.strictObject({
  keys: z
    .array(GuildMemberKeySchema)
    .min(1)
    .max(GUILD_TIDY_MAX)
    .transform((keys) => [...new Set(keys)]),
});
export type GuildTidyBody = z.input<typeof GuildTidyBodySchema>;
/** 실제로 내보낸 수(그사이 접속 · 기여한 사람은 빠져 요청보다 작을 수 있다). */
export const GuildTidyResponseSchema = z.strictObject({ removed: z.number().int().nonnegative() });
export type GuildTidyResponse = z.infer<typeof GuildTidyResponseSchema>;
/** `POST /v1/guilds/:id/members/:key/role` — leader는 길드장 넘기기(나는 부길드장이 된다). */
export const GuildRoleBodySchema = z.strictObject({ role: GuildRoleSchema });

// ───────── T-11-860f 운영 도구(한국어만) ─────────

/** `GET /v1/admin/guilds` 한 줄. 신고 수는 열린 것만(채팅 줄 · 이름). */
export const AdminGuildRowSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  lang: z.enum(GUILD_LANGS),
  members: z.number().int().nonnegative(),
  hidden: z.boolean(),
  disbandedAt: IsoUtcSchema.nullable(),
  createdAt: IsoUtcSchema,
  lastActiveAt: IsoUtcSchema,
  chatReports: z.number().int().nonnegative(),
  nameReports: z.number().int().nonnegative(),
});
export type AdminGuildRow = z.infer<typeof AdminGuildRowSchema>;
export const AdminGuildListSchema = z.strictObject({
  items: z.array(AdminGuildRowSchema),
  more: z.boolean(),
});
export type AdminGuildList = z.infer<typeof AdminGuildListSchema>;
/** `GET /v1/admin/guilds/:id` 길드원(운영자만 프로필 id를 본다). */
export const AdminGuildDetailSchema = z.strictObject({
  guild: AdminGuildRowSchema.extend({ intro: z.string(), code: z.string() }),
  members: z.array(
    z.strictObject({
      profileId: z.string(),
      nickname: z.string().nullable(),
      role: GuildRoleSchema,
      joinedAt: IsoUtcSchema,
      seenAt: IsoUtcSchema,
    }),
  ),
});
export type AdminGuildDetail = z.infer<typeof AdminGuildDetailSchema>;
/** `POST /v1/admin/guilds/:id/leader` 길드장 교체(지금 길드장은 길드원이 된다). */
export const AdminGuildLeaderBodySchema = z.strictObject({ profileId: z.string().min(1).max(64) });

export const PracticeAction = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('play'), key: GuildMemberKeySchema }),
  z.strictObject({ action: z.literal('share'), id: z.string().regex(/^[a-f0-9]{64}$/) }),
  z.strictObject({ action: z.literal('allow'), value: z.boolean() }),
]);
export type PracticeInput = z.infer<typeof PracticeAction>;
export type PracticeInfo = {
  left: number;
  allow: boolean;
  ready: number;
  active: number;
  age: boolean;
  mine: boolean;
  eligible: boolean;
  players: string[];
};
export type PracticeResult = { id: string; score: string; left: number };
