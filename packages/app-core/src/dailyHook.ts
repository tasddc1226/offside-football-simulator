// ───────── 오늘의 커리어(데일리 시드 챌린지) 입력 연결 (T-11-865b) ─────────
// 데일리 판(GameState.daily)의 상태 변경은 모두 엔진 dailyStep을 거쳐야 입력 저널에 남고 서버가 다시 돌릴 수 있다. 화면 액션
// (game-actions · 강화 · 관리 · 꾸미기 등)은 이 파일의 dailyOr로 일반 커리어 호출과 데일리 입력을 가른다. 실제 판(엔진 daily.ts ·
// 저장)은 dailyRun.ts가 판에 들어갈 때 driver로 꽂는다 — 일반 커리어만 하는 화면 묶음에 데일리 엔진이 실리지 않게 한다.
import type { DailyOp, DailyStepResult } from '@offside/game/daily';
import type { GameState, HofEntry } from '@offside/game/types';

export interface DailyDriver {
  /** 입력을 적용하고 저널에 남긴다. s는 화면이 들고 있는 상태(웹 $state 프록시 · 앱 스토어)다. */
  step(s: GameState, op: DailyOp): DailyStepResult;
  /** 진행 중인 판을 저장한다(일반 세이브 ft_save는 건드리지 않는다). */
  save(s: GameState): boolean;
  /** 판을 은퇴했다(결과를 굳혀 저장한다). */
  retired(entry: HofEntry): void;
  /** 판에서 나온다(전역 세계를 되돌린다). */
  leave(): void;
}

let driver: DailyDriver | null = null;
export const setDailyDriver = (d: DailyDriver | null): void => {
  driver = d;
};

/** 이 상태가 오늘의 커리어 판인가. */
export const isDailyRun = (s: GameState | null | undefined): boolean => !!s?.daily;

/** 데일리 판 입력. 판이 열려 있지 않으면(새로고침 직후 다시 들어가기 전 등) 던진다 — 저널 밖 변경을 막는다. */
export function dailyStepOf(s: GameState, op: DailyOp): DailyStepResult {
  if (!driver) throw new Error('daily run is not open');
  return driver.step(s, op);
}

/**
 * 열려 있는 데일리 판에서 나온다(셸이 'game' · 'dailyResult' 밖으로 갈 때). 나왔으면 true — 셸은 이어서 일반 커리어를 다시 불러온다.
 */
export function leaveDailyNow(): boolean {
  if (!driver) return false;
  driver.leave();
  return true;
}

export function dailyRetired(entry: HofEntry): void {
  driver?.retired(entry);
}

export function saveDaily(s: GameState): boolean {
  return driver?.save(s) ?? false;
}

/**
 * 데일리 판이면 op를 입력으로 넣고 엔진이 돌려준 값을, 아니면 normal()을 돌려준다. 강화 · 관리 · 경매 · 꾸미기처럼 엔진 함수 하나를
 * 부르는 화면 액션에 쓴다(엔진 daily.ts apply의 'other' 결과 v가 그 함수의 반환값이다).
 */
export function dailyOr<T>(s: GameState, op: DailyOp, normal: () => T): T {
  if (!isDailyRun(s)) return normal();
  const r = dailyStepOf(s, op);
  return (r.t === 'other' ? r.v : undefined) as T;
}
