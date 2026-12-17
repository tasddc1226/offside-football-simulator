import { it, expect } from 'vitest';
import { setStorage } from '@offside/game/storage';
import { observeGoals, forgetGoals } from './goalRetention.js';
import { impactOnce } from './funnelEvents.js';
it('locks the first confirmed group per KST day and forgets it on withdrawal', () => {
  let raw: string | null = null;
  setStorage({
    getItem: () => raw,
    setItem: (_, v) => {
      raw = v;
    },
  });
  const events: string[] = [];
  const send = (x: string) => events.push(x);
  const start = Date.parse('2026-12-10T14:59Z');
  observeGoals(send, 'impact_goal_enroll_pick', start);
  observeGoals(send, 'impact_goal_enroll_skip', start);
  observeGoals(send, '', start + 60000);
  observeGoals(send, '', start + 61000);
  observeGoals(send, '', start + 7 * 86400000);
  expect(events).toEqual(['impact_goal_enroll_pick', 'impact_goal_d1_pick', 'impact_goal_d7_pick']);
  forgetGoals();
  expect(raw).toBe('null');
});
it('ignores no offer and counts a changed choice as skipped', () => {
  const events: unknown[] = [];
  const record = impactOnce((e) => events.push(e));
  expect(events).toEqual([]);
  record.started(true);
  expect(events).toEqual([{ kind: 'impact', action: 'create_start' }]);
  events.length = 0;
  record('goal_offer');
  record('goal_pick');
  record.started(false);
  expect(events.at(-1)).toEqual({ kind: 'impact', action: 'goal_enroll_skip' });
});
