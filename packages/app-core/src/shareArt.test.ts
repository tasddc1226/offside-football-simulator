import { expect, it, vi } from 'vitest';
import { bestRetirement } from './bestRetirement.js';
import { rankRecord, qrRows } from './shareArt.js';
import { friendInviteUrl } from './friendText.js';
import { campaignQuery } from '@offside/contracts/acquisition';
const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@offside/game/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@offside/game/storage')>()),
  loadKey: (k: string) => store.get(k) ?? null,
  saveKey: (k: string, v: unknown) => store.set(k, v),
}));
it('shows strict local improvements and keeps separate account records', () => {
  expect([5, 8, 5, 3, 4].map((n) => rankRecord({ id: 'a' }, n))).toEqual([
    false,
    false,
    false,
    true,
    false,
  ]);
  expect(rankRecord({ id: 'b' }, 4)).toBe(false);
  expect(rankRecord('error', 2)).toBe(false);
  const history = [
    { id: 'one', score: 10 },
    { id: 'two', score: 20 },
  ];
  expect(bestRetirement(history, 'two', 20)).toBe(true);
  expect(bestRetirement(history, 'two', 10)).toBe(false);
  expect(bestRetirement(history, 'one', 10)).toBe(false);
  expect(bestRetirement([], undefined, 90)).toBe(false);
});
it('keeps QR quiet zones and invite codes out of campaign attribution', () => {
  for (const kind of ['numbers', 'team', 'recap', 'daily', 'player'] as const)
    for (const from of ['web', 'app'] as const) {
      const rows = qrRows(kind, from);
      expect(rows).toHaveLength(49);
      expect(rows.every((r) => /^0000[01]{41}0000$/.test(r))).toBe(true);
    }
  const campaign = campaignQuery(friendInviteUrl('ABCD2345', undefined, 'ko', 'app'));
  expect(campaign).toContain('friend_share');
  expect(campaign).not.toContain('ABCD2345');
});
