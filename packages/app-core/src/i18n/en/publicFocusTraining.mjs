import { FOCUS_NUMBERS as N, focusList } from '../publicFocus.mjs';

const pct = (v) => focusList(v, '%', ', ');
const won = (v) =>
  v.map((n) => (n ? `₩${n % 10 ? `${n * 100} million` : `${n / 10} billion`}` : '₩0')).join(', ');
const coach = (name, c) =>
  `${name}: great success ${pct(c.great)}; success ${pct(c.up)}; drop ${pct(c.down)}.`;

const run =
  'You pick a coach to start a training, then choose after each try whether to keep going or stop. One training has up to 10 tries. A try ends in a great success (+2), a success (+1), a stay or a drop, and cards are never destroyed. A drop ends the training one level below where it started (never below +0). With the Steady coach, the card keeps its starting level if it had climbed during the training. When you stop, or go 24 hours without a try, the current level is locked in.';
const odds = `First-try odds from +0 upward are as follows, and the rest is a stay. ${coach('Steady', N.steady)} ${coach('Comeback', N.comeback)} ${coach('All-in', N.burst)} With Comeback, each stay raises the next success chance to 1.3x, 1.6x, then 1.9x, and it returns to the listed value when the level goes up or a new training starts. The drop chance grows by 2 points for each level gained in the same training and returns to the listed value in a new training.`;
const focus =
  'A stay fills Focus by 1 and a drop fills it by 2. At 7, the next 2 tries are in the zone: great success and success chances are 1.5x and the drop chance is 0. Tries made in the zone do not fill Focus. After 15 straight tries without a climb on one card (20 at +8, 25 at +9), the next try is a guaranteed success. A guaranteed try does not use up a zone try and does not get the 1.5x. Focus and the count stay on the card after a training ends, and both reset to 0 when the card is sold.';
const tier =
  'Cards with a peak OVR of 90 to 94 have 0.81x the great success and success chances and 95 or higher have 0.68x. The drop chance stays the same, and the difference becomes a stay. Shown odds are rounded to whole percents, and tries are decided with those same values. Legend score does not affect the odds.';
const cost = `Tries cost ${won(N.cost)} from +0 upward. Only the first try of a training adds a coach fee based on the starting level: ${won(N.fee)}. Everything is paid with club funds only. Signed-in owners get 40% off the try cost and coach fee for +1 to +4 for 30 days after making their first team (new owner discount; the odds stay the same).`;
const noCash = 'Nothing sold for real money changes the odds or grants attempts.';

export default {
  guide: [
    'You train a player card with club funds in the owner team locker room. Players you raised and retired and players signed from the transfer market can reach +10, and each level adds 1 enhancement OVR. Tries are available only while the feature is open. Manager cards and cards listed for sale cannot be trained, and a card in training cannot be listed, released, handed in for a card challenge or entered in a cup until you stop. If you release an enhanced card or hand it in for a card challenge, its level and the funds spent are not returned. Each level’s enhancement value (half of a fixed reference cost) is added to your club value and to the card’s transfer market price range.',
    run,
    odds,
    `${focus} Enhance gauge built up through service season 2 carries over as the same share of the count, and a full gauge carries over as one guaranteed success.`,
    `${tier} ${cost} The days left are shown in the enhance window. ${noCash} Odds and fairness in the odds guide compares each shown rate with the actual success rate and attempt count across all owners' recent attempts.`,
  ],
  faq: 'No. Cards are never destroyed. A drop ends the training one level below where it started (never below +0, and the Steady coach keeps the starting level if the card had climbed). After 15 straight tries without a climb on one card (20 at +8, 25 at +9), the next try is a guaranteed success. Odds and costs for each coach are in the Card enhancement section of the game guide and on the odds and fairness page.',
  fairness: `Retired player cards can be raised up to +10 with club funds. Tries are available only while the feature is open. ${run} ${odds} ${focus} ${tier} ${cost} ${noCash}`,
};
