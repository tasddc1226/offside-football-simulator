import type { Translation } from '../core';
import type { LostSaveMsgs } from '../ko/lostSave';

export const lostSave: Translation<LostSaveMsgs> = {
  title: 'この端末には進行中の選手がいません',
  other: 'ほかの端末で育てている場合は、その端末で続けられます。',
  lostWeb:
    'この端末で育てていた選手なら、進行はサーバーではなく端末に保存されるため、ブラウザのデータが消えると元に戻せません。',
  lostApp:
    'この端末で育てていた選手なら、進行はサーバーではなく端末に保存されるため、アプリを削除したりアプリのデータを消去したりすると元に戻せません。',
  retired: '引退した選手の記録はアカウントに残っています。',
  tip: '次からは、設定の「進行中のキャリアのバックアップ」で進行中の選手をバックアップコードとして残せます。',
  backup: 'バックアップ方法を見る',
  ok: 'OK',
};
