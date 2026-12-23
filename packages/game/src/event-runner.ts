import type { MatchGame } from './match.js';
import { checkMarkingFixture, firstMarkingGame } from './marking-fixture.js';
import { ATTR_KEYS, type AttrKey, type Pos } from './data.js';
import { wOf } from './attributes.js';
import { ri, pick, chance, rnd, weightedIndex } from './rng.js';
import { hashStr } from './hash.js';
import { EVENTS, eventById } from './events-data.js';
import { BAL, choiceOdds, eventWeight } from './balance.js';
import type { GameState, Choice, EventDef } from './types.js';
import { leagueOf, labelOf } from './player.js';
import { noteChoice } from './playStyle.js';
import {
  setJitter,
  addAttr,
  addStat,
  fameEff,
  log,
  snapshot,
  diffChips,
  type Chip,
} from './stats.js';
import { STORIES, turnNo, storyActive, endStory } from './story.js';
import { gStatsText as L } from './i18n/ko/gStats.js';

// ───────── 이벤트 문구/조건 공용 헬퍼 (원본 events.js) ─────────
export const isPro = (s: GameState): boolean => !leagueOf(s.leagueId).amateur;
export const byPos =
  <T>(m: Partial<Record<Pos | 'def', T>>) =>
  (s: GameState): T =>
    (m[s.pos] ?? m.def) as T;
export const txt = <T>(v: T | ((s: GameState) => T), s: GameState): T =>
  typeof v === 'function' ? (v as (s: GameState) => T)(s) : v;
export const isAtk = (s: GameState): boolean => s.pos === 'FW' || s.pos === 'MF';
export function adFee(s: GameState): number {
  const f = fameEff(s);
  return Math.round((f * f * 1.2) / 10) * 10 + 200;
}
export function trainerFee(s: GameState): number {
  return Math.max(1000, Math.round(((s.contract ? s.contract.salary : 0) * 0.15) / 10) * 10);
}
export function bestKey(s: GameState): AttrKey {
  return ATTR_KEYS.filter((k) => wOf(s)[k] > 0.05).sort((a, b) => s.attrs[b] - s.attrs[a])[0]!;
}
export function weakKey(s: GameState): AttrKey {
  return ATTR_KEYS.filter((k) => wOf(s)[k] > 0.09).sort((a, b) => s.attrs[a] - s.attrs[b])[0]!;
}
export function agentFee(s: GameState): number {
  return Math.max(500, Math.round(((s.contract ? s.contract.salary : 0) * 0.1) / 10) * 10);
}

/** 이벤트 규칙. 확률 도감(T-10-012)이 이 값을 그대로 읽어 공개한다 — 숫자를 바꾸면 도감도 따라 바뀐다. */
export const EVENT_RULES = {
  /** 구간마다 이벤트가 생길 확률(프리시즌 / 전·후반기). 연쇄 이벤트는 예정대로 따로 온다. */
  // T-10-016 확률 세 개는 서버 밸런스 설정(BAL)을 읽는다.
  rate: {
    get preseason() {
      return BAL.eventRatePreseason;
    },
    get season() {
      return BAL.eventRateSeason;
    },
  },
  /** 큰 무대 장면(EventDef.bigMoment)을 자격을 갖춘 커리어에 처음 한 번 꼭 보여 주는지(밸런스 bigMoments). */
  get bigMoments() {
    return BAL.bigMoments >= 1;
  },
  /** 해외 구단이 막을 수 있는 아시안게임 · 올림픽 차출을 꼭 묻는지(밸런스 releaseTalk). */
  get releaseTalk() {
    return BAL.releaseTalk >= 1;
  },
  /** 같은 이벤트가 다시 나오기까지 최소 구간 수. 이미 본 이벤트는 가중치가 1/(1+본 횟수)로 준다. */
  cooldown: 9,
  /** 선택 뒤 반전이 붙을 확률. 안전한 선택은 먼저 이 확률로 대가를 치른다. */
  get twist() {
    return BAL.eventTwist;
  },
  /** T-11-224 도전 성공·확정 뒤 능력치가 +1~2 오를 확률은 twist × 이 값. 실패·안전한 선택에는 능력치 반전이 없다
   * (전엔 성공에도 −1이 붙어 "성공했는데 깎였다"는 제보가 이어졌다). 기대 성장은 옛 성공 반전과 비슷하게 맞췄다. */
  twistGain: 0.4,
  /** 안전한 선택의 대가(셋 중 하나, 폭 안에서 무작위). T-11-543 alt는 같은 대가의 다른 장면 — 대가 종류와 폭은 그대로 두고,
   * 결과 시트에 붙는 이유 한 줄만 선수 이름 · 이벤트 · 구간 해시로 고른다. RNG를 더 쓰지 않아 반전 확률이 그대로고, 커리어 ID는
   * 무작위(crypto.randomUUID)라 쓰지 않는다(같은 시드의 결과가 테스트마다 흔들린다). */
  safeCost: [
    {
      k: 'morale',
      get label() {
        return L.costMoraleLabel;
      },
      min: 3,
      max: 6,
      get why() {
        return L.costMoraleWhy;
      },
      get alt() {
        return [L.costMoraleWhy2, L.costMoraleWhy3];
      },
    },
    {
      k: 'trust',
      get label() {
        return L.costTrustLabel;
      },
      min: 1,
      max: 1,
      get why() {
        return L.costTrustWhy;
      },
      get alt() {
        return [L.costTrustWhy2];
      },
    },
    {
      k: 'fame',
      get label() {
        return L.costFameLabel;
      },
      min: 2,
      max: 4,
      get why() {
        return L.costFameWhy;
      },
      get alt() {
        return [L.costFameWhy2];
      },
    },
  ],
} as const;
const EV_COOLDOWN = EVENT_RULES.cooldown;
export const isSafe = (ev: EventDef, c: Choice): boolean =>
  !c.fail && ev.choices.some((x) => !!x.fail);
export function rollEvent(s: GameState, games: readonly MatchGame[] = []): string | null {
  // 정의 모듈은 event-registry.ts가 EVENTS에 채운다. 그 import가 빠지면 이벤트가 조용히 하나도 안 나오므로 바로 알린다.
  if (!EVENTS.length)
    throw new Error('EVENTS가 비어 있다 — game/event-registry.js를 import해야 한다');
  checkMarkingFixture(s, games);
  const t = turnNo(s);
  s.chains = s.chains || [];
  for (const c of s.chains.filter((c) => c.until < t)) {
    const e = eventById(c.id);
    if (c.id === 'df-marking-rematch') delete s.markingFixture;
    if (e && e.story) endStory(s, e.story, e.expireEnding || '흐지부지 끝난 이야기');
  }
  s.chains = s.chains.filter((c) => c.until >= t);
  const due = s.chains.find((c) => c.at <= t && eventById(c.id)!.cond(s));
  if (due) {
    s.chains = s.chains.filter((c) => c !== due);
    s.flags.lastEvent = due.id;
    return due.id;
  }
  // 운영에서 가중치 0으로 끈 이벤트는 보장하지 않는다(문제가 난 장면 하나만 끌 수 있게).
  const sure =
    EVENTS.find((e) => e.mustAsk?.(s) && eventWeight(e.id) > 0 && e.cond(s)) ??
    (EVENT_RULES.bigMoments ? firstBigMoment(s) : undefined);
  if (sure) return markSeen(s, sure, t);
  if (!chance(s.phase === 0 ? EVENT_RULES.rate.preseason : EVENT_RULES.rate.season)) return null;
  // 대입식의 값(원본 객체)이 아니라 다시 읽은 값을 쓴다 — s가 Svelte $state 프록시면 원본에 쓴 값이 반영되지 않을 수 있다.
  if (!s.flags.evSeen) s.flags.evSeen = {};
  const seen = s.flags.evSeen;
  let pool = EVENTS.filter(
    (e) =>
      !e.chain &&
      e.cond(s) &&
      s.flags.lastEvent !== e.id &&
      !(seen[e.id] && t - seen[e.id]!.t < EV_COOLDOWN),
  );
  let marking: ReturnType<typeof firstMarkingGame>;
  if (s.pos === 'DF' && pool.some((e) => e.id === 'df-marking')) {
    if (!s.chains.some((c) => c.id === 'df-marking-rematch')) marking = firstMarkingGame(s, games);
    if (!marking) pool = pool.filter((e) => e.id !== 'df-marking');
  }
  if (!pool.length) return null;
  const weightOf = (e: EventDef) =>
    (e.w * eventWeight(e.id)) / (1 + (seen[e.id] ? seen[e.id]!.n : 0));
  const ev = pool[Math.max(0, weightedIndex(pool, weightOf))]!;
  if (ev.id === 'df-marking' && marking) s.markingFixture = marking;
  return markSeen(s, ev, t);
}
/** 이번 구간에 나온 이벤트로 적는다(같은 이벤트 간격 · 가중치 감소에 쓴다). */
function markSeen(s: GameState, ev: EventDef, t: number): string {
  // 대입식의 값이 아니라 다시 읽은 값에 쓴다(위 rollEvent의 $state 프록시 주의와 같다).
  if (!s.flags.evSeen) s.flags.evSeen = {};
  const seen = s.flags.evSeen;
  s.flags.lastEvent = ev.id;
  seen[ev.id] = { t, n: (seen[ev.id]?.n ?? 0) + 1 };
  return ev.id;
}
/** 자격을 갖췄지만 이 커리어에서 아직 못 본 큰 무대 장면. 겹치면 가중치가 큰 쪽, 같으면 정의 순서가 먼저다. 난수를 쓰지 않는다. */
function firstBigMoment(s: GameState): EventDef | undefined {
  return EVENTS.filter(
    (e) => e.bigMoment && !s.flags.evSeen?.[e.id] && eventWeight(e.id) > 0 && e.cond(s),
  ).reduce<EventDef | undefined>((best, e) => (!best || e.w > best.w ? e : best), undefined);
}
export interface ResolveResult {
  ok: boolean;
  text: string;
  chips: Chip[];
  p: number;
  roll: number;
  story: { name: string; ending: string | null; started: boolean } | null;
  twist: string | null;
}
/**
 * rollOverride: 원터치 미니게임(minigame.ts)으로 가린 판정값. 난수 대신 이 값으로 성공을 가린다 — 난수는 그대로 한 번 써서
 * 뒤따르는 RNG 흐름(시뮬레이터·골든 테스트)이 미니게임 여부와 상관없이 같다.
 */
export function resolveChoice(
  s: GameState,
  evId: string,
  idx: number,
  rollOverride?: number,
): ResolveResult {
  const ev = eventById(evId)!;
  const c = ev.choices[idx]!;
  const p = choiceOdds(c.p?.(s), evId, idx);
  const r = rnd();
  const roll = rollOverride ?? r;
  const ok = roll < p;
  const out = ok || !c.fail ? c.ok : c.fail;
  // T-11-257 시즌별 실패 횟수(임대 면담 조건). 실패 결과가 따로 있는 선택지만 센다.
  if (!ok && c.fail) s.flags['evFail' + s.year] = ((s.flags['evFail' + s.year] as number) || 0) + 1;
  const before = snapshot(s);
  const text = txt(out.text, s);
  log(s, `[${ev.title}] ${text}`, ok ? 'good' : 'bad', Math.max(0, s.phase - 1));
  const safe = isSafe(ev, c);
  noteChoice(s, evId, p, ok, safe);
  setJitter(safe ? 'safe' : true);
  try {
    out.fx(s);
  } finally {
    setJitter(false);
  }
  let twist: string | null = null;
  if (safe && chance(EVENT_RULES.twist)) {
    // 폭이 있는 항목만 RNG를 쓴다(원래 호출 순서: 사기 → 명성 → pick).
    const [k, d, whys] = pick(
      EVENT_RULES.safeCost.map(
        ({ k, min, max, why, alt }) =>
          [k, -(min === max ? min : ri(min, max)), [why, ...alt]] as const,
      ),
    );
    addStat(s, k, d);
    twist = L.twistSafe({ why: whys[hashStr(`${s.name}:${evId}:${turnNo(s)}`) % whys.length]! });
  } else if (ok && !safe && chance(EVENT_RULES.twist * EVENT_RULES.twistGain)) {
    const k = pick(ATTR_KEYS.filter((x) => wOf(s)[x] > 0.09));
    const d = ri(1, 2);
    addAttr(s, k, d);
    twist = L.twistUp({ label: labelOf(s, k), d });
  }
  const key =
    ev.story ||
    Object.keys(s.story || {}).find((k) => !before.stories.includes(k) && storyActive(s, k));
  const st = key ? s.story[key] : undefined;
  const story = st
    ? { name: STORIES[key!]!.name, ending: st.done ? st.ending! : null, started: !ev.story }
    : null;
  return { ok, text, chips: diffChips(s, before, snapshot(s)), p, roll, story, twist };
}
export function pkWin(s: GameState) {
  const S = s.season;
  if (S.d > 0) {
    S.d--;
    S.w++;
    S.pts += 2;
  }
}
