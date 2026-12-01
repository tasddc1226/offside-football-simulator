// T-11-545 선수 만들기에서 무료로 고르는 외형(피부 · 머리색 · 머리 모양). 고르지 않은 항목은 커리어 ID로 정하는 기본 모습이다.
// 고른 항목은 꾸미기 가게(look-shop.ts)에서 산 것으로 쳐서 다시 팔지 않고, 커리어 중에 다른 모양으로 무료로 바꿀 수 있다.
// newGame(engine.ts)이 읽어 첫 화면 청크에 실리므로 꾸미기 표(look.ts · avatar-look)를 가져오지 않고 선택지 수만 적는다.
// 두 표와 같은지는 look.test.ts가 본다.
import { hashStr } from './hash.js';
import type { LookState } from './types.js';

export const CREATE_LOOK_ITEMS = ['skin', 'hair', 'style'] as const;
export type CreateLookItem = (typeof CREATE_LOOK_ITEMS)[number];
export type CreateLook = Partial<Record<CreateLookItem, number>>;

/** 선택지 수(look.ts LOOK_ITEMS options). */
export const CREATE_LOOK_OPTIONS = { skin: 8, hair: 15, style: 15 } as const satisfies Record<
  CreateLookItem,
  number
>;
/** 만들기에서 뺄 값: 머리색 12(발롱도르 금빛)는 기록 아이템이다(look-shop.ts LOOK_RECORDS). */
const CREATE_LOOK_SKIP: Partial<Record<CreateLookItem, number>> = { hair: 12 };

/** 만들기에서 고를 수 있는 값인가(기록 아이템 값은 칭호를 얻어야 산다). */
export const createLookValue = (item: CreateLookItem, v: number): boolean =>
  Number.isInteger(v) && v >= 0 && v < CREATE_LOOK_OPTIONS[item] && v !== CREATE_LOOK_SKIP[item];

// ───────── T-11-867 새 선수 기본 외형 v2 ─────────
// 예전 기본(avatar.ts lookOf, 피부 4 × 머리색 5 × 머리 모양 4 = 80가지)은 18명 스쿼드에 같은 머리통이 거의 늘 생겼다.
// 새 선수는 자연 피부 8 · 자연 머리색 7 · 머리 모양 15에서 가중으로 뽑아 newGame이 look.base에 굳힌다. 옛 선수 외형은 그대로다.
// 커리어 ID 해시로만 정하고 게임 RNG는 쓰지 않는다. [값, 가중치] 순서를 바꾸면 아직 만들지 않은 선수만 달라진다.
const V2_SKINS: readonly (readonly [number, number])[] = [
  [0, 5],
  [1, 5],
  [2, 4],
  [3, 3],
  [4, 2],
  [5, 2],
  [6, 4],
  [7, 3],
];
// 검정 · 짙은 갈색이 흔하게. 파랑 · 분홍 같은 꾸미기 색과 은빛은 기본에 나오지 않는다.
const V2_HAIRS: readonly (readonly [number, number])[] = [
  [0, 6],
  [14, 4],
  [1, 4],
  [13, 2],
  [2, 2],
  [3, 1],
  [4, 1],
];
// look.ts LOOK_STYLES 순서. 완전 민머리 · 삭발은 드물게.
const V2_STYLES: readonly (readonly [number, number])[] = [
  [0, 6],
  [1, 4],
  [2, 4],
  [3, 2],
  [4, 4],
  [5, 4],
  [6, 2],
  [7, 2],
  [8, 4],
  [9, 1],
  [10, 1],
  [11, 2],
  [12, 3],
  [13, 2],
  [14, 3],
];
function weighted(table: readonly (readonly [number, number])[], h: number): number {
  let r = h % table.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of table) {
    if (r < w) return v;
    r -= w;
  }
  return table[0]![0];
}
/** 새 선수 기본 외형(선택지 번호). 같은 ID는 언제나 같은 값이다. */
export function defaultLookV2(cid: string): NonNullable<LookState['base']> {
  return {
    skin: weighted(V2_SKINS, hashStr(`avatar2:${cid}:s`)),
    hair: weighted(V2_HAIRS, hashStr(`avatar2:${cid}:h`)),
    style: weighted(V2_STYLES, hashStr(`avatar2:${cid}:y`)),
  };
}

/**
 * 만들기에서 고른 외형 → 새 커리어의 꾸미기 상태. 고른 항목은 산 것으로 친다.
 * base(T-11-867 기본 외형 v2)를 주면 고르지 않은 항목은 그 값으로 그린다. base도 고른 것도 없으면 undefined(옛 기본 모습).
 */
export function createLookState(
  pick: CreateLook | null | undefined,
  base?: LookState['base'],
): LookState | undefined {
  const items = CREATE_LOOK_ITEMS.filter((k) => {
    const v = pick?.[k];
    return v !== undefined && createLookValue(k, v);
  });
  if (!items.length && !base) return undefined;
  return {
    owned: [...items],
    pick: Object.fromEntries(items.map((k) => [k, pick![k]!])),
    ...(base && { base: { ...base } }),
  };
}
