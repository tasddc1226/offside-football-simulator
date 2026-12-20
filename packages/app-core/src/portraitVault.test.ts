import { expect, it, vi } from 'vitest';
import { createVault, portraitSweep } from './portraitVault.js';

const api = vi.hoisted(() => vi.fn());
vi.mock('./api/client.js', () => ({
  apiFetch: api,
  invalidateApiCache: vi.fn(),
  ownerCachedGet: vi.fn(),
}));

it('keeps the last mosaic on a long wait and reverses direction between passes', () => {
  expect(portraitSweep(0)).toMatchObject({ before: -1, after: 0, line: 0 });
  expect(portraitSweep(1920)).toMatchObject({ before: 0, after: 1, line: 1, upward: true });
  expect(portraitSweep(120000)).toMatchObject({ before: 2, after: 2 });
});

it.each(['success', 'dismiss', 'failure', 'stale'])(
  'shows only the matching result and respects dismissal (%s)',
  async (mode) => {
    const vault = createVault();
    const data = { gift: 1, enabled: true, version: 0, entries: [] };
    api.mockReset().mockResolvedValueOnce({ ok: true, data });
    await vault.refresh();
    vault.prepare('source');
    api.mockResolvedValueOnce({ ok: mode !== 'failure', error: { reason: 'PORTRAIT_PRIVATE' } });
    const work = vault.confirm('source');
    const id = api.mock.calls[1]![1].headers['Idempotency-Key'];
    expect(vault.snapshot().preview).toEqual({ source: 'source', id });
    if (mode === 'dismiss') vault.dismissPreview();
    api.mockResolvedValueOnce({
      ok: true,
      data: {
        ...data,
        entries: [
          { id: 'old', image: 'other' },
          { id: mode === 'stale' ? 'different' : id, image: 'generated' },
        ],
      },
    });
    await work;
    expect(JSON.parse(api.mock.calls[1]![1].body).consent).toBe('screen-and-generate');
    if (mode === 'failure') expect(vault.snapshot().status).toBe('blocked');
    expect(vault.snapshot().busy).toBe(false);
    expect(vault.snapshot().preview).toEqual(
      mode === 'success' ? { source: 'source', id, result: 'generated' } : undefined,
    );
    expect(api).toHaveBeenCalledTimes(3);
  },
);
const sendVoice = vi.hoisted(() => vi.fn());
vi.mock('./api/voices.js', () => ({ sendVoice }));
it('reports only the selected output ID after confirmation, without photos', async () => {
  const v = createVault();
  api
    .mockReset()
    .mockResolvedValueOnce({ ok: true, data: { entries: [{ id: 'mine', image: 'private' }] } });
  await v.refresh();
  v.flag('foreign');
  await v.sendFlag();
  v.flag('mine');
  v.cancelFlag();
  await v.sendFlag();
  expect(sendVoice).not.toHaveBeenCalled();
  v.flag('mine');
  sendVoice.mockResolvedValueOnce({ ok: true });
  await Promise.all([v.sendFlag(), v.sendFlag()]);
  expect(sendVoice).toHaveBeenCalledTimes(1);
  expect(sendVoice).toHaveBeenCalledWith({
    kind: 'other',
    screen: 'portrait',
    body: 'Inappropriate AI portrait / mine',
  });
  expect(v.snapshot().flag?.state).toBe('flagDone');
});
