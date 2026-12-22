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

it('moves recoverably and restores without sending image data or duplicate requests', async () => {
  const { ownerCachedGet } = await import('./api/client.js');
  const vault = createVault();
  const entry = { id: 'test', image: 'private', expires: '2027-01-01T00:00:00.000Z' };
  const active = { entries: [entry], busy: false };
  api.mockReset().mockResolvedValueOnce({ ok: true, data: active });
  await vault.refresh();
  api
    .mockResolvedValueOnce({ ok: true })
    .mockResolvedValueOnce({ ok: true, data: { entries: [] } });
  await vault.erase(entry.id);
  expect(api.mock.calls[1]![0]).toBe('/v1/portraits/trash');
  expect(vault.snapshot().status).toBe('erased');
  vi.mocked(ownerCachedGet).mockResolvedValueOnce({ ok: true, data: { entries: [entry] } });
  await vault.trash();
  api.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: true, data: active });
  await Promise.all([vault.change('restore', entry.id), vault.change('restore', entry.id)]);
  expect(api.mock.calls[3]![0]).toBe('/v1/portraits/restore');
  expect(JSON.parse(api.mock.calls[3]![1].body)).toEqual({ id: entry.id, expires: entry.expires });
  expect(api).toHaveBeenCalledTimes(5);
  expect(vault.snapshot().status).toBe('restored');
});
it.each([
  ['PORTRAIT_SCREEN_ERROR', 'screenError'],
  ['PORTRAIT_INVALID', 'invalidPhoto'],
  ['PORTRAIT_UNSAFE', 'blocked'],
])('reports %s without automatically sending the input again', async (reason, status) => {
  const vault = createVault();
  const page = { ok: true, data: { gift: 1, entries: [], enabled: true, version: 0 } };
  api
    .mockReset()
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce({ ok: false, error: { reason } })
    .mockResolvedValueOnce(page);
  await vault.refresh();
  vault.prepare('photo');
  await vault.confirm('photo');
  expect(api).toHaveBeenCalledTimes(3);
  expect(vault.snapshot()).toMatchObject({ status, page: { gift: 1 } });
});
