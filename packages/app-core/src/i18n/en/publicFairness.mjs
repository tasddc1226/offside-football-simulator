import { STAMP_GUIDE } from '../publicStamp.mjs';
import stamp from './publicStamp.mjs';
import { FOCUS_GUIDE } from '../publicFocus.mjs';
import focusTraining from './publicFocusTraining.mjs';

export default {
  sureBoost:
    'Guaranteed boosts with club funds are separate. Once per player, they raise one step without a roll. The age and step limits are the same as for regular boosts.',
  cardEnhance: FOCUS_GUIDE
    ? focusTraining.fairness
    : 'Retired player cards can be raised up to +10 with club funds. Attempts are available only while the feature is open. An attempt ends in success (+1), no change, or failure (-1, but never below +0). Cards are never destroyed. From +0 upward, the success chances are 90%, 75%, 60%, 45%, 30%, 25%, 20%, 15%, 10%, 10% and the failure chances are 0%, 5%, 10%, 15%, 20%, 20%, 20%, 20%, 20%, 20%; the rest is no change. Each attempt at +5 or higher that does not succeed (no change or failure) adds 1 to the card’s enhance gauge. When the gauge reaches 8, the next attempt is a guaranteed success. A success resets the gauge to 0, and the shown odds stay the same. Cards with a peak OVR of 90 to 94 have 0.9x the success chance and 95 or higher have 0.8x. The failure chance stays the same, and the difference becomes no change. Legend score does not affect the odds. Attempts cost ₩1 billion, ₩2 billion, ₩4 billion, ₩7 billion, ₩10 billion, ₩15 billion, ₩20 billion, ₩30 billion, ₩50 billion, ₩100 billion, paid with club funds only. Signed-in owners pay half the cost for +1 to +4 attempts for 30 days after making their first team (new owner discount; the odds stay the same). Nothing sold for real money changes the odds or grants attempts.',
  /** T-11-1004 완주 도장(STAMP_GUIDE가 false면 빈 문자열이고 페이지에 넣지 않는다). */
  completionStamp: STAMP_GUIDE ? stamp.fairness : '',
};
