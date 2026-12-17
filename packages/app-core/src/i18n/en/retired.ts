import type { Translation } from '../core';
import type { RetiredMsgs } from '../ko/retired';

export const retired: Translation<RetiredMsgs> = {
  youthRole: (p) => `A youth player starts at ${p.slot} for your team.`,
  lineup: 'View starting XI',
  goalPick: (pos) => `Try ${pos}`,
  goalActive: 'Selected goal',
  goalBeat: (p) => `${p.pos} · ${p.label} · Device best ${p.best} → ${p.target}`,
  goalFirst: (p) => `${p.pos} goal · ${p.label} → 1`,
  newCareer: 'Kick off a new career →',
  myClub: 'Build your club',
  seeHof: 'View the Hall of Fame',
  play: 'Replay career',
  stop: 'Stop',
  cohortTitle: (p) => `Among ${p.n} ${p.pos} players who retired in Season ${p.season}`,
  cohortTop: (p) => `Top ${p.pct}%`,
  cohortNote: 'Records are gathered once a day.',
  cohortScore: 'Legend score',
  cohortPeak: 'Peak OVR',
  cohortApps: 'Career apps',
  cohortGoals: 'Career goals',
  cohortAssists: 'Career assists',
  cohortTrophies: 'Trophies',
  cohortCaps: 'Caps',
  cohortBallon: "Ballon d'Or",
  nextPlayer: 'Next player →',
  nextTitle: 'Next player',
  nextSameText: (p: { pos: string; focus: string }) =>
    `See candidates right away with the same setup as the player you just retired (${p.pos} · focus ${p.focus}).`,
  nextSame: 'See candidates with this setup',
  nextOther: 'Pick another position',
  bridgeEyebrow: 'My team',
  bridgeTitle: 'Build your team with this player',
  bridgeLoginBody:
    'Log in to put the player you just retired in your starting lineup and play ranked matches against other owners.',
  bridgeLoginNote: "Log in with Google or Apple and you'll go straight to building your team.",
  bridgeTeamBody:
    'Put the player you just retired in your lineup and start your first ranked match.',
  bridgeTeamBtn: 'Build my team →',
  bridgeWaiting: "Uploading the record. You can add the player to your team once it's done.",
  bridgeLater: 'Next player first',
};
