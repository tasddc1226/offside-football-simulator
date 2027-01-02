import type { Translation } from '../core';
import type { MembershipMsgs } from '../ko/membership';

export const membership: Translation<MembershipMsgs> = {
  title: 'Club membership',
  lead: 'A monthly subscription that adds to what you get every day.',
  clubBrand: 'OFFSIDE CLUB',
  adHeadline: 'Skip ads, get rewards',
  adCaption: 'Claim instantly in the app',
  dailyLabel: 'Check-in rewards',
  dailyValue: '2×',
  boostLabel: 'Potential boost',
  boostValue: '1 daily',
  atJoin: 'Join',
  badgeMonth: ({ months }: { months: number }) => `${months} mo`,
  giftCaption: 'Check in for monthly gifts from month 2',
  fastCaption: 'Play through to the next key event',
  perkAttend: 'Double check-in rewards',
  perkAttendSub: 'Every daily check-in gives twice the items.',
  perkBoost: 'A potential boost ticket every day',
  perkBoostSub: 'Each check-in gives you one extra potential boost ticket.',
  perkAds: 'No ads',
  perkAdsSub:
    'While subscribed, the app gives ad rewards without ads, and the web shows player potential scouting and candidate potential without funds.',
  perkBadge: 'Supporter badge',
  perkBadgeSub:
    'A supporter badge appears next to your name on clubs, rankings, friends and comments. It changes at 3, 6 and 9 months in a row.',
  perkTenure: 'Streak gifts',
  perkTenureSub:
    'From your 2nd month, you get a gift every month when you check in. Boost tickets grow by 1 each month up to 6, and every 3rd month adds 1 premium scout ticket.',
  perkFast: 'Manager fast forward',
  perkFastSub:
    'In a manager career, play on in one go until a story, a transfer window, or the season review comes up. Results are the same as playing by hand.',
  streak: (p) => `Subscribed ${p.months} ${p.months === 1 ? 'month' : 'months'} in a row`,
  nextGift: (p) => `Month ${p.months} gift · ${p.reward}`,
  join: (p) => `Join for ${p.price}/month`,
  joinIntro: (p) =>
    p.months === 1
      ? `Join for ${p.price} the first month`
      : `Join for ${p.price}/month for ${p.months} months`,
  introNote: (p) =>
    `First subscription only. After ${p.months === 1 ? 'one month' : p.months + ' months'}, renews automatically at ${p.price}/month. If you cancel, benefits last through the paid period.`,
  joinBusy: 'Processing…',
  joined: 'You joined the club membership.',
  active: 'Your membership is active',
  renews: (p) => `Next month is charged on ${p.date}.`,
  ends: (p) => `Auto-renew is off. Benefits last until ${p.date}.`,
  until: (p) => `Benefits last until ${p.date}.`,
  expired: 'Your membership has ended. Join again to get the benefits right away.',
  renewNote:
    'Renews automatically every month. If you cancel, benefits continue for the rest of the period.',
  manage: 'Manage subscription',
  manageHint: 'Cancel or change payment in your store subscription settings.',
  restore: 'Restore purchase',
  restoreBusy: 'Checking…',
  restoreNone: 'No membership to restore.',
  adOwned: 'If you already bought Remove ads, it stays even after the membership ends.',
  webPeriod: (p) => `${p.days}-day pass · ₩${p.price}`,
  webBuy: (p: { price: string; days: number }) => `Buy ${p.days} days on the web · ₩${p.price}`,
  webOnce:
    'A web pass does not renew on its own. Buy again before it ends and the new days start when the current ones run out.',
  notOnSale: 'Membership sign-up is closed right now.',
  webJoin:
    'You can join in the app. Benefits from a membership joined in the app also apply on the web.',
  login: 'Only signed-in owners can use the club membership.',
  loadFail: "Couldn't load the membership.",
  retry: 'Try again',
  entry: 'Club membership',
  entrySub: 'Double check-in · Daily potential boost ticket · No ads · Streak gifts',
  entryActive: 'Active',
  back: 'Back to My club',
  adHint: 'Members get this without ads',
  adHintGo: 'See membership',
};
