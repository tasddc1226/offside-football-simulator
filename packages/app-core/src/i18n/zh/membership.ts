import type { Translation } from '../core';
import type { MembershipMsgs } from '../ko/membership';

export const membership: Translation<MembershipMsgs> = {
  title: '俱樂部會員',
  lead: '每月訂閱，每天領到的福利更多。',
  perkAttend: '簽到獎勵 2 倍',
  perkAttendSub: '每天簽到領到的道具變成 2 倍。',
  perkBoost: '每天 1 張潛力強化券',
  perkBoostSub: '每次簽到都會額外獲得 1 張潛力強化券。',
  perkAds: '移除廣告',
  perkAdsSub:
    '訂閱期間，App 不用看廣告就能領取獎勵，網頁則不花資金就能查看球員潛力評估與候選潛力。',
  perkBadge: '支持者徽章',
  perkBadgeSub:
    '在俱樂部、排行榜、好友和留言中，名字旁會顯示支持者徽章。連續 3、6、9 個月時徽章會改變。',
  perkTenure: '連續訂閱禮物',
  perkTenureSub:
    '從第 2 個月起，每月簽到時可領取禮物。潛力強化券每月多 1 張，最多 6 張；每 3 個月另送 1 張高級球探券。',
  streak: (p) => `已連續訂閱 ${p.months} 個月`,
  nextGift: (p) => `第 ${p.months} 個月禮物 · ${p.reward}`,
  join: (p) => `每月${p.price}加入`,
  joinIntro: (p) =>
    p.months === 1 ? `首月${p.price}加入` : `前 ${p.months} 個月每月${p.price}加入`,
  introNote: (p) =>
    `${p.months === 1 ? '首月' : `前 ${p.months} 個月`}結束後，每月以${p.price}自動續訂。此價格僅限首次訂閱，只有一次。`,
  joinBusy: '付款中…',
  joined: '已加入會員',
  active: '正在使用會員',
  renews: (p) => `將於${p.date}扣款下個月的費用。`,
  ends: (p) => `已關閉自動續訂。福利可享用到${p.date}。`,
  until: (p) => `福利可享用到${p.date}。`,
  expired: '會員已到期。重新加入即可立即享有福利。',
  renewNote: '每月自動續訂。取消後，剩餘期間仍可繼續享有福利。',
  manage: '管理訂閱',
  manageHint: '取消訂閱或變更付款方式，請到商店的訂閱管理進行。',
  restore: '恢復購買',
  restoreBusy: '確認中…',
  restoreNone: '沒有可恢復的會員。',
  adOwned: '如果已經購買移除廣告，會員到期後依然有效。',
  webBuy: (p: { price: string; days: number }) => `在網頁購買 ${p.days} 天使用券 · ${p.price} 韓元`,
  webOnce: '在網頁購買的使用券不會自動續費。期間還沒結束時再次購買，會從結束日接著延長。',
  notOnSale: '目前暫停受理會員加入。',
  webJoin: '請在 App 中加入。在 App 加入的會員福利，網頁版也能享有。',
  login: '只有登入的球隊老闆才能使用俱樂部會員。',
  loadFail: '無法載入會員資訊。',
  retry: '重新載入',
  entry: '俱樂部會員',
  entrySub: '簽到 2 倍 · 每日潛力強化券 · 移除廣告 · 連續訂閱禮物',
  entryActive: '使用中',
  back: '回到球隊老闆頁面',
  adHint: '加入會員就不用看廣告',
  adHintGo: '查看會員',
};
