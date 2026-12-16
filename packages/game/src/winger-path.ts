import { hashStr } from './hash.js';
import { createRng } from './rng.js';
import type { GameState } from './types.js';

export const directions = ['run', 'width', 'press'] as const;
export const opportunities = [
  'passer',
  'counter',
  'overlap',
  'farPost',
  'heavyTouch',
  'support',
] as const;
export type Direction = (typeof directions)[number];
export type Opportunity = (typeof opportunities)[number];
export const moves = {
  run: { passer: 'breakaway', counter: 'earlyRun' },
  width: { overlap: 'inside', farPost: 'cross' },
  press: { heavyTouch: 'steal', counter: 'secondBall' },
} as const;
export type Move =
  'breakaway' | 'earlyRun' | 'inside' | 'cross' | 'steal' | 'secondBall' | 'simple';

export interface WingerPath {
  next: number;
  direction?: Direction;
  offers?: Opportunity[];
  kept?: Opportunity;
  selected?: Opportunity;
  result?: Move;
  drill?: Drill | 'keep';
}

export function wingerGroup(cid: string) {
  const bucket = hashStr('winger_v1:' + cid) % 10;
  if (bucket === 0) return 'trial';
  if (bucket === 1) return 'control';
  return undefined;
}

export function eligibleWinger(s: GameState) {
  return (
    !s.daily &&
    !s.retired &&
    !s.career.length &&
    s.leagueId === 'hs' &&
    (s.dpos === 'LW' || s.dpos === 'RW')
  );
}

export function pathMove(direction?: Direction, opportunity?: Opportunity): Move | undefined {
  if (!direction || !opportunity) return;
  const pairs: Partial<Record<Opportunity, Move>> = moves[direction];
  return pairs[opportunity];
}

export function drawOffers(
  cid: string,
  direction?: Direction,
  previous: Opportunity[] = [],
): Opportunity[] {
  const rng = createRng(hashStr('winger-path:' + cid + ':' + previous.join(',')));
  const pool = opportunities.filter((item) => !previous.includes(item));
  const choices: Opportunity[] = [];
  const count = previous.length ? 2 : 3;
  while (choices.length < count && pool.length) {
    const weights = pool.map((item) => (pathMove(direction, item) ? 2 : 1));
    let roll = rng.next() * weights.reduce((a, b) => a + b, 0);
    const index = weights.findIndex((weight) => (roll -= weight) < 0);
    choices.push(pool.splice(index, 1)[0]!);
  }
  return choices;
}

// Old saves have no enrollment. Drop malformed optional data without blocking the career.
export function restoreWingerPath(s: GameState) {
  const p = s.wingerPath;
  if (p === undefined) return;
  if (
    !p ||
    !Number.isInteger(p.next) ||
    p.next < 0 ||
    p.next > 4 ||
    (p.drill !== undefined &&
      (p.next !== 4 ||
        !p.result ||
        (p.drill !== 'keep' &&
          !(followupDrills[p.result] as readonly Drill[] | undefined)?.includes(p.drill)))) ||
    (p.direction !== undefined && !directions.includes(p.direction)) ||
    (p.offers !== undefined &&
      (!Array.isArray(p.offers) ||
        p.offers.length !== 3 ||
        new Set(p.offers).size !== 3 ||
        !p.offers.every((x) => opportunities.includes(x)))) ||
    (p.kept !== undefined && !p.offers?.includes(p.kept)) ||
    (p.selected !== undefined && !p.offers?.includes(p.selected)) ||
    (p.result !== undefined &&
      p.result !== 'simple' &&
      p.result !== pathMove(p.direction, p.selected))
  )
    delete s.wingerPath;
}

// Each trial action leads to two ways of developing that play next preseason.
export const followupDrills = {
  breakaway: ['finish', 'sprint'],
  earlyRun: ['sprint', 'carry'],
  inside: ['carry', 'release'],
  cross: ['delivery', 'carry'],
  steal: ['tackle', 'sprint'],
  secondBall: ['duel', 'finish'],
  simple: ['release', 'carry'],
} as const satisfies Record<Move, readonly [string, string]>;

export type Drill = (typeof followupDrills)[Move][number];
export const drillTraining = {
  finish: 'sho',
  sprint: 'pac',
  carry: 'dri',
  release: 'pas',
  delivery: 'pas',
  tackle: 'def',
  duel: 'phy',
} as const satisfies Record<Drill, import('./data.js').AttrKey>;

export function wingerSceneDue(s: GameState) {
  if (!s.wingerPath) return false;
  restoreWingerPath(s);
  if (eligibleWinger(s)) return s.wingerPath?.next === s.phase;
  return (
    !s.daily &&
    !s.retired &&
    (s.dpos === 'LW' || s.dpos === 'RW') &&
    s.career.length === 1 &&
    s.phase === 0 &&
    s.wingerPath?.next === 3 &&
    !!s.wingerPath.result
  );
}
