import type { Translation } from '../core';
import type { AccountMsgs } from '../ko/account';

export const account: Translation<AccountMsgs> = {
  title: 'Account',
  checking: 'Checking…',
  errorTitle: "Can't connect",
  errorBody:
    "Couldn't reach the server to check your login status. You can keep playing, and your progress is saved on this device.",
  retry: 'Try again',
  guestTitle: "You're not logged in",
  guestBody:
    'Your progress is saved only on this device. Log in to build a team from your retired players and see your player records and club name on other devices.',
  logout: 'Log out',
  cancel: 'Cancel',
  logoutTitle: 'Log out?',
  logoutBodyWeb:
    'Your game progress on this device stays. Log back in with the same Google account to see your saved records.',
  logoutBodyApp:
    'Your game progress on this device stays. Log back in with the same account to see your saved records.',
  nickname: 'Comment nickname',
  nicknamePrompt: 'Pick a comment nickname to comment on the news board',
  nicknameFixed: (p) => `${p.nickname} · Admin nicknames can't be changed`,
  unlinkGoogle: 'Unlink Google',
  unlinkTitle: 'Unlink your Google account?',
  unlinkBodyOnly:
    "You'll have no way to sign in to this account, so you'll be signed out. Signing in with the same Google account on another device won't bring back this account's player records or team. Sign in with Google again on this device to reconnect. Your game progress on this device stays.",
  unlinkBodyApple:
    "You can keep using this account with Sign in with Apple. Signing in with the same Google account on another device won't bring back this account's player records or team. Your game progress on this device stays.",
  unlinkConfirm: 'Unlink',
  unlinkFail: "Couldn't unlink your Google account. Try again in a moment.",
  deleteAccount: 'Delete account',
  deleteBody:
    "Delete your account and the player records, teams, comments and chat saved on the server? This can't be undone. Payment records are kept for 5 years as required by law. Game progress on this device stays.",
  manageAccount: 'Manage account',
  deleteInstruction: 'To delete your account, type DELETE.',
  deleteWord: 'DELETE',
  deleteConfirm: 'Permanently delete account',
  deleteDone: 'Your account was deleted. Game progress on this device stays.',
  deleteFail: "Couldn't delete your account. Try again in a moment.",
  googleTitle: 'Google account',
  googleVia: "You're logged in with your Google account.",
  appleTitle: 'Apple account',
  appleVia: "You're logged in with your Apple account.",
  loginGoogle: 'Log in with Google',
  loginApple: 'Sign in with Apple',
  googleNotFinished: 'The Google sign-in window closed. Tap again to sign in.',
  googleFinishFail: "Couldn't finish Google login. Please try again.",
  appleStartFail: "Couldn't start Apple login.",
  appleFinishFail: "Couldn't finish Apple login. Please try again.",
  viaGoogle: 'Google',
  viaApple: 'Apple',
};
