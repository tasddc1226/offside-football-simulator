// T-11-967 채팅 방 고르기 · 빈 화면 상태. 웹 첫 화면(홈 알림 점 · 채팅 상태)이 이것만 쓰고, 소켓 코드(api/chat.ts openChat)는
// 채팅이 실제로 붙을 때 불러온다(첫 화면 번들 예산). api/chat.ts가 같은 이름으로 다시 내보낸다.
import type { ChatTicketResponse } from '@offside/contracts';
import {
  isChatRoom,
  type ChatMessage,
  type ChatNotice,
  type ChatRoomKey,
} from '@offside/contracts/chat';
import { storage } from '@offside/game/storage';
import { getLocale } from '../i18n/core.js';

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
