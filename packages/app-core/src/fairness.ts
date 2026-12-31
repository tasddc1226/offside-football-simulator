// T-11-141 확률 도감의 '확률과 공정성' — 잠재력 등급·강화 확률을 게임 코드의 값에서 바로 계산한다(웹 Fairness.svelte · 앱
// screens/hof/Fairness.tsx는 이 결과를 그리기만 한다). 경기 중 화면에는 숫자를 내지 않고 이 표만 정확한 값을 보여 준다.
import type { BalanceHistory, BalancePatch } from '@offside/contracts';
import { getLocale } from '@offside/contracts/i18n';
import { REROLL_MILEAGE, scoutPityAt } from '@offside/contracts/cup';
import {
  BALANCE_KEYS,
  BALANCE_SPEC,
  PRESEASON_POT,
  resolveBalance,
  type BalanceKey,
  type BalanceKnob,
} from '@offside/contracts/balance';
import { latestBalance, subscribeLatestBalance } from '@offside/game/balance';
import { BOOST, BOOST_PITY_PCT } from '@offside/game/boost';
import {
  ENHANCE_MAX,
  enhanceCost,
  enhanceDownBp,
  enhanceRateBp,
} from '@offside/contracts/card-enhance';
import {
  FOCUS_COACHES,
  FOCUS_RULES,
  focusCost,
  focusFreshRun,
  focusOdds,
} from '@offside/contracts/focus-training';
import { focusCoachName, focusCoachNote, focusRuleLines } from './focusTraining.js';
import { fmtValue } from './format.js';
import { gradeOf } from '@offside/game/stats';
import { phi } from '@offside/game/premiumScout';
import { cachedGet } from './api/client';
import { balanceKeysText as K } from './i18n/ko/balanceKeys';
import { fairnessText as L } from './i18n/ko/fairness';
import { focusTrainingText as F } from './i18n/ko/focusTraining';

export const GRADES = ['S', 'A', 'B', 'C', 'D'] as const;
export type Grade = (typeof GRADES)[number];

/** 잠재력 = clamp(round(평균 + 정규난수 × 편차), 55, 96)일 때(candidates.ts) 등급별 확률(0~1). 정수 잠재력마다 확률을
 * 구해 게임의 gradeOf로 묶으므로 등급 경계가 바뀌어도 표가 따라간다. */
export function gradeOdds(mean: number, sd: number): Record<Grade, number> {
  const below = (x: number) => phi((x - mean) / sd);
  const out = { S: 0, A: 0, B: 0, C: 0, D: 0 } as Record<Grade, number>;
  for (let v = 55; v <= 96; v++) {
    const lo = v === 55 ? 0 : below(v - 0.5);
    const hi = v === 96 ? 1 : below(v + 0.5);
    out[gradeOf(v) as Grade] += hi - lo;
  }
  return out;
}

/** '확률과 공정성'에 적는 연속 다시 뽑기 횟수. */
const REROLL_STREAK = 10;

/** 후보 셋 중 하나 이상이 그 등급 이상일 확률. */
export const atLeastOneOf3 = (p: number) => 1 - (1 - p) ** 3;

/** 표에 쓰는 퍼센트(소수 한 자리, 0.1% 미만은 '<0.1%'). */
export const oddsPct = (p: number) => (p > 0 && p < 0.001 ? '<0.1%' : `${(p * 100).toFixed(1)}%`);

/** 화면에 그대로 그리는 '확률과 공정성' 칸. */
export interface FairnessView {
  promises: (readonly [string, string])[];
  /** [등급, 시즌 중 시작, 프리시즌 시작]. */
  pot: (readonly [Grade, string, string])[];
  potNotes: string[];
  /** [단계 이름, 첫 시도 확률]. */
  boost: (readonly [string, string])[];
  boostNote: string;
  /** [단계, 성공, 유지, 실패, 비용]. 최고 OVR 90 미만 카드 기준이다. */
  enhance: (readonly [string, string, string, string, string])[];
  enhanceNotes: string[];
  /** T-11-1001 집중 훈련(밸런스 focusTraining)이 켜졌을 때만. 있으면 enhance 표 대신 이것을 그린다. */
  focus?: FocusFairness;
  hidden: (readonly [string, string])[];
}

export interface FocusFairness {
  /** 코치별 첫 시도 확률: [단계, 대성공, 성공, 유지, 하락]. */
  oddsHead: string[];
  coaches: { name: string; note: string; rows: string[][] }[];
  /** 코치와 상관없는 값: [단계, 시도 비용, 코치비, 확정 성공까지 못 오른 횟수]. */
  costHead: string[];
  costs: string[][];
  notes: string[];
}

/** 서버 판정과 같은 규칙표(contracts focusOdds · focusCost)에서 바로 만든다. 최고 OVR 90 미만 카드 기준이다. */
function focusFairness(values: ReturnType<typeof latestBalance>['values']): FocusFairness {
  const levels = Array.from({ length: ENHANCE_MAX }, (_, level) => level);
  const step = (level: number) => `+${level}`;
  const pct = (bp: number) => `${bp / 100}%`;
  const rules = { costScale: values.enhanceCostScale };
  return {
    oddsHead: [L.enhanceColLv, F.great, F.up, F.keep, F.down],
    coaches: FOCUS_COACHES.map((coach) => ({
      name: focusCoachName(coach),
      note: focusCoachNote(coach),
      rows: levels.map((level) => {
        const o = focusOdds(coach, 'normal', focusFreshRun(level), { zone: 0, miss: 0 });
        return [step(level), pct(o.great), pct(o.up), pct(o.keep), pct(o.down)];
      }),
    })),
    costHead: [L.enhanceColLv, L.enhanceColCost, F.fee, F.tallySure],
    costs: levels.map((level) => {
      const cost = focusCost(level, false, rules) ?? 0;
      const fee = (focusCost(level, true, rules) ?? 0) - cost;
      return [step(level), fmtValue(cost), fmtValue(fee), String(FOCUS_RULES.sure[level])];
    }),
    notes: [
      ...focusRuleLines(),
      ...(values.rookieEnhanceDays > 0 && values.rookieEnhanceScale < 1
        ? [
            F.ruleRookie({
              days: values.rookieEnhanceDays,
              off: Math.round((1 - values.rookieEnhanceScale) * 100),
            }),
          ]
        : []),
      ...(values.enhanceOpen ? [] : [L.enhanceClosed]),
    ],
  };
}

export function fairnessView(): FairnessView {
  const { v, values } = latestBalance();
  const season = gradeOdds(values.potMean, values.potSd);
  const pre = gradeOdds(PRESEASON_POT.mean, PRESEASON_POT.sd);
  return {
    promises: [
      [L.promiseSameTerm, L.promiseSame],
      [L.promiseDeviceTerm, L.promiseDevice],
      [L.promiseShownTerm, L.promiseShown],
      [L.promiseVersionTerm, L.promiseVersion],
    ],
    pot: GRADES.map((g) => [g, oddsPct(season[g]), oddsPct(pre[g])] as const),
    potNotes: [
      L.atLeastOne({
        grade: 'S',
        season: oddsPct(atLeastOneOf3(season.S)),
        pre: oddsPct(atLeastOneOf3(pre.S)),
      }),
      // 다시 뽑기는 매번 독립이다. 평균 횟수와 연속으로 S가 없을 확률을 같이 보여 준다(라운지 '패치했나' 체감, 12-05).
      L.rerollStreak({
        every: Math.round(1 / atLeastOneOf3(season.S)),
        streak: REROLL_STREAK,
        miss: oddsPct((1 - atLeastOneOf3(season.S)) ** REROLL_STREAK),
      }),
      // T-11-196 프리미엄 스카우트권: 모든 후보의 S 확률 premiumSMult배 · 1명 A 이상 보장(premiumScout.ts scoutOdds와 같은 식).
      L.premium({
        season: oddsPct(Math.min(1, values.premiumSMult * season.S)),
        pre: oddsPct(Math.min(1, values.premiumSMult * pre.S)),
        mult: values.premiumSMult,
      }),
      // T-11-244 프리미엄 스카우트 천장(contracts SCOUT_PITY_*).
      L.premiumPity(scoutPityAt()),
      // T-11-248 리롤권 마일리지(contracts REROLL_MILEAGE).
      L.rerollMileage({ need: REROLL_MILEAGE }),
      `${L.potNote} ${L.version({ v })}`,
    ],
    // T-11-593 대성공(두 단계)은 성공 확률 × boostGreat. 두 단계가 최고 단계를 넘는 마지막 단계엔 없다(boost.ts boostGreatChance).
    boost: BOOST.p.map((p, i) => {
      const great = i + 2 <= BOOST.p.length ? p * 100 * values.boostGreat : 0;
      return [
        L.boostLv({ lv: i + 1 }),
        great > 0
          ? L.boostGreatPct({ pct: Math.round(p * 100), great })
          : `${Math.round(p * 100)}%`,
      ] as const;
    }),
    boostNote:
      values.boostGreat > 0
        ? `${L.boostNote({ pity: `${BOOST_PITY_PCT}%p` })} ${L.boostSureNote} ${L.boostGreatNote({ pct: values.boostGreat * 100 })}`
        : `${L.boostNote({ pity: `${BOOST_PITY_PCT}%p` })} ${L.boostSureNote}`,
    enhance: Array.from({ length: ENHANCE_MAX }, (_, level) => {
      const rules = { rateScale: values.enhanceRateScale, costScale: values.enhanceCostScale };
      const up = enhanceRateBp(level, rules);
      const down = enhanceDownBp(level, rules);
      return [
        `+${level} → +${level + 1}`,
        `${up / 100}%`,
        `${(10000 - up - down) / 100}%`,
        `${down / 100}%`,
        fmtValue(enhanceCost(level, rules) ?? 0),
      ] as const;
    }),
    enhanceNotes: [
      L.enhanceNote,
      // T-11-864c 새 구단주 할인(밸런스로 켰을 때만).
      ...(values.rookieEnhanceDays > 0 && values.rookieEnhanceScale < 1
        ? [
            L.enhanceRookie({
              days: values.rookieEnhanceDays,
              off: Math.round((1 - values.rookieEnhanceScale) * 100),
            }),
          ]
        : []),
      // T-11-939 강화 게이지(밸런스로 켰을 때만).
      ...(values.enhanceGaugeStep > 0 && values.enhanceGaugeMax > 0
        ? [
            L.enhanceGauge({
              lv: values.enhanceGaugeFrom,
              n: Math.ceil(values.enhanceGaugeMax / values.enhanceGaugeStep - 1e-9),
            }),
          ]
        : [L.enhanceNoGauge]),
      ...(values.enhanceOpen ? [] : [L.enhanceClosed]),
    ],
    ...(values.focusTraining >= 1 ? { focus: focusFairness(values) } : {}),
    hidden: [
      [L.hiddenPotTerm, L.hiddenPot],
      [L.hiddenBloomTerm, L.hiddenBloom],
      [L.hiddenStoryTerm, L.hiddenStory],
    ],
  };
}

/** 현재 표를 바로 전달하고, 늦게 받은 밸런스도 반영한다. 요청을 새로 보내지 않는다. */
export function subscribeFairness(listener: (view: FairnessView) => void): () => void {
  listener(fairnessView());
  return subscribeLatestBalance(() => listener(fairnessView()));
}

// ───────── T-11-141 공개 밸런스 이력 (T-11-333 코드 배포 패치 포함) ─────────
const num = (v: number) => String(Math.round(v * 1000) / 1000);
function fmt(k: BalanceKey, v: number): string {
  const unit = (BALANCE_SPEC[k] as BalanceKnob).unit;
  if (unit === 'man') return fmtValue(v);
  return unit === 'pct' ? `${num(v * 100)}%` : unit === 'x' ? `×${num(v)}` : num(v);
}
const diff = (k: BalanceKey, before: number, after: number) =>
  [K[k], `${fmt(k, before)} → ${fmt(k, after)}`] as const;
const mapDiff = (a: Record<string, number>, b: Record<string, number>) =>
  new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => a[k] !== b[k])).size;
/** 한국어 원문과 번역 중 지금 언어(없으면 한국어, 번체 중국어 문구가 없는 옛 항목은 영어). */
const pick = <T>(t: { ko: T; en?: T | undefined; ja?: T | undefined; zh?: T | undefined }): T => {
  const lang = getLocale();
  return t[lang] ?? (lang === 'zh' ? t.en : undefined) ?? t.ko;
};

export type HistoryRow = {
  /** 목록 key — 버전은 `v<번호>`, 패치는 릴리즈 노트 항목 id. */
  id: string;
  appliedAt: string;
  /** 바뀐 밸런스 항목 — [이름, 이전 → 이후]. 버전은 바로 앞(먼저 적용된) 버전과, 맨 처음 버전은 기본값과 비교한다. */
  changes: (readonly [string, string])[];
} & (
  | { kind: 'version'; version: number; active: boolean }
  | {
      /** T-11-333 코드 배포로 적용된 패치(산식·규칙 변경). 문구는 릴리즈 노트 항목과 같다. */
      kind: 'patch';
      title: string;
      items: string[];
      /** 패치를 알린 릴리즈 노트 글(소식 → 업데이트). 없으면 null. */
      postId: string | null;
    }
);

function versionRows(h: BalanceHistory): HistoryRow[] {
  // 맨 끝에 기본값을 붙여 버전마다 바로 뒤(먼저 적용된) 값과 비교한다.
  const resolved = [...h.versions.map((v) => resolveBalance(v.values)), resolveBalance()];
  return h.versions.map((v, i) => {
    const [after, before] = [resolved[i]!, resolved[i + 1]!];
    const changes: (readonly [string, string])[] = BALANCE_KEYS.filter(
      (k) => before[k] !== after[k],
    ).map((k) => diff(k, before[k], after[k]));
    for (const m of ['eventWeight', 'choiceBonus'] as const) {
      const n = mapDiff(before[m], after[m]);
      if (n) changes.push([K[m]({ n }), '']);
    }
    return {
      kind: 'version',
      id: `v${v.version}`,
      version: v.version,
      appliedAt: v.activatedAt,
      active: v.active,
      changes,
    };
  });
}

const patchRow = (p: BalancePatch): HistoryRow => ({
  kind: 'patch',
  id: p.id,
  appliedAt: p.appliedAt,
  title: pick(p.title),
  items: pick(p.items),
  postId: p.postId,
  changes: p.changes.map((c) => diff(c.key, c.from, c.to)),
});

/** 서버 이력(버전 + 코드 배포 패치)을 최근 적용 순 화면 줄로 바꾼다. */
export function historyRows(h: BalanceHistory): HistoryRow[] {
  return [...versionRows(h), ...(h.patches ?? []).map(patchRow)].sort((a, b) =>
    b.appliedAt.localeCompare(a.appliedAt),
  );
}

/** 확률 도감에서 이력을 펼칠 때만 부른다(10분 메모, 서버는 엣지 캐시). 실패는 메모하지 않아 다시 펼치면 다시 부른다. */
export const loadHistoryRows = (): Promise<HistoryRow[] | 'error'> =>
  cachedGet<BalanceHistory>('/v1/balance/history', 600_000).then((r) =>
    r.ok ? historyRows(r.data) : 'error',
  );
