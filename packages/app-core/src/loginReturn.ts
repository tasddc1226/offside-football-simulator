import type { BoardKey } from '@offside/contracts/board-limits';
import { loadHOF } from '@offside/game/hof-store';
import type { HofEntry } from '@offside/game/types';
import { hofStart, type AppState } from './state.js';

/** 로그인을 마치고 돌아가 다시 열 곳. 소식 글(댓글) · 내 은퇴 선수(공유). */
export type LoginReturn =
  | { board: BoardKey; postId: string | null }
  | { career: string }
  /** T-11-015 채팅 화면에서 로그인했으면 채팅으로 돌아온다. */
  | { chat: true }
  /** 이적시장 매물을 보다 로그인했으면 이적시장으로 돌아온다. */
  | { market: true }
  /** T-11-860 길드 화면에서 로그인했으면 길드로 돌아온다. */
  | { guild: true }
  | { cup: true }
  /** T-11-418 리그 화면에서 로그인했으면 리그로 돌아온다. */
  | { league: true }
  /** T-11-290 팀 프로필(스쿼드 댓글)에서 로그인했으면 그 팀 프로필로 돌아온다. */
  | { team: string }
  /** T-11-360 홈 출석 체크에서 로그인했으면 홈으로 돌아와 바로 출석한다. */
  | { home: true }
  /** T-11-898 은퇴 화면 '이 선수로 내 팀 만들기'에서 로그인했으면 내 팀 만들기 화면으로 간다. */
  | { myTeam: true };

/** 목적지가 없으면 호출한 쪽에서 친구 초대 또는 구단주 화면으로 이어간다. */
export function restoreLoginReturn(
  back: LoginReturn,
  state: Pick<AppState, 'screen' | 'teamView' | 'hof'>,
  openBoard: (board: BoardKey, postId: string | null) => void,
  openLocalLegend: (entry: HofEntry) => void,
): boolean {
  if ('board' in back) openBoard(back.board, back.postId);
  else if ('chat' in back) state.screen = 'chat';
  else if ('market' in back) state.screen = 'market';
  else if ('guild' in back) state.screen = 'guild';
  else if ('cup' in back) state.screen = 'cup';
  else if ('league' in back) state.screen = 'league';
  else if ('home' in back) state.screen = 'home';
  else if ('myTeam' in back) {
    state.teamView = 'team';
    state.screen = 'team';
  } else if ('team' in back) {
    state.hof = { ...hofStart(), tab: 'teams', team: back.team };
    state.screen = 'hof';
  } else {
    const entry = loadHOF().find((x) => x.id === back.career);
    if (!entry) return false;
    openLocalLegend(entry);
  }
  return true;
}
