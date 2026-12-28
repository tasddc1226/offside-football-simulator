import { z } from 'zod';
import { ENHANCE_MAX, ENHANCE_TIERS } from './card-enhance.js';
import {
  FOCUS_COACHES,
  FOCUS_ENDS,
  FOCUS_KINDS,
  FOCUS_MISS_MAX,
  FOCUS_RULES,
} from './focus-training.js';

// T-11-1001 집중 훈련 API. 규칙 · 표는 zod 없는 `./focus-training.js`에 있고, 여기는 요청 · 응답 모양만 둔다.
//   조회 · 이어 하기  GET  /v1/cards/:careerId/enhance       → EnhanceStateResponse.focus(켜졌을 때만 있다)
//   시작(첫 시도)     POST /v1/cards/:careerId/focus/start   Idempotency-Key 필요
//   이어 치기         POST /v1/cards/:careerId/focus/try     Idempotency-Key 필요
//   멈추기            POST /v1/cards/:careerId/focus/stop
// 409 이유: FOCUS_CLOSED(새 방식이 꺼짐 → 다시 조회) · FOCUS_STALE(본 상태와 다름 → 다시 조회) · ENHANCE_CLOSED(강화를 쉬는 중) ·
// ENHANCE_MAX · FUNDS_SHORT · CARD_LISTED · CARD_MANAGER · CUP_CARD_LOCKED · CUP_OVR_CAP · LEAGUE_LINEUP_LOCKED.
// 켜져 있을 때 옛 주소(/enhance · /enhance/auto POST)는 ENHANCE_CLOSED다. 새 화면은 이때 다시 조회해 focus가 있으면 새 화면으로 바꾼다.
// 훈련 중인 카드의 판매 등록 · 방출 · 카드 과제 · 컵 참가는 FOCUS_TRAINING이다.

const level = z.number().int().min(0).max(ENHANCE_MAX);
const bp = z.number().int().min(0).max(10_000);
const man = z.number().int().min(0);

export const FocusCoachSchema = z.enum(FOCUS_COACHES);
export const FocusKindSchema = z.enum(FOCUS_KINDS);
export const FocusOddsSchema = z.strictObject({ great: bp, up: bp, keep: bp, down: bp });

/** 다음 시도 한 번(focus-training.ts FocusNext). */
export const FocusNextSchema = z.strictObject({
  odds: FocusOddsSchema,
  base: FocusOddsSchema,
  sure: z.boolean(),
  zone: z.boolean(),
  cost: man,
  fee: man,
  listCost: man.optional(),
  greatTo: level,
  upTo: level,
  fallTo: level,
});

/** 카드에 남는 상태. */
export const FocusCardStateSchema = z.strictObject({
  level,
  tier: z.enum(ENHANCE_TIERS),
  focus: z.number().int().min(0).max(FOCUS_RULES.focusMax),
  zone: z.number().int().min(0).max(FOCUS_RULES.zoneTries),
  miss: z.number().int().min(0).max(FOCUS_MISS_MAX),
  /** 확정 성공까지 남은 횟수(0이면 이번이 확정, +10이면 null). */
  sureLeft: z.number().int().min(0).nullable(),
});
export type FocusCardState = z.infer<typeof FocusCardStateSchema>;

/** 진행 중 훈련. next는 이 코치로 이어 칠 때의 다음 시도다. */
export const FocusRunSchema = z.strictObject({
  id: z.string(),
  coach: FocusCoachSchema,
  start: level,
  level,
  stack: z.number().int().min(0),
  tries: z.number().int().min(1).max(FOCUS_RULES.maxTries),
  /** 이 시각까지 치지 않으면 지금 단계로 확정된다(UTC ISO). */
  expiresAt: z.string(),
  next: FocusNextSchema,
});
export type FocusRun = z.infer<typeof FocusRunSchema>;

/** 새 방식의 화면 상태 전부. 조회 · 시도 · 멈추기 응답이 모두 이 모양을 싣는다. */
export const FocusStateSchema = z.strictObject({
  /** 시도를 받는가(밸런스 enhanceOpen). false여도 멈추기는 된다. */
  open: z.boolean(),
  card: FocusCardStateSchema,
  /** 진행 중 훈련(없으면 null). 있으면 이어 한다. */
  run: FocusRunSchema.nullable(),
  /** 지금 단계에서 새 훈련을 시작할 때 코치별 첫 시도. 가장 높은 단계면 빈 배열. */
  coaches: z.array(z.strictObject({ coach: FocusCoachSchema, next: FocusNextSchema })),
});
export type FocusState = z.infer<typeof FocusStateSchema>;

/** 화면이 본 상태. 지금과 하나라도 다르면 판정하지 않고 409(FOCUS_STALE). */
const seen = {
  level,
  focus: z.number().int().min(0),
  zone: z.number().int().min(0),
  miss: z.number().int().min(0),
  /** 고른 next의 cost · odds를 그대로. */
  cost: man,
  odds: FocusOddsSchema,
};
export const FocusStartBodySchema = z.strictObject({ coach: FocusCoachSchema, ...seen });
export type FocusStartBody = z.infer<typeof FocusStartBodySchema>;
export const FocusTryBodySchema = z.strictObject({
  runId: z.string().min(1).max(64),
  tries: z.number().int().min(1).max(FOCUS_RULES.maxTries),
  ...seen,
});
export type FocusTryBody = z.infer<typeof FocusTryBodySchema>;

/** 시작 · 이어 치기 응답(결과 연출에 필요한 값과 새 상태). */
export const FocusTryResponseSchema = z.strictObject({
  kind: FocusKindSchema,
  from: level,
  to: level,
  /** 확정 성공으로 오른 시도인가 · 집중 상태로 친 시도인가. */
  sure: z.boolean(),
  zone: z.boolean(),
  cost: man,
  /** 이 시도로 훈련이 끝났으면 그 이유, 이어지면 null. */
  end: z.enum(FOCUS_ENDS).nullable(),
  balance: z.number().int(),
  focus: FocusStateSchema,
  /** 훈련이 끝난 시도(end)에서 새로 받은 칭호(없으면 생략). */
  titles: z.array(z.string()).optional(),
});
export type FocusTryResponse = z.infer<typeof FocusTryResponseSchema>;

/** 멈추기. 이미 끝난 훈련이면 아무것도 바꾸지 않고 지금 상태를 돌려준다. */
export const FocusStopBodySchema = z.strictObject({ runId: z.string().min(1).max(64) });
export type FocusStopBody = z.infer<typeof FocusStopBodySchema>;
export const FocusStopResponseSchema = z.strictObject({
  balance: z.number().int(),
  focus: FocusStateSchema,
  /** 이번 훈련으로 새로 받은 칭호(없으면 생략). 칭호는 시도마다가 아니라 훈련이 끝날 때 한 번 본다. */
  titles: z.array(z.string()).optional(),
});
export type FocusStopResponse = z.infer<typeof FocusStopResponseSchema>;

/** 새 방식 시도의 대성공 · 확정 성공 집계(강화 실제 결과 · 내 강화 기록). 새 방식 시도가 없으면 응답에서 빠진다. */
export const FocusTallySchema = z.strictObject({
  tries: z.number().int().nonnegative(),
  great: z.number().int().nonnegative(),
  /** 시도마다 보여 준 대성공 확률(만분율)의 합. */
  greatExpectedBp: z.number().int().nonnegative(),
  /** 확정 성공 시도 수와 그중 오른 수(늘 같아야 한다). */
  sure: z.number().int().nonnegative(),
  sureSuccess: z.number().int().nonnegative(),
});
export type FocusTally = z.infer<typeof FocusTallySchema>;
