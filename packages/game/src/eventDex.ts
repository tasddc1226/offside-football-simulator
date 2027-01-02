// ───────── 확률 도감(T-10-012) ─────────
// 이벤트 선택지의 성공 확률은 선수 상태로 계산하는 식이라 숫자 하나로 적을 수 없다. 그래서 가상의
// 선수 상태를 넣어 "나올 수 있는 범위"와 "무엇이 확률을 올리고 내리는지"를 코드에서 직접 뽑는다 —
// 밸런스를 바꾸면 도감도 자동으로 따라간다. 계산은 게임 RNG를 건드리지 않도록 따로 돌린다.
import {
  ATTR_KEYS,
  ATTR_LABEL,
  CLUBS,
  LEAGUES,
  POS,
  TRAITS,
  TYPES,
  type AttrKey,
  type Pos,
} from './data.js';
import { initSubs, spreadAttr, syncFace } from './attributes.js';
import { STORIES, isSafe, leagueOf, newGame, txt } from './engine.js';
import { EVENTS, eventById } from './events-data.js';
import { BAL, choiceOdds } from './balance.js';
import { groupOf, posOf, type DexGroup } from './dexGroups.js';
import { createRng, getActiveRng, setActiveRng } from './rng.js';
import type { MgKind } from './minigame.js';
import { getLocale, type Locale } from '@offside/contracts/i18n';
import { gDexText as L } from './i18n/ko/gDex.js';
import { tn } from './i18n/names.js';
import type { Choice, EventDef, GameState } from './types.js';

export { DEX_GROUPS, isHiddenEvent, type DexGroup } from './dexGroups.js';

export interface DexFactor {
  label: string;
  /** true면 값이 클수록 성공 확률이 오른다. */
  up: boolean;
}
export interface DexChoice {
  label: string;
  /** odds: 확률 판정, safe: 확정이지만 대가가 따를 수 있는 선택, sure: 판정 없는 선택. */
  kind: 'odds' | 'safe' | 'sure';
  /** 나올 수 있는 성공 확률 범위(%). 계산할 수 없으면(상황에 따라 다름) null. */
  min: number | null;
  max: number | null;
  factors: DexFactor[];
  /** T-10-089 원터치 미니게임 장면(도감엔 확률 대신 구간 넓이를 보인다). */
  mg?: MgKind;
}
export interface DexEntry {
  /** 같은 제목의 변형 이벤트는 한 항목으로 묶는다. 하나라도 겪으면 열린다. */
  ids: string[];
  title: string;
  group: DexGroup;
  pos: Pos | null;
  story: { name: string; stage: number; total: number } | null;
  /** 스토리 2단계부터는 앞 단계의 선택이 확률에 영향을 준다. */
  dependsOnPast: boolean;
  choices: DexChoice[];
}

// ───────── 가상의 선수 상태 ─────────
const SAMPLES = 240;
const FACTOR_SAMPLES = 60;
/** 이만큼(확률 0.4%p) 이상 움직여야 영향 요인으로 본다. */
const EPS = 0.004;

function sampleStates(pos: Pos | null, n: number, seed: number): GameState[] {
  const r = createRng(seed).next;
  const at = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  const out: GameState[] = [];
  for (let i = 0; i < n; i++) {
    const p = pos ?? at(Object.keys(POS) as Pos[]);
    const s = newGame(
      {
        name: '도감',
        number: 10,
        pos: p,
        foot: '오른발',
        trait: at(TRAITS).id,
        type: at(TYPES[p]).id,
      },
      1,
    );
    const L = at(LEAGUES);
    s.leagueId = L.id;
    s.club = { ...at(CLUBS.filter((c) => c.leagueId === L.id)) };
    const level = L.avg + (r() - 0.5) * 20;
    const base = {} as Record<AttrKey, number>;
    for (const k of ATTR_KEYS)
      base[k] = Math.max(25, Math.min(95, Math.round(level + (r() - 0.5) * 24)));
    // 능력치는 세부 능력치(sub)에서 나온다 — OVR·얼굴 능력치가 서로 맞도록 sub부터 만든다.
    initSubs(s, base);
    syncFace(s);
    s.age = 18 + Math.floor(r() * 19);
    s.trust = Math.round(r() * 12 - 6);
    s.morale = Math.round(r() * 100);
    s.fame = Math.round(r() * 100);
    s.cond = Math.round(40 + r() * 60);
    s.phase = 1 + Math.floor(r() * 2);
    s.injury = Math.floor(r() * 13);
    s.contract = L.amateur ? null : { years: 1 + Math.floor(r() * 4), salary: 1000 };
    out.push(s);
  }
  return out;
}

// ───────── 영향 요인 ─────────
/** 상태를 조금 바꾸고 되돌리는 함수를 돌려준다(복제 비용 없이 같은 상태를 재사용). 적용할 수 없으면 null. */
type Bump = (s: GameState) => (() => void) | null;
const statBump =
  (k: 'trust' | 'morale' | 'fame' | 'cond' | 'age' | 'injury', d: number): Bump =>
  (s) => {
    const v = s[k];
    s[k] = v + d;
    return () => (s[k] = v);
  };
/** 능력치는 세부 능력치를 거쳐 올린다(게임의 성장과 같은 경로). k가 없으면 모든 세부 능력치를 올린다(OVR). */
const attrBump =
  (k: AttrKey | null, d: number): Bump =>
  (s) => {
    const sub = { ...s.sub };
    const attrs = { ...s.attrs };
    if (k) spreadAttr(s, k, d);
    else {
      for (const key in s.sub) s.sub[key] = s.sub[key]! + d;
      syncFace(s);
    }
    return () => {
      s.sub = sub;
      s.attrs = attrs;
    };
  };
// label은 읽을 때 지금 언어로 나온다(getter).
const FACTORS: { readonly label: string; bump: Bump }[] = [
  {
    get label() {
      return L.factorClub;
    },
    bump: (s) => {
      const v = s.club.str;
      s.club.str = v + 5;
      return () => (s.club.str = v);
    },
  },
  {
    get label() {
      return L.factorLeague;
    },
    bump: (s) => {
      const cur = s.leagueId;
      const up = LEAGUES.filter((l) => l.avg > leagueOf(cur).avg).sort((a, b) => a.avg - b.avg)[0];
      if (!up) return null;
      s.leagueId = up.id;
      return () => (s.leagueId = cur);
    },
  },
  {
    get label() {
      return L.factorTrust;
    },
    bump: statBump('trust', 2),
  },
  {
    get label() {
      return L.factorMorale;
    },
    bump: statBump('morale', 15),
  },
  {
    get label() {
      return L.factorFame;
    },
    bump: statBump('fame', 15),
  },
  {
    get label() {
      return L.factorCond;
    },
    bump: statBump('cond', 15),
  },
  {
    get label() {
      return L.factorAge;
    },
    bump: statBump('age', 3),
  },
  {
    get label() {
      return L.factorInjury;
    },
    bump: statBump('injury', 2),
  },
  {
    get label() {
      return L.factorContract;
    },
    bump: (s) => {
      const c = s.contract;
      if (!c) return null;
      c.years += 1;
      return () => (c.years -= 1);
    },
  },
];

// ───────── 확률의 실제 최저 · 최고 ─────────
// T-11-1014 표본만 보면 드문 상태(명성 100인 스타 등)의 확률이 도감 범위를 벗어났다. 표본에서 가장 낮은(높은) 상태를 골라 값을
// 하나씩 게임의 한계까지 밀어 본다. 그 이벤트가 뜨는 조건(cond)을 벗어나는 상태는 쓰지 않는다.
const setStat =
  (k: 'trust' | 'morale' | 'fame' | 'cond' | 'age' | 'injury', to: number): Bump =>
  (s) => {
    const v = s[k];
    s[k] = to;
    return () => (s[k] = v);
  };
/** [값, 한계 둘]. 확률이 같으면 뒤의 것이 남는다 — 신뢰는 낮아야 '주전이 아닐 때' 조건에서 OVR을 더 올려 볼 수 있다.
 * 인기는 상한 없이 쌓여 확률 식의 위 한계에 닿고도 남는 값을 쓴다. */
const LIMITS = [
  ['trust', 6, -6],
  ['morale', 0, 100],
  ['fame', 0, 400],
  ['cond', 0, 100],
  ['age', 18, 45],
  ['injury', 0, 18],
] as const;
/** 능력치의 아래 · 위 한계(가장 약한 고교 선수 · 만점). */
const ATTR_LIMITS = [30, 99] as const;
/** 같은 단계(아마추어 · 프로) 리그의 가장 약한 · 강한 구단으로 옮긴다. */
const leaguePushes = (): Bump[] =>
  LEAGUES.flatMap((to) => {
    const clubs = CLUBS.filter((c) => c.leagueId === to.id).sort((a, b) => a.str - b.str);
    return [clubs[0], clubs.at(-1)].flatMap<Bump>((club) =>
      club
        ? (s) => {
            if (!!to.amateur !== !!leagueOf(s.leagueId).amateur) return null;
            const { leagueId, club: was } = s;
            s.leagueId = to.id;
            s.club = { ...club };
            return () => {
              s.leagueId = leagueId;
              s.club = was;
            };
          }
        : [],
    );
  });
const pushes = (): Bump[] => [
  ...LIMITS.flatMap(([k, a, b]) => [setStat(k, a), setStat(k, b)]),
  ...ATTR_KEYS.flatMap((k) =>
    ATTR_LIMITS.map<Bump>((to) => (s) => attrBump(k, to - s.attrs[k])(s)),
  ),
  // 조건이 OVR을 막는 이벤트(주전이 아닐 때만 등)는 한계까지 못 가므로 조금씩도 민다.
  ...[10, 5, 2, 1].flatMap((d) => [attrBump(null, d), attrBump(null, -d)]),
  ...leaguePushes(),
  ...TRAITS.map<Bump>((t) => (s) => {
    const v = s.trait;
    s.trait = t.id;
    return () => (s.trait = v);
  }),
  ...[1, 5].map<Bump>((years) => (s) => {
    const c = s.contract;
    if (!c) return null;
    s.contract = { ...c, years };
    return () => (s.contract = c);
  }),
  // 이번 시즌 평점(5.5 · 8.5).
  ...[5.5, 8.5].map<Bump>((avg) => (s) => {
    const was = s.season;
    s.season = { ...was, apps: 10, ratingSum: avg * 10 };
    return () => (s.season = was);
  }),
];

/** 이벤트가 뜰 수 있는 상태에서 확률의 [최저, 최고]. 계산되는 상태가 없으면 null. */
function rangeOf(
  ev: EventDef,
  p: (s: GameState) => number,
  states: GameState[],
  tries: Bump[],
): [number, number] | null {
  const can = (s: GameState) => {
    try {
      return ev.cond(s);
    } catch {
      return false;
    }
  };
  const usable = states.filter((s) => !Number.isNaN(p(s)));
  const met = usable.filter(can);
  const pool = met.length ? met : usable;
  if (!pool.length) return null;
  const extreme = (dir: 1 | -1) => {
    const s = pool.reduce((a, b) => (dir * (p(b) - p(a)) > 0 ? b : a));
    let best = p(s);
    const undos: (() => void)[] = [];
    for (const push of tries) {
      const undo = push(s);
      if (!undo) continue;
      const v = p(s);
      if (dir * (v - best) >= 0 && (!met.length || can(s))) {
        best = v;
        undos.push(undo);
      } else undo();
    }
    for (const undo of undos.reverse()) undo();
    return best;
  };
  return [extreme(-1), extreme(1)];
}

function effect(p: (s: GameState) => number, states: GameState[], bump: Bump): number {
  let sum = 0;
  let n = 0;
  for (const s of states) {
    const base = p(s);
    const undo = bump(s);
    if (!undo) continue;
    const d = p(s) - base;
    undo();
    if (Number.isNaN(d)) continue;
    sum += d;
    n++;
  }
  return n ? sum / n : 0;
}

function factorsOf(p: (s: GameState) => number, states: GameState[]): DexFactor[] {
  const found: { label: string; e: number }[] = [];
  for (const f of FACTORS) {
    const e = effect(p, states, f.bump);
    if (Math.abs(e) > EPS) found.push({ label: f.label, e });
  }
  // 능력치: 여러 능력치가 비슷하게 움직이면 종합 능력치(OVR)로, 한두 개만 크게 움직이면 그 능력치로 적는다.
  const per = ATTR_KEYS.map((k) => ({ k, e: effect(p, states, attrBump(k, 10)) })).filter(
    (x) => Math.abs(x.e) > EPS,
  );
  if (per.length > 3) {
    found.push({ label: L.factorOvr, e: effect(p, states, attrBump(null, 5)) });
    const mid = per.map((x) => Math.abs(x.e)).sort((a, b) => a - b)[Math.floor(per.length / 2)]!;
    for (const x of per)
      if (Math.abs(x.e) >= mid * 2.5) found.push({ label: ATTR_LABEL[x.k], e: x.e });
  } else for (const x of per) found.push({ label: ATTR_LABEL[x.k], e: x.e });
  // 특성은 크기가 없으니 가장 유리한 특성 하나만 적는다.
  const byTrait = TRAITS.map((t) => {
    let sum = 0;
    let n = 0;
    for (const s of states) {
      const v = s.trait;
      s.trait = t.id;
      const x = p(s);
      s.trait = v;
      if (Number.isNaN(x)) continue;
      sum += x;
      n++;
    }
    return { t, avg: n ? sum / n : 0 };
  }).sort((a, b) => b.avg - a.avg);
  const spread = byTrait[0]!.avg - byTrait[byTrait.length - 1]!.avg;
  if (spread > 0.02)
    found.push({ label: L.factorTrait({ name: tn(byTrait[0]!.t.name) }), e: spread });
  return found
    .sort((a, b) => Math.abs(b.e) - Math.abs(a.e))
    .slice(0, 4)
    .map(({ label, e }) => ({ label, up: e > 0 }));
}

/** 확률 식이 그 상태에서 계산되지 않으면(필요한 이야기 상태가 없는 등) NaN. */
const safely =
  (p: (s: GameState) => number) =>
  (s: GameState): number => {
    try {
      const v = p(s);
      return Number.isFinite(v) ? v : NaN;
    } catch {
      return NaN;
    }
  };

function labelOf(c: Choice, s: GameState): string {
  try {
    return txt(c.label, s);
  } catch {
    return typeof c.label === 'string' ? c.label : L.labelVaries;
  }
}

/** shown: 지금 언어의 문구를 입힌 같은 선택지(확률·효과는 c와 같다). */
function analyzeChoice(
  ev: EventDef,
  c: Choice,
  shown: Choice,
  idx: number,
  states: GameState[],
  tries: Bump[],
): DexChoice {
  const label = labelOf(shown, states[0]!);
  if (!c.p)
    return { label, kind: isSafe(ev, c) ? 'safe' : 'sure', min: 100, max: 100, factors: [] };
  const raw = c.p;
  const p = safely((s: GameState) => choiceOdds(raw(s), ev.id, idx));
  const range = rangeOf(ev, p, states, tries);
  if (!range) return { label, kind: 'odds', min: null, max: null, factors: [] };
  const pct = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100);
  return {
    label,
    kind: 'odds',
    ...(c.mg && { mg: c.mg.kind }),
    min: pct(range[0]),
    max: pct(range[1]),
    factors: factorsOf(p, states.slice(0, FACTOR_SAMPLES)),
  };
}

/** 스토리 2단계 이후는 앞 단계를 먼저 겪은 상태가 있어야 확률이 계산된다 — 앞 단계 선택을 무작위로 밟아 둔다. */
function withPastStages(ev: EventDef, states: GameState[], seed: number): GameState[] {
  const past = EVENTS.filter((e) => e.story === ev.story && (e.stage ?? 0) < (ev.stage ?? 0)).sort(
    (a, b) => (a.stage ?? 0) - (b.stage ?? 0),
  );
  const r = createRng(seed).next;
  for (const s of states) {
    for (const e of past) {
      const c = e.choices[Math.floor(r() * e.choices.length)]!;
      try {
        (c.fail && r() < 0.5 ? c.fail : c.ok).fx(s);
      } catch {
        // 앞 단계가 이 상태에서 성립하지 않으면 건너뛴다(확률 계산은 safely가 거른다).
      }
    }
  }
  return states;
}

/** 게임 RNG를 잠시 다른 것으로 바꿔 계산한다 — 진행 중인 커리어의 난수 흐름을 건드리지 않는다.
 * T-10-034: 표본 선수의 newGame이 전역 BAL을 최신 밸런스로 바꾸므로 커리어 값도 되돌린다. */
function sandboxed<T>(fn: () => T): T {
  const prev = getActiveRng();
  const bal = { ...BAL };
  setActiveRng(createRng(20260925));
  try {
    return fn();
  } finally {
    setActiveRng(prev);
    Object.assign(BAL, bal);
  }
}

// 문구가 언어마다 달라 언어별로 한 번씩 계산해 둔다(같은 제목으로 묶는 기준은 한국어 원문 제목이라 언어와 상관없다).
const cache = new Map<Locale, DexEntry[]>();
/** 전체 도감. 언어마다 처음 한 번 계산해 둔다(수십 ms). */
export function eventDex(): DexEntry[] {
  const lang = getLocale();
  const hit = cache.get(lang);
  if (hit) return hit;
  const dex = sandboxed(() => {
    const byTitle = new Map<string, EventDef[]>();
    for (const ev of EVENTS) byTitle.set(ev.title, [...(byTitle.get(ev.title) ?? []), ev]);
    // 앞 단계가 없는 이벤트는 포지션별 상태를 함께 쓰고, 스토리 후속 단계는 따로 만든다(앞 단계가 상태를 바꾼다).
    const shared = new Map<string, GameState[]>();
    const tries = pushes();
    return [...byTitle.values()].map((evs, i) => {
      const ev = evs.reduce((a, b) => (b.choices.length > a.choices.length ? b : a));
      const pos = posOf(ev);
      const dependsOnPast = !!ev.story && (ev.stage ?? 0) > 1;
      let states: GameState[];
      if (dependsOnPast)
        states = withPastStages(ev, sampleStates(pos, SAMPLES, 5000 + i), 9000 + i);
      else {
        const key = pos ?? 'any';
        if (!shared.has(key)) shared.set(key, sampleStates(pos, SAMPLES, 1000 + i));
        states = shared.get(key)!;
      }
      const story = ev.story
        ? {
            name: tn(STORIES[ev.story]!.name),
            stage: ev.stage ?? 0,
            total: STORIES[ev.story]!.total,
          }
        : null;
      const shown = eventById(ev.id) ?? ev;
      return {
        ids: evs.map((e) => e.id),
        title: shown.title,
        group: groupOf(ev),
        pos,
        story,
        dependsOnPast,
        choices: ev.choices.map((c, i) =>
          analyzeChoice(ev, c, shown.choices[i] ?? c, i, states, tries),
        ),
      };
    });
  });
  cache.set(lang, dex);
  return dex;
}
