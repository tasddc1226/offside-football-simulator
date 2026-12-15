// T-11-142 받은 친구 신청 수 — 하단 '구단주' 탭 · 구단주 '내 팀' · 내 팀 '경기' 탭 · '친구' 버튼의 점. 첫 화면 번들에 들어가니
// 타입만 import한다. 구단주 화면(팀·친구)을 한 번이라도 연 기기만 묻는다 — 로그인하지 않은 방문자는 요청하지 않는다.
import type { FriendPendingResponse } from '@offside/contracts';
import { latestBalance, subscribeLatestBalance } from '@offside/game/balance';
import { storage } from '@offside/game/storage';
import { cachedGet, hasSessionHint, invalidateApiCache, type ApiResult } from './client.js';

const OWNER_HINT = 'ft_owner';
const PATH = '/v1/friends/pending';
/** 앱을 다시 열 때마다 부르지 않게 5분 메모. */
export const FRIEND_PENDING_MS = 5 * 60_000;

function ownerHint() {
  return ownerHintState() === true;
}
/** T-11-275 구단주 표시: true(구단주로 확인) · false(로그인 필요로 확인) · null(아직 모름). */
export function ownerHintState(): boolean | null {
  try {
    const v = storage().getItem(OWNER_HINT);
    return v === '1' ? true : v === '0' ? false : null;
  } catch {
    return false;
  }
}
/** T-11-275 홈 선물을 받은(또는 이미 받은 것으로 확인한) 선물 id. 로그아웃하면 지워 다른 계정이 다시 묻게 한다. */
export const GIFT_HINT = 'ft_gift';
/** 구단주 표시를 남기거나(팀·친구를 불러옴) 지운다(로그인 필요 · 로그아웃). 그대로면 쓰지 않는다. */
export function noteOwner(on: boolean) {
  if (ownerHintState() === on) return;
  try {
    storage().setItem(OWNER_HINT, on ? '1' : '0');
    if (!on) storage().setItem(GIFT_HINT, '');
  } catch {
    // 저장소를 못 쓰면 점을 띄우지 않는다.
  }
}

/** T-11-388 '로그인 필요'로 남은 표시를 '모름'으로 되돌려 홈 선물 · 출석을 한 번 다시 묻게 한다. 구단주에게만 가는 푸시로
 *  홈을 열었을 때 부른다(로그인 전에 남은 표시가 로그인한 뒤에도 카드를 막지 않게). */
export function recheckOwner() {
  if (ownerHintState() !== false) return;
  try {
    storage().setItem(OWNER_HINT, '');
  } catch {
    // 저장소를 못 쓰면 그대로 둔다.
  }
}

/** 구단주 화면 응답(팀·친구)을 보고 표시를 남긴 뒤 그대로 돌려준다. */
export async function withOwnerHint<T>(p: Promise<ApiResult<T>>): Promise<ApiResult<T>> {
  const r = await p;
  if (r.ok) noteOwner(true);
  else if (r.error.reason === 'GOOGLE_LOGIN_REQUIRED') noteOwner(false);
  return r;
}

/**
 * T-11-950 신규 환영 길드 추천(밸런스 guildOpen · guildWelcome)이 켜져 있으면 같은 조회에 `?welcome=1`을 붙여 첫 구단주 팀 시각을
 * 함께 받는다. 꺼져 있으면 옛 경로 그대로라 서버가 쿼리를 더 하지 않는다.
 */
export function pendingPath(): string {
  const v = latestBalance().values;
  return v.guildOpen >= 1 && v.guildWelcome >= 1 ? `${PATH}?welcome=1` : PATH;
}

/** 앱을 연 직후 밸런스를 아직 못 받았으면 이만큼까지 기다린 뒤 경로를 고른다(같은 조회를 두 번 부르지 않게). */
export const PENDING_BALANCE_WAIT_MS = 1500;
function balanceKnown(): Promise<void> {
  if (latestBalance().v > 0) return Promise.resolve();
  return new Promise((done) => {
    const finish = () => {
      clearTimeout(timer);
      off();
      done();
    };
    const off = subscribeLatestBalance(finish);
    const timer = setTimeout(finish, PENDING_BALANCE_WAIT_MS);
  });
}

let last = 0;
/**
 * T-11-944 받은 친구 신청 수와 길드 채팅 안 읽음 수(같은 조회 하나). 구단주가 아닌 기기·실패면 둘 다 0.
 * T-11-950 firstTeamAt: 첫 구단주 팀 시각(팀이 없으면 null). 묻지 않았거나 길드원 · 실패면 undefined.
 */
export type PendingCounts = { friendReq: number; guildChat: number; firstTeamAt?: string | null };
/** 받은 신청 수 · 길드 채팅 안 읽음 수. fresh면 메모를 비우고 다시 받는다(푸시를 받았을 때). 신청 수가 바뀌면 친구 목록 메모도
 *  비운다 — 점을 따라 들어간 친구 화면이 신청 전 목록을 보이지 않게. */
export async function pendingCounts(fresh = false): Promise<PendingCounts> {
  if (!hasSessionHint() || !ownerHint()) return { friendReq: 0, guildChat: 0 };
  if (fresh) invalidateApiCache(PATH);
  await balanceKnown();
  const r = await cachedGet<FriendPendingResponse>(pendingPath(), FRIEND_PENDING_MS);
  const n = r.ok ? r.data.received : 0;
  // '/v1/friends' 아래 메모(이 조회 포함)를 함께 비운다 — 수가 바뀔 때만이라 다음 확인에서 한 번 더 받는 정도다.
  if (r.ok && n !== last) invalidateApiCache('/v1/friends');
  last = n;
  return {
    friendReq: n,
    guildChat: r.ok ? (r.data.guildChat ?? 0) : 0,
    ...(r.ok && r.data.firstTeamAt !== undefined ? { firstTeamAt: r.data.firstTeamAt } : {}),
  };
}
/** 받은 신청 수만(옛 호출부). */
export const pendingFriendRequests = async (fresh = false): Promise<number> =>
  (await pendingCounts(fresh)).friendReq;
/** T-11-944 길드 채팅을 열었다 — 다음 확인이 메모가 아니라 서버의 새 수를 받게 한다(점은 부르는 쪽이 바로 끈다). */
export const guildChatSeen = (): void => invalidateApiCache(PATH);

/** T-11-944 배지 숫자(상한에서 '99+'). 0이면 null. */
export const unreadBadge = (n: number, max = 99): string | null =>
  n <= 0 ? null : n >= max ? `${max}+` : String(n);
