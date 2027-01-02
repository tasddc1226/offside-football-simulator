import type { Translation } from '@offside/contracts/i18n';
import type { GTrainingMsgs } from '../ko/gTraining';

export const gTraining: Translation<GTrainingMsgs> = {
  attrTraining: (p) => `${p.attr} training`,
  rest: 'Rest and recovery',
  coach: 'Personal coach',
  media: 'Media work',
  condition: (p) => `Condition ${p.v}`,
  morale: (p) => `Morale ${p.v}`,
  allAttrsUp: 'All attributes ▲ (slightly)',
  cost: (p) => `Cost ${p.money}`,
  fameRange: (p) => `Fame +${p.lo}–${p.hi}`,
  income: (p) => `Income +${p.money}`,
  attrUp: (p) => `${p.attr} ▲`,
  attrPairUp: (p) => `${p.a}, ${p.b} ▲`,
  maxed: (p) => `${p.attr} maxed out`,
  nearMax: (p) => `Partly maxed: growth −${p.pct}%`,
  helpRest: (p) =>
    `Skip training and recover. Injury risk jumps when condition falls below ${p.low}, and below ${p.start} you will struggle to start.`,
  helpCoach:
    'Builds every attribute that counts toward OVR a little. If funds run short, it becomes a light session that restores condition.',
  helpMedia: (p) =>
    `Get your name out through interviews and ads. The higher your fame, the better your chances of call-ups, transfer offers and endorsements.${p.contract ? ' You are under contract, so you also get an appearance fee.' : ''}`,
  helpAttrMain: (p) =>
    `${p.attr} rises a lot, with a 50% chance that one other attribute rises a little too.`,
  helpPhy: (p) => `${p.pac} rises as well, but your condition drops further.`,
  helpFocus: (p) => `This is a focus attribute, so it grows ${p.pct}% faster.`,
  helpOffFocus: (p) => `This is not a focus attribute, so it grows ${p.pct}% slower.`,
  helpLopsided: (p) =>
    `It is too far ahead of your other key attributes, so growth is down ${p.pct}%. Train the others to lift the cap.`,
  helpBalanceRule: (p) =>
    `If one attribute gets too far ahead of your other key attributes, its growth drops by up to ${p.pct}%.`,
  helpNearPot: (p) =>
    `Your OVR is close to your potential, so growth is down ${p.pct}%. Training a low attribute is just as slow.`,
  helpAge: (p) => `Age has slowed growth by ${p.pct}%.`,
  helpMaxed: (p) =>
    `Every ${p.attr} detail attribute is already at the max (99), so this won't raise it any further.`,
  helpNearMax: (p) =>
    `Some detail attributes are already at the max (99), so ${p.pct}% of the growth is lost.`,
  helpOvrSubs: (p) => `In this group, ${p.list} contribute to OVR for your current role.`,
  helpOvrSeparate: 'OVR contribution differs from usefulness in matches.',
  helpWeightLow: 'It barely counts toward OVR in your current position.',
  helpWeight: (p) => `${p.attr} makes up ${p.pct}% of OVR in your current position.`,
  helpWeightAlt: (p) =>
    `It is ${p.pct}% of ${p.role} OVR, and the higher of the two becomes your OVR.`,
  slowSpread:
    'A personal coach raises many attributes a little at a time. To raise one attribute faster, pick its own training.',
  coachBroke: 'You could not afford a personal coach and trained on your own instead.',
  investBroke: (p) => `You could not afford the “${p.label}” investment, so it was dropped.`,
  investNone: 'No investment',
  investWeak: 'Weakness drills',
  investBest: 'Strength drills',
  investAttr: (p) => `${p.attr} drills`,
  investWeakNote: 'weakest',
  investBestNote: 'strongest',
  investMedical: 'Medical care',
  investMental: 'Mental coaching',
  investSaveMoney: 'Save your money',
  investMedicalInjury: (p) => `Injury layoff −${p.games} ${p.games === 1 ? 'match' : 'matches'}`,
  investShort: 'Not enough funds',
  investTiny: 'Barely grows',
  helpInvestNone: 'You spend nothing this period.',
  helpInvestMedical: (p) =>
    `A dedicated medical team looks after your body. Condition rises, and if you are injured you return ${p.games} ${p.games === 1 ? 'match' : 'matches'} sooner.`,
  helpInvestMental:
    'You talk with a sports psychologist. The higher your morale, the better your form and growth.',
  helpInvestWeak: (p) => `Raises your lowest key attribute (${p.attr}) on its own.`,
  helpInvestBest: (p) => `Sharpens your highest key attribute (${p.attr}) further.`,
  helpInvestGain: (p) =>
    `On top of your training, it adds about ${p.pct}% of the gain from one attribute session.`,
  helpInvestLopsided: (p) =>
    `It is too far ahead of your other attributes, so growth is down ${p.pct}%.`,
  helpInvestTiny: 'Right now one session adds only about 0.1.',
  helpInvestMaybe:
    'It barely grows right now. Some sessions add less than 0.1, so nothing changes.',
  helpInvestStuck: 'Right now this training will most likely not raise the attribute at all.',
  helpInvestInstead: (p) =>
    `Funds go further on ${p.boost && p.care ? 'Potential boost or Conditioning' : p.boost ? 'Potential boost' : 'Conditioning'}.`,
  helpInvestSkip: 'If funds run short, the investment is skipped and set to “No investment”.',
};
