import type { Translation } from '../core';
import type { CompletionStampMsgs } from '../ko/completionStamp';

export const completionStamp: Translation<CompletionStampMsgs> = {
  title: '完賽印章',
  count: (p) => `${p.have}/${p.need}`,
  stamp: (p) => `再完成 ${p.left} 段生涯，就能獲得必得 S 球探券。`,
  grant: (p) => `已集滿 ${p.need} 個印章，獲得了 1 張必得 S 球探券。`,
  capped: '本週已領取。週一 0 點（韓國時間）起重新累積。',
  guest: '連結帳號後，從下一段生涯開始累積印章。',
  sureNext: (p) => `必得 S 剩 ${p.n} 張。下一張高級球探券必定有 1 名 S 候選。`,
  sureAfterPity: (p) => `必得 S 剩 ${p.n} 張。下一張會先用保底，印章的必得 S 留到再下一張使用。`,
  sureKeep: (p) => `必得 S 還有 ${p.n} 張。再次獲得高級球探券後就能使用。`,
  done: (p) => `完賽印章的保證生效，出現了 S 候選。高級球探券還剩 ${p.n} 張。`,
  fairness: (p) =>
    `完賽印章：已登入的球隊老闆，每次把球員培養到 ${p.age} 歲以上並退役，就會獲得 1 個印章。集滿 ${p.need} 個可獲得 1 張附帶必得 S 的高級球探券。每週最多 ${p.cap} 張，從週一 0 點（韓國時間）起可以重新累積。只計算賽季 ${p.season} 起開始的球員，不計算今日生涯。印章的必得 S 會讓 1 名候選的潛力為 S（${p.s} 以上）。${p.floor ? `這與潛力 ${p.floor} 以上的保底不同。` : '這與保底分開計算。'}某一張剛好觸發保底時，會先用保底，印章的必得 S 會保留。使用印章的必得 S 後，保底張數照常延續，累計張數則算 1 張。`,
};
