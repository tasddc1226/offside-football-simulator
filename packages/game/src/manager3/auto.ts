// T-11-885 감독 커리어 3 빠른 진행(클럽 멤버십 혜택). 손으로 '구간 진행' → '다음'을 누르는 것과 같은 엔진 함수를 같은 순서로
// 부르기만 한다. 지시 · 확률 · 난수 소비가 손으로 진행할 때와 같아서 같은 세이브면 결과도 같다. 선택지 이야기 · 겨울 이적시장 ·
// 시즌 리뷰(경질 포함)처럼 감독이 정해야 하는 자리에서는 멈춘다.
import { continueBlock, playBlock } from './season.js';
import type { M3BlockReport, M3State } from './types.js';

/** 빠른 진행이 멈춘 까닭. event: 선택지 이야기, window: 이적시장, review: 시즌 리뷰, other: 진행할 구간이 없다. */
export type M3FastStop = 'event' | 'window' | 'review' | 'other';

export interface M3FastResult {
  stop: M3FastStop;
  /** 이번에 치른 구간 보고(치른 순서). 아무 구간도 치르지 않았으면 빈 배열. */
  reports: M3BlockReport[];
}

/** 경기 구간 · 구간 결과에서만 쓸 수 있다(선택지 이야기에 답하지 않은 결과 화면은 제외). */
export function canFastForward(s: M3State): boolean {
  if (s.phase === 'block') return true;
  if (s.phase !== 'blockResult') return false;
  const ev = s.lastReport?.event;
  return !ev || ev.choice !== null;
}

/** 감독이 정할 자리가 나올 때까지 구간을 치르고 넘긴다. 한 시즌을 넘지 않는다(리뷰에서 멈춘다). */
export function fastForward(s: M3State): M3FastResult {
  const reports: M3BlockReport[] = [];
  if (!canFastForward(s)) return { stop: 'other', reports };
  // 한 시즌은 구간 6개라 결과 화면 넘기기를 합쳐도 이 횟수 안에서 끝난다. 엔진이 제자리에서 멈추는 일을 막는 안전장치다.
  for (let guard = 0; guard < 32; guard++) {
    if (s.phase === 'block') {
      const rep = playBlock(s);
      if (!rep) return { stop: 'other', reports };
      reports.push(rep);
      continue;
    }
    if (s.phase === 'blockResult') {
      const ev = s.lastReport?.event;
      if (ev && ev.choice === null) return { stop: 'event', reports };
      if (!continueBlock(s)) return { stop: 'other', reports };
      continue;
    }
    if (s.phase === 'window') return { stop: 'window', reports };
    if (s.phase === 'review') return { stop: 'review', reports };
    return { stop: 'other', reports };
  }
  return { stop: 'other', reports };
}
