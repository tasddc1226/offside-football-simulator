// T-11-860 길드 채팅 API. 길드 화면(웹 지연 청크 · 앱 화면)만 import한다 — 라운지 채팅(api/chat.ts)은 첫 화면 번들에 있어
// 길드 입장 · 신고 · 차단 코드를 여기 따로 둔다. 소켓 · 재접속은 openChat(api/chat.ts)에 joinGuildChat을 넘겨 같이 쓴다.
import type {
  ChatBlockResponse,
  ChatShareInput,
  ChatShareResponse,
  CommentReportInput,
  GuildChatTicketResponse,
} from '@offside/contracts';
import { CHAT_SOCKET_PATH } from '@offside/contracts/chat';
import type { ChatJoin } from './chat.js';
import { apiBaseUrl, apiFetch, withProfile } from './client.js';

const GUILD_CHAT = '/v1/guilds/chat';
/** 길드 채팅 입장권(길드원에게만). 내 길드 id가 함께 온다. */
export const guildChatTicket = () =>
  withProfile(() =>
    apiFetch<GuildChatTicketResponse>(`${GUILD_CHAT}/ticket`, { method: 'POST', keepCache: true }),
  );
/** 내 팀 · 선수를 길드 방에 올린다. */
export const shareToGuildChat = (input: ChatShareInput) =>
  withProfile(() =>
    apiFetch<ChatShareResponse>(`${GUILD_CHAT}/share`, {
      method: 'POST',
      body: JSON.stringify(input),
      keepCache: true,
    }),
  );
/** 길드 방 줄 신고(운영 신고 목록에 함께 올라간다). */
export const reportGuildChat = (id: string, input: CommentReportInput) =>
  withProfile(() =>
    apiFetch<undefined>(`${GUILD_CHAT}/messages/${encodeURIComponent(id)}/report`, {
      method: 'POST',
      body: JSON.stringify(input),
      keepCache: true,
    }),
  );
/** 길드 방 작성자 차단(라운지 · 댓글과 같은 차단 목록). */
export const blockGuildChatAuthor = (id: string) =>
  withProfile(() =>
    apiFetch<ChatBlockResponse>(`${GUILD_CHAT}/messages/${encodeURIComponent(id)}/block`, {
      method: 'POST',
    }),
  );
/** 길드 방 소켓 주소. */
export const guildChatSocketUrl = (guildId: string, ticket: string, base = apiBaseUrl()) =>
  `${base.replace(/^http/, 'ws')}${CHAT_SOCKET_PATH}?guild=${encodeURIComponent(guildId)}&t=${encodeURIComponent(ticket)}`;

/** 길드 입장권 실패 중 다시 시도하지 않는 사유(길드원이 아님 · 길드가 닫힘 · 프로필 없음). */
const GUILD_STOP = new Set(['GUILD_NOT_MEMBER', 'GUILD_CLOSED', 'PROFILE_REQUIRED']);

/** openChat에 넘기는 길드 방 입장. 그 밖의 실패(엣지 502 HTML · 끊김 등)는 url 없이 돌려 잠시 뒤 다시 시도하게 한다. */
export const joinGuildChat: ChatJoin = async () => {
  const r = await guildChatTicket();
  if (!r.ok) return { me: null, url: null, stop: GUILD_STOP.has(r.error.reason ?? r.error.code) };
  return { me: r.data, url: guildChatSocketUrl(r.data.guildId, r.data.ticket) };
};
