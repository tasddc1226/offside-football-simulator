import type { Translation } from '../core';
import type { AdMsgs } from '../ko/ad';

export const ad: Translation<AdMsgs> = {
  title: '移除廣告',
  body: '永久關閉退役時的全螢幕廣告。重新抽候選・查看潛力・賽季評價・潛力強化・賽季結算獎金・簽到再領一次的獎勵廣告也不用看，直接領取。機率與次數上限不變，也不包含重抽券・球探券・強化券。以球隊老闆身分登入時購買或恢復，就會綁定到帳號，用同一個帳號登入的 iPhone・Android 都能延續。同一個商店帳號的其他裝置也能恢復購買。',
  owned: '你已購買移除廣告，謝謝支持！',
  checking: '正在確認商店…',
  buyPrice: (p) => `移除廣告 ${p.price}`,
  restore: '恢復購買',
  pending: '正在等待付款核准。核准後廣告就會關閉。',
  done: '廣告已關閉，謝謝支持！',
  payFail: '付款失敗，請稍後再試。',
  storeFail: '無法連線到商店，請稍後再試。',
  payStartFail: '無法開始付款，請稍後再試。',
  restored: '已恢復購買並關閉廣告。',
  noPurchase:
    '這個商店帳號沒有移除廣告的購買紀錄。如果是在另一個商店(iPhone・Android)購買，請在購買的裝置上以同一個球隊老闆帳號登入並開啟 App 一次。之後這台裝置也會關閉廣告。',
  restoreFail: '恢復失敗，請稍後再試。',
  ownedAccount: '已用綁定在球隊老闆帳號的移除廣告關閉廣告。',
  guestNote:
    '未登入就購買時，只能用這個商店帳號恢復。以球隊老闆身分登入就會綁定到帳號，其他裝置(iPhone・Android)也能延續。',
  linked: '已將移除廣告綁定到球隊老闆帳號。用同一個帳號登入的其他裝置也會關閉廣告。',
  rewardedUnavailable: '目前無法載入廣告，請稍後再試。',
  rewardedPaused:
    '廣告連續多次無法載入。請在 2 分鐘後再試。如果正在使用廣告攔截 App 或 VPN，關閉後可能會改善。',
  rewardedWatch: '看完廣告就能查看評價。',
  adRerollBtn: (p) => `看廣告重新抽（今天剩 ${p.n} 次）`,
  adRerollFreeBtn: (p) => `重新抽候選（今天剩 ${p.n} 次）`,
  adRerollShort: '重新抽',
  adRerollBadge: (p) => (p.ad ? `廣告・${p.n} 次` : `${p.n} 次`),
  adRerollConfirm: (p) =>
    `要重新抽 3 名候選嗎？目前的候選與已確認的潛力範圍都會消失，今天還剩 ${p.n} 次。`,
  adRerollWatch: '要看完廣告才能重新抽候選。',
  adRerollDone: (p) => `已重新抽候選。今天還能再抽 ${p.n} 次。`,
  seasonBonusAd: (p) => `看廣告領賽季結算獎金 ${p.money}`,
  seasonBonusFree: (p) => `領取賽季結算獎金 ${p.money}`,
  seasonBonusWatch: '看完廣告才能領取賽季結算獎金。',
  seasonBonusDone: (p) => `已領取賽季結算獎金 ${p.money}。`,
  attendAd: '看廣告再領一次',
  attendFree: '再領一次',
  attendWatch: '看完廣告才能再領一次。',
  attendFail: '無法領取，請稍後再按一次。',
  incomeAd: '看廣告再領一次',
  incomeFree: '再領一次',
  incomeWatch: '看完廣告才能再領一次。',
  incomeFail: '無法領取，請稍後再按一次。',
  incomeGot: (p: { amount: string }) => `已再領一次比賽收入 +${p.amount}`,
};
