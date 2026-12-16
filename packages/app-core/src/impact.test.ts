import { it, expect, vi } from 'vitest';
import { impactOnce, funnelParams } from './funnelEvents.js';
import { rememberGoal, takeGoalResult } from './careerGoal.js';
it('counts each action once per create screen', () => {
  const send = vi.fn();
  const record = impactOnce(send);
  record('goal_offer');
  record('goal_pick');
  record('goal_offer');
  expect(send.mock.calls.map(([e]) => funnelParams(e)?.name)).toEqual([
    'impact_goal_offer',
    'impact_goal_pick',
  ]);
});
it('only evaluates the matching career once', () => {
  const line = { pos: 'FW' as const, apps: 3, caps: 0, goals: 2, assists: 1 };
  rememberGoal('one', { pos: 'FW', key: 'goals', target: 2, text: '' });
  expect(takeGoalResult('two', line)).toBeNull();
  expect(takeGoalResult('one', line)).toBe(true);
  expect(takeGoalResult('one', line)).toBeNull();
});
