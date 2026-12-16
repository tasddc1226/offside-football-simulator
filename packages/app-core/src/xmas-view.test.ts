import { XMAS_EVENT, XMAS_SOCKS, XMAS_TREE_STEPS } from '@offside/contracts/xmas';
import { describe, expect, it } from 'vitest';
import { sockState, xmasZeroEvent } from './xmas-view.js';

describe('T-11-834 진행 0 카드(세션 없는 첫 방문)', () => {
  it('양말 세 개는 모두 아직, 로그인 전, 트리는 local로 그리지 않는다', () => {
    const ev = xmasZeroEvent();
    expect(ev.local).toBe(true);
    expect(ev.owner).toBe(false);
    expect(ev.phase).toBe('open');
    expect(ev.socks.map((s) => [s.key, sockState(ev, s)])).toEqual([
      ['start', 'todo'],
      ['retire', 'todo'],
      ['team', 'todo'],
    ]);
    expect(ev.socks.map((s) => s.reward)).toEqual([
      XMAS_SOCKS.start,
      XMAS_SOCKS.retire,
      XMAS_SOCKS.team,
    ]);
    expect(ev.tree.goal).toBe(XMAS_EVENT.treeGoal);
    expect(ev.tree.steps).toHaveLength(XMAS_TREE_STEPS.length);
    expect(ev.tree.steps.every((s) => !s.reached && !s.claimed)).toBe(true);
  });

  it('보상 표를 복사해 화면이 바꿔도 규칙 표는 그대로다', () => {
    const ev = xmasZeroEvent();
    ev.socks[0]!.reward.reroll = 99;
    expect(XMAS_SOCKS.start.reroll).not.toBe(99);
  });
});
