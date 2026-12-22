import type { Translation } from '../core';
import type { SettingsMsgs } from '../ko/settings';

export const settings: Translation<SettingsMsgs> = {
  textSizeTitle: 'Text size',
  textSizeBody: 'Applies immediately. Saved on this device.',
  textSizeSmall: 'Small',
  textSizeStandard: 'Standard',
  textSizeLarge: 'Large',
  textSizeExtraLarge: 'Extra large',
  title: 'Settings',
  darkTitle: 'Dark mode',
  darkBodyWeb: 'Switch to a dark screen. Saved on this device.',
  darkBodyApp: 'Use a dark screen. Saved on this device.',
  barAutoHideTitleApp: 'Auto-hide bottom menu',
  barAutoHideBodyApp:
    'The bottom menu hides when you scroll down and comes back when you scroll up. Saved on this device.',
  hapticsTitleApp: 'Vibration',
  hapticsBodyApp: 'Short vibrations on choices and results. Saved on this device.',
  sfxBodyApp: 'Short sounds for upgrades, rewards and match results. Silent mode mutes them.',
  langTitle: 'Language',
  langBody: 'Changes the language of the game screens and events. Saved on this device.',
  sheetTitle: 'Work mode',
  sheetBodyBefore: 'Turns the game into a spreadsheet and mutes sound. Press ',
  sheetBodyAfter: ' (the key left of 1) to toggle. PC browsers only. Saved on this device.',
  sfxTitle: 'Sound effects',
  sfxBody: 'Play button clicks and short sounds for upgrades, rewards and match results.',
  bgmTitle: 'Music',
  bgmBody:
    'Records and player pages play a different track. You can also toggle it with the speaker button at the top.',
  bgmVolume: 'Music volume',
  bgmVolumeNote: "On this device, use your device's volume buttons to set the music volume.",
  musicCredit: 'Music:',
  namePublicTitle: 'Show player name',
  namePublicBody:
    "Your player's name appears in Home live, the Hall of Fame and server firsts. Turn it off to show something like 'An anonymous striker' from next season's records. Avoid using real names.",
  analyticsTitle: 'App analytics (optional)',
  analyticsBodyIos:
    'If you agree, Google Analytics measures screen visits, career start, progress and retirement, plus device, app version and session info. It is not used to track you across other companies’ apps or websites. Player names, account details and save files are never sent. You can turn it off anytime, and nothing is sent before you agree.',
  analyticsBody:
    'If you agree, Google Analytics measures screen visits, career start, progress and retirement, plus device, app version and session info. On Android, the app also tells Meta it was installed and opened, to measure installs from ads. Player names, account details and save files are never sent. You can turn it off anytime, and nothing is sent before you agree.',
  help: 'Help',
  installGuide: 'Add to home screen',
  guide: 'Game guide',
  faq: 'FAQ',
  fairness: 'Odds and fairness',
  legal: 'Policies',
  terms: 'Terms of service',
  privacy: 'Privacy policy',
  tapToChange: 'Tap to change',
  close: 'Close',
  consentCardTitle: 'Analytics and measurement',
  consentAll: 'Agree to all',
  consentPick: 'Agree to selected only',
  consentSave: 'Save choices',
  consentFailToast:
    'The server could not save your visit and purchase choice. Please choose again in Settings.',
  consentAria: 'Optional usage analytics',
  consentTitle: 'Usage analytics to improve the game',
  consentOptional: '(optional)',
  consentBody1:
    'If you agree, Google Analytics uses cookies to analyze where visitors come from, screen navigation, and use of career start, season complete, retirement and share buttons. Names and career IDs are not sent. The game works the same if you decline.',
  consentMeta:
    'We also use the Meta (Facebook and Instagram) pixel to measure visits from our ads. It uses cookies and sends only visits, career starts, first completed seasons and App Store button taps to Meta.',
  consentBody2:
    "Analytics data is processed on Google's overseas servers, and user and event data is kept for 2 months. You can change this anytime in Settings.",
  acquisitionTitle: 'Connect visits and app purchases',
  acquisitionBody:
    'If you agree, OFFSIDE records campaign visits, game starts and app links on its server. Signing in with the same Google or Apple account connects visits within 30 days to verified app purchases. Sign-in is optional. Visit records older than 90 days are deleted in daily batches. Account details are not sent to ad companies or Google Analytics. Withdrawing deletes the connection records. A withdrawal marker blocks old consent requests until account deletion. Queued app purchase records older than 7 days are removed on the next app activity.',
  acquisitionRetry:
    'The server could not save your choice. Please try again. This device stops sending new records while withdrawal is pending. Retry withdrawal with this Settings button in the original account. If you switched accounts, sign back into the original one first.',
  consentMore: 'Learn more',
  consentNow: 'Current:',
  consentGranted: 'Agreed',
  consentDenied: 'Declined',
  consentUnset: 'Not chosen yet',
  consentAgree: 'Agree to analytics',
  consentDefaultNote: 'In your region these start on. Uncheck them and save to turn them off.',
  consentRevokeNote:
    "If you withdraw, collection stops and this browser's analytics cookies and records are cleared. Data already sent is not deleted automatically.",
  reviewTitle: 'Store review',
  reviewBody: 'Share what you think of the game on the store.',
  reviewOpening: 'Opening the store…',
  reviewBtn: 'Leave a store review',
  reviewFail: "Couldn't open the store. Please try again in a moment.",
  appVersion: (p: { version: string; build: string }) => `App version ${p.version} (${p.build})`,
  updateId: (p: { id: string }) => `Update ${p.id}`,
  updateEmbedded: 'No update (as installed)',
};
