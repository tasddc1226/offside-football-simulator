// ───────── T-11-898 은퇴 화면 → 팀 다리(웹 RetireTeamBridge.svelte · 앱 screens/retired/RetireTeamBridge.tsx 공용 규칙) ─────────
// 새 사용자는 은퇴까지 와도 팀 만들기 화면으로 넘어가지 않는다(은퇴 40% → 팀 화면 11%). 이번 시즌 팀이 없는 사람의 은퇴 첫 화면에
// '이 선수로 내 팀 만들기' 카드를 두고, 로그인이 필요한 이유를 그 자리에서 말한다. 밸런스 retireTeamBridge 0이면 지금 화면 그대로다.
// 게임 결과는 바꾸지 않는다. 서버에는 로그인한 사람의 내 팀 조회(GET /v1/owner-team, 1분 메모)만 더한다.

/** 서버 밸런스 키(@offside/contracts/balance). 1이면 켬. */
export const RETIRE_TEAM_BRIDGE_KEY = 'retireTeamBridge';
/** 이 횟수까지의 은퇴(이 기기 은퇴 기록 수)에는 카드가 '다음 선수' 버튼보다 먼저 온다. */
export const BRIDGE_FIRST_RETIRES = 3;

/** 서버 최신 밸런스 값(못 받았으면 기본값 1 = 켬). 커리어에 저장된 BAL이 아니라 latest를 읽는다. */
export const retireTeamBridgeOn = (latest: { values: Record<string, unknown> }): boolean => {
  const v = latest.values[RETIRE_TEAM_BRIDGE_KEY];
  return typeof v === 'number' && Number.isFinite(v) ? v >= 1 : true;
};

export type BridgeAccount = 'member' | 'guest' | 'unknown';
/** 로그인한 사람의 이번 시즌 팀: 있음 · 없음 · 아직 모름(조회 중 · 실패). */
export type BridgeTeam = 'has' | 'none' | 'unknown';
export type BridgeUpload = 'done' | 'pending' | 'sending' | 'rejected';
/** login: 로그인 버튼(로그인하면 팀 만들기로 이어진다) · team: 내 팀 만들기 버튼. */
export type BridgeKind = 'login' | 'team';

export interface BridgeView {
  kind: BridgeKind;
  /** 기록이 아직 서버에 올라가지 않았다(팀에 넣을 수 있게 되기 전). */
  waiting: boolean;
  /** 첫 은퇴 1~3회: 카드가 '다음 선수' 버튼보다 먼저 온다(아래 고정 줄의 '다음 선수'를 이번에는 숨긴다). */
  first: boolean;
}

/**
 * 카드를 보일지. 보이지 않으면 null.
 * - 꺼졌거나, 기록이 거절됐거나(숨김 · 검사 실패) 계정을 모르면 보이지 않는다(로그인 여부를 단정하지 않는다).
 * - 로그인하지 않았으면 로그인 카드. 로그인했으면 이번 시즌 팀이 없다고 확인됐을 때만 내 팀 만들기 카드.
 * retires: 이 기기 은퇴 기록 수(방금 은퇴한 선수 포함).
 */
export function retireTeamBridge(p: {
  on: boolean;
  account: BridgeAccount;
  team: BridgeTeam;
  upload: BridgeUpload;
  retires: number;
}): BridgeView | null {
  if (!p.on || p.upload === 'rejected' || p.account === 'unknown') return null;
  if (p.account === 'member' && p.team !== 'none') return null;
  return {
    kind: p.account === 'guest' ? 'login' : 'team',
    waiting: p.upload !== 'done',
    first: p.retires <= BRIDGE_FIRST_RETIRES,
  };
}

/** 내 팀 조회 응답 → 이번 시즌 팀 여부. 휴식기(current null)에는 새 팀을 만들 수 없으니 '있음'과 같이 다룬다. */
export function bridgeTeamOf(
  res: { current: number | null; team: unknown } | null | undefined | 'error',
): BridgeTeam {
  if (!res || res === 'error') return 'unknown';
  if (res.current === null) return 'has';
  return res.team ? 'has' : 'none';
}
