// ───────── 선수 엔딩 (웹 · 앱 공용) ─────────
// 은퇴 기록에서 고른 엔딩 이름과 한 문장(@offside/game/endings). 문구가 커서 은퇴할 때만 불러오고(loadEndings), 못
// 불러왔으면 화면은 엔딩 없이 그대로 뜬다. 등급 · 점수와는 따로다.
import type { LegendSnapshot } from '@offside/contracts';
import type { CareerEnding } from '@offside/game/endings/index';
import { endingPicker } from '@offside/game/endings/load';
import { loadHOF } from '@offside/game/hof-store';
import { legendSnapshot } from '@offside/game/legend';
import { loadKey, saveKey } from '@offside/game/storage';
import type { GameState, HofEntry } from '@offside/game/types';
import type { LegendView } from './state.js';

export { loadEndings } from '@offside/game/endings/load';

/** 본 엔딩 id. 이 기기의 은퇴 기록(ft_hof)은 30명까지만 남으므로 따로 모은다. */
export const ENDINGS_SEEN_KEY = 'ft_endings';

/** 엔딩을 고르다 생긴 오류가 은퇴나 은퇴 화면을 막지 않는다. */
function safePick(d: LegendSnapshot): CareerEnding | null {
  try {
    return endingPicker()?.(d) ?? null;
  } catch {
    return null;
  }
}

/** 이 화면의 선수 엔딩. 아직 못 불러왔거나 시즌 기록이 없는 옛 기록이면 null. */
export function endingOf(v: Pick<LegendView, 'd' | 'own'>): CareerEnding | null {
  // 방금 은퇴한 화면의 d는 게임 상태라, 은퇴할 때 굳힌 기록(own.detail)을 먼저 본다.
  if (v.own?.detail) return safePick(v.own.detail);
  if (!v.d) return null;
  return safePick('cid' in v.d ? legendSnapshot(v.d as GameState) : (v.d as LegendSnapshot));
}

/** 은퇴할 때 엔딩 id를 기록에 굳힌다. 문구를 못 불러왔으면 비워 둔다(나중에 같은 기록에서 다시 고른다). */
export function stampEnding(entry: HofEntry): string | undefined {
  if (!entry.detail) return undefined;
  const e = safePick(entry.detail);
  if (e?.id) entry.detail = { ...entry.detail, ending: e.id };
  return e ? (e.id ?? 'none') : undefined;
}

/** 지금까지 본 엔딩 수(이 기기의 은퇴 기록에서 나온 것까지 모아 둔다). 못 불러왔으면 0. */
export function countSeenEndings(): number {
  if (!endingPicker()) return 0;
  const saved = loadKey<unknown>(ENDINGS_SEEN_KEY);
  const seen = new Set<string>(
    Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : [],
  );
  const before = seen.size;
  for (const h of loadHOF()) {
    const id = h.detail && safePick(h.detail)?.id;
    if (id) seen.add(id);
  }
  if (seen.size > before) saveKey(ENDINGS_SEEN_KEY, [...seen]);
  return seen.size;
}
