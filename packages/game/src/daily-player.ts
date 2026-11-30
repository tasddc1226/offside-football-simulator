// ───────── 데일리 시드 챌린지: 그날의 선수 (T-11-865a) ─────────
// 서버는 날짜 · 시드 · 고정 밸런스 · 전력표 · 엔진 판만 발행하고, 그날의 선수(포지션 · 세부 포지션 · 유형 · 특성 · 국적 · 주발 ·
// 시작 능력치 · 잠재력)는 엔진이 시드에서 결정적으로 만든다. 그래서 서버는 선수를 만들려고 게임 코드를 부르지 않고, 기기 · 서버 재현이
// 같은 선수에서 시작한다. 이 함수가 바뀌면 같은 날 다른 선수가 나오므로 엔진 판(ENGINE_REV)을 올린다(daily.test.ts 스냅샷).
import { DEFAULT_NATION, NATIONS } from '@offside/contracts/nations';
import { retireAtNow } from '@offside/contracts/service-seasons';
import { applyBalance, type CareerBalance } from './balance.js';
import { generateCandidates } from './candidates.js';
import { DETAILS_OF, focusOfType, TRAITS, typesFor, type Pos } from './data.js';
import { captureWorld, type DailyPlayer, type DailySpec } from './daily.js';
import { ENGINE_REV } from './engine-rev.js';
import { hashStr } from './hash.js';
import { createRng } from './rng.js';

/** 요일(한국 날짜의 요일, 0=일요일)마다 포지션을 돌린다 — 한 주에 네 포지션이 모두 나온다. */
const DAY_POS: readonly Pos[] = ['GK', 'FW', 'MF', 'DF', 'FW', 'MF', 'DF'];

/** 서버가 발행한 날짜 · 시드 · 고정 버전으로 그날의 실행 조건(선수 포함)을 만든다. */
export function dailySpecFor(o: Omit<DailySpec, 'player' | 'rev'> & { rev?: number }): DailySpec {
  return { ...o, rev: o.rev ?? ENGINE_REV, player: dailyPlayerOf(o.day, o.seed, o.bal.values) };
}

/**
 * 그날의 선수. 게임 RNG를 쓰지 않는다(따로 만든 수열). 잠재력은 그날 고정한 밸런스(bal)로 뽑고, 끝나면 전역 밸런스를 되돌린다.
 */
export function dailyPlayerOf(
  day: string,
  seed: number,
  bal: CareerBalance['values'] = {},
): DailyPlayer {
  const r = createRng(hashStr(`daily-player:${day}:${seed}`)).next;
  const at = (n: number) => Math.floor(r() * n);
  const pos = DAY_POS[new Date(`${day}T00:00:00Z`).getUTCDay()]!;
  const dposList = DETAILS_OF[pos];
  const dpos = dposList[at(dposList.length)]!;
  const types = typesFor(pos, dpos);
  const type = types[at(types.length)]!.id;
  const trait = TRAITS[at(TRAITS.length)]!.id;
  // 대한민국(병역 · 상무 이야기)이 자주 나오게 40%, 나머지는 고른 나라.
  const nation = r() < 0.4 ? DEFAULT_NATION : NATIONS[at(NATIONS.length)]!.code;
  const foot = r() < 0.25 ? '왼발' : '오른발'; // i18n-ignore GameState.foot save value
  const restore = captureWorld();
  let cand;
  try {
    applyBalance(bal);
    cand = generateCandidates(pos, focusOfType(pos, type), dpos, seed, 1)[0]!;
  } finally {
    restore();
  }
  return {
    pos,
    dpos,
    type,
    trait,
    nation,
    foot,
    retireAt: retireAtNow(`${day}T00:00:00+09:00`),
    attrs: { ...cand.attrs },
    pot: { value: cand.potential.value, scouted: cand.potential.scouted },
  };
}
