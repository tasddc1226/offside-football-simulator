// T-11-865 오늘의 커리어(데일리 시드 챌린지) API. today는 모두에게 같은 공개 조회라 1분 메모하고, 날짜가 바뀌었으면 다시 받는다.
// 시작 · 결과는 익명 프로필로도 할 수 있어 세션이 없으면 새 익명 세션을 받은 뒤 한 번 더 보낸다(withProfile).
import type {
  DailyBoardResponse,
  DailyFinishRequest,
  DailyMeResponse,
  DailyProgressRequest,
  DailyStartResponse,
  DailyTodayResponse,
} from '@offside/contracts';
import { dailyDayOf } from '@offside/contracts/daily-challenge';
import { apiFetch, cachedGet, invalidateApiCache, withProfile, type ApiResult } from './client.js';

const TODAY = '/v1/daily/today';

/** 오늘의 커리어(열렸는지 · 그날 조건 · 참여 인원). 메모가 어제 것이면(자정을 넘겨 머문 경우) 다시 받는다. */
export async function fetchDailyToday(): Promise<ApiResult<DailyTodayResponse>> {
  let r = await cachedGet<DailyTodayResponse>(TODAY, 60_000);
  if (
    r.ok &&
    (r.data.day !== dailyDayOf(new Date().toISOString()) || (r.data.open && !r.data.challenge))
  ) {
    // 날짜가 바뀌었거나 0시 직후 '준비 중'이면 메모를 버리고 한 번 더(서버 엣지 캐시는 준비 중을 30초만 담는다).
    invalidateApiCache(TODAY);
    r = await cachedGet<DailyTodayResponse>(TODAY, 60_000);
  }
  return r;
}

/** 도전권 받기(이미 받았으면 같은 도전권). rev는 이 기기 엔진 판. */
export function startDailyRun(day: string, rev: number): Promise<ApiResult<DailyStartResponse>> {
  return withProfile(() =>
    apiFetch<DailyStartResponse>(`/v1/daily/${day}/start`, {
      method: 'POST',
      body: JSON.stringify({ rev }),
    }),
  );
}

/** T-11-970 끝낸 시즌 알리기(못 끝낸 판이 멈춘 곳 · 저녁 '이어 하기' 푸시). 실패해도 다시 보내지 않는다 — 다음 시즌이 덮는다. */
export function sendDailyProgress(day: string, body: DailyProgressRequest): Promise<unknown> {
  return apiFetch(`/v1/daily/${day}/progress`, { method: 'POST', body: JSON.stringify(body) });
}

/** 은퇴한 판의 결과 올리기(재시도해도 처음 받은 결과를 돌려준다). */
export function finishDailyRun(
  day: string,
  body: DailyFinishRequest,
): Promise<ApiResult<DailyMeResponse>> {
  return apiFetch<DailyMeResponse>(`/v1/daily/${day}/finish`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** 내 결과와 임시 순위. */
export function fetchDailyMe(day: string): Promise<ApiResult<DailyMeResponse>> {
  return cachedGet<DailyMeResponse>(`/v1/daily/${day}/me`, 60_000);
}

/** 그날 순위표(공개 · 엣지 캐시). 확정 전에는 1분마다 바뀌므로 1분 메모한다. */
export function fetchDailyBoard(day: string): Promise<ApiResult<DailyBoardResponse>> {
  return cachedGet<DailyBoardResponse>(`/v1/daily/${day}/board`, 60_000);
}
