// T-11-1001 집중 훈련 화면(웹 · 앱)이 함께 쓰는 값. 확률 · 비용 · 상태는 모두 서버 응답(EnhanceStateResponse.focus)을 그대로 쓰고
// 여기서는 다시 계산하지 않는다.
import type {
  FocusStartBody,
  FocusState,
  FocusTally,
  FocusTryBody,
  FocusTryResponse,
} from '@offside/contracts';
import {
  FOCUS_RULES,
  type FocusCoach,
  type FocusKind,
  type FocusNext,
} from '@offside/contracts/focus-training';
import { enhanceErrorText } from './cardEnhance.js';
import { focusTrainingText as L } from './i18n/ko/focusTraining.js';

export const focusCoachName = (c: FocusCoach): string =>
  c === 'steady' ? L.coachSteady : c === 'comeback' ? L.coachComeback : L.coachBurst;

export function focusCoachNote(c: FocusCoach): string {
  if (c === 'steady') return L.coachSteadyNote;
  if (c === 'burst') return L.coachBurstNote;
  const { stackMul, stackMax } = FOCUS_RULES.coach.comeback;
  const muls = Array.from({ length: stackMax }, (_, i) =>
    L.mul({ x: String(Math.round((1 + stackMul * (i + 1)) * 10) / 10) }),
  );
  return L.coachComebackNote({ muls: muls.join(', ') });
}

export const focusKindName = (k: FocusKind): string => L[k];
/** 만분율 → '12%'. */
export const focusPct = (bp: number): string => `${bp / 100}%`;

/** 지금 화면이 칠 시도: 진행 중 훈련이면 그 다음 시도, 아니면 고른 코치의 첫 시도. 가장 높은 단계면 null. */
export const focusNextOf = (s: FocusState, coach: FocusCoach): FocusNext | null =>
  s.run?.next ?? s.coaches.find((c) => c.coach === coach)?.next ?? null;

const seen = (s: FocusState, next: FocusNext) => ({
  level: s.card.level,
  focus: s.card.focus,
  zone: s.card.zone,
  miss: s.card.miss,
  cost: next.cost,
  odds: next.odds,
});
/** 첫 시도 요청(본 상태를 그대로 싣는다). */
export const focusStartBody = (s: FocusState, coach: FocusCoach): FocusStartBody | null => {
  const next = s.coaches.find((c) => c.coach === coach)?.next;
  return next && !s.run ? { coach, ...seen(s, next) } : null;
};
/** 이어 치기 요청. */
export const focusTryBody = (s: FocusState): FocusTryBody | null =>
  s.run ? { runId: s.run.id, tries: s.run.tries, ...seen(s, s.run.next) } : null;

/** 결과 한 줄. */
export function focusResultText(r: Pick<FocusTryResponse, 'kind' | 'from' | 'to' | 'sure'>) {
  const n = r.to - r.from;
  switch (r.kind) {
    case 'great':
      return r.sure ? L.resultSureGreat({ n }) : L.greatStep({ n });
    case 'up':
      return r.sure ? L.resultSureUp({ n }) : L.resultUp({ n });
    case 'keep':
      return L.keep;
    case 'down':
      return r.to === r.from ? L.resultDownSafe : L.resultDown({ from: r.from, to: r.to });
  }
}

/** 확률이 바뀐 까닭(집중 상태 · 유지 · 이번 훈련에서 오른 단계). 바뀐 것이 없으면 빈 배열. */
export function focusOddsWhy(s: FocusState): { why: string; change: string; good: boolean }[] {
  const run = s.run;
  if (!run) return [];
  const { odds, base, sure, zone } = run.next;
  if (sure) return [{ why: L.sureNow, change: L.sureWhy({ n: s.card.miss }), good: true }];
  const out: { why: string; change: string; good: boolean }[] = [];
  const why = [zone ? L.whyZone : '', run.stack ? L.whyStack({ n: run.stack }) : ''].filter(
    Boolean,
  );
  if (why.length && base.up !== odds.up)
    out.push({
      why: why.join(', '),
      change: L.whyUp({ from: focusPct(base.up), to: focusPct(odds.up) }),
      good: true,
    });
  if (!zone && odds.down > base.down)
    out.push({
      why: L.whyGain({ n: run.level - run.start }),
      change: L.whyDown({ from: focusPct(base.down), to: focusPct(odds.down) }),
      good: false,
    });
  return out;
}

/** 규칙 글(숫자는 규칙표에서 읽는다). */
export function focusRuleLines(): string[] {
  const R = FOCUS_RULES;
  return [
    L.ruleFee({ max: R.maxTries }),
    L.ruleDown,
    L.ruleRise({ n: R.rise }),
    L.ruleFocus({
      keep: R.focusKeep,
      down: R.focusDown,
      max: R.focusMax,
      tries: R.zoneTries,
      x: R.zoneUp,
    }),
    L.ruleSure({ n: R.sure[0], n8: R.sure[8], n9: R.sure[9] }),
    L.ruleTier({ high: R.tier.high, top: R.tier.top }),
    L.ruleCard,
    L.ruleSave,
  ];
}

/** 대성공 · 확정 성공 집계 문구(없으면 빈 배열). '강화 실제 결과'와 '내 강화 기록'에 붙인다. */
export function focusTallyLines(t: FocusTally | undefined): string[] {
  if (!t) return [];
  const n = (v: number) => Math.round(v).toLocaleString('en-US');
  return [
    L.tallyGreatLine({ n: n(t.great), k: n(t.greatExpectedBp / 10_000) }),
    ...(t.sure ? [L.tallySureLine({ n: n(t.sure), m: n(t.sureSuccess) })] : []),
  ];
}

/** 서버 거절 이유 문구. reload면 상태를 다시 조회한다(방식이 바뀌었거나 본 상태와 다르다). */
export function focusErrorText(e: { reason?: string | undefined; message?: string }) {
  switch (e.reason) {
    case 'FOCUS_CLOSED':
      return { text: L.changed, reload: true };
    case 'FOCUS_STALE':
      return { text: L.stale, reload: true };
    case 'ENHANCE_CLOSED':
      return { text: L.closed, reload: true };
    case 'FOCUS_TRAINING':
      return { text: L.training, reload: false };
    default:
      return { text: enhanceErrorText(e), reload: false };
  }
}
