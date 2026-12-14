// T-11-860 길드 API. 길드 화면(웹 지연 청크 · 앱 화면)만 import한다. 한도 · 권한은 contracts(@offside/contracts/guild)에
// 있어 따로 부르지 않는다. 읽기는 화면을 열 때만 메모를 거치고, 쓰기는 apiFetch가 성공하면 메모를 비운다.
import type {
  GuildClaimResponse,
  GuildCreateBody,
  GuildIdResponse,
  GuildJoinResponse,
  GuildListResponse,
  GuildMeResponse,
  GuildPageResponse,
  GuildPatchBody,
  GuildRankingResponse,
  GuildTidyResponse,
} from '@offside/contracts';
import type { GuildLang, GuildRole } from '@offside/contracts/guild';
import { apiFetch, cachedGet, withProfile } from './client.js';

export type {
  GuildCard,
  GuildMember,
  GuildMeResponse,
  GuildPageResponse,
  GuildRankingItem,
  GuildRankingResponse,
} from '@offside/contracts';

const json = (method: string, body?: unknown) => ({
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const enc = encodeURIComponent;

/** 내 길드 상태. 길드 화면을 열 때만, 메모 1분(가입 · 탈퇴 같은 쓰기를 하면 비워진다). */
export const fetchGuildMe = () =>
  withProfile(() => cachedGet<GuildMeResponse>('/v1/guilds/me', 60_000));

export type GuildListFilter = {
  lang?: GuildLang | undefined;
  q?: string | undefined;
  welcome?: boolean | undefined;
  page?: number | undefined;
};
/** 길드 목록 · 검색. 찾기 탭을 열 때만, 메모 1분(서버는 첫 페이지만 엣지 캐시). */
export function fetchGuilds(f: GuildListFilter = {}) {
  const qs = new URLSearchParams();
  if (f.lang) qs.set('lang', f.lang);
  if (f.q?.trim()) qs.set('q', f.q.trim());
  if (f.welcome) qs.set('welcome', '1');
  if (f.page) qs.set('page', String(f.page));
  const s = qs.toString();
  return cachedGet<GuildListResponse>(`/v1/guilds${s ? `?${s}` : ''}`, 60_000);
}

/** 공개 길드 페이지(길드원 카드 포함). 길드를 열 때만, 메모 1분. */
export const fetchGuildPage = (id: string) =>
  cachedGet<GuildPageResponse>(`/v1/guilds/${enc(id)}`, 60_000);

/**
 * T-11-929 지난주 길드 순위(공개, 세션 없음). 순위 탭을 열 때만, 메모 5분(서버 엣지 캐시도 5분이라 다시 열어도 다시 부르지 않는다).
 */
export const fetchGuildRanking = () =>
  cachedGet<GuildRankingResponse>('/v1/guilds/ranking', 300_000);

export const createGuild = (body: GuildCreateBody) =>
  withProfile(() => apiFetch<GuildIdResponse>('/v1/guilds', json('POST', body)));
export const joinGuild = (id: string) =>
  withProfile(() => apiFetch<GuildJoinResponse>(`/v1/guilds/${enc(id)}/join`, json('POST')));
export const joinGuildByCode = (code: string) =>
  withProfile(() => apiFetch<GuildJoinResponse>('/v1/guilds/join-by-code', json('POST', { code })));
export const leaveGuild = () =>
  withProfile(() => apiFetch<undefined>('/v1/guilds/leave', json('POST')));
export const cancelGuildApplication = (guildId: string) =>
  withProfile(() => apiFetch<undefined>(`/v1/guilds/applications/${enc(guildId)}`, json('DELETE')));
export const reviewGuildApplication = (id: string, key: string, accept: boolean) =>
  withProfile(() =>
    apiFetch<undefined>(
      `/v1/guilds/${enc(id)}/applications/${enc(key)}/${accept ? 'accept' : 'reject'}`,
      json('POST'),
    ),
  );
export const kickGuildMember = (id: string, key: string) =>
  withProfile(() =>
    apiFetch<undefined>(`/v1/guilds/${enc(id)}/members/${enc(key)}/kick`, json('POST')),
  );
/** T-11-927 오래 접속하지 않은 길드원 자리 정리(길드장 · 부길드장, 재가입 제한 없음). 실제로 내보낸 수를 돌려준다. */
export const tidyGuildMembers = (id: string, keys: string[]) =>
  withProfile(() =>
    apiFetch<GuildTidyResponse>(`/v1/guilds/${enc(id)}/members/tidy`, json('POST', { keys })),
  );
export const setGuildRole = (id: string, key: string, role: GuildRole) =>
  withProfile(() =>
    apiFetch<undefined>(`/v1/guilds/${enc(id)}/members/${enc(key)}/role`, json('POST', { role })),
  );
export const patchGuild = (id: string, body: GuildPatchBody) =>
  withProfile(() => apiFetch<undefined>(`/v1/guilds/${enc(id)}`, json('PATCH', body)));
/** 길드 이름 · 소개 신고(서로 다른 세 명이면 가려진다). */
export const reportGuild = (id: string) =>
  withProfile(() =>
    apiFetch<undefined>(`/v1/guilds/${enc(id)}/report`, { ...json('POST'), keepCache: true }),
  );
/** 길드 채팅 공지(길드장 · 부길드장). 빈 문자열이면 내린다. 새 공지는 소켓으로 온다. */
export const setGuildNotice = (body: string) =>
  withProfile(() =>
    apiFetch<undefined>('/v1/guilds/chat/notice', { ...json('POST', { body }), keepCache: true }),
  );
/** 길드 채팅 줄 가리기(길드장 · 부길드장, 길드 안에서만). */
export const hideGuildChat = (messageId: string) =>
  withProfile(() =>
    apiFetch<undefined>(`/v1/guilds/chat/messages/${enc(messageId)}/hide`, {
      ...json('POST'),
      keepCache: true,
    }),
  );

/** T-11-860e 지난주 미션 보상 받기(로그인 구단주만, 같은 주는 한 번). */
export const claimGuildReward = (week: string) =>
  withProfile(() =>
    apiFetch<GuildClaimResponse>(`/v1/guilds/missions/${enc(week)}/claim`, json('POST')),
  );
