import { DETAIL_GROUP } from '@offside/contracts/positions';
import type { TeamSlot } from './api/team.js';
import type { HofEntry } from '@offside/game/types';
import type { Pos } from '@offside/game/data';
import { retiredText as L } from './i18n/ko/retired.js';

const metrics = { FW: 'goals', MF: 'assists', DF: 'apps', GK: 'caps' } as const;
type RecordLine = Pick<HofEntry, 'pos' | 'goals' | 'assists' | 'apps' | 'caps'>;
const positions = Object.keys(metrics) as Pos[];

// Prefer the retired player's role if the club still relies on a youth player there.
type SlotRecord = Pick<TeamSlot, 'slot' | 'careerId'>;
export function youthRole(slots: readonly (SlotRecord | null)[], pos: Pos) {
  const youth = slots.filter(
    (slot): slot is SlotRecord => slot?.careerId === null && Object.hasOwn(DETAIL_GROUP, slot.slot),
  );
  return (youth.find((s) => DETAIL_GROUP[s.slot] === pos) ?? youth[0])?.slot;
}

// Local records are capped at 30. Never infer a lifetime best or an empty roster slot.
export function careerGoal(history: readonly RecordLine[], current?: RecordLine) {
  if (!current && history.length < 10) return null;
  const veteran = history.length >= 10;
  const count = (p: Pos) => history.filter((h) => h.pos === p).length;
  const pos = veteran ? positions.reduce((a, b) => (count(b) < count(a) ? b : a)) : current?.pos;
  if (!pos || !Object.hasOwn(metrics, pos)) return null;
  const records = current ? [...history, current] : history;
  const { key, label, best } = positionRecord(records, pos);
  const target = best + 1;
  const text = best ? L.goalBeat({ pos, label, best, target }) : L.goalFirst({ pos, label });
  return { pos, key, target, text, pickLabel: L.goalPick(pos), activeLabel: L.goalActive };
}

export function positionRecord(records: readonly RecordLine[], pos: Pos) {
  const key = metrics[pos];
  let best = 0;
  for (const h of records) {
    if (h.pos === pos && Number.isSafeInteger(h[key]) && h[key] > best) best = h[key];
  }
  const label = {
    goals: L.cohortGoals,
    assists: L.cohortAssists,
    apps: L.cohortApps,
    caps: L.cohortCaps,
  }[key];
  return { key, label, best };
}

// Keep the actual retiring player's position when the Hall is sorted by score.
export function draftGoal(history: readonly HofEntry[], cid?: string) {
  return careerGoal(
    history,
    history.length < 10 ? (history.find((h) => cid && h.id === cid) ?? history[0]) : undefined,
  );
}

// Session only. Do not persist a second copy of a save or send the career ID.
type Goal = Omit<NonNullable<ReturnType<typeof draftGoal>>, 'pickLabel' | 'activeLabel'>;
let pending: { cid: string; goal: Goal } | undefined;
export function rememberGoal(cid: string | undefined, goal: Goal | null) {
  pending = cid && goal ? { cid, goal } : undefined;
}
export function takeGoalResult(cid: string, current: RecordLine) {
  if (!pending || pending.cid !== cid) return null;
  const { goal } = pending;
  pending = undefined;
  if (goal.pos !== current.pos) return null;
  return current[goal.key] >= goal.target;
}
