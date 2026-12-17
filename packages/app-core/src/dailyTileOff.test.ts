import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setStorage } from '@offside/game/storage';
import { dailyTileOff, rememberDailyTile } from './dailyTileOff.js';

const mem = new Map<string, string>();
const setItem = vi.fn((k: string, v: string) => void mem.set(k, v));
beforeEach(() => setStorage({ getItem: (k) => mem.get(k) ?? null, setItem }));
afterEach(() => {
  mem.clear();
  setItem.mockClear();
});

it('처음에는 자리를 잡고, 마지막 응답이 닫힘일 때만 잡지 않는다(바뀐 때만 쓴다)', () => {
  expect(dailyTileOff()).toBe(false);
  rememberDailyTile(true);
  expect(setItem).not.toHaveBeenCalled();
  rememberDailyTile(false);
  rememberDailyTile(false);
  expect(dailyTileOff()).toBe(true);
  expect(setItem).toHaveBeenCalledTimes(1);
  rememberDailyTile(true);
  expect(dailyTileOff()).toBe(false);
});
