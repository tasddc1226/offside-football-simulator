import { shareStep } from './shareActions.js';
import type { GuildMember, PracticeInput, PracticeInfo, PracticeResult } from '@offside/contracts';
import { apiFetch, ownerCachedGet } from './api/client.js';
import { milestone } from './featureMilestones.js';
const path = '/v1/guild-practice';
type View = {
  info?: PracticeInfo;
  busy: boolean;
  error: boolean;
  result?: PracticeResult | undefined;
  shared?: boolean;
  war?: boolean;
  selected?: string;
};
export function practiceOptions(members: readonly GuildMember[], key: string, info: PracticeInfo) {
  const mine = members.find((m) => m.key === key)?.team?.ovr ?? 0;
  const diff = (m: GuildMember) => Math.abs((m.team?.ovr ?? 0) - mine);
  return members
    .filter((m) => m.key !== key && m.team && info.players.includes(m.key))
    .sort((a, b) => diff(a) - diff(b));
}
export function practiceStore() {
  let state: View = { busy: false, error: false };
  const listeners = new Set<(v: View) => void>();
  function set(patch: Partial<View>) {
    state = { ...state, ...patch };
    listeners.forEach((f) => f(state));
  }
  async function send(action: PracticeInput) {
    const info = state.info;
    if (!info || state.busy) return;
    set({ busy: true, error: false });
    if (action.action === 'share') shareStep('guild', 'click');
    const r = await apiFetch<PracticeResult>(path, {
      method: 'POST',
      body: JSON.stringify(action),
    });
    if (action.action === 'share') shareStep('guild', r.ok ? 'posted' : 'fail');
    if (!r.ok) {
      set({ busy: false, error: true });
      return;
    }
    if (action.action === 'play') {
      milestone('guild_play');
      set({ busy: false, info: { ...info, left: r.data.left }, result: r.data, shared: false });
    } else if (action.action === 'share') {
      milestone('guild_share');
      set({ busy: false, shared: true });
    } else set({ busy: false, info: { ...info, allow: action.value } });
  }
  return {
    subscribe(fn: (v: View) => void) {
      listeners.add(fn);
      fn(state);
      return () => {
        listeners.delete(fn);
      };
    },
    snapshot: () => state,
    async open() {
      if (state.busy) return;
      milestone('guild_view');
      set({ busy: true, error: false });
      const r = await ownerCachedGet<PracticeInfo>(path, 30000);
      set(r.ok ? { info: r.data, busy: false } : { error: true, busy: false });
    },
    war() {
      if (!state.war) milestone('guild_war');
      set({ war: !state.war });
    },
    select(key: string) {
      if (!state.busy) set({ selected: key, result: undefined, error: false });
    },
    send,
  };
}
