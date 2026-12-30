import { STAMP_GUIDE } from '../publicStamp.mjs';
import stamp from './publicStamp.mjs';
import { FOCUS_GUIDE } from '../publicFocus.mjs';
import focusTraining from './publicFocusTraining.mjs';

export default {
  sureBoost:
    '使用俱樂部資金的保證強化另計。每名球員限一次，不經機率判定直接提升一階。年齡與階段上限和一般強化相同。',
  cardEnhance: FOCUS_GUIDE
    ? focusTraining.fairness
    : '可以用俱樂部資金將退役球員卡強化到 +10。僅在營運開放期間可以嘗試。結果分為成功（+1）、維持、失敗（-1，+0 時不會下降）三種，卡片不會損毀。從 +0 起依序的成功機率為 90% · 75% · 60% · 45% · 30% · 25% · 20% · 15% · 10% · 10%，失敗機率為 0% · 5% · 10% · 15% · 20% · 20% · 20% · 20% · 20% · 20%，其餘為維持。在 +5 以上階段沒有成功時（維持、失敗），每張卡片的強化量表累積 1 格，累積滿 8 格後下一次嘗試確定成功。成功後量表歸 0，顯示機率不變。最高 OVR 90~94 的卡片成功機率為 0.9 倍，95 以上為 0.8 倍。失敗機率不變，減少的部分轉為維持。傳奇分數不影響機率。每次嘗試的費用為 10 億 · 20 億 · 40 億 · 70 億 · 100 億 · 150 億 · 200 億 · 300 億 · 500 億 · 1,000 億，只能用俱樂部資金支付。已登入的老闆在建立第一支球隊後 30 天內，+1~+4 的嘗試費用減半（新老闆折扣，機率不變）。沒有以現金販售機率或嘗試次數的商品。',
  /** T-11-1004 완주 도장(STAMP_GUIDE가 false면 빈 문자열이고 페이지에 넣지 않는다). */
  completionStamp: STAMP_GUIDE ? stamp.fairness : '',
};
