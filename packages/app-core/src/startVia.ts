// T-11-856 첫 화면 번들에 실리는 nav가 쓰므로 의존 없이 따로 둔다.
/** retire_quick: 은퇴 화면 같은 조건 시작 · retire_full: 은퇴 화면에서 만들기 단계로 · home: 홈 · other: 그 밖(새로 고침 뒤 포함). */
export type StartVia = 'retire_quick' | 'retire_full' | 'home' | 'other';
let via: StartVia = 'other';
let quickKey: string | null = null;
/**
 * 만들기 화면으로 가는 길에서 부른다. 시작할 때 한 번 읽고 지운다(메모리에만 둔다, 새로 고치면 other).
 * retire_quick은 그때의 조건 키(포지션 · 세부 포지션 · 주력)를 같이 받아, 시작할 때 조건이 다르면 retire_full로 센다.
 */
export const setStartVia = (v: StartVia, key: string | null = null): void => {
  via = v;
  quickKey = v === 'retire_quick' ? key : null;
};
export const takeStartVia = (key?: string): StartVia => {
  const v =
    via === 'retire_quick' && quickKey !== null && key !== undefined && key !== quickKey
      ? 'retire_full'
      : via;
  via = 'other';
  quickKey = null;
  return v;
};
