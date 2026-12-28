import type { Translation } from '../core';
import type { AdPauseMsgs } from '../ko/adPause';

export const adPause: Translation<AdPauseMsgs> = {
  left: (p) => `残り${p.t}`,
  note: '今は広告を一時休止しています。時間が過ぎるとボタンがまた使えます。',
  aria: (p) =>
    `${p.name}。広告を一時休止しているため、今は押せません。${p.min}分以内にまた使えます。`,
};
