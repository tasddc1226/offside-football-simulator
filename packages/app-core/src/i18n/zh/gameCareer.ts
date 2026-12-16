import type { Translation } from '../core';
import type { GameCareerMsgs } from '../ko/gameCareer';

export const gameCareer: Translation<GameCareerMsgs> = {
  rnTitle: '挑戰退休背號',
  rnIntro: '能在長期效力的俱樂部留下這個背號嗎？',
  rnLoading: '正在確認已儲存的賽季紀錄。',
  rnRetry: '重新確認',
  rnError: '無法載入紀錄。請確認連線與紀錄同步狀態。',
  rnEmpty: '在職業俱樂部完成賽季後，就會顯示各俱樂部的挑戰狀況。高中、大學與兵役賽季不列入計算。',
  rnBasis: '以伺服器儲存的賽季紀錄為準，不包含進行中的賽季。',
  rnSyncing: '這台裝置的紀錄尚未全部反映。同步後請重新確認。',
  rnScope: (p) => `${p.season === 0 ? '季前賽' : `賽季 ${p.season}`} · 背號${p.number}`,
  rnAvailable: '目前為空號',
  rnTaken: '已登記為退休背號',
  rnUnknown: '正在確認是否空號',
  rnSeasons: (p) => `效力 ${p.have} / ${p.need}個賽季`,
  rnProgress: (p) => `俱樂部貢獻度 ${p.pct === 0 ? '未滿10%' : `${p.pct}%`}`,
  rnRemain: (p) => `還需要在這家俱樂部效力${p.count}個賽季。`,
  rnBuild: '持續出賽、符合位置的表現，以及俱樂部冠軍與個人獎項，都能累積貢獻度。',
  rnReady: '目前的紀錄已達標準，將在退役時進行最終審查。',
  rnLeaveRisk: '目前雖超過標準，但離開這家俱樂部就會失去退役俱樂部加成，低於標準。',
  rnOutside: '已達標準，但貢獻度較高的俱樂部會優先審查。',
  rnTakenHint: '這家俱樂部的號碼已被先登記。可以查看其他候選俱樂部。',
  rnRules:
    '須公開球員名字並在 30 歲以上退役才會接受審查。同一服務賽季中，各俱樂部的背號由所有玩家共享。可在符合條件的前 2 家俱樂部中的 1 家獲得。',
  rnNote:
    '貢獻度是假設在目前俱樂部退役、以 10% 為單位的參考值。轉到其他俱樂部可能會下降。號碼無法預約。在公開球員名字的狀態下退役，經審查後確定。',
  legendTrackTitle: '卡片等級預測',
  legendTrackNow: (p) => `以目前紀錄是${p.tier}卡。`,
  legendTrackScore: (p) => `傳奇分數 ${p.score}`,
  legendTrackNext: (p) => `距離${p.tier}卡還差 ${p.remaining} 分`,
  legendTrackTop: '這是最高等級。',
  legendTrackRules: (p) =>
    `傳奇分數 ${p.icon} 以上是 ICON，${p.legend} 以上是傳奇卡。低於此分數時依最高 OVR 區分：菁英 ${p.elite}、金卡 ${p.gold}、銀卡 ${p.silver} 以上，其餘為銅卡。`,
  legendTrackNote:
    '分數由生涯紀錄、獎盃與獎項累積，並在賽季結算時一次反映。即使 OVR 很高，分數不足也不會成為 ICON 或傳奇卡。退役稱號在退役時決定。',
  legendTierName: (p) =>
    ({ icon: 'ICON', legend: '傳奇', elite: '菁英', gold: '金卡', silver: '銀卡', bronze: '銅卡' })[
      p.tier
    ],
  totalsTitle: '生涯總計',
  apps: '出賽',
  goals: '進球',
  assists: '助攻',
  cleanSheets: '零失球',
  awards: '獲獎',
  peakValue: '最高身價',
  goalsTitle: '下一個目標',
  goalsNote: '出賽、進球、助攻以已完成的賽季為準。國家隊出賽與冠軍也會留在生涯中。',
  goalLine: (p) => `${p.have} / ${p.target} · 還差${p.remaining}`,
  focusProgress: (p) => `所選強項的變化 · ${p.changes}`,
  personalGoal: (p) => `${p.pos} ${p.label} · 挑戰個人紀錄`,
  oldClub: (p) => `過去效力這支球隊${p.seasons}季，共出賽${p.apps}場。`,
  clubApps: (p) => `在${p.club}出賽${p.target}場`,
  colSeason: '賽季',
  colClub: '所屬',
  colRating: '評分',
  colRank: '排名',
  loanTag: '租借',
  seasonValue: (p) => `身價 ${p.value}`,
  emptyRecords: '完成第一個賽季後就會開始累積紀錄。',
  recordsNote:
    '出賽、進球、助攻是聯賽、盃賽與洲際賽事合計的正式比賽紀錄。身價是依賽季結束時的聯賽、OVR 與年齡估算、以轉會費為基準的推估值。',
  journeyTitle: '生涯歷程',
  emptyJourney: '從職業首秀開始記錄歷程。',
  coachNoStart: '沒有本賽季開始時的能力值紀錄。',
  coachOvr: (p) => `本賽季 OVR ${p.from} → ${p.to}。`,
  coachNoChange: '目前還沒有可顯示的能力值變化。',
  coachServing: '正在服兵役。服役結束後，會重新開始俱樂部的訓練與出賽準備。',
  coachInjured: (p) => `因傷還要缺賽${p.n}場。先確認恢復狀況吧。`,
  coachLowCond: '狀態偏低，受傷風險提高。休息與恢復有助於出賽準備。',
  coachLowMorale: '士氣低落時，同樣的能力值訓練成長也會變少。休息與恢復可以找回士氣。',
  coachLopsided: (p) =>
    `${p.attr}領先其他主要能力值，這項能力值的訓練效果會減少。試著提升其他主要能力值吧。`,
  marketAssess: (p) =>
    `目前 OVR ${p.ovr} · ${p.rating === null ? '' : `上賽季評分 ${p.rating} · `}人氣 ${p.fame} · ${p.age}歲。俱樂部會綜合考量實力、上賽季評分、人氣與年齡。聯賽條件以及球探、經紀人事件也會影響邀約。即使表現出色，也不保證會收到特定俱樂部的邀約。`,
  offerAssess: (p) =>
    `目前 OVR ${p.ovr} · 球隊戰力 ${p.str}。提出的出賽條件為${p.role || '無特別說明'}。實際出賽會依狀態、傷病、總教練信任度等而變化。`,
};
