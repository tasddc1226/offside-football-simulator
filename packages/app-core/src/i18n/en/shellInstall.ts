import type { Translation } from '../core';
import type { ShellInstallMsgs } from '../ko/shellInstall';

// "the App Store" takes an article in English; Google Play doesn't.
const storeName = (store: string) => (store === 'App Store' ? 'the App Store' : store);

export const shellInstall: Translation<ShellInstallMsgs> = {
  conversionShopTitle: 'How to buy in the app',
  conversionShopBody:
    'Premium purchases are available in the app. You can still buy reroll tickets with club funds on the web.',
  conversionTitle: 'Play OFFSIDE in the app',
  conversionMilestone: 'Manage your records in the app',
  conversionRetireTitle: 'Raise your next player in the app',
  conversionBenefit:
    'In the app, rewarded ads can unlock potential checks and extra boost tries. Eligibility and ad availability apply.',
  conversionTransfer:
    'A career in progress does not transfer automatically. Copy its backup code in Settings and import it in the app.',
  conversionPlay: 'Get it on Google Play',
  conversionStore: 'Get it on the App Store',
  conversionDismiss: 'Hide app notices for 7 days',
  /** T-11-506 휴대폰 웹 홈 맨 위 한 줄 띠의 스토어 버튼. */
  stripGet: 'Get the app',

  inappHint:
    "You're in an in-app browser (KakaoTalk, Instagram or similar). Your records are only saved inside this app. Open it in your regular browser for safer sign-in and saving.",
  inappHintAria: 'In-app browser notice',
  inappOpen: 'Open in browser',
  inappClose: 'Dismiss',
  manualIos: "Tap the ··· (or Share) menu and choose 'Open in Safari'.",
  manualAndroid: "Tap the ··· (or ⋮) menu and choose 'Open in another browser'.",
  manualCopied: (p) =>
    `${p.menu} The address is copied, so you can also paste it into your browser's address bar.`,
  openTitle: 'Open this in your browser',
  gotIt: 'Got it',
  loginNoticeTitle: 'Sign in from your browser',
  loginNoticeBody:
    'Google blocks sign-in inside in-app browsers (KakaoTalk, Instagram or similar). Open this in your regular browser to sign in.',
  close: 'Close',
  promoSheetTitle: (p) => `Keep playing in the ${p.device} app`,
  promoSheetText:
    "In the app, your records stay safe even if you're away for a while, and you get news as notifications. Move a career in progress to the app with the backup code in Settings.",
  promoSheetStore: (p) => `Get it on ${storeName(p.store)}`,
  promoSheetHomeScreen: "I'll add it to my home screen",
  promoMoveTitle: (p) => `Move to the ${p.device} app`,
  promoMoveTitleAny: 'Move to the app',
  promoMoveStep1: (p) => `Get OFFSIDE on ${p.stores.map(storeName).join(' or ')}.`,
  promoMoveStep2:
    'Sign in with the same Google account on the app’s My club screen to carry over your Hall of Fame and club records.',
  promoMoveStep3:
    'For a career in progress, copy the backup code below and paste it into Backup in the app’s Settings.',
};
