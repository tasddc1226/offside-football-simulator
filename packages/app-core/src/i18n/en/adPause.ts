import type { Translation } from '../core';
import type { AdPauseMsgs } from '../ko/adPause';

export const adPause: Translation<AdPauseMsgs> = {
  left: (p) => `${p.t} left`,
  note: 'Ads are paused for a moment. The button turns back on when the time is up.',
  aria: (p) =>
    `${p.name}. Unavailable while ads are paused. Back within ${p.min} ${p.min === 1 ? 'minute' : 'minutes'}.`,
};
