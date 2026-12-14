import type { Translation } from '@offside/contracts/i18n';
import type { GStatsMsgs } from '../ko/gStats';
import { plural } from './_gUtil';

export const gStats: Translation<GStatsMsgs> = {
  potAch0: 'You went past your natural limit.',
  potAch1: 'You drew out every bit of your talent.',
  potAch2: 'You left a little in the tank.',
  potAch3: 'A talent that never fully bloomed.',
  rescoutLate: 'Verdict: a late bloomer.',
  rescoutEarly: 'Verdict: your growth curve leveled off earlier than expected.',
  rescoutNarrow: 'The scouts have narrowed their estimate.',
  rescoutFinal: 'Your true potential is revealed at retirement, and it may change further by then.',
  rescoutLog: (p) =>
    `Scout reassessment: potential grade ${p.before} → ${p.after}. ${p.note}${p.fin && ` ${p.fin}`}`,
  rescoutNote: (p) =>
    `Scout reassessment · potential ${p.before} → ${p.after}${p.fin && `. ${p.fin}`}`,
  chipCond: 'Condition',
  chipMorale: 'Morale',
  chipFame: 'Popularity',
  chipTrust: 'Manager trust',
  chipMoney: 'Funds',
  chipInjury: 'Injury',
  chipOut: (p) => `${p.n} ${plural(p.n, 'match', 'matches')} out`,
  chipPot: 'Potential',
  chipPotUp: 'Up',
  twistSafe: (p) => `The price of playing safe · ${p.why}`,
  twistUp: (p) => `Unexpected gain · ${p.label} +${p.d}`,
  costMoraleLabel: 'Morale',
  costMoraleWhy: 'Regret at playing it safe',
  costMoraleWhy2: '"Too passive" comments on social media',
  costMoraleWhy3: 'Replaying that moment as you tried to sleep',
  costTrustLabel: 'Manager trust',
  costTrustWhy: "The manager's lukewarm opinion",
  costTrustWhy2: '"No killer instinct" came up in the coaches’ meeting',
  costFameLabel: 'Fame',
  costFameWhy: 'Seen as "decent, nothing special"',
  costFameWhy2: 'A week without a single headline',
};
