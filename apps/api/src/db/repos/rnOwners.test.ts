import { describe, it, expect } from 'vitest';
import { groupOwners, ownerBoard, ownerBook } from './rnOwners.js';
const entry = (profileId: string, season: number) => ({
  profileId,
  nickname: null,
  season,
  clubId: 'pl-0',
  number: 1,
  name: null,
  careerId: null,
  grantedAt: '2026-10-01',
});
describe('retired number owners', () => {
  it('shares ranks across page boundaries, keeps preseason and separates current totals', () => {
    const groups = groupOwners([
      ...Array.from({ length: 21 }, (_, i) => entry(String(i), 0)),
      entry('a', 1),
      entry('a', 0),
      entry('b', 1),
      entry('b', 0),
    ]);
    expect(
      ownerBoard(groups, 1)
        .rows.slice(0, 3)
        .map((r) => r.rank),
    ).toEqual([1, 1, 3]);
    expect(ownerBoard(groups, 2).rows.map((r) => r.rank)).toEqual([3, 3, 3]);
    expect(ownerBoard(groups, 1, 1).rows.map((r) => [r.rank, r.count, r.lifetime])).toEqual([
      [1, 1, 2],
      [1, 1, 2],
    ]);
    expect(ownerBoard(groups, 1, 0).rows.every((r) => r.rank === 1)).toBe(true);
    expect(ownerBook(groups, { profileId: 'none' })).toBeNull();
  });
});
