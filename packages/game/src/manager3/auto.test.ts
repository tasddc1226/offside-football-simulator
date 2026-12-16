import { describe, expect, it } from 'vitest';
import type { ManagerOrigin } from '@offside/contracts/manager-rules';
import {
  acceptOffer,
  answerEvent,
  canFastForward,
  closeWindow,
  continueBlock,
  continueReview,
  fastForward,
  newManager3,
  playBlock,
  startSeason,
  targetOptions,
  type M3State,
} from '../manager3.js';

const origin: ManagerOrigin = {
  pos: 'FW',
  dpos: null,
  seasons: 14,
  apps: 380,
  clubs: 2,
  trophies: 3,
  caps: 20,
  peak: 88,
  legendScore: 500,
  retireAge: 34,
  nation: null,
};

/** 첫 시즌 경기 구간까지(첫 제의 수락 → 첫 목표로 시즌 시작 → 여름 이적시장 닫기). */
function toFirstBlock(seed: number): M3State {
  const s = newManager3({ id: 'mgr_ff', careerId: 'c_ff', seed, origin });
  acceptOffer(s, 0);
  startSeason(s, targetOptions(s)[0]!);
  if (s.phase === 'window') closeWindow(s);
  expect(s.phase).toBe('block');
  return s;
}

/** 손으로 진행: 감독이 정할 자리(이야기 · 이적시장 · 리뷰)까지 '구간 진행' → '다음'. */
function manualUntilStop(s: M3State) {
  for (;;) {
    if (s.phase === 'block') playBlock(s);
    else if (s.phase === 'blockResult') {
      const ev = s.lastReport?.event;
      if (ev && ev.choice === null) return;
      continueBlock(s);
    } else return;
  }
}

/** 멈춘 자리를 정해진 방식으로 넘긴다(이야기는 첫 선택, 이적시장은 닫기). 리뷰면 false. */
function resolveStop(s: M3State): boolean {
  if (s.phase === 'blockResult') return answerEvent(s, 0);
  if (s.phase === 'window') return closeWindow(s) !== null;
  return false;
}

describe('감독 커리어 3 빠른 진행', () => {
  it.each([3, 11, 42, 2026])('시드 %i: 손으로 진행한 시즌과 상태가 똑같다', (seed) => {
    const a = toFirstBlock(seed);
    const b = toFirstBlock(seed);
    for (let i = 0; i < 40; i++) {
      manualUntilStop(a);
      const r = fastForward(b);
      expect(b).toEqual(a);
      expect(r.stop).toBe(
        a.phase === 'blockResult' ? 'event' : a.phase === 'window' ? 'window' : 'review',
      );
      if (!resolveStop(a)) break;
      resolveStop(b);
    }
    expect(a.phase).toBe('review');
    expect(b).toEqual(a);
  });

  it('치른 구간 보고를 순서대로 돌려준다', () => {
    const s = toFirstBlock(42);
    const r = fastForward(s);
    expect(r.reports.length).toBeGreaterThan(0);
    expect(r.reports.map((x) => x.block)).toEqual(r.reports.map((_, i) => i));
  });

  it('답하지 않은 이야기 · 리뷰 · 제의 단계에서는 진행하지 않는다', () => {
    const s = toFirstBlock(42);
    let r = fastForward(s);
    for (let i = 0; i < 40 && r.stop !== 'event'; i++) {
      if (r.stop === 'review') {
        continueReview(s);
        while (s.phase === 'offers' || s.phase === 'preseason') {
          if (s.phase === 'offers') acceptOffer(s, 0);
          else startSeason(s, targetOptions(s)[0]!);
        }
        if (s.phase === 'window') closeWindow(s);
      } else resolveStop(s);
      r = fastForward(s);
    }
    expect(r.stop).toBe('event');
    expect(canFastForward(s)).toBe(false);
    const before = structuredClone(s);
    expect(fastForward(s)).toEqual({ stop: 'other', reports: [] });
    expect(s).toEqual(before);

    const fresh = newManager3({ id: 'mgr_ff2', careerId: 'c_ff2', seed: 5, origin });
    expect(canFastForward(fresh)).toBe(false);
    expect(fastForward(fresh).stop).toBe('other');
  });
});
