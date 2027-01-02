import {
  POS,
  ATTR_KEYS,
  FOCUS_GROWTH,
  OFF_FOCUS_GROWTH,
  COND_LOW_INJURY,
  COND_LOW_START,
  type AttrKey,
  type Pos,
} from './data.js';
import {
  ovr,
  wOf,
  mainRole,
  roleChoices,
  ROLES,
  ROLE_NAME,
  GROUP_W,
  faceOf,
  SUBS,
  maxedShare,
  spreadPreview,
} from './attributes.js';
import { clamp, ri, pick, chance, rnd } from './rng.js';
import { baseline } from './candidates.js';
import { BAL } from './balance.js';
import type { GameState } from './types.js';
import { focusOf, labelOf, fmtMoney } from './player.js';
import { truePot, addAttr, addStat, fameEff, log } from './stats.js';
import { gTrainingText as L } from './i18n/ko/gTraining.js';

// ───────── 훈련 ─────────
/** 나이 성장 배율과 그 성장형의 전성기 배율(안내용 비교 기준). */
function ageGrowth(s: GameState): { f: number; peak: number } {
  const a = s.age;
  // T-11-428 커브 2: 대기만성은 22~29세 성장을 줄이고, 조기 성장은 24세부터 덜 꺾인다(노쇠 시작은 season.nextYear).
  const v2 = (s.gcv ?? 1) >= 2;
  if (s.trait === 'early')
    return {
      f: a <= 20 ? 1.5 : a <= 23 ? 1.15 : a <= 26 ? (v2 ? 0.7 : 0.6) : v2 ? 0.2 : 0.14,
      peak: 1.5,
    };
  if (s.trait === 'late')
    return {
      f:
        a <= 21
          ? 0.85
          : a <= 25
            ? v2
              ? 1.1
              : 1.15
            : a <= 29
              ? v2
                ? 0.65
                : 0.8
              : v2
                ? 0.22
                : 0.25,
      peak: v2 ? 1.1 : 1.15,
    };
  return { f: a <= 21 ? 1.3 : a <= 24 ? 1 : a <= 27 ? 0.55 : a <= 30 ? 0.22 : 0.08, peak: 1.3 };
}
/** 잠재력과 OVR의 차이로 정하는 성장 배율. 잠재력에 닿으면 하한(BAL.potGrowthFloor)까지 떨어진다. */
const potGrowth = (s: GameState) => clamp((truePot(s) - ovr(s)) / 12, BAL.potGrowthFloor, 1.3);
export function growthFactor(s: GameState): number {
  let f = ageGrowth(s).f;
  f *= potGrowth(s);
  f *= 0.75 + s.morale / 200;
  return f * BAL.growthScale;
}
export interface TrainingDef {
  id: string;
  attr?: AttrKey;
  label?: string;
}
export const TRAININGS: TrainingDef[] = [
  ...ATTR_KEYS.map((k) => ({ id: k, attr: k })),
  {
    id: 'rest',
    get label() {
      return L.rest;
    },
  },
  {
    id: 'coach',
    get label() {
      return L.coach;
    },
  },
  {
    id: 'media',
    get label() {
      return L.media;
    },
  },
];
/**
 * T-11-798 이적 시장을 마치고 새 시즌으로 넘어갈 때의 훈련. 능력치 훈련은 그대로 이어 간다(전에는 모든 훈련을 휴식으로
 * 되돌려, 다시 고르지 않으면 프리시즌 훈련 한 번이 사라졌다). 돈이 드는 개인 코치와 인기가 걸린 미디어 활동은 휴식으로
 * 되돌린다 — 새 구단 · 새 연봉에서 고르지 않은 지출이나 활동이 이어지지 않게.
 */
export const nextSeasonTraining = (t: string): string =>
  TRAININGS.some((x) => x.id === t && x.attr) ? t : 'rest';

/** applyTraining과 같은 숫자 — 설명과 실제 효과가 어긋나지 않게 한곳에 둔다. */
const REST = { cond: 30, morale: 4 };
const MEDIA = { fame: [5, 9] as const, cond: -5, morale: 3 };
const COACH_COND = -6;
const trainCond = (k: AttrKey) => (k === 'phy' ? -12 : -8);
const mediaPay = (s: GameState) => (s.contract ? Math.round(fameEff(s) * 8) : 0);
const pct = (x: number) => Math.round(x * 100);

export function trainingLabel(s: GameState, t: TrainingDef): string {
  return t.attr ? L.attrTraining({ attr: labelOf(s, t.attr) }) : t.label!;
}
const signed = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);
/** 능력치 훈련의 주력 여부·치우침 배율 — 카드와 자세한 설명이 같이 쓴다. */
function attrInfo(s: GameState, k: AttrKey) {
  const bf = balanceFactor(s, k);
  return { focus: focusOf(s).includes(k), bf, lopsided: bf < 0.95 };
}
/** T-11-183 최고치(세부 능력치 99) 알림 — 다 찼으면 '최고치 도달', 성장의 5% 넘게 버려지면 그 몫. 카드 태그·설명이 같이 쓴다. */
function maxNote(s: GameState, k: AttrKey): { maxed: boolean; tag: string; help: string } {
  const lost = maxedShare(s, k);
  if (lost > 0.999) {
    const attr = labelOf(s, k);
    return { maxed: true, tag: L.maxed({ attr }), help: L.helpMaxed({ attr }) };
  }
  if (lost < 0.05) return { maxed: false, tag: '', help: '' };
  return {
    maxed: false,
    tag: L.nearMax({ pct: pct(lost) }),
    help: L.helpNearMax({ pct: pct(lost) }),
  };
}
/** T-10-074 훈련 카드: 무엇이 오르고 무엇을 치르는지(effect, 항목별)와 눈여겨볼 한 가지(tag — 최고치 도달·비용·수입).
 * 능력치 훈련의 성장 배율(주력·치우침·최고치)은 T-11-219부터 버튼 대신 설명 칸(trainingGrowthNotes)에 문장으로 보여 준다. */
export function trainingCard(s: GameState, t: TrainingDef): { effect: string[]; tag: string } {
  if (t.id === 'rest')
    return {
      effect: [L.condition({ v: signed(REST.cond) }), L.morale({ v: signed(REST.morale) })],
      tag: '',
    };
  if (t.id === 'coach')
    return {
      effect: [L.allAttrsUp, L.condition({ v: signed(COACH_COND) })],
      tag: L.cost({ money: fmtMoney(coachCost(s)) }),
    };
  if (t.id === 'media') {
    const pay = mediaPay(s);
    return {
      effect: [
        L.fameRange({ lo: MEDIA.fame[0], hi: MEDIA.fame[1] }),
        L.morale({ v: signed(MEDIA.morale) }),
        L.condition({ v: signed(MEDIA.cond) }),
      ],
      tag: pay ? L.income({ money: fmtMoney(pay) }) : '',
    };
  }
  const k = t.attr!;
  const max = maxNote(s, k);
  const up =
    k === 'phy'
      ? L.attrPairUp({ a: labelOf(s, k), b: labelOf(s, 'pac') })
      : L.attrUp({ attr: labelOf(s, k) });
  return {
    effect: [up, L.condition({ v: signed(trainCond(k)) })],
    // 다 찬 능력치는 골라도 오르지 않으니 버튼에서 바로 알린다.
    tag: max.maxed ? max.tag : '',
  };
}
export type TrainingGrowthNote = { text: string; tone: 'good' | 'warn' | 'muted' };
/** T-11-219 고른 능력치 훈련의 성장 배율 안내(설명 칸): 주력 여부, 치우침, 최고치. 능력치가 아닌 훈련은 빈 배열. */
export function trainingGrowthNotes(s: GameState, t: TrainingDef): TrainingGrowthNote[] {
  if (!t.attr) return [];
  const k = t.attr;
  const max = maxNote(s, k);
  if (max.maxed) return [{ text: max.help, tone: 'warn' }];
  const { focus, bf, lopsided } = attrInfo(s, k);
  const notes: TrainingGrowthNote[] = [
    focus
      ? { text: L.helpFocus({ pct: pct(FOCUS_GROWTH - 1) }), tone: 'good' }
      : { text: L.helpOffFocus({ pct: pct(1 - OFF_FOCUS_GROWTH) }), tone: 'warn' },
    lopsided
      ? { text: L.helpLopsided({ pct: pct(1 - bf) }), tone: 'warn' }
      : { text: L.helpBalanceRule({ pct: pct(1 - BALANCE_MIN) }), tone: 'muted' },
  ];
  if (max.help) notes.push({ text: max.help, tone: 'warn' });
  // T-11-224 성장을 가장 크게 줄이는 잠재력·나이 배율도 알린다(제보: "깎인다는 말도 없는데 몇 년째 안 올라요").
  // 숨은 잠재력이 드러나지 않게 차이 숫자 대신 줄어든 비율만 적는다.
  const potF = potGrowth(s);
  if (potF <= 0.5) notes.push({ text: L.helpNearPot({ pct: pct(1 - potF) }), tone: 'warn' });
  const age = ageGrowth(s);
  if (age.f / age.peak <= 0.5)
    notes.push({ text: L.helpAge({ pct: pct(1 - age.f / age.peak) }), tone: 'warn' });
  return notes;
}
/** T-11-353 능력치 카드의 "성장이 느린 이유" 한 줄(표시만, RNG·상태를 건드리지 않는다).
 * 성장 공식(growthFactor·attrGain)에서 가장 크게 깎는 배율 하나를 고른다: 잠재력 근처·나이·지금 훈련의 치우침.
 * 크게 깎는 배율이 없으면 개인 코치(고르게 조금씩)일 때만 그 이유를, 아니면 빈 문자열. 숨은 잠재력 값은 드러내지 않는다. */
export function growthSlowNote(s: GameState): string {
  const age = ageGrowth(s);
  const k = ATTR_KEYS.includes(s.training as AttrKey) ? (s.training as AttrKey) : null;
  const cands: { f: number; text: () => string }[] = [
    { f: potGrowth(s), text: () => L.helpNearPot({ pct: pct(1 - potGrowth(s)) }) },
    { f: age.f / age.peak, text: () => L.helpAge({ pct: pct(1 - age.f / age.peak) }) },
  ];
  if (k) {
    const bf = balanceFactor(s, k);
    cands.push({ f: bf, text: () => L.helpLopsided({ pct: pct(1 - bf) }) });
  }
  const worst = cands.filter((c) => c.f <= 0.5).sort((a, b) => a.f - b.f)[0];
  if (worst) return worst.text();
  return s.training === 'coach' ? L.slowSpread : '';
}
/** Selected attribute's existing positional OVR weight; presentation only. */
export function trainingOvrNote(s: GameState, t: TrainingDef): string {
  if (!t.attr) return '';
  const now = pct(wOf(s)[t.attr]);
  const line = L.helpWeight({ attr: labelOf(s, t.attr), pct: now });
  // T-11-399 두 역할 중 높은 쪽으로 재는 선수는 다른 역할의 비중도 알린다(타깃맨 피지컬 5% → 23%).
  const other = roleChoices(s).find((r) => r !== mainRole(s));
  const alt = other ? pct(GROUP_W[other]![t.attr]) : now;
  return alt === now ? line : `${line} ${L.helpWeightAlt({ role: ROLE_NAME[other!]!, pct: alt })}`;
}
/** T-10-074 고른 훈련의 자세한 설명(카드 아래). 숨은 잠재력 값은 드러내지 않는다. */
export function trainingHelp(s: GameState, t: TrainingDef): string {
  if (t.id === 'rest') return L.helpRest({ low: COND_LOW_INJURY, start: COND_LOW_START });
  if (t.id === 'coach') return L.helpCoach;
  if (t.id === 'media') return L.helpMedia({ contract: !!s.contract });
  const k = t.attr!;
  const name = labelOf(s, k);
  const w = wOf(s)[k];
  const { focus, bf, lopsided } = attrInfo(s, k);
  const weights = ROLES[mainRole(s)]!;
  const subs = Object.keys(faceOf(s)[k]!)
    .filter((key) => (weights[key] ?? 0) > 0)
    .sort((a, b) => weights[b]! - weights[a]!)
    .map((key) => SUBS[key])
    .join(' · ');
  return [
    L.helpAttrMain({ attr: name }),
    subs ? L.helpOvrSubs({ list: subs }) : L.helpOvrSeparate,
    k === 'phy' ? L.helpPhy({ pac: labelOf(s, 'pac') }) : '',
    focus
      ? L.helpFocus({ pct: pct(FOCUS_GROWTH - 1) })
      : L.helpOffFocus({ pct: pct(1 - OFF_FOCUS_GROWTH) }),
    lopsided ? L.helpLopsided({ pct: pct(1 - bf) }) : '',
    maxNote(s, k).help,
    w < 0.05 ? L.helpWeightLow : L.helpWeight({ attr: name, pct: pct(w) }),
  ]
    .filter(Boolean)
    .join(' ');
}
/** 연봉 비례 비용(만 원, 10 단위) — 최소 금액이 있어 아마추어·저연봉도 0이 아니다. 개인 코치·자기 투자가 같이 쓴다. */
export const salaryCost = (s: GameState, rate: number, min: number, mult = 1) =>
  Math.round((Math.max(min, (s.contract ? s.contract.salary : 0) * rate) * mult) / 10) * 10;
export function coachCost(s: GameState): number {
  return salaryCost(s, 0.06, 200);
}

const TRAIN_X = 5 / 3;
/** T-10-042 한 능력치 몰아주기 억제. 훈련하는 능력치가 나머지 핵심 능력치(포지션 가중치 0.1 이상) 평균보다
 * 앞선 정도가 타입 기본형(포지션 기본치 + 주력 보정)보다 BALANCE_KNEE 넘게 커지면, BALANCE_RANGE에 걸쳐 성장이
 * BALANCE_MIN배까지 줄어든다. 타입 개성은 그대로 두고, 슈팅만 올린 공격수가 고르게 키운 선수보다 레전드 점수가
 * 훨씬 높던 것을 뒤집는다. */
const BALANCE_KNEE = 10,
  BALANCE_RANGE = 25;
export const BALANCE_MIN = 0.25;
const leadOf = (pos: Pos, a: Record<AttrKey, number>, k: AttrKey): number => {
  const core = ATTR_KEYS.filter((x) => x !== k && (POS[pos].w[x] ?? 0) >= 0.1);
  return a[k] - core.reduce((t, x) => t + a[x], 0) / core.length;
};
export function balanceFactor(s: GameState, k: AttrKey): number {
  const excess =
    leadOf(s.pos, s.attrs, k) - Math.max(0, leadOf(s.pos, baseline(s.pos, focusOf(s)), k));
  return clamp(1 - (excess - BALANCE_KNEE) / BALANCE_RANGE, BALANCE_MIN, 1);
}
/** 능력치 훈련 한 번의 주 능력치 성장 — 자기 투자 특훈도 같은 공식에 배율만 곱한다. */
const attrGain = (s: GameState, k: AttrKey, g: number) => attrGainAt(s, k, g, rnd());
/** roll(0~1)이 정해졌을 때의 상승폭. 화면 안내는 가운데 값(0.5)으로 부른다 — 표시가 게임 난수를 쓰면 안 된다. */
const attrGainAt = (s: GameState, k: AttrKey, g: number, roll: number) =>
  (1.6 + roll * 2.6) *
  g *
  TRAIN_X *
  (focusOf(s).includes(k) ? FOCUS_GROWTH : OFF_FOCUS_GROWTH) *
  balanceFactor(s, k);
export function applyTraining(s: GameState) {
  const g = growthFactor(s);
  const t = s.training;
  if (t === 'rest') {
    addStat(s, 'cond', REST.cond);
    addStat(s, 'morale', REST.morale);
    return;
  }
  if (t === 'media') {
    addStat(s, 'fame', ri(...MEDIA.fame));
    addStat(s, 'cond', MEDIA.cond);
    addStat(s, 'morale', MEDIA.morale);
    if (s.contract) addStat(s, 'money', mediaPay(s));
    return;
  }
  if (t === 'coach') {
    const c = coachCost(s);
    if (s.money < c) {
      log(s, L.coachBroke);
      s.training = 'rest';
      addStat(s, 'cond', 10);
      return;
    }
    addStat(s, 'money', -c);
    for (const k of ATTR_KEYS) if (wOf(s)[k] > 0.05) addAttr(s, k, (0.6 + rnd()) * g * TRAIN_X);
    addStat(s, 'cond', COACH_COND);
    return;
  }
  addAttr(s, t as AttrKey, attrGain(s, t as AttrKey, g));
  if (t === 'phy') addAttr(s, 'pac', rnd() * g * TRAIN_X);
  if (chance(0.5)) addAttr(s, pick(ATTR_KEYS), rnd() * g * TRAIN_X);
  addStat(s, 'cond', trainCond(t as AttrKey));
}

// ───────── T-11-012 자기 투자 ─────────
// 훈련과 따로 구간마다 자금을 한 가지에 쓴다. 비용은 연봉 비례(최소 금액이 있어 아마추어·저연봉도 의미가 있다)이고,
// 특훈 성장은 능력치 훈련과 같은 공식(나이·잠재력까지 남은 여유·사기·치우침)을 쓴다. 잠재력은 성장 속도의 기준이며 하드 캡이 아니다.
// 고르지 않은 커리어(invest 없음)는 RNG를 한 번도 쓰지 않는다 — 기존 시드 결과(golden.test.ts)가 그대로다.
export type InvestId = 'none' | 'weak' | 'best' | 'medical' | 'mental';
export interface InvestDef {
  id: InvestId;
  label: string;
  /** 비용 = max(min, 연봉 × rate) × 밸런스 배율(만 원). */
  rate: number;
  min: number;
}
export const INVESTS: InvestDef[] = [
  {
    id: 'none',
    get label() {
      return L.investNone;
    },
    rate: 0,
    min: 0,
  },
  {
    id: 'weak',
    get label() {
      return L.investWeak;
    },
    rate: 0.1,
    min: 300,
  },
  {
    id: 'best',
    get label() {
      return L.investBest;
    },
    rate: 0.1,
    min: 300,
  },
  {
    id: 'medical',
    get label() {
      return L.investMedical;
    },
    rate: 0.06,
    min: 200,
  },
  {
    id: 'mental',
    get label() {
      return L.investMental;
    },
    rate: 0.04,
    min: 150,
  },
];
const SPECIAL_COND = -3;
const MEDICAL = { cond: 15, injury: 3 };
const MENTAL_MORALE = 10;

/** 고른 투자(없거나 모르는 값이면 '투자 안 함'). */
export const investDef = (s: GameState): InvestDef =>
  INVESTS.find((d) => d.id === s.invest) ?? INVESTS[0]!;
export const investCost = (s: GameState, d: InvestDef): number =>
  salaryCost(s, d.rate, d.min, BAL.investCost);
/** 특훈이 올릴 능력치 — 지금 포지션의 핵심 능력치(가중치 0.1 이상) 중 가장 낮은 것 / 가장 높은 것. */
export function investTarget(s: GameState, id: 'weak' | 'best'): AttrKey {
  // T-11-399 두 역할 중 높은 쪽으로 재는 선수는 두 역할의 핵심 능력치에서 고른다(스트라이커로 잡힌 타깃맨의 피지컬).
  const ws = roleChoices(s).map((r) => GROUP_W[r]!);
  const core = ATTR_KEYS.filter((k) => ws.some((w) => (w[k] ?? 0) >= 0.1));
  return core.reduce((a, b) =>
    (id === 'weak' ? s.attrs[b] < s.attrs[a] : s.attrs[b] >= s.attrs[a]) ? b : a,
  );
}
function investEffect(s: GameState, id: InvestId): string[] {
  if (id === 'none') return [L.investSaveMoney];
  if (id === 'medical')
    return [
      L.condition({ v: `+${MEDICAL.cond}` }),
      L.investMedicalInjury({ games: MEDICAL.injury }),
    ];
  if (id === 'mental') return [L.morale({ v: `+${MENTAL_MORALE}` })];
  const k = investTarget(s, id);
  const cond = L.condition({ v: signed(SPECIAL_COND) });
  // 오르지 않는 특훈에 '▲'를 보이지 않는다.
  return investStuck(s, k) ? [cond] : [L.attrUp({ attr: labelOf(s, k) }), cond];
}
/** 카드 한 장: 효과(항목별), 비용 태그, 고르기 전에 알릴 것(note — 최고치 도달 · 거의 안 올라요).
 * 자금이 모자라면 affordable=false(화면이 버튼을 막는다)·태그 '자금 부족'. */
export function investCard(
  s: GameState,
  d: InvestDef,
): { effect: string[]; tag: string; note: string; affordable: boolean } {
  const cost = investCost(s, d);
  const affordable = s.money >= cost;
  const tag = !cost ? '' : affordable ? L.cost({ money: fmtMoney(cost) }) : L.investShort;
  const k = d.id === 'weak' || d.id === 'best' ? investTarget(s, d.id) : null;
  const max = k ? maxNote(s, k) : null;
  const note = max?.maxed ? max.tag : k && investTiny(s, k) ? L.investTiny : '';
  return { effect: investEffect(s, d.id), tag, note, affordable };
}
/** T-11-1018 지금 특훈해도 능력치가 보통 0.1 안팎밖에 오르지 않는지 — 돈을 쓰기 전에 알린다(표시만, RNG를 쓰지 않는다). */
export const investTiny = (s: GameState, k: AttrKey): boolean => investGainAt(s, k, 0.5) < 0.15;
/** 특훈 한 번의 상승폭(roll 0~1 — 0이 가장 적게, 1이 가장 많이). applyInvest와 같은 식이다. */
const investGainAt = (s: GameState, k: AttrKey, roll: number) =>
  attrGainAt(s, k, growthFactor(s), roll) * BAL.investGain;
/** T-11-1022 가장 많이(roll 1) 나와도 반올림에서 사라져 오르지 않는 특훈인지. */
const investStuck = (s: GameState, k: AttrKey) => !spreadPreview(s, k, investGainAt(s, k, 1)).any;
/** 거의 안 오르는 특훈의 설명: 오르지 않을 때가 있으면(가장 적게 나오면 0) 그렇게 적는다. */
function tinyHelp(s: GameState, k: AttrKey): string {
  if (investStuck(s, k)) return L.helpInvestStuck;
  return spreadPreview(s, k, investGainAt(s, k, 0)).face ? L.helpInvestTiny : L.helpInvestMaybe;
}
/** instead: 거의 안 오를 때 대신 권할 것 — 지금 이 선수가 쓸 수 있는 것만(app-core invest-view.ts가 정한다). */
export function investHelp(
  s: GameState,
  d: InvestDef,
  instead: { boost?: boolean; care?: boolean } = {},
): string {
  if (d.id === 'none') return L.helpInvestNone;
  if (d.id === 'medical') return L.helpInvestMedical({ games: MEDICAL.injury });
  if (d.id === 'mental') return L.helpInvestMental;
  const k = investTarget(s, d.id);
  const name = labelOf(s, k);
  const { bf, lopsided } = attrInfo(s, k);
  const potF = potGrowth(s);
  const age = ageGrowth(s);
  const { maxed, help } = maxNote(s, k);
  const tiny = !maxed && investTiny(s, k);
  const { boost = false, care = false } = instead;
  return [
    d.id === 'weak' ? L.helpInvestWeak({ attr: name }) : L.helpInvestBest({ attr: name }),
    maxed || tiny ? '' : L.helpInvestGain({ pct: pct(BAL.investGain) }),
    lopsided ? L.helpInvestLopsided({ pct: pct(1 - bf) }) : '',
    help,
    potF <= 0.5 ? L.helpNearPot({ pct: pct(1 - potF) }) : '',
    age.f / age.peak <= 0.5 ? L.helpAge({ pct: pct(1 - age.f / age.peak) }) : '',
    tiny ? tinyHelp(s, k) : '',
    (maxed || tiny) && (boost || care) ? L.helpInvestInstead({ boost, care }) : '',
    L.helpInvestSkip,
  ]
    .filter(Boolean)
    .join(' ');
}
/** T-11-200 화면 이름: 특훈은 대상 능력치를 바로 쓴다('수비 특훈'). 기록(investBroke)은 d.label 그대로. */
export function investName(s: GameState, d: InvestDef): string {
  return d.id === 'weak' || d.id === 'best'
    ? L.investAttr({ attr: labelOf(s, investTarget(s, d.id)) })
    : d.label;
}
/** 특훈 옆 작은 표시(약점·강점). */
export const investNote = (d: InvestDef): string =>
  d.id === 'weak' ? L.investWeakNote : d.id === 'best' ? L.investBestNote : '';
/** 이번 구간에 쓸 돈(개인 코치 + 자기 투자) — 화면의 '보유 → 남는 돈'. */
export const plannedSpend = (s: GameState): number =>
  (s.training === 'coach' ? coachCost(s) : 0) + investCost(s, investDef(s));
/** 훈련 다음, 경기 전에 적용한다(turn.ts playPhase). */
export function applyInvest(s: GameState) {
  const d = investDef(s);
  const id = d.id;
  if (id === 'none') return;
  const cost = investCost(s, d);
  if (s.money < cost) {
    log(s, L.investBroke({ label: d.label }));
    s.invest = 'none';
    return;
  }
  addStat(s, 'money', -cost);
  if (id === 'medical') {
    addStat(s, 'cond', MEDICAL.cond);
    if (s.injury > 0) s.injury = Math.max(0, s.injury - MEDICAL.injury);
    return;
  }
  if (id === 'mental') {
    addStat(s, 'morale', MENTAL_MORALE);
    return;
  }
  const k = investTarget(s, id);
  addAttr(s, k, attrGain(s, k, growthFactor(s)) * BAL.investGain);
  addStat(s, 'cond', SPECIAL_COND);
}
