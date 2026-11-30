// T-11-015 실시간 채팅(라운지). 화면을 열면 입장권을 받아(쓸 수 없으면 읽기만) 소켓을 열고, 닫으면 끊는다.
// 끊기면 2초부터 두 배씩 최대 1분까지 기다렸다가 새 입장권으로 다시 붙는다(입장권은 한 번만 쓴다).
// 타입은 type-only import라 번들에 zod가 들어가지 않는다.
import type {
  AdminChatReport,
  AdminChatReportList,
  AdminChatReportResolve,
  ChatBlockListResponse,
  ChatBlockResponse,
  ChatMuteInput,
  ChatOwnerResponse,
  ChatShareInput,
  ChatShareResponse,
  ChatTicketResponse,
  CommentReportInput,
  GuildChatTicketResponse,
} from '@offside/contracts';
import {
  CHAT_BODY_MAX,
  CHAT_HISTORY,
  type CHAT_MUTE_DAYS,
  CHAT_SOCKET_PATH,
  isChatRoom,
  type ChatClientEvent,
  type ChatRoomKey,
  type ChatMessage,
  type ChatNotice,
  type ChatRejectCode,
  type ChatServerEvent,
} from '@offside/contracts/chat';
import { LIVE_PING, LIVE_PING_SEC } from '@offside/contracts/polling';
import { storage } from '@offside/game/storage';
import { kstParts } from '../boardText.js';
import { getLocale } from '../i18n/core.js';
import { chatRejectText } from '../i18n/ko/chatReject.js';
import { apiBaseUrl, apiFetch, cachedGet, withProfile } from './client.js';

export type {
  AdminChatReport,
  ChatMessage,
  ChatNotice,
  ChatRejectCode,
  ChatRoomKey,
  ChatTicketResponse,
};

/** T-11-860 들어갈 방: 언어 방(라운지) 또는 내 길드 방. */
export type ChatTarget = ChatRoomKey | 'guild';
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

const ROOM_KEY = 'ft_chat_room';
/** T-11-583 들어갈 언어 방. 고른 방이 없으면 화면 언어 방이다(이 기기에만 기억한다). */
export function currentChatRoom(): ChatRoomKey {
  try {
    const saved = storage().getItem(ROOM_KEY);
    if (isChatRoom(saved)) return saved;
  } catch {
    /* 저장소가 막혀 있으면 화면 언어 방. */
  }
  const locale = getLocale();
  return isChatRoom(locale) ? locale : 'ko';
}
/** 방을 고른다. 열린 소켓은 부르는 쪽이 닫고 새로 연다. */
export function setChatRoom(room: ChatRoomKey) {
  try {
    storage().setItem(ROOM_KEY, room);
  } catch {
    /* 기억하지 못해도 이번 화면에서는 고른 방으로 붙는다. */
  }
}
const inRoom = (room: ChatRoomKey) => `room=${room}`;

export const chatTicket = (room: ChatRoomKey = currentChatRoom()) =>
  withProfile(() =>
    apiFetch<ChatTicketResponse>(`/v1/chat/ticket?${inRoom(room)}`, {
      method: 'POST',
      keepCache: true,
    }),
  );
/** 내 팀 · 선수를 라운지에 올린다. 메시지는 소켓으로 온다. */
export const shareToChat = (input: ChatShareInput, room: ChatRoomKey = currentChatRoom()) =>
  withProfile(() =>
    apiFetch<ChatShareResponse>(`/v1/chat/share?${inRoom(room)}`, {
      method: 'POST',
      body: JSON.stringify(input),
      keepCache: true,
    }),
  );
/** 메시지 신고 — 여럿이 신고하면 모두의 화면에서 가려진다. */
export const reportChat = (
  id: string,
  input: CommentReportInput,
  room: ChatRoomKey = currentChatRoom(),
) =>
  withProfile(() =>
    apiFetch<undefined>(`/v1/chat/messages/${id}/report?${inRoom(room)}`, {
      method: 'POST',
      body: JSON.stringify(input),
      keepCache: true,
    }),
  );
/** 작성자 차단(게시판 댓글 차단과 같은 목록) — 그 사람의 메시지가 내 화면에서 빠진다. */
export const blockChatAuthor = (id: string, room: ChatRoomKey = currentChatRoom()) =>
  withProfile(() =>
    apiFetch<ChatBlockResponse>(`/v1/chat/messages/${id}/block?${inRoom(room)}`, {
      method: 'POST',
    }),
  );
/** T-11-167 내가 차단한 사람 — 채팅의 차단 목록을 열 때만 부른다. 푸는 건 게시판과 같은 unblock(boards.ts)이다. */
export const fetchChatBlocks = () =>
  withProfile(() => cachedGet<ChatBlockListResponse>('/v1/chat/blocks', 60_000));
/** T-11-344 작성자의 구단주 프로필(가장 최근 팀 id) — 사용자 창에서 '프로필 보기'를 누를 때만 부른다. */
export const fetchChatOwner = (id: string, room: ChatRoomKey = currentChatRoom()) =>
  cachedGet<ChatOwnerResponse>(`/v1/chat/messages/${id}/owner?${inRoom(room)}`, 600_000);
export const adminHideChat = (id: string, room: ChatRoomKey = currentChatRoom()) =>
  apiFetch<undefined>(`/v1/admin/chat/messages/${id}/hide?${inRoom(room)}`, {
    method: 'POST',
    keepCache: true,
  });
export const adminMuteChat = (
  id: string,
  input: ChatMuteInput,
  room: ChatRoomKey = currentChatRoom(),
) =>
  apiFetch<undefined>(`/v1/admin/chat/messages/${id}/mute?${inRoom(room)}`, {
    method: 'POST',
    body: JSON.stringify(input),
    keepCache: true,
  });

/** 처리하지 않은 채팅 신고(운영자). */
export const fetchChatReports = () => apiFetch<AdminChatReportList>('/v1/admin/chat/reports');
export const resolveChatReport = (input: AdminChatReportResolve) =>
  apiFetch<undefined>('/v1/admin/chat/reports/resolve', {
    method: 'POST',
    body: JSON.stringify(input),
    keepCache: true,
  });
/** 신고 처리 방법 — 가리기, 기각, 또는 정지 일수. */
export type ChatReportAction = 'hide' | 'dismiss' | (typeof CHAT_MUTE_DAYS)[number];
/** 신고 하나를 처리한다. 성공 여부와 알릴 문구(실패면 오류 문구)를 돌려준다. */
export async function resolveChatReportAs(it: AdminChatReport, action: ChatReportAction) {
  const mute = typeof action === 'number';
  const r = await resolveChatReport(
    mute
      ? { messageId: it.messageId, action: 'mute', days: action }
      : { messageId: it.messageId, action },
  );
  if (!r.ok) return { ok: false, text: r.error.message };
  const text = mute
    ? `${it.nickname}님을 ${action}일 정지했어요`
    : action === 'hide'
      ? '메시지를 가렸어요'
      : '신고를 기각했어요';
  return { ok: true, text };
}

/** 방이 내 줄을 거절한 이유(웹·앱 같은 문구). 읽을 때 지금 언어로 고른다. */
export const CHAT_REJECT_TEXT: Record<ChatRejectCode, string> = {
  get readonly() {
    return chatRejectText.rejectReadonly;
  },
  get muted() {
    return chatRejectText.rejectMuted;
  },
  get long() {
    return chatRejectText.rejectLong({ max: CHAT_BODY_MAX });
  },
  get filter() {
    return chatRejectText.rejectFilter;
  },
  get rate() {
    return chatRejectText.rejectRate;
  },
};
/** 메시지 옆 시각(KST HH:MM). */
export const chatTime = (at: number) => kstParts(new Date(at).toISOString()).time;
/** 정지 안내 문장. */
export function chatMutedText(until: string | null) {
  const p = until ? kstParts(until) : null;
  return p
    ? chatRejectText.mutedUntil({ until: `${p.day} ${p.time}` })
    : chatRejectText.mutedNotice;
}

export const chatSocketUrl = (
  ticket: string | null,
  room: ChatRoomKey = 'ko',
  base = apiBaseUrl(),
) =>
  `${base.replace(/^http/, 'ws')}${CHAT_SOCKET_PATH}?${inRoom(room)}${ticket ? `&t=${encodeURIComponent(ticket)}` : ''}`;

/** 화면에 그리는 채팅 상태. */
export type ChatView = {
  /** closed(T-11-860): 길드 방에서 나왔거나 길드원이 아니다 — 다시 붙지 않는다. */
  status: 'connecting' | 'open' | 'retrying' | 'closed';
  messages: ChatMessage[];
  online: number;
  write: boolean;
  /** 입장권 응답 — 내 작성자 키·닉네임·운영자 여부·못 쓰는 이유. 받지 못했으면 null. */
  me: ChatTicketResponse | null;
  /** T-11-180 위로 올리면 더 부를 이전 줄이 있다. */
  more: boolean;
  /** T-11-180 이전 줄을 부르는 중. */
  loadingOlder: boolean;
  /** T-11-860 길드 방 공지(라운지는 늘 null). */
  notice: ChatNotice | null;
};
export const EMPTY_CHAT: ChatView = {
  status: 'connecting',
  messages: [],
  online: 0,
  write: false,
  me: null,
  more: false,
  loadingOlder: false,
  notice: null,
};
/** 화면에 들고 있는 최대 줄 수(오래된 줄부터 버린다). 이전 줄은 이만큼 찼으면 더 부르지 않는다. */
const KEEP = 300;

/**
 * skip이 참인 줄은 빼고, T-11-573 답장의 원문이 skip 대상(차단한 작성자·내가 신고한 줄)이면 원문을 비운다.
 * 바뀐 게 없으면 같은 배열을 돌려준다.
 */
export function cleanChat(
  messages: ChatMessage[],
  skip: (m: Pick<ChatMessage, 'id' | 'author'>) => boolean,
): ChatMessage[] {
  let changed = false;
  const out = messages.flatMap((m) => {
    if (skip(m)) return ((changed = true), []);
    if (m.reply && skip(m.reply)) return ((changed = true), [{ ...m, reply: null }]);
    return [m];
  });
  return changed ? out : messages;
}

/** 서버 이벤트 하나를 반영한 새 상태. skip이 참인 줄(차단한 작성자·내가 신고한 줄)은 넣지 않는다. */
export function applyChat(
  view: ChatView,
  e: ChatServerEvent,
  skip: (m: Pick<ChatMessage, 'id' | 'author'>) => boolean,
): ChatView {
  switch (e.t) {
    case 'hello': {
      // T-11-180 다시 붙으면 최근 줄은 새로 받고, 위로 올려 불러 둔 그 이전 줄은 남긴다(겹치는 줄은 id로 뺀다).
      const first = e.messages[0]?.at ?? Infinity;
      const fresh = new Set(e.messages.map((m) => m.id));
      const kept = view.messages.filter((m) => m.at <= first && !fresh.has(m.id));
      return {
        ...view,
        status: 'open',
        messages: [...kept, ...cleanChat(e.messages, skip)].slice(-KEEP),
        online: e.online,
        write: e.write,
        more: kept.length ? view.more : (e.more ?? e.messages.length >= CHAT_HISTORY),
        loadingOlder: false,
        notice: e.notice ?? null,
      };
    }
    case 'older': {
      const have = new Set(view.messages.map((m) => m.id));
      const add = cleanChat(e.messages, skip).filter((m) => !have.has(m.id));
      // 한 페이지가 통째로 빠지면(차단한 작성자뿐) 맨 위 줄이 그대로라 같은 페이지를 다시 부르게 되니 멈춘다.
      const more = e.more && add.length > 0;
      return {
        ...view,
        messages: [...add, ...view.messages],
        more,
        loadingOlder: false,
      };
    }
    case 'msg':
      return skip(e.m)
        ? view
        : { ...view, messages: [...view.messages, ...cleanChat([e.m], skip)].slice(-KEEP) };
    case 'avatar':
      return {
        ...view,
        messages: view.messages.map((m) =>
          m.author === e.author ? { ...m, avatarId: e.avatarId } : m,
        ),
      };
    case 'online':
      return { ...view, online: e.n };
    case 'notice':
      return { ...view, notice: e.notice };
    case 'hide':
      // T-11-573 가린 줄을 인용한 답장은 원문을 비운다.
      return { ...view, messages: cleanChat(view.messages, (m) => m.id === e.id) };
    case 'err':
      return e.code === 'muted' ? { ...view, write: false } : view;
    default:
      // T-11-573 나중에 생길 이벤트는 무시한다(모르는 이벤트로 상태가 비지 않게).
      return view;
  }
}

// app-core는 DOM 타입 없이 빌드한다 — liveSocket.ts와 같은 최소 소켓 모양.
interface Sock {
  onopen: (() => void) | null;
  onmessage: ((m: { data: unknown }) => void) | null;
  onclose: ((e?: { code?: number }) => void) | null;
  send(data: string): void;
  close(): void;
}
const g = globalThis as { WebSocket?: new (url: string) => Sock };

const RETRY_MIN_MS = 2_000;
const RETRY_MAX_MS = 60_000;

export type ChatSession = {
  /** 한 줄 보낸다. replyTo(T-11-573)는 답장할 원문 id. 소켓이 열려 있지 않으면 false. */
  send(body: string, replyTo?: string | null): boolean;
  /** T-11-180 맨 위 줄보다 이전 줄을 부른다. 더 없거나 부르는 중이거나 KEEP만큼 찼으면 부르지 않는다. */
  older(): void;
  /** 차단한 작성자의 줄을 지금 화면에서 빼고, 앞으로 오는 줄도 뺀다. */
  block(author: string): void;
  /** 차단을 푼 작성자의 줄을 앞으로 다시 받는다(이미 뺀 줄은 다시 붙을 때 돌아온다). */
  unblock(author: string): void;
  /** 내가 신고한 줄을 화면에서 뺀다(다시 붙어도 빠진다). */
  drop(id: string): void;
  close(): void;
};

/**
 * 채팅방에 붙는다. 상태가 바뀔 때마다 onChange, 내 줄이 거절되면 onReject를 부른다. restore는 거절된 줄 —
 * 고쳐 다시 보낼 수 있을 때만(정지·읽기 전용이 아니면) 준다. room(T-11-583)은 세션 동안 바꾸지 않는다 —
 * 다른 방으로 가려면 닫고 새로 연다. room이 'guild'(T-11-860)면 내 길드 방에 붙는다 — 입장권을 받지 못하거나(길드원 아님)
 * 방이 나를 내보내면(탈퇴 · 추방, 4003) status 'closed'로 멈춘다.
 */
/** 길드 입장권 실패 중 다시 시도하지 않는 사유. */
const GUILD_STOP = new Set(['GUILD_NOT_MEMBER', 'GUILD_CLOSED', 'PROFILE_REQUIRED']);

export function openChat(
  onChange: (v: ChatView) => void,
  onReject: (code: ChatRejectCode, restore: string | null) => void = () => {},
  room: ChatTarget = currentChatRoom(),
): ChatSession {
  let view = EMPTY_CHAT;
  /** 보냈지만 아직 방에서 돌아오지 않은 줄. */
  let pending = '';
  let blocked = new Set<string>();
  const dropped = new Set<string>();
  const skip = (m: Pick<ChatMessage, 'id' | 'author'>) =>
    blocked.has(m.author) || dropped.has(m.id);
  const refilter = () => set({ ...view, messages: cleanChat(view.messages, skip) });
  let ws: Sock | null = null;
  let ping: ReturnType<typeof setInterval> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let wait = RETRY_MIN_MS;
  let stopped = false;
  const set = (next: ChatView) => {
    view = next;
    onChange(view);
  };

  const open = async () => {
    const WS = g.WebSocket;
    if (stopped || !WS) return;
    const guild = room === 'guild';
    const r = guild ? await guildChatTicket() : await chatTicket(room);
    if (stopped) return;
    const me = r.ok ? r.data : null;
    if (me) {
      blocked = new Set([...blocked, ...me.blocked]);
      for (const id of me.reported) dropped.add(id);
    }
    if (guild && !r.ok) {
      // 길드원이 아니거나 길드가 닫혔으면 멈추고, 그 밖의 실패(엣지 502 HTML · 끊김 등)는 잠시 뒤 다시.
      if (GUILD_STOP.has(r.error.reason ?? r.error.code)) {
        stopped = true;
        set({ ...view, me, status: 'closed' });
        return;
      }
      set({ ...view, status: 'retrying' });
      retry = setTimeout(() => void open(), wait);
      wait = Math.min(wait * 2, RETRY_MAX_MS);
      return;
    }
    set({ ...view, me, status: view.status === 'open' ? 'retrying' : view.status });
    const gt = guild ? (me as GuildChatTicketResponse) : null;
    const sock = new WS(
      gt
        ? guildChatSocketUrl(gt.guildId, gt.ticket)
        : chatSocketUrl(me?.ticket ?? null, room as ChatRoomKey),
    );
    ws = sock;
    sock.onopen = () => {
      wait = RETRY_MIN_MS;
      ping = setInterval(() => sock.send(LIVE_PING), LIVE_PING_SEC * 1000);
    };
    sock.onmessage = (m) => {
      if (typeof m.data !== 'string' || !m.data.startsWith('{')) return; // pong
      let e: ChatServerEvent;
      try {
        e = JSON.parse(m.data) as ChatServerEvent;
      } catch {
        return;
      }
      if (e.t === 'msg' && e.m.author === view.me?.author) pending = '';
      set(applyChat(view, e, skip));
      if (e.t === 'err') {
        onReject(e.code, pending && e.code !== 'muted' && e.code !== 'readonly' ? pending : null);
        pending = '';
      }
    };
    sock.onclose = (ev) => {
      clearInterval(ping);
      ws = null;
      if (stopped) return;
      if (ev?.code === 4003) {
        stopped = true;
        set({ ...view, status: 'closed', write: false });
        return;
      }
      set({ ...view, status: 'retrying' });
      retry = setTimeout(() => void open(), wait);
      wait = Math.min(wait * 2, RETRY_MAX_MS);
    };
  };

  void open();
  return {
    send(body, replyTo) {
      if (!ws || view.status !== 'open') return false;
      ws.send(
        JSON.stringify({
          t: 'send',
          body,
          ...(replyTo ? { replyTo } : {}),
        } satisfies ChatClientEvent),
      );
      pending = body;
      return true;
    },
    older() {
      const top = view.messages[0];
      if (!ws || view.status !== 'open' || !view.more || view.loadingOlder || !top) return;
      if (view.messages.length >= KEEP) return;
      ws.send(JSON.stringify({ t: 'older', before: top.id } satisfies ChatClientEvent));
      set({ ...view, loadingOlder: true });
    },
    block(author) {
      blocked = new Set([...blocked, author]);
      refilter();
    },
    unblock(author) {
      blocked = new Set([...blocked].filter((a) => a !== author));
    },
    drop(id) {
      dropped.add(id);
      refilter();
    },
    close() {
      stopped = true;
      clearInterval(ping);
      clearTimeout(retry);
      if (ws) {
        ws.onclose = null;
        ws.close();
        ws = null;
      }
    },
  };
}
