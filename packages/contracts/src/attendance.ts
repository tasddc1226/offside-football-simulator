import { z } from 'zod';
import { TEAM_RANK_GROUPS } from './owner-team.js';

// T-11-360 출석 체크 API 모양. 규칙 · 보상 표는 zod 없는 attendance-rules.ts(`@offside/contracts/attendance`).

const Count = z.number().int().min(0);

/** GET /v1/attendance — 로그인한 구단주의 오늘 출석 상태. streak은 오늘 출석하면 이어질 기록(끊겼으면 0). */
export const AttendanceSchema = z.strictObject({
  /** 오늘(KST, YYYY-MM-DD). */
  today: z.string(),
  checkedIn: z.boolean(),
  /** 지금까지 찍은 도장 수(판을 넘어 누적). */
  stamps: Count,
  streak: Count,
  bestStreak: Count,
  /** T-11-512 클럽 멤버십 구독 중이라 출석 보상을 2배로 받는다. 배포 전 응답엔 없다. */
  member: z.boolean().optional(),
  /** T-11-720 오늘 광고를 보고 출석 보상을 한 번 더 받았다(앱 전용). 배포 전 응답 · 출석 전에는 없다. */
  adBonus: z.boolean().optional(),
  /**
   * T-11-864a 홈 '구간 n위' 줄: 지금 시즌 내 팀의 OVR 구간 순위(레이팅순)와 이번 시즌 루키면 루키 순위. 홈이 이미 부르는 출석
   * 조회에 실어 요청을 더하지 않는다. 팀이 없거나 랭킹 밖 · 밸런스 rankGroupsOpen 0 · 배포 전 응답엔 없다.
   */
  teamGroup: z
    .strictObject({
      season: z.number().int().min(0),
      group: z.enum(TEAM_RANK_GROUPS),
      rank: z.number().int().min(1),
      rookie: z.number().int().min(1).optional(),
    })
    .optional(),
  /**
   * T-11-864b 가입 3일 안이면 홈 '오늘 할 3가지' 카드의 단계(밸런스 onboardingOpen이 켜졌을 때만). until은 안내가 끝나는 시각이고
   * retire · team · ranked는 선수 은퇴 · 팀 만들기 · 랭크 경기를 한 번이라도 했는지다. 3일이 지났거나 배포 전 응답엔 없다.
   */
  onboarding: z
    .strictObject({
      until: z.string(),
      retire: z.boolean(),
      team: z.boolean(),
      ranked: z.boolean(),
    })
    .optional(),
});
export type Attendance = z.infer<typeof AttendanceSchema>;

/** POST /v1/attendance/check-in — 출석한 뒤 상태와 이번 출석으로 받은 아이템. */
export const AttendanceCheckInResponseSchema = z.strictObject({
  attendance: AttendanceSchema,
  granted: z.strictObject({ reroll: Count, boost: Count, scout: Count, rename: Count }),
  /**
   * T-11-818 이번 출석 때 함께 받은 멤버십 개월 선물(연속 months개월째). granted에 더하지 않은 별도 아이템이다. 받을 게 없거나
   * 배포 전 응답엔 없다. 놓친 달이 있으면 그 달 것도 함께 온다(오래된 달부터).
   */
  tenureGifts: z
    .array(z.strictObject({ months: z.number().int().min(2), boost: Count, scout: Count }))
    .optional(),
});
export type AttendanceCheckInResponse = z.infer<typeof AttendanceCheckInResponseSchema>;

/** T-11-720 POST /v1/attendance/ad-bonus — 오늘 출석한 뒤 광고를 보고 그날 칸 보상을 한 번 더 받은 상태와 받은 아이템. */
export const AttendanceAdBonusResponseSchema = AttendanceCheckInResponseSchema;
export type AttendanceAdBonusResponse = AttendanceCheckInResponse;
