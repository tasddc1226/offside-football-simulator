import type { Translation } from '../core';
import type { AdPauseMsgs } from '../ko/adPause';

export const adPause: Translation<AdPauseMsgs> = {
  left: (p) => `剩 ${p.t}`,
  note: '廣告暫停中，時間到了按鈕就會恢復。',
  aria: (p) => `${p.name}。廣告暫停中，現在無法點按。${p.min} 分鐘內會恢復。`,
};
