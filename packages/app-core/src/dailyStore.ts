// ───────── 오늘의 커리어 기기 저장 (T-11-865b) ─────────
// 데일리 판 세이브(ft_daily)를 읽고 지우는 가벼운 부분. 엔진(daily.ts)을 불러오지 않아 홈 칸에서 써도 판 청크가 따라오지 않는다.
import type { DailyChallenge, DailyMeResponse, DailySummary } from '@offside/contracts';
import { dailyAcceptsFinish, dailyDayOf } from '@offside/contracts/daily-challenge';
import type { DailyJournal } from '@offside/game/daily';
import { loadKey, saveKey } from '@offside/game/storage';

export const DAILY_SAVE_KEY = 'ft_daily';

export interface DailySaved {
  v: 1;
  runId: string;
  /** 이 도전이 기록되는 엔진 판(서버 start 응답). */
  rev: number;
  challenge: DailyChallenge;
  j: DailyJournal;
  /** playing: 진행 중 · done: 은퇴함. */
  status: 'playing' | 'done';
  result?: { score: number; summary: DailySummary } | undefined;
  /** 결과를 올린 뒤 서버가 돌려준 내 결과(임시 순위). */
  me?: DailyMeResponse | undefined;
  /** T-11-970 서버에 알린 끝낸 시즌 수. */
  seasons?: number | undefined;
  /** 입력 밖에서 게임 난수를 쓴 횟수(0이 아니면 서버 재현이 어긋날 수 있다 — 버그 신호). */
  stray?: number | undefined;
}

export function loadDaily(): DailySaved | null {
  const d = loadKey<DailySaved>(DAILY_SAVE_KEY);
  return d && d.v === 1 && d.challenge && d.j ? d : null;
}
export const persistDaily = (d: DailySaved) => saveKey(DAILY_SAVE_KEY, d);

/** 오늘 이 기기의 상태: 없음 · 진행 중 · 끝냄(결과 업로드 여부와 무관). */
export function dailyStateFor(day: string): 'none' | 'playing' | 'done' {
  const saved = loadDaily();
  if (!saved || saved.challenge.day !== day) return 'none';
  return saved.status;
}

/** 지난날 판을 지운다(끝내지 못한 판은 더 받지 않는다). 결과를 올리지 못한 지난 판은 받는 시간(그날 끝 + 30분)이 지나면 버린다. */
export function pruneDaily(now = new Date().toISOString()): void {
  const saved = loadDaily();
  if (!saved || saved.challenge.day === dailyDayOf(now)) return;
  const pendingUpload = saved.status === 'done' && !saved.me;
  if (pendingUpload && dailyAcceptsFinish(saved.challenge.day, now)) return;
  saveKey(DAILY_SAVE_KEY, null);
}

/**
 * T-11-970 홈 칸을 눌렀을 때 갈 곳: 진행 중이면 바로 판(play), 끝냈으면 결과, 그 밖은 소개. 칸이 들고 있는 날짜가 지났으면 소개가 새 날짜를
 * 다시 받는다.
 */
export function dailyTapTarget(
  day: string,
  now = new Date().toISOString(),
): 'play' | 'dailyResult' | 'daily' {
  if (day !== dailyDayOf(now)) return 'daily';
  const st = dailyStateFor(day);
  return st === 'playing' ? 'play' : st === 'done' ? 'dailyResult' : 'daily';
}

// 홈 칸에서 바로 이어 하지 못했을 때 소개 화면에 보여 줄 안내(한 번만 읽힌다).
let note: string | null = null;
export const setDailyNote = (text: string): void => {
  note = text;
};
export function takeDailyNote(): string | null {
  const text = note;
  note = null;
  return text;
}
