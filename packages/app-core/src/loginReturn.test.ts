import { expect, it, vi } from 'vitest';
import { restoreLoginReturn, type LoginReturn } from './loginReturn.js';
import { initialAppState } from './state.js';

vi.mock('@offside/game/hof-store', () => ({ loadHOF: () => [{ id: 'local' }] }));

function follow(back: LoginReturn) {
  const state = initialAppState();
  const board = vi.fn();
  const legend = vi.fn();
  const handled = restoreLoginReturn(back, state, board, legend);
  return { state, board, legend, handled };
}

it('restores screen destinations without dropping the team or post', () => {
  for (const name of ['chat', 'market', 'guild', 'cup', 'league', 'home'] as const) {
    expect(follow({ [name]: true } as LoginReturn).state.screen).toBe(name);
  }
  expect(follow({ myTeam: true }).state).toMatchObject({ screen: 'team', teamView: 'team' });
  expect(follow({ team: 'away' }).state).toMatchObject({
    screen: 'hof',
    hof: { tab: 'teams', team: 'away' },
  });
  expect(follow({ board: 'notice', postId: 'post' }).board).toHaveBeenCalledWith('notice', 'post');
});

it('leaves the platform fallback available for a missing retired player', () => {
  expect(follow({ career: 'local' }).legend).toHaveBeenCalledWith({ id: 'local' });
  const missing = follow({ career: 'missing' });
  expect(missing.handled).toBe(false);
  expect(missing.legend).not.toHaveBeenCalled();
});
