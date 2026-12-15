import type { Translation } from '../core';
import type { FairnessMsgs } from '../ko/fairness';

export const fairness: Translation<FairnessMsgs> = {
  title: 'Odds and fairness',
  intro:
    'Under the same conditions, every player gets the same rules and the same odds. The numbers below are calculated straight from the game code.',
  promiseSameTerm: 'Same rules',
  promiseSame:
    'Watching ads, buying ad removal, linking an account and your language never affect odds. Ads or club funds can give extra potential boost tries in a season when you are short of funds, but regular boosts keep the same success chance. A guaranteed boost raises one step without a roll, once per player. The only paid item that changes odds is the premium scout ticket, and its odds are all shown below.',
  promiseDeviceTerm: 'Decided on your device',
  promiseDevice:
    'Every roll in your career happens on this device. The server only receives records and never decides results.',
  promiseShownTerm: 'Shown odds are real odds',
  promiseShown:
    'The percentage on a choice is its real success chance. Only timing-gauge choices are decided by where you stop the needle. With reduced motion enabled, timing choices also use the displayed success chance.',
  promiseVersionTerm: 'Changes are versioned',
  promiseVersion:
    'When values are tuned, every player gets the same values under a new version. Careers in progress switch over at the next season.',
  potTitle: 'Potential grade odds',
  potNote:
    "A new player's real potential is drawn with these odds. Viewing the grade range with an ad never changes it.",
  gradeHead: 'Grade',
  colSeason: 'Mid-season start',
  colPre: 'Preseason start',
  atLeastOne: (p) =>
    `The chance that at least 1 of 3 candidates is grade ${p.grade} is ${p.season} mid-season and ${p.pre} in preseason.`,
  rerollStreak: (p) =>
    `Every redraw has the same odds, no matter what came before. Mid-season, an S candidate shows up about once every ${p.every} draws on average, and the chance of no S candidate in ${p.streak} draws in a row is ${p.miss}.`,
  premium: (p) =>
    `With a premium scout ticket, 1 of the 3 candidates is guaranteed potential grade A or higher. Every candidate's chance of S is ${p.mult} times the normal chance: ${p.season} mid-season and ${p.pre} in preseason. The other candidates keep the A–D ratios in the table above.`,
  premiumPity: (p) =>
    `Pity: after ${p.sure - 1} premium scout tickets with no S candidate, the guaranteed candidate on the ${p.sure}th is S. An S candidate along the way starts the count over. ${p.floor ? `The guaranteed S candidate's potential is ${p.floor} or higher. ` : ''}On every ${p.elite}th ticket you use, the guaranteed candidate has top potential (96). The candidate screen shows how many are left.`,
  rerollMileage: (p) =>
    `Reroll tickets don't change candidate potential odds. Every ${p.need} reroll tickets you use earn 1 premium scout ticket. Ad rerolls don't count.`,
  boostSureNote:
    'Guaranteed boosts with club funds are separate. Once per player, they raise one step without a roll. The age and step limits are the same as for regular boosts.',
  boostTitle: 'Potential boost odds',
  boostLv: (p) => `Step +${p.lv}`,
  boostNote: (p) =>
    `Each failure at the same step raises the next chance by ${p.pity}. Trying with an ad or club funds uses the same odds.`,
  enhanceTitle: 'Card enhancement odds',
  enhanceColLv: 'Level',
  enhanceColUp: 'Success',
  enhanceColKeep: 'No change',
  enhanceColDown: 'Failure',
  enhanceColCost: 'Cost',
  enhanceNote:
    'A failure drops the card one level, but cards are never destroyed. A card never drops below +0. Cards with a peak OVR of 90 to 94 have 0.9x the success chance and 95 or higher have 0.8x, and the difference becomes no change. Legend score does not affect the odds.',
  enhanceRookie: (p) =>
    `Signed-in owners get ${p.off}% off +1 to +4 attempt costs for ${p.days} days after making their first team. The odds stay the same.`,
  enhanceGauge: (p) =>
    `Each attempt at +${p.lv} or higher that does not succeed (no change or failure) fills the card's enhance gauge. Once it fills ${p.n} times, the next attempt is a guaranteed success. A success resets the gauge to 0, and the odds in the table stay the same.`,
  enhanceNoGauge:
    'The odds stay the same however many times you fail, and there is no pity system.',
  enhanceClosed: 'Card enhancement is paused for now. These values apply when it reopens.',
  hiddenTitle: 'What stays hidden and why',
  hiddenPotTerm: 'Real potential',
  hiddenPot: 'Revealed when you retire. Scouting ratings can differ a little from the real value.',
  hiddenBloomTerm: 'Late bloomers',
  hiddenBloom:
    'Real potential drifts randomly up or down each season until age 25 and only part of it is applied at the re-evaluations at 21 and 24. When a re-evaluation lowers it, only 70% of the drop counts, at most 3 per re-evaluation, and the rest is forgiven. Your choices do not affect it, and the rule is the same for every player.',
  hiddenStoryTerm: 'Story and special events',
  hiddenStory:
    'They unlock in the guide only after you experience them, to avoid spoilers. Their odds follow the same rules.',
  historyTitle: 'Balance change history',
  historyLoading: 'Loading history…',
  historyError: "Couldn't load the history.",
  historyEmpty: 'Nothing has changed yet. Every career runs on the default balance.',
  historyVersion: (p) => `Version ${p.v} · ${p.day}`,
  historyActive: 'Current',
  historySame: 'No values changed.',
  historyNote:
    'Each item shows the previous version value and the new value. Code update patches are deployments that changed formulas or rules. Dates are in Korea time.',
  historyPatch: 'Code update',
  historyPatchDay: (p) => `Applied ${p.day}`,
  historyOpenNote: 'Open in release notes',
  version: (p) =>
    p.v
      ? `New careers currently use balance version ${p.v}.`
      : 'New careers currently use the default balance (version 0).',
  boostGreatPct: (p) => `${p.pct}% (great ${p.great}%)`,
  boostGreatNote: (p) =>
    `${p.pct}% of successes are great successes that jump two levels at once. There is no great success when going for the last level.`,
};
