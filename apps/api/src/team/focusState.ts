import type { FocusState } from '@offside/contracts';
import { ENHANCE_MAX } from '@offside/contracts/card-enhance';
import {
  FOCUS_COACHES,
  focusFreshRun,
  focusNext,
  focusSureLeft,
  type FocusCard,
} from '@offside/contracts/focus-training';
import { missNow, type EnhanceCardRow, type FocusMode } from '../db/repos/cardEnhance.js';
import { focusExpiresAt, focusRunLive } from '../db/repos/focusTraining.js';

// T-11-1001 집중 훈련 화면 상태. 조회 · 시도 · 멈추기 응답이 모두 이것을 싣고, 판정도 같은 focusNext를 쓴다(보이는 확률 = 판정 확률).

/** 카드에 남는 값(옛 게이지는 횟수로 옮겨 읽는다). */
export const focusCardOf = (
  card: EnhanceCardRow,
  mode: Pick<FocusMode, 'gaugeMax'>,
): FocusCard => ({
  focus: card.focus,
  zone: card.zone,
  miss: missNow(card, mode.gaugeMax),
});

export function focusStateOf(card: EnhanceCardRow, mode: FocusMode, now: string): FocusState {
  const kept = focusCardOf(card, mode);
  const max = card.level >= ENHANCE_MAX;
  const live = !max && focusRunLive(card.run, card, now) ? card.run : null;
  const next = live && focusNext(live.coach, card.tier, live, kept, mode.rules);
  return {
    open: mode.open,
    card: {
      level: card.level,
      tier: card.tier,
      ...kept,
      sureLeft: max ? null : focusSureLeft(card.level, kept.miss),
    },
    run:
      live && next
        ? {
            id: live.runId,
            coach: live.coach,
            start: live.start,
            level: live.level,
            stack: live.stack,
            tries: live.tries,
            expiresAt: focusExpiresAt(live),
            next,
          }
        : null,
    coaches: FOCUS_COACHES.flatMap((coach) => {
      const first = focusNext(coach, card.tier, focusFreshRun(card.level), kept, mode.rules);
      return first ? [{ coach, next: first }] : [];
    }),
  };
}
