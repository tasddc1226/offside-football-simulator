// T-11-423 홈 팝업은 한 방문(앱 실행)에 하나만 띄운다(iOS는 Modal 두 개를 함께 띄우지 못하고, 웹도 두 장이 겹치면 닫기가 헷갈린다).
// T-11-423c 저절로 뜨는 창은 출석 → 컵 우승 → 제휴 순서로 자리를 잡는다. 뒤 순서 창은 앞 순서 창이 띄울지 정할 때까지(응답이
// 늦으면 TURN_WAIT_MS까지) 기다린다. 이용 분석 동의 창은 이 순서보다 앞이라 각 창이 따로 확인한다.
import { storage } from '@offside/game/storage';

export type HomePopupKind = 'attendance' | 'cup' | 'partner';
const ORDER: readonly HomePopupKind[] = ['attendance', 'cup', 'partner'];
export const TURN_WAIT_MS = 3000;

let taken = false;
const settled = new Set<HomePopupKind>();
const waiters = new Set<() => void>();
const notify = () => [...waiters].forEach((f) => f());

/** 앞 순서 창이 모두 띄울지 정했거나 자리가 이미 찼을 때까지 기다린다(최대 waitMs). */
export function homePopupTurn(kind: HomePopupKind, waitMs = TURN_WAIT_MS): Promise<void> {
  const ahead = ORDER.slice(0, ORDER.indexOf(kind));
  const ready = () => taken || ahead.every((k) => settled.has(k));
  if (ready()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      waiters.delete(check);
      resolve();
    };
    const check = () => ready() && done();
    const timer = setTimeout(done, waitMs);
    waiters.add(check);
  });
}

/** 이번 방문에는 이 창을 저절로 띄우지 않는다고 알린다(뒤 순서 창이 더 기다리지 않는다). */
export function passHomePopup(kind: HomePopupKind): void {
  settled.add(kind);
  notify();
}

// T-11-900 첫날 팝업 정리. 새 사용자 안내(onboarding.ts, 가입 · 기기 첫 방문 3일)가 떠 있는 동안은 방문마다가 아니라 하루(KST)에
// 하나만 저절로 띄운다. 안내 끝 시각은 홈 카드가 기기에 적어 둔 값(ft_onboard_until)이라 응답을 기다리지 않는다. 마지막으로 띄운
// 날은 늘 적어 두어, 첫 방문에 안내를 알기 전에 띄운 창도 그날의 하나로 센다.
export const HOME_POPUP_DAY_KEY = 'ft_home_popup_day';
const ONBOARD_UNTIL_KEY = 'ft_onboard_until';
const kstDay = (now: number) => new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
function read(key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}
/** 새 사용자 안내 중이라 하루 하나 규칙을 쓰는가. */
export function homePopupDailyCap(now = Date.now()): boolean {
  const until = Number(read(ONBOARD_UNTIL_KEY));
  return Number.isFinite(until) && now < until;
}

/** 이번 방문의 홈 팝업 자리를 잡는다. 이미 다른 창이 잡았으면 false. 차례는 homePopupTurn으로 먼저 기다린다. */
export function claimHomePopup(kind: HomePopupKind, now = Date.now()): boolean {
  const ok = !taken && !(homePopupDailyCap(now) && read(HOME_POPUP_DAY_KEY) === kstDay(now));
  taken = true;
  passHomePopup(kind);
  if (ok) {
    try {
      storage().setItem(HOME_POPUP_DAY_KEY, kstDay(now));
    } catch {
      // 저장소가 막혔으면 방문마다 하나(원래 규칙)로 남는다.
    }
  }
  return ok;
}

/** 테스트용. */
export function resetHomePopup(): void {
  taken = false;
  settled.clear();
  waiters.clear();
}
