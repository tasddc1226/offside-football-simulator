// ───────── 잠재력·상태 변경 헬퍼 (T-10-046: engine.ts에서 분리) ─────────
import { ATTR_KEYS, PHASES, type AttrKey } from './data.js';
import { ovr, spreadAttr } from './attributes.js';
import { clamp, gauss, rnd } from './rng.js';
import type { GameState, LogEntry } from './types.js';
import { labelOf } from './player.js';
import { BAL } from './balance.js';
import { gStatsText as L } from './i18n/ko/gStats.js';

export const gradeOf = (p: number) =>
  p >= 90 ? 'S' : p >= 84 ? 'A' : p >= 78 ? 'B' : p >= 70 ? 'C' : 'D';
/** 등급 서열 — 클수록 높다(S 4 … D 0). */
export const gradeRank = (g: string): number => 'DCBAS'.indexOf(g);
/** 스카우트가 보는 잠재력(숨은 성장 bloom 제외). */
const scoutPot = (s: GameState): number => s.pot + (s.flags.potBonus ?? 0);
/** 스카우트 평가 등급(한 점). 재평가 판정이 쓴다 — 화면에는 potLabel로 흐리게 보인다. */
export function potGrade(s: GameState): string {
  return gradeOf(scoutPot(s));
}
export const truePot = (s: GameState): number => scoutPot(s) + (s.bloom ?? 0);
/** T-10-073 화면에 보이는 스카우트 평가의 오차(능력치 점수). 재평가(21·24세, flags.rescout)를 거칠수록 좁아진다. */
const POT_FOG = [4, 2, 0] as const;
/** 화면용 스카우트 평가 — 재평가 전에는 'C~B'처럼 범위로만 보인다. 실제 잠재력은 은퇴 때 공개된다(potReveal). */
export function potLabel(s: GameState): string {
  const p = scoutPot(s);
  const fog = POT_FOG[Math.min(s.flags.rescout ?? 0, POT_FOG.length - 1)]!;
  const lo = gradeOf(p - fog),
    hi = gradeOf(p + fog);
  return lo === hi ? lo : `${lo}~${hi}`;
}
/** T-10-112 스카우트 평가가 나왔는지 — 고3 첫 시즌을 마쳐야 첫 평가가 나온다(시작하자마자 잠재력을 보고
 * 다시 만드는 리세 방지). */
export const potScouted = (s: GameState): boolean => s.career.length > 0;
/** 아직 재평가가 남아 범위가 좁혀질 수 있는지. */
export const potFogged = (s: GameState): boolean => (s.flags.rescout ?? 0) < POT_FOG.length - 1;
/** T-10-073 은퇴 때 공개하는 실제 잠재력과 마지막 스카우트 평가.
 * T-10-075 ach: 최고 OVR ÷ 실제 잠재력(%) — 훈련·관리로 잠재력을 얼마나 끌어냈는지. 잠재력 근처에서도 느리게
 * 자라므로 100을 넘을 수 있다(시뮬 smart 중앙값 99, 10~90% 95~104, OVR 비중 0 능력치만 훈련하면 중앙값 84). */
export function potReveal(s: GameState) {
  const tp = truePot(s);
  const real = gradeOf(tp),
    scout = potGrade(s);
  /** 실제가 스카우트 평가보다 몇 등급 높은지(음수면 낮다). */
  const gap = gradeRank(real) - gradeRank(scout);
  return { real, scout, gap, ach: Math.round((s.peak / tp) * 100) };
}
/** T-10-075 달성도 한 줄. */
export function potAchText(ach: number): string {
  if (ach >= 102) return L.potAch0;
  if (ach >= 97) return L.potAch1;
  if (ach >= 92) return L.potAch2;
  return L.potAch3;
}
/** 숨은 잠재력(bloom)은 BAL.bloomAge까지 해마다 N(0, BAL.bloomDrift)로 흔들리고, 21세 · 24세 재평가가 그 일부
 * (BAL.rescoutShare1 · 2)를 스카우트 평가로 옮긴다. T-11-544 깎일 때는 BAL.rescoutDownScale만큼만, 한 번에
 * BAL.rescoutDropCap까지만 깎고 덜 깎은 몫은 없던 일로 한다(숨은 잠재력에 남기지 않는다).
 * T-11-935 마지막(24세) 재평가를 했으면 true — 시즌 결산이 등급 없이 '재평가가 끝났다'는 안내만 보인다. 로그 줄에는
 * 언어와 상관없는 tag를 달아 화면이 숨기거나(21세) 안내로 바꿔(24세) 그린다. 원본 문장은 등급째 남긴다. */
export function bloomTick(s: GameState): boolean {
  if (s.bloom == null) s.bloom = 0;
  if (s.age <= BAL.bloomAge) s.bloom = Math.round((s.bloom + gauss() * BAL.bloomDrift) * 10) / 10;
  const n = s.flags.rescout ?? 0;
  if (!(n === 0 && s.age >= 21) && !(n === 1 && s.age >= 24)) return false;
  // 화면과 같은 흐린 평가(potLabel)로 알린다 — 한 점 등급을 로그로 흘리지 않는다(T-10-073).
  const before = potLabel(s);
  s.flags.rescout = n + 1;
  const raw = Math.round(s.bloom * (n === 0 ? BAL.rescoutShare1 : BAL.rescoutShare2));
  const k = raw >= 0 ? raw : Math.max(-BAL.rescoutDropCap, Math.round(raw * BAL.rescoutDownScale));
  s.pot += k;
  s.bloom = Math.round((s.bloom - raw) * 10) / 10;
  const after = potLabel(s);
  const end = n === POT_FOG.length - 2;
  if (after === before) {
    // 24세는 평가가 그대로여도 재평가가 끝났다는 안내 줄을 남긴다.
    if (end) logTagged(s, L.rescoutEnd, '', 'rescoutEnd');
    return end;
  }
  const note = k > 0 ? L.rescoutLate : k < 0 ? L.rescoutEarly : L.rescoutNarrow;
  logTagged(
    s,
    L.rescoutLog({ before, after, note }),
    k > 0 ? 'good' : k < 0 ? 'bad' : '',
    end ? 'rescoutEnd' : 'rescout',
  );
  return end;
}
function logTagged(s: GameState, text: string, kind: string, tag: NonNullable<LogEntry['tag']>) {
  log(s, text, kind);
  s.log[0]!.tag = tag;
}
// ───────── 상태 변경 헬퍼 ─────────
export let JITTER: boolean | 'safe' = false;
export function setJitter(v: boolean | 'safe') {
  JITTER = v;
}
/** 이벤트 결과 수치의 변동 폭(배수). 안전한 선택의 이득은 줄어든다. 확률 도감(T-10-012)이 그대로 보여 준다. */
export const JITTER_RANGE = { safe: [0.4, 0.9], normal: [0.5, 1.5] } as const;
const jitIn = (v: number, [lo, hi]: readonly [number, number]) => v * (lo + rnd() * (hi - lo));
const jit = (v: number): number =>
  !JITTER
    ? v
    : JITTER === 'safe' && v > 0
      ? jitIn(v, JITTER_RANGE.safe)
      : jitIn(v, JITTER_RANGE.normal);
export function addAttr(s: GameState, k: AttrKey, v: number) {
  spreadAttr(s, k, jit(v));
}
/** addStat()이 다룰 수 있는 실제 숫자 스탯 키. */
export type StatKey = 'money' | 'trust' | 'fame' | 'cond' | 'morale';
export function addStat(s: GameState, k: StatKey, v: number) {
  if (k !== 'money') v = jit(v);
  if (k === 'money') s.money = Math.round(s.money + v);
  else if (k === 'trust') s.trust = clamp(s.trust + v, -6, 6);
  // T-10-025: 인기는 상한 없이 쌓인다(하한 0만 유지). 밸런스에 닿는 공식은 fameEff()로 100까지만 반영한다.
  else if (k === 'fame')
    s.fame = Math.max(
      0,
      s.fame +
        v *
          (v > 0 && s.trait === 'star'
            ? 1.5
            : v > 0 && s.trait === 'early' && s.age <= 23
              ? 1.4
              : 1),
    );
  else s[k] = clamp((s[k] ?? 0) + v, 0, 100);
}
/** 이적 가치·대표 선발·광고비·수당처럼 밸런스에 닿는 공식에 쓰는 인기 — 상한을 풀기 전(100) 수준까지만 반영한다. */
export const fameEff = (s: GameState): number => Math.min(s.fame, 100);
/** 소식 한 줄의 때 표기('2026 전반기'). 시즌 탭이 구간 리포트와 겹치는 소식을 가릴 때도 같은 표기로 맞춘다. */
export const logLabel = (year: number, ph: number) => `${year} ${PHASES[ph] ?? ''}`;

export function log(s: GameState, text: string, kind = '', ph = s.phase) {
  s.log.unshift({ t: logLabel(s.year, ph), text, kind });
  s.log.length = Math.min(s.log.length, 60);
}

export type Snapshot = Record<AttrKey, number> & {
  ovr: number;
  cond: number;
  morale: number;
  fame: number;
  money: number;
  trust: number;
  injury: number;
  potB: number;
  stories: string[];
};
export function snapshot(s: GameState): Snapshot {
  return {
    ...s.attrs,
    ovr: ovr(s),
    cond: s.cond,
    morale: s.morale,
    fame: s.fame,
    money: s.money,
    trust: s.trust,
    injury: s.injury,
    potB: s.flags.potBonus ?? 0,
    stories: Object.keys(s.story || {}).filter((k) => !s.story[k]!.done),
  } as Snapshot;
}
/** OVR 칩의 라벨(모든 언어에서 같다). 이벤트 결과 화면이 이 칩을 빼고 그린다(T-11-756). */
export const OVR_CHIP = 'OVR';
const namedChips = () =>
  [
    ['ovr', OVR_CHIP],
    ['cond', L.chipCond],
    ['morale', L.chipMorale],
    ['fame', L.chipFame],
    ['trust', L.chipTrust],
  ] as const;
export type Chip = {
  label: string;
  d: number;
  money?: boolean;
  text?: string;
  bad?: boolean;
  /** 능력치 · OVR의 화면 값(반올림) 전후. 구간 리포트가 "68 → 72"로 보인다. */
  from?: number;
  to?: number;
};
/** range: 능력치 · OVR 칩에 화면 값 전후(from · to)를 붙인다(구간 리포트). 이벤트 결과는 붙이지 않는다. */
export function diffChips(s: GameState, a: Snapshot, b: Snapshot, range = false): Chip[] {
  const out: Chip[] = [];
  // T-11-183 능력치는 소수 한 자리로 쌓인다 — 반올림한 뒤 빼면 0.4씩 오른 성장이 칩에서 사라진다.
  for (const k of ATTR_KEYS) {
    const d = Math.round((b[k]! - a[k]!) * 10) / 10;
    if (d)
      out.push(
        range
          ? { label: labelOf(s, k), d, from: Math.round(a[k]!), to: Math.round(b[k]!) }
          : { label: labelOf(s, k), d },
      );
  }
  for (const [k, label] of namedChips()) {
    const d = Math.round(b[k] - a[k]);
    if (d)
      out.push(
        range && k === 'ovr'
          ? { label, d, from: Math.round(a[k]), to: Math.round(b[k]) }
          : { label, d },
      );
  }
  if (b.money !== a.money) out.push({ label: L.chipMoney, d: b.money! - a.money!, money: true });
  if (b.injury! > a.injury!)
    out.push({
      label: L.chipInjury,
      d: b.injury! - a.injury!,
      text: L.chipOut({ n: b.injury }),
      bad: true,
    });
  if (b.potB! > a.potB!) out.push({ label: L.chipPot, d: 1, text: L.chipPotUp });
  return out;
}
