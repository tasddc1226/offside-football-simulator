import type { Translation } from '../core';
import type { OnboardingMsgs } from '../ko/onboarding';

export const onboarding: Translation<OnboardingMsgs> = {
  title: '3 things for today',
  daysLeft: (p) => `${p.days}d left`,
  retire: 'Retire one player',
  team: 'Build a team with retired players',
  ranked: 'Play one ranked match',
  goRetire: 'Start a career',
  goTeam: 'Build team',
  goRanked: 'Play',
  doneAria: 'Done',
  todoAria: 'Not yet',
  note: 'There is no daily quota. You can finish without rerolling.',
  allDone: 'All 3 done. Grow your team with ranked matches.',
  close: 'Close guide',
  nowTitle: 'Your next step',
  stepOf: (p) => `Step ${p.n}/${p.total}`,
  retireDesc: 'Develop a player until retirement and they become a card for your team.',
  retireBar: (p) => `To first retirement: ${p.n}/${p.total} seasons`,
  retireHint: 'You can retire as early as age 25.',
  goContinue: 'Continue',
  teamDesc: 'Build a team with your retired players to compete with other owners.',
  rankedDesc: "Play one ranked match to get your team's first ranking.",
  doneLabel: 'Done',
};
