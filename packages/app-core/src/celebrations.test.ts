import { expect, it, vi, afterEach } from 'vitest';
import { loadSave } from '@offside/game/save';
import type { GameState } from '@offside/game/types';
import type { BlockResult } from '@offside/game/match';
import fixture from '../../game/src/__fixtures__/save-fw26.json';
import { createSheetController, initialSheetState } from './sheet-controller';
import { options, planGoal, showGoal } from './celebrations';
import {
  commitPortrait,
  readPortrait,
  signature,
  writePortrait,
  permitted,
  setFrequency,
} from './playerStyle';

const career = () => {
  const s = structuredClone(fixture) as unknown as GameState;
  s.career = [];
  s.season.goals = 1;
  s.pending = { type: 'seasonEnd' };
  return s;
};
const block = { goals: 1, games: [{ rd: 3, g: 1, opp: 'pl-3', gf: 2, ga: 1 }] } as BlockResult;
function memory() {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
  });
  return data;
}
afterEach(() => vi.unstubAllGlobals());
it('keeps a portrait out of the draft save, transfers it only to the matching career and removes it on replacement', () => {
  const store = memory();
  const p = { frame: 'gold', image: 'data:image/jpeg;base64,YQ==' } as const;
  expect(writePortrait('a', p, true)).toBe(true);
  expect(store.size).toBe(0);
  expect(commitPortrait('a')).toBe(true);
  expect(readPortrait('a')).toEqual(p);
  expect(permitted('gold', false, true)).toBe(false);
  expect(permitted('mint', true, false)).toBe(true);
  commitPortrait('b', 'a');
  expect(readPortrait('a').image).toBe('');
  expect(store.has('ft_save')).toBe(false);
});
it('retains three distinct moves after reload and consumes the pending scene exactly once', () => {
  memory();
  const s = career();
  const rng = structuredClone(s.rng);
  planGoal(s, block, false);
  const restored = loadSave(JSON.parse(JSON.stringify(s)))!.G;
  const p = restored.pending;
  if (p?.type !== 'celebration') throw Error('missing scene');
  expect(p).toEqual(s.pending);
  expect(p.reason).toBe('first');
  expect(new Set(p.picks).size).toBe(3);
  expect(p.picks.every((i) => i < 20)).toBe(true);
  const sheet = createSheetController(initialSheetState(), {
    tick: async () => {},
    painted: async () => {},
    motionOK: () => false,
  });
  const save = vi.fn();
  showGoal(sheet, restored, p, () => false, save, sheet.closeSheet);
  const button = sheet.state.buttons[1]!;
  button.fn();
  button.fn();
  expect(save).toHaveBeenCalledTimes(1);
  expect(restored.pending).toEqual({ type: 'seasonEnd' });
  expect(restored.celebrations?.counts[p.picks[1]!]).toBe(1);
  expect(restored.rng).toEqual(rng);
});
it('excludes expired member signatures and keeps a direct-choice threshold of five', () => {
  const s = career();
  const counts = Array<number>(23).fill(0);
  counts[20] = 4;
  expect(signature(counts)).toBe(-1);
  counts[20] = 5;
  s.celebrations = { counts, last: [0, 1, 2] };
  expect(options(s, 18, false, () => 0)).toEqual([18, 3, 4]);
  expect(options(s, 18, true, () => 0)).toEqual([18, 20, 3]);
});
it('skips ordinary goals by default and auto-resolves highlights without increasing direct choices', () => {
  memory();
  const s = career();
  s.season.goals = 2;
  planGoal(s, block, false);
  expect(s.pending?.type).toBe('seasonEnd');
  setFrequency('auto');
  s.season.goals = 1;
  planGoal(s, block, false);
  expect(s.pending?.type).toBe('seasonEnd');
  expect(s.celebrations?.counts.every((n) => n === 0)).toBe(true);
});
