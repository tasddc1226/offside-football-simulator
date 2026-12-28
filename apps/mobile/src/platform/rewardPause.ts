// T-11-998 보상형 광고가 연달아 실패해 쉬는 2분(rewarded.ts)의 상태 한 벌. 광고 버튼(ui/RewardBtn)은 모두 이것만 읽는다.
// 남은 시간은 끝나는 시각에서 매번 다시 계산하고, 앱이 다시 앞으로 오면 바로 맞춘다. 타이머는 쉬는 동안에만 하나 돈다.
// 쉬는 동안에도 SDK가 준비해 둔 광고가 있으면 볼 수 있어서(T-11-975) 단위마다 준비 여부를 같이 둔다. 광고를 꺼내지 않고
// 개수(getAvailability)와 풀 이벤트만 보며, 앱이 광고를 새로 부르지는 않는다.
import { AppState } from 'react-native';
import type { AdPool } from 'react-native-google-mobile-ads';
import { proxy } from 'valtio';
import { rewardFunnel } from './adFunnel';

/** 연속 실패 뒤 다시 부르지 않는 시간. */
export const PAUSE_MS = 2 * 60_000;

/** left: 남은 초(0이면 쉬지 않음). ready: 쉬는 동안 바로 볼 수 있는 광고가 있는 단위. */
export const rewardPause = proxy<{ left: number; ready: Record<string, boolean> }>({
  left: 0,
  ready: {},
});

let until = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
/** 이번 쉼에서 잠긴 버튼이 보인 곳(곳마다 한 번만 센다). */
const seen = new Set<string>();

export const rewardPaused = () => Date.now() < until;

function tick() {
  clearTimeout(timer);
  const ms = until - Date.now();
  if (ms <= 0) return endPause();
  rewardPause.left = Math.ceil(ms / 1000);
  // 다음 초로 넘어가는 때에 맞춘다.
  timer = setTimeout(tick, ms % 1000 || 1000);
}

export function beginPause() {
  until = Date.now() + PAUSE_MS;
  seen.clear();
  rewardPause.ready = {};
  tick();
  checkAll();
}

export function endPause() {
  clearTimeout(timer);
  until = 0;
  rewardPause.left = 0;
}

/** 다 만들어진 풀. 쉬는 동안에는 이것만 본다(만드는 중인 풀을 기다리지 않는다). */
const live = new Map<string, AdPool>();
export const livePool = (unit: string) => live.get(unit);
/** 준비 여부가 바뀐 횟수. 물어보는 사이에 이벤트가 왔으면 늦은 답을 버린다. */
const changes = new Map<string, number>();

export function setReady(unit: string, ready: boolean) {
  changes.set(unit, (changes.get(unit) ?? 0) + 1);
  if (rewardPaused()) rewardPause.ready[unit] = ready;
}

export async function checkReady(unit: string) {
  const before = changes.get(unit);
  try {
    const found = await live.get(unit)?.getAvailability();
    if (found && changes.get(unit) === before) setReady(unit, found.available);
  } catch {
    /* 모르면 그대로 둔다. */
  }
}
const checkAll = () => live.forEach((_, unit) => void checkReady(unit));

export function addPool(unit: string, pool: AdPool) {
  live.set(unit, pool);
  pool.addListener((e) => {
    if (e.type === 'available') setReady(unit, true);
    else if (e.type === 'exhausted') setReady(unit, false);
  });
  if (rewardPaused()) void checkReady(unit);
}

// 뒤에 있는 동안에는 타이머와 풀 이벤트가 멈출 수 있다.
AppState.addEventListener('change', (state) => {
  if (state !== 'active' || !until) return;
  tick();
  if (rewardPaused()) checkAll();
});

/** 잠긴 버튼이 보였다(reward_ad_locked). 쉼 한 번에 곳마다 한 번만 보낸다. */
export function noteLocked(place: Parameters<typeof rewardFunnel>[1]) {
  if (seen.has(place)) return;
  seen.add(place);
  rewardFunnel('locked', place);
}
