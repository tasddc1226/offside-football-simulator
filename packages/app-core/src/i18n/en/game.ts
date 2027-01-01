import type { Translation } from '../core';
import type { GameMsgs } from '../ko/game';

export const game: Translation<GameMsgs> = {
  formerAway: 'First trip back',
  menuLabel: 'Game menu',
  seasonBar: (p) => `${p.y} season`,
  tabSeason: 'Season',
  tabPlayer: 'Player',
  tabCareer: 'Stats',
  tabTrophy: 'Trophies',
  age: (p) => `Age ${p.n}`,
  salary: (p) => `Salary ${p.v}`,
  amateur: 'Amateur',
  value: (p) => `Value ${p.v}`,
  focus: (p) => `Focus ${p.names}`,
  injury: (p) => `Injured · ${p.n} match${p.n === 1 ? '' : 'es'}`,
  titleOpen: (p) => `Main title ${p.name}, open titles`,
  storageFull: "Storage is full, so your progress couldn't be saved. Back it up in Settings.",
  actGoal: 'Choose a celebration',
  actEvent: '⚡ View event',
  actMarket: 'Choose your next club',
  actSeasonEnd: 'View season review',
  actPreseason: 'Start preseason training',
  actPlay: (p) => `Train, then play ${p.n} match${p.n === 1 ? '' : 'es'}`,
  prep: (p) => `Training ${p.train} · Investment ${p.invest} · Condition ${p.cond}`,
  investNone: 'None',
};
