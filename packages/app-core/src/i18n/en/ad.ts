import type { Translation } from '../core';
import type { AdMsgs } from '../ko/ad';

export const ad: Translation<AdMsgs> = {
  title: 'Remove ads',
  body: 'Turns off the full-screen ad shown when you retire, for good. Rewarded ads for candidate rerolls, potential peeks, season reviews, potential boosts, the season-end bonus and the extra check-in reward are granted right away without an ad. Odds and limits stay the same, and no rerolls, scout tickets or boost tickets are included. Buy or restore it while signed in as an owner and it is tied to your account, so it carries over to any iPhone or Android signed in to the same account. You can also restore it on other devices with the same store account.',
  owned: 'Remove ads purchased. Thank you.',
  checking: 'Checking the store…',
  buyPrice: (p) => `Remove ads ${p.price}`,
  restore: 'Restore purchase',
  pending: "Waiting for payment approval. Ads turn off once it's approved.",
  done: 'Ads are off. Thank you.',
  payFail: "Couldn't complete the payment. Please try again in a moment.",
  storeFail: "Couldn't reach the store. Please try again in a moment.",
  payStartFail: "Couldn't start the payment. Please try again in a moment.",
  restored: 'Purchase restored. Ads are off.',
  noPurchase:
    'This store account has no Remove ads purchase on record. If you bought it on the other store (iPhone or Android), open the app once on that device while signed in to the same owner account. After that, ads turn off on this device too.',
  restoreFail: "Couldn't restore. Please try again in a moment.",
  ownedAccount: 'Ads are off with the Remove ads tied to your owner account.',
  guestNote:
    'If you buy without signing in, you can restore it only with this store account. Sign in as an owner and it is tied to your account, so it carries over to other devices (iPhone or Android).',
  linked:
    'Remove ads is now tied to your owner account. Ads also turn off on other devices signed in to the same account.',
  rewardedUnavailable: "Can't load an ad right now. Please try again in a moment.",
  rewardedPaused:
    "Ads couldn't load several times in a row. Please try again in 2 minutes. Turning off an ad blocker or VPN may help.",
  rewardedWatch: 'Watch the ad to the end to see the assessment.',
  adRerollBtn: (p) => `Watch an ad to redraw (${p.n} left today)`,
  adRerollFreeBtn: (p) => `Redraw candidates (${p.n} left today)`,
  adRerollShort: 'Redraw',
  adRerollBadge: (p) => (p.ad ? `Ad · ${p.n} left` : `${p.n} left`),
  adRerollConfirm: (p) =>
    `Redraw all 3 candidates? Your current candidates and any revealed potential ranges will be lost. ${p.n} left today after this.`,
  adRerollWatch: 'Watch the whole ad to redraw your candidates.',
  adRerollDone: (p) => `Candidates redrawn. ${p.n} more today.`,
  seasonBonusAd: (p) => `Watch an ad for a ${p.money} season bonus`,
  seasonBonusFree: (p) => `Get the ${p.money} season bonus`,
  seasonBonusWatch: 'Watch the ad to the end to get the season bonus.',
  seasonBonusDone: (p) => `You got a ${p.money} season bonus.`,
  attendAd: 'Watch an ad to get it again',
  attendFree: 'Get it again',
  attendWatch: 'Watch the ad to the end to get the reward again.',
  attendFail: 'Could not get it. Please try again in a moment.',
  incomeAd: 'Watch an ad to get it again',
  incomeFree: 'Get it again',
  incomeWatch: 'Watch the ad to the end to get the income again.',
  incomeFail: 'Could not get it. Please try again in a moment.',
  incomeGot: (p: { amount: string }) => `Match income received again +${p.amount}`,
};
