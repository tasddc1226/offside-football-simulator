/**
 * T-11-865 데일리 시드 챌린지("오늘의 커리어") 규칙. 하루(한국 시각 0시 경계)에 하나, 모두에게 같은 선수 · 시드 · 고정 밸런스로
 * 공식 도전 한 번을 한다. 결과는 카드 · 명예의 전당 · 구단 자금에 들어가지 않고 순위 · 표식 · 연속 참여만 남는다.
 * 그날의 선수는 엔진(@offside/game/daily-player)이 시드에서 만든다. zod가 없는 서브패스(`@offside/contracts/daily-challenge`)다.
 */
import { DAY_MS, KST_MS, kstDay } from './kst.js';

export const DAILY = {
  /** 저널(JSON) 최대 크기. 1만 판 점검에서 최대 7KB였다. */
  journalMaxBytes: 48_000,
  /** 저널 입력 수 상한(1만 판 최대 211). */
  opsMax: 1_000,
  /** 그날이 끝난 뒤에도 결과를 받는 여유(은퇴 직후 업로드가 0시를 넘는 경우). 확정 단계는 이 뒤에 돈다. */
  finishGraceMs: 30 * 60_000,
  /** 레전드 점수 상한(이보다 크면 거절). 운영 최고 기록보다 넉넉히 크다. */
  scoreMax: 20_000,
  /** 순위표 첫 페이지 크기. */
  boardLimit: 50,
  /** 참여 수를 보여 주는 최소 인원. 이보다 적으면 숨긴다(T-11-970). */
  playersShown: 30,
} as const;

export const DAILY_STATUSES = [
  'started',
  'finished',
  'verified',
  'rejected',
  'unverifiable',
] as const;
export type DailyStatus = (typeof DAILY_STATUSES)[number];
/**
 * 순위에 드는 상태(확정 전 임시 순위는 finished도 센다). unverifiable은 그날 서버 엔진 판이 바뀌어 재현하지 못한 판이다 — 순위는
 * 보이고 보상만 보류한다(오너 결정).
 */
export const DAILY_RANKED: readonly DailyStatus[] = ['finished', 'verified', 'unverifiable'];
/** 순위표 위 표식(1 · 2 · 3위, 확정 뒤). */
export const DAILY_MARKS = 3;
/** 확정 때 재현하는 상위 판 수(V1). 거절된 판을 건너뛰며 이만큼 채운다. */
export const DAILY_VERIFY_TOP = 50;
/** 확정 한 번에 재현하는 판 수 상한(거절이 많아도 CPU를 넘지 않게). */
export const DAILY_VERIFY_MAX = 80;
/** 판 기록 · 저널 보관 기간(일). */
export const DAILY_KEEP_DAYS = 30;

/** 날짜(YYYY-MM-DD)를 n일 옮긴다. */
export const dailyShift = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** 그날 결과를 확정할 수 있나(받는 시간이 끝났다). */
export const dailyFinalizable = (day: string, nowIso: string): boolean =>
  !dailyAcceptsFinish(day, nowIso);

/**
 * 연속 참여 일수(지금 보이는 값). 마지막으로 확정된 참여일이 어제 · 오늘이 아니면 끊긴 것이다. 어제가 아직 확정 전이면(0시 직후
 * 받는 시간) 그제까지 이어진 기록도 살아 있다(어제 판이 확정되며 이어 붙는다).
 */
export const dailyStreakNow = (
  s: { current: number; lastDay: string } | null | undefined,
  today: string,
  yesterdayFinal = true,
): number => (s && s.lastDay >= dailyShift(today, yesterdayFinal ? -1 : -2) ? s.current : 0);

/** 지금 시각(UTC ISO)의 데일리 날짜(한국 날짜). */
export const dailyDayOf = (iso: string): string => kstDay(iso);

/** 그날이 끝나는 시각(다음 날 한국 0시, UTC ISO). */
export const dailyEndsAt = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) - KST_MS + DAY_MS).toISOString();

/** 그날 결과를 아직 받는가(그날 끝 + 여유 전). */
export const dailyAcceptsFinish = (day: string, nowIso: string): boolean =>
  Date.parse(nowIso) < Date.parse(dailyEndsAt(day)) + DAILY.finishGraceMs;

export const DAILY_DAY = /^\d{4}-\d{2}-\d{2}$/;
