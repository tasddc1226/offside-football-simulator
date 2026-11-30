// ───────── 선수 화면의 작은 상태 변경 (T-11-865b) ─────────
// 은퇴 유산 · 대표 칭호 · 꾸미기는 웹 · 앱 화면이 엔진 함수를 바로 불렀다. 오늘의 커리어 판에서는 같은 변경이 입력 저널을 거쳐야
// 해서(dailyHook.ts) 여기로 모은다. 일반 커리어는 전과 같은 함수를 같은 순서로 부른다.
import { pickLegacy } from '@offside/game/legacy';
import { buyLook, buyLookRecord, setLook, wearLookRecord } from '@offside/game/look-shop';
import type { GameState, LegacyKind, LookItem } from '@offside/game/types';
import { dailyOr } from './dailyHook.js';

type LookRecord = Parameters<typeof buyLookRecord>[1];

/** 은퇴 유산 고르기(같은 것을 다시 고르면 취소). */
export function chooseLegacy(s: GameState, k: LegacyKind): void {
  dailyOr(s, { t: 'legacy', k }, () => pickLegacy(s, k));
}

/** 대표 칭호 고르기(같은 칭호를 다시 고르면 내린다). */
export function chooseTitle(s: GameState, id: string): void {
  dailyOr(s, { t: 'title', id }, () => {
    if (s.titleSel === id) delete s.titleSel;
    else s.titleSel = id;
  });
}

export const lookSet = (s: GameState, item: LookItem, value: number): boolean =>
  dailyOr(s, { t: 'lookSet', item, value }, () => setLook(s, item, value));
export const lookBuy = (s: GameState, item: LookItem, value: number): boolean =>
  dailyOr(s, { t: 'look', item, value }, () => buyLook(s, item, value));
export const lookRecordBuy = (s: GameState, r: LookRecord): boolean =>
  dailyOr(s, { t: 'lookRec', id: r.id }, () => buyLookRecord(s, r));
export const lookRecordWear = (s: GameState, r: LookRecord, on: boolean): boolean =>
  dailyOr(s, { t: 'lookWear', id: r.id, on }, () => wearLookRecord(s, r, on));
