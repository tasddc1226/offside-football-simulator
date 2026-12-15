import { z } from 'zod';
import { FRIEND_CODE_RE } from './owner-team.js';
import { IsoUtcSchema, supporterField } from './primitives.js';
import { TeamIdSchema, TeamLogoSchema, TeamMatchSchema, TeamRecordSchema } from './teams.js';

// T-11-098 친구 · 친선전. 친구는 로그인한 구단주끼리 신청 → 수락으로 맺는다. 사람은 친구 코드로만 가리킨다(프로필 id를
// 밖에 내지 않는다). 친선전은 레이팅·전적·업적에 들어가지 않고 두 사람의 상대 전적만 남는다. 값은 `./owner-team.ts`.

export const FriendCodeSchema = z.string().regex(FRIEND_CODE_RE, '친구 코드 형식이 아니에요.');

/** 친구의 지금 시즌 팀(없으면 null). */
export const FriendTeamSchema = z.strictObject({
  id: TeamIdSchema,
  name: z.string(),
  logo: TeamLogoSchema.nullable().optional(),
  ovr: z.number().int(),
  /** 선발에 든 은퇴 선수 수(0이면 친선전을 걸 수 없다). */
  filled: z.number().int().min(0),
});
export type FriendTeam = z.infer<typeof FriendTeamSchema>;

/**
 * T-11-171 친구 초대 이벤트 현황. pending: 초대했고 아직 커리어를 마치지 않은 친구 수, done: 마친 친구 수, rewarded: 그중
 * 내가 리롤권을 받은 수(최대 INVITE_REWARD_MAX). invitedBy: 나를 초대한 사람(없으면 null) · done: 내가 커리어를 마쳐 보상을 받았는가.
 */
export const InviteStatusSchema = z.strictObject({
  pending: z.number().int().min(0),
  done: z.number().int().min(0),
  rewarded: z.number().int().min(0),
  invitedBy: z.strictObject({ name: z.string(), done: z.boolean() }).nullable(),
});
export type InviteStatus = z.infer<typeof InviteStatusSchema>;

/** 친구·신청 한 사람. name은 닉네임, 없으면 최근 팀 감독 이름, 그것도 없으면 '구단주'. */
export const FriendPersonSchema = z.strictObject({
  code: FriendCodeSchema,
  name: z.string(),
  team: FriendTeamSchema.nullable(),
  /** 친선전 상대 전적(내 쪽 기준). 신청 중이면 모두 0. */
  h2h: TeamRecordSchema,
  /** T-11-113 프리시즌 팀(개막 뒤 친선전 전용, 없으면 null). 개막 전이거나 배포 전 응답엔 없다. */
  preseasonTeam: FriendTeamSchema.nullable().optional(),
  /** T-11-113 창단 멤버(프리시즌에 은퇴 선수를 남긴 구단주). 배포 전 응답엔 없다. */
  founder: z.boolean().optional(),
  /** T-11-512 클럽 멤버십 서포터(구독 중). 배포 전 응답엔 없다. */
  member: z.boolean().optional(),
  /** T-11-818 서포터 뱃지 단계(구독 중일 때만). */
  supporter: supporterField,
  /** T-11-601 구단주 프로필을 여는 팀 id(가장 최근 시즌 팀, 팀을 만든 적 없으면 null). 배포 전 응답엔 없다. */
  profileTeamId: TeamIdSchema.nullable().optional(),
});
export type FriendPerson = z.infer<typeof FriendPersonSchema>;

export const FriendsResponseSchema = z.strictObject({
  /** 내 친구 코드(초대 링크에 쓴다). */
  code: FriendCodeSchema,
  friends: z.array(FriendPersonSchema),
  received: z.array(FriendPersonSchema),
  sent: z.array(FriendPersonSchema),
  /** 내가 치른 최근 친선전(건 경기 + 받은 경기). */
  recent: z.array(TeamMatchSchema),
  /** 오늘(한국 시각) 남은 친선전 수 · 하루 친선전 수 · 친구 상한. */
  matchesLeft: z.number().int().min(0),
  matchesPerDay: z.number().int().min(1),
  max: z.number().int().min(1),
  /** 지금 시즌 내 팀이 경기할 수 있는가(팀이 있고 선수가 한 명 이상). 시즌 사이 휴식기면 false. */
  canPlay: z.boolean(),
  /** T-11-113 개막 뒤 내 프리시즌 팀으로 친선전을 할 수 있는가. 개막 전이거나 배포 전 응답엔 없다. */
  canPlayPreseason: z.boolean().optional(),
  /** T-11-171 친구 초대 이벤트 현황. 배포 전 응답엔 없다. */
  invite: InviteStatusSchema.optional(),
});
export type FriendsResponse = z.infer<typeof FriendsResponseSchema>;

/** T-11-142 받은 친구 신청 수(하단 메뉴 점). */
export const FriendPendingResponseSchema = z.strictObject({
  received: z.number().int().min(0),
  /**
   * T-11-944 길드 채팅에서 내가 마지막으로 본 뒤 온 남의 메시지 수(GUILD_CHAT_UNREAD_MAX에서 멈춘다). 길드원이 아니면 싣지
   * 않는다. 같은 조회(앱을 열 때 · 돌아올 때, 메모 5분)에 얹어 요청을 늘리지 않는다.
   */
  guildChat: z.number().int().min(0).optional(),
  /**
   * T-11-950 첫 구단주 팀을 만든 시각(팀이 없으면 null). `?welcome=1`로 물었고 길드원이 아닐 때만 싣는다(신규 환영 길드 추천 카드,
   * 밸런스 guildWelcome). 같은 조회에 얹어 요청을 늘리지 않는다.
   */
  firstTeamAt: IsoUtcSchema.nullable().optional(),
});
export type FriendPendingResponse = z.infer<typeof FriendPendingResponseSchema>;

/** 친구 신청: 친구 코드 또는 팀 프로필의 팀 id 중 하나. */
export const FriendRequestBodySchema = z.union([
  z.strictObject({ code: z.string().trim().min(1).max(20) }),
  z.strictObject({ teamId: TeamIdSchema }),
]);
export type FriendRequestBody = z.infer<typeof FriendRequestBodySchema>;

/** 신청·수락 결과. 상대가 이미 나에게 신청했으면 신청이 곧 수락이라 accepted다. */
export const FriendRequestResponseSchema = z.strictObject({
  state: z.enum(['sent', 'accepted']),
  friend: FriendPersonSchema,
  /** T-11-171 이 신청으로 친구 초대 이벤트에 참여했다(초대가 새로 기록됨). 배포 전 응답엔 없다. */
  invited: z.boolean().optional(),
});
export type FriendRequestResponse = z.infer<typeof FriendRequestResponseSchema>;

export const PlayFriendlyResponseSchema = z.strictObject({
  match: TeamMatchSchema,
  h2h: TeamRecordSchema,
  matchesLeft: z.number().int().min(0),
});
export type PlayFriendlyResponse = z.infer<typeof PlayFriendlyResponseSchema>;

/** 거절·취소·친구 끊기. removed는 지운 관계가 있었는가(없었어도 200 — 다시 눌러도 같은 결과). */
export const FriendRemoveResponseSchema = z.strictObject({ removed: z.boolean() });
export type FriendRemoveResponse = z.infer<typeof FriendRemoveResponseSchema>;
