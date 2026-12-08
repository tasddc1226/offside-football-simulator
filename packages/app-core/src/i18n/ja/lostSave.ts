import type { Translation } from '../core';
import type { LostSaveMsgs } from '../ko/lostSave';

export const lostSave: Translation<LostSaveMsgs> = {
  title: 'この端末には進行中の選手がいません',
  text: '選手の進行はサーバーではなく端末に保存されるため、ブラウザのデータが消えたり端末を変えたりすると続けられません。引退した選手の記録はアカウントに残っています。',
  tip: '次からは、設定の「進行中のキャリアのバックアップ」で進行中の選手をバックアップコードとして残せます。',
  backup: 'バックアップ方法を見る',
  ok: 'OK',
};
