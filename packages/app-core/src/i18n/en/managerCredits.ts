import type { Translation } from '../core';
import type { ManagerCreditsMsgs } from '../ko/managerCredits';
import { plural } from './_util';

export const managerCredits: Translation<ManagerCreditsMsgs> = {
  open: 'Watch end credits',
  reportLabel: (p) => `${p.name}: manager career end credits`,
  role: 'Manager',
  endedAge: (p) => `Finished at ${p.age}`,
  winRate: (p) => `${p.pct}% win rate`,
  statSeasons: 'Seasons',
  statGames: 'Games',
  statWins: 'Wins',
  scrollCue: 'Scroll to look back on this manager career',
  seasons: (p) => `${p.n === 1 ? 'Season' : 'Seasons'} ${p.list}`,
  times: (p) => `×${p.n}`,
  journeyTitle: 'Clubs managed',
  bestTitle: 'Best season',
  bestRank: (p) => `${p.rank} of ${p.teams}`,
  honoursTitle: 'Honors',
  leagueTitle: (p) => `${p.league} title`,
  award: 'Manager of the Year',
  tacticsTitle: 'Tactics',
  attrsTitle: 'Manager attributes',
  playersTitle: 'Key players',
  playersNote: "The team's top scorer each season",
  starLine: (p) => `${plural(p.seasons, 'season')} · ${plural(p.goals, 'goal')}`,
  youth: (p) => `${plural(p.n, 'academy player')} raised above the league average`,
  gradeTitle: 'Manager card grade',
  toCard: 'Go to manager card',
};
