// T-11-970 그날 선수의 포지션만 뽑는 가벼운 부분. 홈 칸이 후보 생성 엔진(daily-player) 없이 포지션을 보여 줄 때 쓴다. daily-player도 같은
// 수열의 첫 값으로 여기서 뽑으므로 홈 칸과 소개 화면의 포지션은 늘 같다. 바꾸면 그날 선수가 달라지므로 ENGINE_REV를 올린다.
import { DETAILS_OF, type DetailPos, type Pos } from './data.js';
import { hashStr } from './hash.js';
import { createRng } from './rng.js';

/** 요일(한국 날짜의 요일, 0=일요일)마다 포지션을 돌린다 — 한 주에 네 포지션이 모두 나온다. */
const DAY_POS: readonly Pos[] = ['GK', 'FW', 'MF', 'DF', 'FW', 'MF', 'DF'];

/** 그날 선수를 뽑는 수열(게임 RNG와 따로다). */
export const dailyDraw = (day: string, seed: number): (() => number) =>
  createRng(hashStr(`daily-player:${day}:${seed}`)).next;

/** 수열의 첫 값으로 세부 포지션을 정한다. 이어서 뽑는 쪽은 같은 r을 계속 쓴다. */
export function dailyPosOf(
  day: string,
  seed: number,
  r: () => number = dailyDraw(day, seed),
): { pos: Pos; dpos: DetailPos } {
  const pos = DAY_POS[new Date(`${day}T00:00:00Z`).getUTCDay()]!;
  const list = DETAILS_OF[pos];
  return { pos, dpos: list[Math.floor(r() * list.length)]! };
}
