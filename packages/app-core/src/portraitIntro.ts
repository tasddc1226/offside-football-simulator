import { loadKey, saveKey } from '@offside/game/storage';
import { hasSessionHint, ownerCachedGet } from './api/client.js';
import { ownerHintState } from './api/friendPending.js';
const key = 'ft_portrait_intro_views';
const views = () => Number(loadKey<number>(key) ?? 0);
export const hideIntro = () => saveKey(key, 3);
export async function showIntro() {
  if (!hasSessionHint() || ownerHintState() !== true || views() >= 3) return false;
  const r = await ownerCachedGet<boolean>('/v1/portraits/intro', 1800000);
  if (!r.ok || !r.data || views() >= 3) return false;
  saveKey(key, views() + 1);
  return true;
}
