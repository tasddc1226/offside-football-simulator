import { getLocale } from '@offside/contracts/i18n';
import { IDEMPOTENCY_KEY_HEADER } from '@offside/contracts/headers';
import type { PortraitBin, PortraitInput, PortraitPageData } from '@offside/contracts';
import { apiFetch, ownerCachedGet, invalidateApiCache } from './api/client.js';

import { milestone } from './featureMilestones.js';
const path = '/v1/portraits';
export type PortraitPreview = { source: string; id: string; result?: string };
type Result =
  | 'saved'
  | 'failed'
  | 'erased'
  | 'screenError'
  | 'invalidPhoto'
  | 'blocked'
  | 'limited'
  | 'eraseFailed'
  | 'restored'
  | 'purged'
  | 'binFailed';
export type VaultState = {
  preview?: PortraitPreview;
  flag?: { id: string; state: 'confirm' | 'sending' | 'flagDone' | 'flagFailed' };
  page?: PortraitPageData;
  bin?: PortraitBin;
  offset: number;
  busy: boolean;
  status: 'ready' | 'login' | 'failed' | 'rendering' | Result;
  confirmation?: Omit<PortraitInput, 'consent'>;
};
export function createVault() {
  let state: VaultState = { busy: false, offset: 0, status: 'ready' };
  const subs = new Set<(s: VaultState) => void>();
  function set(s: VaultState) {
    state = s;
    for (const sub of subs) sub(s);
  }
  async function refresh(offset = 0, result?: Result) {
    if (state.busy && !result) return;
    if (!result) set({ busy: true, offset, status: 'ready' });
    const r = offset
      ? await ownerCachedGet<PortraitPageData>(path + '?screen=1&offset=' + offset, 15000)
      : await apiFetch<PortraitPageData>(path + '/open?screen=1', {
          method: 'POST',
          keepCache: true,
        });
    if (!offset) invalidateApiCache(path + '?');
    if (r.ok) {
      const preview = state.preview;
      const output =
        result === 'saved' && preview && r.data.entries.find((e) => e.id === preview.id);
      set({
        ...(output && preview ? { preview: { ...preview, result: output.image } } : {}),
        busy: false,
        page: r.data,
        offset,
        status: r.data.busy ? 'rendering' : (result ?? 'ready'),
      });
    } else
      set({
        busy: false,
        offset,
        status:
          r.error.reason === 'GOOGLE_LOGIN_REQUIRED' || r.error.code === 'PROFILE_REQUIRED'
            ? 'login'
            : 'failed',
      });
  }
  async function trash(offset = 0, result?: Result) {
    if (state.busy && !result) return;
    set({ busy: true, offset, status: 'ready' });
    const r = await ownerCachedGet<PortraitBin>(path + '/trash?offset=' + offset, 0);
    set(
      r.ok
        ? { busy: false, offset, bin: r.data, status: result ?? 'ready' }
        : { busy: false, offset: 0, status: 'failed' },
    );
  }
  async function change(action: 'restore' | 'purge', id: string) {
    const entry = state.bin?.entries.find((e) => e.id === id);
    if (!entry || state.busy) return;
    set({ busy: true, offset: 0, status: 'ready' });
    const r = await apiFetch<void>(path + '/' + action, {
      method: 'POST',
      body: JSON.stringify({ id, expires: entry.expires }),
    });
    invalidateApiCache(path);
    if (r.ok && action === 'restore') await refresh(0, 'restored');
    else await trash(0, r.ok ? 'purged' : 'binFailed');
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
    milestone('portrait_consent');
    const id = crypto.randomUUID();
    milestone('portrait_request');
    set({ busy: true, status: 'rendering', offset: 0, preview: { id, source: current } });
    const r = await apiFetch<void>(path + '/generate', {
      method: 'POST',
      headers: { [IDEMPOTENCY_KEY_HEADER]: id },
      timeoutMs: 150000,
      keepCache: true,
      body: JSON.stringify({ ...input, consent: 'screen-and-generate' }),
    });
    milestone(r.ok ? 'portrait_success' : 'portrait_failure');
    const reason = r.ok ? '' : (r.error.reason ?? '');
    await refresh(
      0,
      r.ok
        ? 'saved'
        : reason === 'PORTRAIT_LIMITED'
          ? 'limited'
          : reason === 'PORTRAIT_SCREEN_ERROR'
            ? 'screenError'
            : reason === 'PORTRAIT_INVALID'
              ? 'invalidPhoto'
              : /^PORTRAIT_(FACE|UNSAFE|PRIVATE)$/.test(reason)
                ? 'blocked'
                : 'failed',
    );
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
    trash,
    change,
    refresh,
    prepare,
    confirm,
    async erase(id: string) {
      if (state.busy || !state.page?.entries.some((e) => e.id === id)) return;
      set({ busy: true, status: 'ready', offset: 0 });
      const r = await apiFetch<void>(path + '/trash', {
        method: 'POST',
        body: JSON.stringify({ id }),
      });
      invalidateApiCache(path);
      await refresh(0, r.ok ? 'erased' : 'eraseFailed');
    },
    flag(id: string) {
      if (!state.page?.entries.some((e) => e.id === id) || state.flag?.state === 'sending') return;
      set({ ...state, flag: { id, state: 'confirm' } });
    },
    cancelFlag() {
      const { flag, ...next } = state;
      if (flag && flag.state !== 'sending') set(next);
    },
    async sendFlag() {
      const flag = state.flag;
      if (!flag || !['confirm', 'flagFailed'].includes(flag.state)) return;
      const { id } = flag;
      set({ ...state, flag: { id, state: 'sending' } });
      try {
        const { sendVoice } = await import('./api/voices.js');
        const r = await sendVoice({
          kind: 'other',
          screen: 'portrait',
          body: 'Inappropriate AI portrait / ' + id,
        });
        if (state.flag?.id === id)
          set({ ...state, flag: { id, state: r.ok ? 'flagDone' : 'flagFailed' } });
      } catch {
        if (state.flag?.id === id) set({ ...state, flag: { id, state: 'flagFailed' } });
      }
    },
    dismissPreview() {
      const { preview, ...next } = state;
      if (preview) set(next);
    },
    cancel() {
      const { page, offset } = state;
      if (page && !state.busy) set({ page, offset, busy: false, status: 'ready' });
    },
  };
}

// Local preview only. Sweep down through progressively finer mosaics, then
// keep the last grid while the server finishes. Never infer server progress.
export const portraitGrids = [16, 24, 40] as const;
export function portraitSweep(elapsed: number) {
  const pass = Math.floor(elapsed / 1920);
  const fraction = (elapsed % 1920) / 1920;
  return {
    before: Math.min(pass - 1, 2),
    after: Math.min(pass, 2),
    line: pass % 2 ? 1 - fraction : fraction,
    upward: pass % 2 === 1,
  };
}
export function watchPortraitSweep(draw: (frame: ReturnType<typeof portraitSweep>) => void) {
  const start = performance.now();
  const timer = setInterval(() => draw(portraitSweep(performance.now() - start)), 60);
  return () => clearInterval(timer);
}

export function expiryLabel(expires: string) {
  return new Date(expires).toLocaleString(getLocale(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}
