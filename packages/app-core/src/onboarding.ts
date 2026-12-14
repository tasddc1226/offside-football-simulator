/**
 * T-11-864b 가입 3일 안 홈 '오늘 할 3가지' 카드(웹 HomeOnboarding.svelte · 앱 screens/home/HomeOnboarding.tsx 공용 규칙).
 * 단계: 선수 한 명 은퇴 → 은퇴 선수로 팀 만들기 → 랭크 경기 1번. 보상은 없다.
 *
 * - 로그인한 구단주: 출석 조회(GET /v1/attendance, 홈이 이미 부르는 5분 메모)의 onboarding으로 기간 · 단계를 정한다. 3일이 지났거나
 *   밸런스 onboardingOpen이 꺼졌으면 서버가 onboarding을 빼서 카드가 없다. 새 요청을 만들지 않는다.
 * - 로그인하지 않은 기기: 이 기기에서 (비로그인으로) 처음 홈을 본 시각부터 3일이다. 가입 3일이 지난 구단주로 확인된 기기는 옛 기기로 적는다. 처음 볼 때 은퇴 기록 · 진행 중인 세이브가 이미 있으면 새
 *   사용자가 아니라고 적어 두고 보이지 않는다. 팀 · 랭크 경기는 로그인해야 하므로 은퇴 단계만 기기 기록으로 채운다.
 * - 닫으면 이 기기에서 다시 보이지 않는다. 화면을 밀지 않게 시즌 게이지 아래 작은 카드로 둔다(T-11-669).
 */
import { loadKey, saveKey, storage } from '@offside/game/storage';
import { ONBOARD_STEPS, type OnboardStep } from './funnelEvents.js';
import type { AttendanceCard } from './api/attendance.js';

import { ONBOARD_DAYS, ONBOARD_KEY, ONBOARD_UNTIL_KEY } from './onboardSlot.js';
export { ONBOARD_DAYS, ONBOARD_KEY, ONBOARD_UNTIL_KEY, onboardLikely } from './onboardSlot.js';
const DAY = 86_400_000;

export type OnboardLocal = {
  v: 1;
  /** 이 기기에서 처음 홈을 본 시각(ISO). old = 처음 볼 때 이미 기록이 있던 기기. */
  seen: string | 'old';
  closed?: boolean;
};

export interface OnboardView {
  steps: { id: OnboardStep; done: boolean }[];
  /** 다음에 할 단계(다 했으면 null). */
  next: OnboardStep | null;
  doneN: number;
  /** 남은 날(올림, 1 이상). */
  daysLeft: number;
  /** 안내가 끝나는 시각(ms). */
  until: number;
}

/** 기기 기록을 읽고, 처음이면 적는다. hasHistory: 은퇴 기록 · 진행 중인 세이브가 이미 있는가. */
export function readOnboardLocal(
  hasHistory: boolean,
  now = new Date().toISOString(),
): OnboardLocal {
  const cur = loadKey<OnboardLocal>(ONBOARD_KEY);
  if (cur && cur.v === 1 && typeof cur.seen === 'string') return cur;
  const fresh: OnboardLocal = { v: 1, seen: hasHistory ? 'old' : now };
  saveKey(ONBOARD_KEY, fresh);
  return fresh;
}

/** 이 기기를 옛 기기로 적는다(닫기 여부는 그대로). 가입 3일이 지난 구단주가 이 기기에서 확인됐을 때. */
export function markOnboardOld(): void {
  const cur = loadKey<OnboardLocal>(ONBOARD_KEY);
  if (cur?.v === 1 && cur.seen === 'old') return;
  saveKey(ONBOARD_KEY, {
    v: 1,
    seen: 'old',
    ...(cur?.closed ? { closed: true } : {}),
  } satisfies OnboardLocal);
}

/** 카드 닫기(이 기기에서 다시 보이지 않는다). */
export function closeOnboard(): void {
  const cur = loadKey<OnboardLocal>(ONBOARD_KEY);
  saveKey(ONBOARD_KEY, { v: 1, seen: cur?.seen ?? 'old', closed: true } satisfies OnboardLocal);
}

/**
 * 지금 보일 카드. 없으면 null.
 * att: 홈 출석 응답(null = 실패 · 아직 모름 → 보이지 않는다). localRetired: 이 기기에 은퇴 기록이 있는가. open: 밸런스 onboardingOpen.
 */
export function onboardView(
  att: AttendanceCard | null,
  local: OnboardLocal | null,
  localRetired: boolean,
  open: boolean,
  now = Date.now(),
): OnboardView | null {
  if (!open || !att || local?.closed) return null;
  let until: number;
  let done: Record<OnboardStep, boolean>;
  if (att.kind === 'owner') {
    const ob = att.att.onboarding;
    if (!ob) return null;
    until = Date.parse(ob.until);
    done = { retire: ob.retire || localRetired, team: ob.team, ranked: ob.ranked };
  } else {
    if (!local || local.seen === 'old') return null;
    until = Date.parse(local.seen) + ONBOARD_DAYS * DAY;
    done = { retire: localRetired, team: false, ranked: false };
  }
  if (!(now < until)) return null;
  const steps = ONBOARD_STEPS.map((id) => ({ id, done: done[id] }));
  const next = steps.find((s) => !s.done)?.id ?? null;
  return {
    steps,
    next,
    doneN: steps.filter((s) => s.done).length,
    daysLeft: Math.max(1, Math.ceil((until - now) / DAY)),
    until,
  };
}

// ───────── T-11-900 '지금 할 1가지' ─────────
/** 가장 빨리 은퇴할 수 있는 나이(game season.ts MIN_RETIRE_AGE와 같다, onboarding.test가 고정한다). 엔진을 이 청크에 싣지 않으려고 따로 둔다. */
export const ONBOARD_RETIRE_AGE = 25;

/**
 * 진행 중인 커리어의 첫 은퇴까지 진행. 끝낸 시즌 수(n) / 빠르면 은퇴할 수 있는 시즌까지의 수(total).
 * total = 끝낸 시즌 + (25세까지 남은 해). 18세 시작이면 0/7에서 7/7까지 간다. 커리어가 없거나 끝났으면 null.
 */
export function retireProgress(
  g: { age?: unknown; career?: unknown; retired?: unknown } | null | undefined,
): { n: number; total: number } | null {
  if (!g || g.retired || typeof g.age !== 'number' || !Number.isFinite(g.age)) return null;
  const n = Array.isArray(g.career) ? g.career.length : 0;
  const total = n + Math.max(0, ONBOARD_RETIRE_AGE - Math.floor(g.age));
  return { n: Math.min(n, total), total: Math.max(1, total) };
}

/** 지금 안내가 떠 있는가(가입 · 기기 첫 방문 3일 안이고 닫지 않음). 홈 카드가 정한 값을 기억해 첫날 팝업 정리에 쓴다. */
let lastView: OnboardView | null = null;
/** 안내가 끝나는 시각(ms)을 기기에 적어 둔다. 홈 팝업(homePopup.ts)이 응답을 기다리지 않고 다음 방문부터 바로 읽는다. */
export const noteOnboardView = (v: OnboardView | null): void => {
  lastView = v;
  try {
    if (v) storage().setItem(ONBOARD_UNTIL_KEY, String(v.until));
    else storage().setItem(ONBOARD_UNTIL_KEY, '');
  } catch {
    // 저장소가 막혔으면 하루 팝업 하나 규칙 없이 원래대로(방문마다 하나) 띄운다.
  }
};
export const onboardActive = (): boolean => lastView !== null;
/** 아직 첫 팀을 만들지 않은 새 사용자(안내 중이고 팀 단계 전). 제휴 팝업을 띄우지 않는다. */
export const onboardBeforeTeam = (): boolean =>
  !!lastView && !lastView.steps.some((s) => s.id === 'team' && s.done);
