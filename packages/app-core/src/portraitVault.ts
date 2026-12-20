import type { PortraitInput, PortraitPageData } from '@offside/contracts';
import { apiFetch, ownerCachedGet, invalidateApiCache } from './api/client.js';

const path = '/v1/portraits';
export type VaultState = {
  page?: PortraitPageData;
  offset: number;
  busy: boolean;
  status: 'ready' | 'login' | 'failed' | 'rendering' | 'saved';
  confirmation?: Omit<PortraitInput, 'consent'>;
};
export function createVault() {
  let state: VaultState = { busy: false, offset: 0, status: 'ready' };
  const subs = new Set<(s: VaultState) => void>();
  function set(s: VaultState) {
    state = s;
    for (const sub of subs) sub(s);
  }
  async function refresh(offset = 0, result?: 'saved' | 'failed') {
    if (state.busy && !result) return;
    set({ busy: true, offset, status: 'ready' });
    const r = offset
      ? await ownerCachedGet<PortraitPageData>(path + '?offset=' + offset, 15000)
      : await apiFetch<PortraitPageData>(path + '/open', { method: 'POST', keepCache: true });
    if (!offset) invalidateApiCache(path + '?');
    if (r.ok)
      set({
        busy: false,
        page: r.data,
        offset,
        status: r.data.busy ? 'rendering' : (result ?? 'ready'),
      });
    else
      set({
        busy: false,
        offset,
        status:
          r.error.reason === 'GOOGLE_LOGIN_REQUIRED' || r.error.code === 'PROFILE_REQUIRED'
            ? 'login'
            : 'failed',
      });
  }
  function prepare(image: string, retryOf?: string) {
    const page = state.page;
    if (!page?.enabled || page.busy || state.busy || !image) return;
    const kind = retryOf ? 'retry' : page.gift > 0 ? 'gift' : 'paid';
    if (kind === 'paid' && page.paid <= 0) return;
    set({
      ...state,
      status: 'ready',
      confirmation: { image, kind, version: page.version, ...(retryOf ? { retryOf } : {}) },
    });
  }
  async function confirm(current: string) {
    const input = state.confirmation;
    if (!input || state.busy || input.image !== current) return;
    set({ busy: true, status: 'rendering', offset: 0 });
    const r = await apiFetch<void>(path + '/generate', {
      method: 'POST',
      timeoutMs: 135000,
      keepCache: true,
      body: JSON.stringify({ ...input, consent: true }),
    });
    await refresh(0, r.ok ? 'saved' : 'failed');
  }
  return {
    subscribe(fn: (s: VaultState) => void) {
      subs.add(fn);
      fn(state);
      return () => {
        subs.delete(fn);
      };
    },
    snapshot: () => state,
    refresh,
    prepare,
    confirm,
    cancel() {
      const { page, offset } = state;
      if (page && !state.busy) set({ page, offset, busy: false, status: 'ready' });
    },
  };
}
