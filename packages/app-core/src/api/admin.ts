// T-10-016 운영 도구 API(관리자 전용). 타입은 type-only import라 번들에 zod가 들어가지 않는다.
// 밸런스·댓글은 늘 최신을 봐야 하므로 매번 읽는다. 대시보드 집계만 탭을 오갈 때 다시 받지 않도록 1분 메모한다
// (서버도 1분 엣지 캐시). 쓰기가 성공하면 메모는 전부 비워진다.
import type {
  AdminGuildDetail,
  AdminGuildList,
  AdminCup,
  AdminCupCapsSuggest,
  AdminCupCreate,
  AdminCupList,
  AdminComment,
  AdminCommentList,
  AdminNameReport,
  AdminNameReportList,
  AdminNameReportResolve,
  AdminFundsOwner,
  AdminFundsReport,
  AdminInviteReport,
  AdminItemGrantInput,
  AdminLeague,
  AdminItemGrantResult,
  AdminRevenue,
  AdminStats,
  AdminUser,
  AdminVoice,
  AdminVoiceList,
  AdminVoiceQuery,
  AdminVoiceResolve,
  AdminVoiceResolveResult,
  AutomationReport,
  AutomationEnforcement,
  BalanceDraftInput,
  BalanceSchedule,
  BalanceVersion,
  BalanceVersionList,
  PushPerformance,
} from '@offside/contracts';
import { apiFetch, cachedGet, invalidateApiCache } from './client.js';

export type {
  AdminGuildDetail,
  AdminGuildList,
  BalanceSchedule,
  AdminComment,
  AdminItemGrantInput,
  AdminRevenue,
  AdminUser,
  AdminFundsOwner,
  AdminFundsReport,
  AdminInviteReport,
  AdminCup,
  AdminCupCreate,
  AdminLeague,
  AdminNameReport,
  AdminStats,
  AdminVoice,
  AdminVoiceList,
  AdminVoiceQuery,
  AutomationReport,
  AutomationEnforcement,
  BalanceVersion,
};

/** T-11-802 유저 의견(운영 도구 '유저 의견' 탭). 탭을 열 때 · 필터 · 더 보기 · 새로고침 때만 부르고 메모하지 않는다. */
export const fetchVoices = (q: AdminVoiceQuery = {}) => {
  const p = new URLSearchParams();
  if (q.status) p.set('status', q.status);
  if (q.kind) p.set('kind', q.kind);
  if (q.profile) p.set('profile', q.profile);
  if (q.before) p.set('before', q.before);
  if (q.limit !== undefined) p.set('limit', String(q.limit));
  const qs = p.toString();
  return apiFetch<AdminVoiceList>(`/v1/admin/voices${qs ? `?${qs}` : ''}`);
};
/** 처리 · 다시 열기(50개까지). 다른 운영 탭의 메모는 비우지 않는다. */
export const resolveVoices = (input: AdminVoiceResolve) =>
  apiFetch<AdminVoiceResolveResult>('/v1/admin/voices/resolve', {
    method: 'POST',
    body: JSON.stringify(input),
    keepCache: true,
  });

// T-11-427 오프사이드 리그 상태 · 배치 전 일정 미루기(T-11-418b). 늘 최신을 본다.
export const fetchAdminLeague = () => apiFetch<AdminLeague>('/v1/admin/leagues/current');
export const delayLeague = (days: number) =>
  apiFetch<AdminLeague>('/v1/admin/leagues/current/delay', {
    method: 'POST',
    body: JSON.stringify({ days }),
  });

// T-11-145 오프사이드 컵 열기: 시작일만 주면 서버가 표준 일정·회차를 정한다. 접수 전 대회만 지운다.
export const fetchAdminCups = () => apiFetch<AdminCupList>('/v1/admin/cups');
export const createCup = (input: AdminCupCreate) =>
  apiFetch<AdminCup>('/v1/admin/cups', { method: 'POST', body: JSON.stringify(input) });
export const deleteCup = (id: string) =>
  apiFetch<undefined>(`/v1/admin/cups/${id}`, { method: 'DELETE' });
// T-11-410 아랫 구간 상한: 지금 시즌 팀 분포로 낸 제안과 고치기(접수 전만).
export const fetchCupCapsSuggest = () => apiFetch<AdminCupCapsSuggest>('/v1/admin/cups/caps');
export const setCupCap = (id: string, ovrMax: number) =>
  apiFetch<AdminCup>(`/v1/admin/cups/${id}/cap`, {
    method: 'PUT',
    body: JSON.stringify({ ovrMax }),
  });

export const fetchBalanceVersions = () => apiFetch<BalanceVersionList>('/v1/admin/balance');
export const createBalanceDraft = (draft: BalanceDraftInput) =>
  apiFetch<BalanceVersion>('/v1/admin/balance', { method: 'POST', body: JSON.stringify(draft) });
export const updateBalanceDraft = (version: number, draft: BalanceDraftInput) =>
  apiFetch<BalanceVersion>(`/v1/admin/balance/${version}`, {
    method: 'PUT',
    body: JSON.stringify(draft),
  });
export const deleteBalanceDraft = (version: number) =>
  apiFetch<undefined>(`/v1/admin/balance/${version}`, { method: 'DELETE' });
export const activateBalance = (version: number) =>
  apiFetch<BalanceVersion>(`/v1/admin/balance/${version}/activate`, { method: 'POST' });
/** T-11-488 다음 시즌 개막에 켤 버전을 예약 · 취소한다. */
export const scheduleBalance = (version: number) =>
  apiFetch<BalanceSchedule>(`/v1/admin/balance/${version}/schedule`, { method: 'POST' });
export const cancelBalanceSchedule = () =>
  apiFetch<undefined>('/v1/admin/balance-schedule', { method: 'DELETE' });

export const fetchAdminStats = (fresh = false) =>
  fresh
    ? apiFetch<AdminStats>('/v1/admin/stats')
    : cachedGet<AdminStats>('/v1/admin/stats', 60_000);
/** reported: 신고된 댓글만. */
export const fetchAdminComments = (
  q: { before?: string; profile?: string; reported?: boolean } = {},
) => {
  const p = new URLSearchParams();
  if (q.before) p.set('before', q.before);
  if (q.profile) p.set('profile', q.profile);
  if (q.reported) p.set('reported', '1');
  const qs = p.toString();
  return apiFetch<AdminCommentList>(`/v1/admin/comments${qs ? `?${qs}` : ''}`);
};
export const purgeComments = (profileId: string) =>
  apiFetch<{ deleted: number }>('/v1/admin/comments/purge', {
    method: 'POST',
    body: JSON.stringify({ profileId }),
  });

/** 처리를 기다리는 이름 신고(대상마다 한 줄). */
export const fetchNameReports = () => apiFetch<AdminNameReportList>('/v1/admin/name-reports');
export const resolveNameReport = (input: AdminNameReportResolve) =>
  apiFetch<undefined>('/v1/admin/name-reports/resolve', {
    method: 'POST',
    body: JSON.stringify(input),
  });

/** 자동 플레이 탐지(관찰 전용). 열 때만, 늘 새로 읽는다. */
export const fetchAutomation = (hours: number) =>
  apiFetch<AutomationReport>(`/v1/admin/automation?hours=${hours}`);

/** T-11-153 구단 자금 대조. 열 때마다 새로 읽는다(운영자가 직접 누를 때만). */
export const fetchFundsReport = () => apiFetch<AdminFundsReport>('/v1/admin/funds');
/** q: 프로필 id(prf_…) 또는 닉네임. */
export const fetchFundsOwner = (q: string) =>
  apiFetch<AdminFundsOwner>(`/v1/admin/funds/owner?q=${encodeURIComponent(q)}`);

// T-11-263 유저 조회 · 아이템 지급/회수 · 매출. 늘 최신을 봐야 해서 메모하지 않는다.
export const fetchAdminUser = (q: string) =>
  apiFetch<AdminUser>(`/v1/admin/users?q=${encodeURIComponent(q)}`);
export const grantAdminItem = (profileId: string, input: AdminItemGrantInput) =>
  apiFetch<AdminItemGrantResult>(`/v1/admin/users/${profileId}/items`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
export const fetchRevenue = (days: number) =>
  apiFetch<AdminRevenue>(`/v1/admin/revenue?days=${days}`);

/** T-11-177 친구 초대 현황. 열 때마다 새로 읽는다. */
export const fetchInviteReport = () => apiFetch<AdminInviteReport>('/v1/admin/invites');

export const fetchPushPerformance = (
  days: number,
  tests = false,
  page = 0,
  fresh = false,
  through?: string,
  filters: { previous?: boolean; category?: string | undefined; issues?: boolean } = {},
) => {
  if (fresh) invalidateApiCache('/v1/admin/push-performance');
  return cachedGet<PushPerformance>(
    `/v1/admin/push-performance?days=${days}&page=${page}${tests ? '&tests=1' : ''}${through ? `&through=${encodeURIComponent(through)}` : ''}${filters.previous ? '&previous=1' : ''}${filters.category ? `&category=${encodeURIComponent(filters.category)}` : ''}${filters.issues ? '&issues=1' : ''}`,
    60_000,
  );
};

export const fetchAutomationEnforcement = (before?: string, fresh = false) => {
  if (fresh) invalidateApiCache('/v1/admin/automation/enforcement');
  return cachedGet<AutomationEnforcement>(
    `/v1/admin/automation/enforcement${before ? `?before=${encodeURIComponent(before)}` : ''}`,
    60_000,
  );
};
export const setAutomationHidden = (careerId: string, hidden: boolean) =>
  apiFetch<undefined>('/v1/admin/careers/hidden', {
    method: 'POST',
    body: JSON.stringify({ careerId, hidden }),
  });

export type {
  AdminCupPredictions,
  AdminCupPredictionMatch,
  AdminCupPredictionRows,
} from '@offside/contracts';
export const fetchAdminCupPredictions = (cupId: string, fresh = false) => {
  const path = `/v1/admin/cups/${encodeURIComponent(cupId)}/predictions`;
  if (fresh) invalidateApiCache(`/v1/admin/cups/${encodeURIComponent(cupId)}`);
  return cachedGet<import('@offside/contracts').AdminCupPredictions>(path, 60_000);
};
export const fetchAdminCupPredictionRows = (cupId: string, matchId: string, after = '') =>
  cachedGet<import('@offside/contracts').AdminCupPredictionRows>(
    `/v1/admin/cups/${encodeURIComponent(cupId)}/matches/${encodeURIComponent(matchId)}/predictions?after=${encodeURIComponent(after)}`,
    60_000,
  );
export const recoverCupPredictions = (cupId: string, matchId: string, reason: string) =>
  apiFetch<{ settled: number; rewarded: number }>(
    `/v1/admin/cups/${encodeURIComponent(cupId)}/matches/${encodeURIComponent(matchId)}/predictions/settle`,
    { method: 'POST', body: JSON.stringify({ reason }) },
  );

// T-11-860f 길드 운영: 목록(이름 앞부분 검색 · 50개씩) · 상세 · 해산 · 길드장 교체. 운영 화면을 열 때만 부르고 메모하지 않는다.
export const fetchAdminGuilds = (q = '', page = 0) => {
  const qs = new URLSearchParams();
  if (q.trim()) qs.set('q', q.trim());
  if (page > 0) qs.set('page', String(page));
  const s = qs.toString();
  return apiFetch<AdminGuildList>(`/v1/admin/guilds${s ? `?${s}` : ''}`);
};
export const fetchAdminGuild = (id: string) =>
  apiFetch<AdminGuildDetail>(`/v1/admin/guilds/${encodeURIComponent(id)}`);
export const disbandGuildAsAdmin = (id: string) =>
  apiFetch<null>(`/v1/admin/guilds/${encodeURIComponent(id)}/disband`, { method: 'POST' });
export const setGuildLeaderAsAdmin = (id: string, profileId: string) =>
  apiFetch<null>(`/v1/admin/guilds/${encodeURIComponent(id)}/leader`, {
    method: 'POST',
    body: JSON.stringify({ profileId }),
  });
