import type { Translation } from '../core';
import type { LostSaveMsgs } from '../ko/lostSave';

export const lostSave: Translation<LostSaveMsgs> = {
  title: 'No player in progress on this device',
  other: "If you're playing on another device, you can keep going there.",
  lostWeb:
    "If the player was on this device, progress is saved on the device, not on the server, so it can't be restored once browser data is cleared.",
  lostApp:
    "If the player was on this device, progress is saved on the device, not on the server, so it can't be restored once the app is deleted or its data is cleared.",
  retired: 'Your retired players stay on your account.',
  tip: 'Next time, you can keep a backup code of your current player in Settings under "Back up your current career".',
  backup: 'How to back up',
  ok: 'OK',
};
