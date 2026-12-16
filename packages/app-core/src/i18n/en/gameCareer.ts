import type { Translation } from '../core';
import type { GameCareerMsgs } from '../ko/gameCareer';

export const gameCareer: Translation<GameCareerMsgs> = {
  rnTitle: 'Retire your number',
  rnIntro: 'Could this number stay with a club you serve for years?',
  rnLoading: 'Checking saved seasons.',
  rnRetry: 'Check again',
  rnError: 'Could not load your records. Check your connection and record sync.',
  rnEmpty:
    'Finish a season at a professional club to see your progress. School, university and military seasons do not count.',
  rnBasis: 'Based on seasons saved to the server. The season in progress is not included.',
  rnSyncing: 'Some seasons on this device have not synced yet. Check again after syncing.',
  rnScope: (p) => `${p.season === 0 ? 'Preseason' : `Season ${p.season}`} · No. ${p.number}`,
  rnAvailable: 'Currently available',
  rnTaken: 'Already retired',
  rnUnknown: 'Availability pending',
  rnSeasons: (p) => `${p.have} / ${p.need} seasons at club`,
  rnProgress: (p) => `Club contribution ${p.pct === 0 ? 'under 10%' : `${p.pct}%`}`,
  rnRemain: (p) => `${p.count} more seasons needed at this club.`,
  rnBuild:
    'Build contribution with regular appearances, strong positional performances, club trophies and individual awards.',
  rnReady: 'Your current records meet the criteria. Final review is at retirement.',
  rnLeaveRisk:
    'You are over the bar now, but leaving this club removes the retire-here bonus and drops you below it.',
  rnOutside: 'Criteria met, but clubs with greater contributions are reviewed first.',
  rnTakenHint: 'This club has already retired your number. Check your other candidate clubs.',
  rnRules:
    "To be reviewed, retire at age 30 or older with the player's name public. Each club’s numbers are shared by all users within a service season. You can receive one at one of your top two qualifying clubs.",
  rnNote:
    'Contribution is a guide in 10% steps that assumes you retire at your current club. It can drop if you move to another club. Numbers are not reserved. Final awards are decided at retirement with the player’s name made public.',
  legendTrackTitle: 'Card grade outlook',
  legendTrackNow: (p) => `At this record, it's a ${p.tier} card.`,
  legendTrackScore: (p) => `Legend score ${p.score}`,
  legendTrackNext: (p) => `${p.remaining} points to ${p.tier}`,
  legendTrackTop: 'This is the highest grade.',
  legendTrackRules: (p) =>
    `A legend score of ${p.icon} or more makes an Icon card, and ${p.legend} or more a Legend card. Below that, peak OVR decides: Elite ${p.elite}, Gold ${p.gold}, Silver ${p.silver} or more, and Bronze otherwise.`,
  legendTrackNote:
    'Score builds from career stats, trophies and awards, and is added at each season review. Even with a high OVR, a card stays below Legend and Icon until the score is there. Retirement titles are decided when you retire.',
  legendTierName: (p) =>
    ({
      icon: 'Icon',
      legend: 'Legend',
      elite: 'Elite',
      gold: 'Gold',
      silver: 'Silver',
      bronze: 'Bronze',
    })[p.tier],
  totalsTitle: 'Career totals',
  apps: 'Apps',
  goals: 'Goals',
  assists: 'Assists',
  cleanSheets: 'Clean sheets',
  awards: 'Awards',
  peakValue: 'Peak market value',
  goalsTitle: 'Next targets',
  goalsNote:
    'Appearances, goals and assists count completed seasons only. National team caps and trophies also go on your career.',
  goalLine: (p) => `${p.have} / ${p.target} · ${p.remaining} to go`,
  focusProgress: (p) => `Chosen attributes · ${p.changes}`,
  personalGoal: (p) => `${p.pos} · ${p.label} · Personal target`,
  oldClub: (p) => `Your previous spell here covered ${p.apps} appearances in ${p.seasons} seasons.`,
  clubApps: (p) => `${p.target} appearances for ${p.club}`,
  colSeason: 'Season',
  colClub: 'Club',
  colRating: 'Rating',
  colRank: 'Pos.',
  loanTag: 'Loan',
  seasonValue: (p) => `Value ${p.value}`,
  emptyRecords: 'Your records build up after your first season.',
  recordsNote:
    'Apps, goals and assists cover all official matches in the league, cups and continental competitions. Market value is an estimate of the transfer fee, based on your league, OVR and age at the end of the season.',
  journeyTitle: 'Career milestones',
  emptyJourney: 'Milestones build up from your pro debut.',
  coachNoStart: 'There is no record of your attributes at the start of this season.',
  coachOvr: (p) => `OVR this season ${p.from} → ${p.to}.`,
  coachNoChange: 'No attribute changes to show yet.',
  coachServing:
    "You're on military service. After it ends, you'll prepare for club training and matches again.",
  coachInjured: (p) =>
    `You're out for ${p.n} more match${p.n === 1 ? '' : 'es'} with an injury. Check your recovery first.`,
  coachLowCond:
    'Low condition raises your injury risk. Rest and recovery help you get ready to play.',
  coachLowMorale:
    'With low morale, the same training brings less growth. Rest and recovery can lift your morale.',
  coachLopsided: (p) =>
    `${p.attr} is ahead of your other key attributes, so training it brings less growth. Work on your other key attributes.`,
  marketAssess: (p) =>
    `Current OVR ${p.ovr} · ${p.rating === null ? '' : `last season's rating ${p.rating} · `}fame ${p.fame} · age ${p.age}. Clubs weigh your ability, last season's rating, fame and age together. League conditions and scout or agent events also affect offers. A strong run doesn't guarantee an offer from a particular club.`,
  offerAssess: (p) =>
    `Current OVR ${p.ovr} · team strength ${p.str}. The playing-time terms offered: ${p.role || 'not specified'}. Actual playing time depends on condition, injuries, manager trust and more.`,
};
