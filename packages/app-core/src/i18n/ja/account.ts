import type { Translation } from '../core';
import type { AccountMsgs } from '../ko/account';

export const account: Translation<AccountMsgs> = {
  title: 'アカウント',
  checking: '確認中…',
  errorTitle: '接続できません',
  errorBody:
    'サーバーに接続できず、ログイン状態を確認できません。ゲームは続けられ、進行状況はこの端末に保存されます。',
  retry: '再試行',
  guestTitle: 'ログインしていません',
  guestBody:
    'ゲームの進行はこの端末にだけ保存されます。ログインすると、引退した選手でチームを組めて、選手の記録とクラブ名をほかの端末でも見られます。',
  logout: 'ログアウト',
  cancel: 'キャンセル',
  logoutTitle: 'ログアウトしますか？',
  logoutBodyWeb:
    'この端末に保存されたゲームの進行はそのまま残ります。同じGoogleアカウントで再ログインすると、アカウントに保存された記録をまた見られます。',
  logoutBodyApp:
    'この端末に保存されたゲームの進行はそのまま残ります。同じアカウントで再ログインすると、保存された記録を見られます。',
  nickname: 'コメント用ニックネーム',
  nicknamePrompt: 'コメント用ニックネームを決めると、お知らせ掲示板にコメントできます',
  nicknameFixed: (p) => `${p.nickname} · 運営アカウントは変更できません`,
  unlinkGoogle: 'Google連携を解除',
  unlinkTitle: 'Google連携を解除しますか？',
  unlinkBodyOnly:
    'このアカウントにログインする手段がなくなり、ログインしていない状態になります。別の端末で同じGoogleアカウントでログインしても、このアカウントの選手記録とチームは読み込めません。この端末でもう一度Googleでログインすると再び連携されます。この端末のゲーム進行はそのまま残ります。',
  unlinkBodyApple:
    'このアカウントはAppleでのログインで引き続き使えます。別の端末で同じGoogleアカウントでログインしても、このアカウントの選手記録とチームは読み込めません。この端末のゲーム進行はそのまま残ります。',
  unlinkConfirm: '連携を解除',
  unlinkFail: 'Google連携を解除できませんでした。少し待ってからもう一度お試しください。',
  deleteAccount: 'アカウント削除',
  deleteBody:
    'アカウントと、サーバーに保存された選手の記録・チーム・コメント・チャットを削除しますか？元に戻せません。決済記録は法令に基づき5年間保管します。この端末のゲームの進行は残ります。',
  manageAccount: 'アカウント管理',
  deleteInstruction: '削除するには「削除」と入力してください。',
  deleteWord: '削除',
  deleteConfirm: 'アカウントを完全に削除',
  deleteDone: 'アカウントを削除しました。この端末のゲーム進行はそのまま残ります。',
  deleteFail: 'アカウントを削除できませんでした。少し待ってからもう一度お試しください。',
  googleTitle: 'Googleアカウント',
  googleVia: 'Googleアカウントでログインしています。',
  appleTitle: 'Appleアカウント',
  appleVia: 'Appleアカウントでログインしています。',
  loginGoogle: 'Googleでログイン',
  loginApple: 'Appleでサインイン',
  googleNotFinished: 'Googleログイン画面が閉じました。もう一度タップしてログインしてください。',
  googleFinishFail: 'Googleログインを完了できませんでした。もう一度お試しください。',
  appleStartFail: 'Appleログインを開始できませんでした。',
  appleFinishFail: 'Appleログインを完了できませんでした。もう一度お試しください。',
  viaGoogle: 'Google',
  viaApple: 'Apple',
};
