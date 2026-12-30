// T-11-1004 완주 도장 공개 문구. publicStamp.mjs의 STAMP_GUIDE가 true일 때만 가이드 · FAQ · 확률과 공정성에 들어간다.
import { STAMP_NUMBERS as N } from '../publicStamp.mjs';

const how = `There are completion stamps too. Signed-in owners get 1 stamp each time a player started from season ${N.season} retires at ${N.age} or older, and ${N.need} stamps give 1 premium scout ticket with S guaranteed. The limit is ${N.week} a week, and collecting starts again Monday at 00:00 KST. Players completed after you get that week's ticket do not count, and neither does the daily career. Stamps and tickets carry over between seasons.`;
const odds = `The guarantee from stamps makes 1 candidate's potential S (${N.s} or higher). It is not the pity guarantee, which gives ${N.pity} or higher from season 3. If the pity is due on a ticket, the pity is used first and the stamp guarantee stays. Using the stamp guarantee leaves the S pity count as it is and adds 1 to the total ticket count.`;
const all = `${how} ${odds}`;

export default {
  guide: [how, odds],
  faq: ['How do I collect completion stamps?', all],
  fairness: all,
};
