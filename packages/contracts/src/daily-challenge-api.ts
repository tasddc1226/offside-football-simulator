import { z } from 'zod';
import { DAILY, DAILY_DAY, DAILY_STATUSES } from './daily-challenge.js';

// T-11-865 데일리 시드 챌린지 API. 규칙 · 수치는 zod 없는 `./daily-challenge.js`에 있고, 여기는 요청 · 응답 모양만 둔다.

export const DailyDaySchema = z.string().regex(DAILY_DAY);

/** 그날의 실행 조건(선수는 엔진이 seed에서 만든다). */
export const DailyChallengeSchema = z.strictObject({
  day: DailyDaySchema,
  seed: z.number().int().min(0).max(0xffffffff),
  /** 발행 때의 엔진 판. 기기 판이 다르면 시작하지 않는다(업데이트 안내). */
  rev: z.number().int().min(1),
  // 그날 굳힌 값이라 그 뒤 배포로 밸런스 스펙(키 · 범위)이 바뀌어도 그대로 내려 준다(느슨하게 검사, 엔진이 읽을 때 거른다).
  bal: z.strictObject({ v: z.number().int().min(0), values: z.record(z.string(), z.unknown()) }),
  cs: z.strictObject({
    v: z.number().int().min(0),
    values: z.record(z.string(), z.number().int().min(1).max(99)),
  }),
});
export type DailyChallenge = z.infer<typeof DailyChallengeSchema>;

/** GET /v1/daily/today — 세션 없음, 엣지 캐시. open이 false면 challenge는 null(시드를 공개하지 않는다). */
export const DailyTodayResponseSchema = z.strictObject({
  day: DailyDaySchema,
  open: z.boolean(),
  /** 다음 날 한국 0시(UTC ISO). */
  endsAt: z.string(),
  challenge: DailyChallengeSchema.nullable(),
  /** 시작한 사람 수(캐시 때문에 근사). */
  players: z.number().int().min(0),
  /** T-11-970 어제 확정 1위 점수. 확정 전 · 참여자 없음이면 null, 옛 응답에는 없다. */
  lastTop: z.number().int().min(0).nullable().optional(),
});
export type DailyTodayResponse = z.infer<typeof DailyTodayResponseSchema>;

export const DailyStatusSchema = z.enum(DAILY_STATUSES);

/**
 * POST /v1/daily/:day/start — 기기 엔진 판을 보낸다. 이미 시작했으면 같은 도전권을 돌려준다. 그날 판보다 옛 판이면 DAILY_REV(업데이트
 * 안내). 같은 날 배포로 더 새 판이 된 기기는 그 판으로 기록하고, 0시 확정 때 서버 판과 다르면 재현하지 않는다(unverifiable).
 */
export const DailyStartRequestSchema = z.strictObject({ rev: z.number().int().min(1) });
export const DailyStartResponseSchema = z.strictObject({
  runId: z.string(),
  status: DailyStatusSchema,
  /** 이 도전이 기록되는 엔진 판(시작한 기기의 판). 기기 판이 다르면 이어서 할 수 없다(업데이트 안내). */
  rev: z.number().int().min(1),
  startedAt: z.string(),
  /** 이번 요청이 도전권을 새로 만들었다. false면 이미 시작한 도전권이다(기기에 저널이 없으면 새로 시작하지 않는다 — 하루 한 번). */
  fresh: z.boolean(),
  challenge: DailyChallengeSchema,
});
export type DailyStartResponse = z.infer<typeof DailyStartResponseSchema>;

/**
 * T-11-970 POST /v1/daily/:day/progress — 시즌을 끝낼 때마다 한 번. 못 끝낸 판이 어디서 멈췄는지와 저녁 '이어 하기' 푸시에만 쓴다
 * (결과 · 순위와 무관). season은 끝낸 시즌 수, age는 그때 나이.
 */
export const DailyProgressRequestSchema = z.strictObject({
  runId: z.string().max(64),
  season: z.number().int().min(1).max(60),
  age: z.number().int().min(14).max(60),
});
export type DailyProgressRequest = z.infer<typeof DailyProgressRequestSchema>;
export const DailyProgressResponseSchema = z.strictObject({ ok: z.literal(true) });

/** 결과 요약(작게). 순위표 · '간 길' 집계에 쓴다. */
export const DailySummarySchema = z.strictObject({
  retireAge: z.number().int().min(15).max(60),
  seasons: z.number().int().min(0).max(60),
  peak: z.number().int().min(0).max(130),
  apps: z.number().int().min(0).max(5_000),
  goals: z.number().int().min(0).max(5_000),
  assists: z.number().int().min(0).max(5_000),
  trophies: z.number().int().min(0).max(500),
  /** 뛴 구단 id(차례대로, 같은 구단 연속은 한 번). */
  clubs: z.array(z.string().max(40)).max(30),
});
export type DailySummary = z.infer<typeof DailySummarySchema>;

/** 입력 저널. 모양만 얕게 본다(입력 하나하나는 서버 재현이 검증한다). */
export const DailyJournalSchema = z
  .object({
    v: z.literal(1),
    rev: z.number().int().min(1),
    day: DailyDaySchema,
    seed: z.number().int().min(0).max(0xffffffff),
    cid: z.uuid(),
    name: z.string().min(1).max(40),
    number: z.number().int().min(0).max(99),
    ops: z.array(z.object({ t: z.string().max(16) }).loose()).max(DAILY.opsMax),
  })
  .loose();

/** POST /v1/daily/:day/finish — 은퇴했을 때 한 번. */
export const DailyFinishRequestSchema = z.strictObject({
  runId: z.string().max(64),
  rev: z.number().int().min(1),
  score: z.number().int().min(0).max(DAILY.scoreMax),
  summary: DailySummarySchema,
  journal: DailyJournalSchema,
});
export type DailyFinishRequest = z.infer<typeof DailyFinishRequestSchema>;

/** 내 결과. rank는 로그인 구단주이고 순위에 드는 상태일 때만(확정 전엔 임시 순위). */
export const DailyMeResponseSchema = z.strictObject({
  day: DailyDaySchema,
  status: DailyStatusSchema.nullable(),
  runId: z.string().nullable(),
  score: z.number().int().nullable(),
  rank: z.number().int().min(1).nullable(),
  /** 순위에 드는 로그인 구단주 수. */
  ranked: z.number().int().min(0),
  linked: z.boolean(),
  /** 그날 0시 확정이 끝났다(순위가 최종이다). */
  final: z.boolean(),
  /** 연속 참여(확정된 날 기준, 끊겼으면 0) · 가장 길었던 연속. */
  streak: z.strictObject({ current: z.number().int().min(0), best: z.number().int().min(0) }),
  /** 확정된 그날 순위가 1 · 2 · 3위면 그 순위(표식). */
  mark: z.number().int().min(1).max(3).nullable(),
});
export type DailyMeResponse = z.infer<typeof DailyMeResponseSchema>;

/** 순위표 한 줄. 구단주 닉네임(없으면 null). 간 길(summary)은 그날이 끝난 뒤에만 싣는다(그날 스포일러가 되지 않게). */
export const DailyBoardRowSchema = z.strictObject({
  rank: z.number().int().min(1),
  owner: z.string().nullable(),
  score: z.number().int(),
  status: DailyStatusSchema,
  summary: DailySummarySchema.nullable(),
});
export type DailyBoardRow = z.infer<typeof DailyBoardRowSchema>;

/**
 * GET /v1/daily/:day/board — 세션 없음, 엣지 캐시(첫 페이지만). 로그인 구단주 순위(점수 → 먼저 끝낸 순). final: 0시 확정이
 * 끝났다(상위 판은 재현을 거쳤다 · 1~3위가 표식).
 */
export const DailyBoardResponseSchema = z.strictObject({
  day: DailyDaySchema,
  final: z.boolean(),
  /** 순위에 드는 로그인 구단주 수. */
  total: z.number().int().min(0),
  rows: z.array(DailyBoardRowSchema).max(DAILY.boardLimit),
});
export type DailyBoardResponse = z.infer<typeof DailyBoardResponseSchema>;
