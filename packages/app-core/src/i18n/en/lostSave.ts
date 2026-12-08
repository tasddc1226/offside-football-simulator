import type { Translation } from '../core';
import type { LostSaveMsgs } from '../ko/lostSave';

export const lostSave: Translation<LostSaveMsgs> = {
  title: 'No player in progress on this device',
  text: "Career progress is saved on your device, not on the server, so it can't continue if browser data is cleared or you switch devices. Your retired players stay on your account.",
  tip: 'Next time, you can keep a backup code of your current player in Settings under "Back up your current career".',
  backup: 'How to back up',
  ok: 'OK',
};
