import { loadKey, saveKey } from '@offside/game/storage';
import { playerStyleText as P } from './i18n/ko/playerStyle';
export const frames = ['plain', 'grass', 'ice', 'champ', 'gold', 'mint'] as const;
export type Frame = (typeof frames)[number];
export const rings: Record<Frame, string> = {
  plain: 'transparent',
  grass: '#42b778',
  ice: '#b9c8dd',
  champ: '#e09b32',
  gold: '#ffd877',
  mint: '#64f6e7',
};
export interface Portrait {
  image: string;
  frame: Frame;
}
export const permitted = (f: Frame, member: boolean, trophy: boolean) =>
  f === 'champ' ? trophy : f === 'gold' || f === 'mint' ? member : true;
export const empty: Portrait = { frame: 'plain', image: '' };
const key = (cid: string) => 'portrait:' + cid;
// The creation form can be abandoned. Never persist unfinished players.
let draft: { cid: string; data: Portrait } | undefined;
export function commitPortrait(cid: string, previous?: string) {
  const staged = draft;
  draft = undefined;
  if (previous && previous !== cid) saveKey(key(previous), null);
  return !staged || staged.cid !== cid || writePortrait(cid, staged.data);
}
export function readPortrait(cid: string): Portrait {
  if (draft?.cid === cid) return draft.data;
  const p = loadKey<Portrait>(key(cid));
  return p &&
    frames.includes(p.frame) &&
    typeof p.image === 'string' &&
    (!p.image || /^data:image\/(jpeg|webp);base64,[a-z0-9+/=]+$/i.test(p.image))
    ? p
    : empty;
}
const listeners = new Set<() => void>();
export function watchPortrait(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function writePortrait(cid: string, p: Portrait, creating = false) {
  if (creating) {
    if (!cid || p.image.length > 210000) return false;
    draft = { cid, data: p };
    listeners.forEach((fn) => fn());
    return true;
  }
  if (
    !cid ||
    p.image.length > 210000 ||
    !saveKey(key(cid), p.image || p.frame !== 'plain' ? p : null)
  )
    return false;
  listeners.forEach((fn) => fn());
  return true;
}
export const modes = ['major', 'often', 'auto'] as const;
export const frequency = () => modes.find((m) => m === loadKey('goal_frequency')) ?? 'major';
export const setFrequency = (m: (typeof modes)[number]) => saveKey('goal_frequency', m);
export const moveName = (i: number) => P.moves.split('/')[i] ?? P.goal;
export function signature(counts: number[] = []) {
  const max = Math.max(5, ...counts);
  return counts.findIndex((n) => n === max);
}
