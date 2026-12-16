/**
 * T-11-015 실시간 채팅 한도·메시지 모양. zod가 없는 서브패스(`@offside/contracts/chat`)라 웹·앱 번들과 서버의
 * Durable Object가 같은 값을 쓴다. 방은 언어마다 하나다(T-11-583).
 */
import type { OwnerTier } from './owner-tier.js';
import type { DetailPos } from './positions.js';
import type { FormationId } from './owner-team.js';
import type { TeamLogo } from './team-logo.js';
import type { TeamPlayer } from './teams.js';
export const CHAT_SOCKET_PATH = '/v1/chat/ws';
export const CHAT_ROOM = 'lounge';
/** T-11-583 언어별 라운지 방. 화면 언어 방으로 들어가고 다른 방도 고를 수 있다. */
export const CHAT_ROOMS = ['ko', 'en', 'ja', 'zh'] as const;
export type ChatRoomKey = (typeof CHAT_ROOMS)[number];
export const isChatRoom = (v: unknown): v is ChatRoomKey =>
  (CHAT_ROOMS as readonly unknown[]).includes(v);
/** 방(Durable Object) 이름. 한국어 방은 예전 이름 그대로라 그동안의 대화가 이어진다. */
export const chatRoomName = (r: ChatRoomKey): string =>
  r === 'ko' ? CHAT_ROOM : `${CHAT_ROOM}:${r}`;
/** T-11-860 신고 기록(chat_reports.room)이 가리키는 방 — 언어 라운지와 길드 방(room_ref에 길드 id). */
export const CHAT_REPORT_ROOMS = [...CHAT_ROOMS, 'guild'] as const;
export type ChatReportRoom = (typeof CHAT_REPORT_ROOMS)[number];
/** T-11-860 길드 채팅방(Durable Object) 이름. 길드마다 하나, 길드원만 읽고 쓴다. */
export const guildRoomName = (guildId: string): string => `guild:${guildId}`;
export const isGuildRoomName = (name: string | null | undefined): boolean =>
  !!name?.startsWith('guild:');
/** T-11-860 길드 방이 들고 있는 기간(라운지보다 길게). */
export const GUILD_CHAT_KEEP_MS = 14 * 24 * 60 * 60 * 1000;
/** T-11-860 길드 공지(채팅 위에 고정) 최대 길이(자). */
export const GUILD_NOTICE_MAX = 100;

/**
 * T-11-860 길드 방 알림 줄(대화거리). 문장은 화면이 언어에 맞게 만든다 — 서버는 종류와 이름만 싣는다. name은 그 길드원의
 * 표시 이름(없으면 null → '구단주').
 */
export type ChatSystem =
  | { kind: 'join'; name: string | null }
  | { kind: 'leave'; name: string | null }
  | { kind: 'retire'; name: string | null; player: string | null; tier: 'legend' | 'icon' }
  | { kind: 'mission'; stage: number };
/** T-11-860 길드 공지. */
export type ChatNotice = { body: string; nickname: string; at: number };

/** 메시지 한 줄 최대 길이(자). */
export const CHAT_BODY_MAX = 200;
/** 들어오면 받는 최근 메시지 수. */
export const CHAT_HISTORY = 50;
/** 방이 들고 있는 기간. 지난 메시지는 지운다(신고된 메시지는 D1 chat_reports에 사본이 남는다). */
export const CHAT_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
/** 도배 방지 — 한 줄 쓰고 GAP_MS는 쉬고, WINDOW_MS 동안 BURST줄까지. 운영자는 제한이 없다. */
export const CHAT_GAP_MS = 1_500;
export const CHAT_WINDOW_MS = 10_000;
export const CHAT_BURST = 5;
/** 서로 다른 사람의 신고가 이만큼 쌓이면 메시지를 가린다. */
export const CHAT_REPORT_HIDE = 3;
/** 입장권 수명 — 발급받고 바로 소켓을 연다. */
export const CHAT_TICKET_MS = 60_000;
/** 운영자가 고르는 채팅 정지 기간(일). */
export const CHAT_MUTE_DAYS = [1, 7, 30] as const;

/** T-11-573 답장한 원문 앞부분(이만큼 자른다). 전체는 원문 줄에 있다. */
export const CHAT_REPLY_SNIPPET = 60;

/** T-11-573 답장한 원문. 방이 보낼 때 원문과 붙여 만든다. */
export type ChatReply = {
  id: string;
  author: string;
  nickname: string;
  admin: boolean;
  body: string;
};

/** 라운지 공유는 1분에 한 번(작성자마다). */
export const CHAT_SHARE_GAP_MS = 60_000;
/**
 * 라운지에 올린 팀 · 선수. 올린 때의 모습을 서버가 만들어 메시지에 저장한다(클라이언트가 보낸 값은 믿지 않는다).
 * 옛 앱은 이 칸을 모르고 body 문장만 그린다.
 */
export type ChatShare =
  | {
      kind: 'team';
      teamId: string;
      name: string;
      manager: string;
      formation: FormationId;
      ovr: number;
      logo: TeamLogo | null;
      record: { w: number; d: number; l: number };
      slots: { slot: DetailPos; name: string; rating: number; youth: boolean }[];
    }
  | {
      kind: 'player';
      teamId: string | null;
      teamName: string | null;
      name: string;
      player: Omit<TeamPlayer, 'raised' | 'listing'>;
      /** 올린 때 이적시장에 내놓은 선수면 그 등록. 눌러서 구매창을 연다(만 원). */
      listing?: { id: string; price: number };
    };

/**
 * T-11-652 라운지에 올린 리그 경기 기사. 옛 앱은 share의 모르는 종류를 선수 카드로 그려 멈추므로 share와 다른 칸(news)으로
 * 보낸다. 옛 앱은 이 칸을 모르고 body 문장만 그린다.
 */
export type ChatNewsShare = {
  kind: 'leagueMatch';
  season: number;
  matchId: string;
  tier: number;
  league: number;
  round: number;
  home: { teamId: string; name: string; logo: TeamLogo | null; ovr: number; goals: number };
  away: { teamId: string; name: string; logo: TeamLogo | null; ovr: number; goals: number };
};

/** 방이 보내는 메시지 한 줄. author는 작성자를 가리키는 불투명한 키다(프로필 id는 내보내지 않는다). */
export type ChatMessage = {
  id: string;
  /** epoch ms. */
  at: number;
  author: string;
  nickname: string;
  body: string;
  admin: boolean;
  /** T-11-128 보낸 사람의 지난 시즌 구단주 티어(보낸 때 기준). 옛 메시지엔 없다. */
  tier?: OwnerTier | null;
  /** T-11-150 보낸 사람의 대표 칭호(owner-title.ts id, 보낸 때 기준). 옛 메시지엔 없다. */
  title?: string | null;
  avatarId?: string | null;
  /** T-11-573 답장한 원문 id. 옛 메시지 · 보통 메시지엔 없다. */
  replyTo?: string | null;
  /** T-11-573 답장한 원문. 원문이 가려졌거나 지워졌으면 null(replyTo는 남는다). */
  reply?: ChatReply | null;
  /** 라운지에 올린 팀 · 선수. 보통 메시지엔 없다. */
  share?: ChatShare;
  /** T-11-652 라운지에 올린 리그 경기 기사. 보통 메시지엔 없다. */
  news?: ChatNewsShare;
  /** T-11-860 길드 방 알림 줄(작성자 없음). 길드 방에만 있다. */
  system?: ChatSystem;
};

/** 쓰기를 거절한 이유(보낸 사람에게만 간다). */
export type ChatRejectCode = 'readonly' | 'muted' | 'long' | 'filter' | 'rate';

/** 서버 → 클라이언트. */
export type ChatServerEvent =
  /** more(T-11-180): 이보다 이전 줄이 더 있다. 옛 방엔 없다. */
  | {
      t: 'hello';
      messages: ChatMessage[];
      online: number;
      write: boolean;
      more?: boolean;
      /** T-11-860 길드 공지(길드 방에만). */
      notice?: ChatNotice | null;
    }
  /** T-11-860 길드 공지가 바뀌었다(null이면 내렸다). */
  | { t: 'notice'; notice: ChatNotice | null }
  | { t: 'msg'; m: ChatMessage }
  | { t: 'avatar'; author: string; avatarId: string | null }
  | { t: 'hide'; id: string }
  /** 접속자 수가 바뀌었다(누가 들어오거나 나갔다). */
  | { t: 'online'; n: number }
  | { t: 'err'; code: ChatRejectCode }
  /** T-11-180 'older' 요청의 답(그 소켓에만) — before보다 이전 줄을 오래된 순으로. more가 거짓이면 더 없다. */
  | { t: 'older'; messages: ChatMessage[]; more: boolean };

/** 클라이언트 → 서버(핑은 LIVE_PING 문자열 그대로). */
export type ChatClientEvent =
  /** replyTo(T-11-573): 답장할 원문 id. 원문이 없거나 가려졌으면 보통 메시지로 올라간다. */
  | { t: 'send'; body: string; replyTo?: string }
  /** T-11-180 위로 올리면 before(메시지 id)보다 이전 줄을 CHAT_HISTORY개씩 부른다. 옛 방은 무시한다. */
  | { t: 'older'; before: string };

/** 입장권을 못 받는 이유 — login: 계정 로그인 전, nickname: 닉네임을 아직 안 정함, muted: 채팅 정지 중. */
export const CHAT_DENY_REASONS = ['login', 'nickname', 'muted'] as const;
/** T-11-944 길드 채팅 안 읽음 수의 상한(점 · 숫자 배지는 이 수에서 '99+'로 멈춘다). */
export const GUILD_CHAT_UNREAD_MAX = 99;
