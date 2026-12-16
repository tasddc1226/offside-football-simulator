import { expect, it } from 'vitest';
import { careerGoal, youthRole } from './careerGoal.js';
const fw = { pos: 'FW', goals: 9, assists: 2, apps: 20, caps: 3 } as const;
it('uses a position-specific target and includes the current retirement only on the report', () => {
  expect(careerGoal([])).toBeNull();
  expect(careerGoal([], fw)).toMatchObject({ key: 'goals', target: 10 });
  expect(careerGoal([fw], { ...fw, pos: 'MF' })).toMatchObject({ key: 'assists', target: 3 });
  expect(careerGoal([], { ...fw, pos: 'GK', caps: 0 })?.target).toBe(1);
});
it('offers an underrepresented position without changing the saved ranking', () => {
  const history = Object.freeze(Array(10).fill(fw));
  expect(careerGoal(history)?.pos).toBe('MF');
  expect(careerGoal(history, { ...fw, pos: 'MF' })?.pos).toBe('MF');
});
it('checks real youth slots and never replaces a signed player', () => {
  expect(
    youthRole(
      [
        { slot: 'GK', careerId: null },
        { slot: 'ST', careerId: null },
      ],
      'FW',
    ),
  ).toBe('ST');
  expect(youthRole([{ slot: 'ST', careerId: 'signed' }], 'FW')).toBeUndefined();
});

it('ignores null placeholders while the team is not yet populated', () => {
  expect(youthRole(Array(11).fill(null), 'FW')).toBeUndefined();
  expect(youthRole([null, { slot: 'GK', careerId: null }], 'FW')).toBe('GK');
});
