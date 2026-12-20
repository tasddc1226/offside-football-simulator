import type { FeatureStep } from '@offside/contracts';
import { apiFetch, hasSessionHint } from './api/client.js';

let allowed = () => false;
let account: () => string | null | undefined = () => undefined;
export function configureMilestones(consent: () => boolean, key: typeof account) {
  allowed = consent;
  account = key;
}
const seen = new Set<FeatureStep>();
const queued = new Set<FeatureStep>();
let epoch = '';
let timer: ReturnType<typeof setTimeout> | undefined;

// Best-effort analytics. Coalesce adjacent actions without delaying the user.
export function milestone(step: FeatureStep) {
  try {
    if (!allowed() || !hasSessionHint()) return;
    const current = () => String(account()) + ':' + Math.floor((Date.now() + 32400000) / 86400000);
    const key = current();
    if (epoch !== key) {
      clearTimeout(timer);
      timer = undefined;
      epoch = key;
      seen.clear();
      queued.clear();
    }
    if (seen.has(step)) return;
    seen.add(step);
    queued.add(step);
    timer ??= setTimeout(() => {
      timer = undefined;
      const steps = Array.from(queued);
      queued.clear();
      try {
        if (!allowed() || !hasSessionHint() || key !== current()) return;
        void apiFetch<void>('/v1/feature-milestones', {
          method: 'POST',
          body: JSON.stringify({ steps }),
          keepCache: true,
        }).catch(() => {});
      } catch {
        /* optional */
      }
    }, 500);
  } catch {
    /* unavailable storage */
  }
}
