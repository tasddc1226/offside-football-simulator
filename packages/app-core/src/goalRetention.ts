import { loadKey, saveKey } from '@offside/game/storage';

const key = 'ft_goal_returns_v1';
type Entry = { day: number; group: 'pick' | 'skip'; d1?: boolean; d7?: boolean };
export function forgetGoals() {
  if (loadKey(key) != null) saveKey(key, null);
}
// Called only with analytics consent and a ready SDK. Keep the first eligible start per installation/day.
export function observeGoals(send: (name: string) => void, event = '', now = Date.now()) {
  const day = Math.floor((now + 32400000) / 86400000);
  const stored = loadKey<Entry[]>(key);
  const rows = Array.isArray(stored)
    ? stored.filter(
        (x) =>
          x &&
          Number.isInteger(x.day) &&
          x.day <= day &&
          x.day >= day - 7 &&
          (x.group === 'pick' || x.group === 'skip'),
      )
    : [];
  const names: string[] = [];
  for (const row of rows) {
    const delta = day - row.day;
    if (delta !== 1 && delta !== 7) continue;
    const mark = delta === 1 ? 'd1' : 'd7';
    if (row[mark]) continue;
    row[mark] = true;
    names.push('impact_goal_' + mark + '_' + row.group);
  }
  const group =
    event === 'impact_goal_enroll_pick'
      ? 'pick'
      : event === 'impact_goal_enroll_skip'
        ? 'skip'
        : null;
  if (group && !rows.some((r) => r.day === day)) {
    rows.push({ day, group });
    names.push(event);
  }
  if (
    (names.length || (Array.isArray(stored) && stored.length !== rows.length)) &&
    saveKey(key, rows)
  ) {
    for (const name of names) send(name);
  }
}
