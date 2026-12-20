import { expect, it, vi } from 'vitest';
import { createNavFocus } from './navFocus.js';

it('keeps focus local, consumes only the requested popup and clears it on navigation', () => {
  const go = vi.fn();
  const a = createNavFocus(go);
  const b = createNavFocus(go);
  a.goSeasonPass();
  expect(go).toHaveBeenCalledWith('owner');
  expect(b.takeFocus('seasonPass')).toBe(false);
  expect(a.takeFocus('membership')).toBe(false);
  expect(a.takeFocus('seasonPass')).toBe(true);
  expect(a.takeFocus('seasonPass')).toBe(false);
  a.goBackup();
  expect(go).toHaveBeenCalledWith('settings');
  a.clear();
  expect(a.takeFocus('backup')).toBe(false);
});
