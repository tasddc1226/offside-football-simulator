// T-11-1004 완주 도장 공개 문구. publicStamp.mjs의 STAMP_GUIDE가 true일 때만 가이드 · FAQ · 확률과 공정성에 들어간다.
import { STAMP_NUMBERS as N } from '../publicStamp.mjs';

const how = `另外還有完賽印章。已登入的球隊老闆，每次把賽季 ${N.season} 起開始的球員培養到 ${N.age} 歲以上並退役，就會獲得 1 個印章，集滿 ${N.need} 個可獲得 1 張附帶必得 S 的高級球探券。每週最多 ${N.week} 張，從週一 0 點（韓國時間）起可以重新累積。當週領到必得券之後完成的球員與今日生涯不計算。累積的印章與獲得的必得券，換賽季後仍會保留。`;
const odds = `印章的必得 S 會讓 1 名候選的潛力為 S（${N.s} 以上），與賽季 3 起潛力 ${N.pity} 以上的保底不同。某一張剛好觸發保底時，會先用保底，印章的必得 S 會保留。使用印章的必得 S 後，保底張數照常延續，累計張數則算 1 張。`;
const all = `${how}${odds}`;

export default {
  guide: [how, odds],
  faq: ['完賽印章要怎麼收集？', all],
  fairness: all,
};
