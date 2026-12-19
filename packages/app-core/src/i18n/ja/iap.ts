import type { Translation } from '../core';
import type { IapMsgs } from '../ko/iap';

export const iap: Translation<IapMsgs> = {
  ownedTickets: ({ n }: { n: number }) => `所持 ${n}枚`,
  renameHint: '選手名を変更できます',
  physiqueHint: 'カードの身長と体重を変更できます',
  physiqueTitle: '引退カード体格変更券',
  physiqueNote: '所有選手の管理でカードの表示身長と体重を変更できます。試合の能力は変わりません。',
  physiqueHave: '所持変更券',
  physiqueApply: '変更券1枚で適用',
  physiqueHeight: '身長 (cm)',
  physiqueWeight: '体重 (kg)',
  physiqueListed: '出品を取り下げると変更できます。',
  physiqueDone: '体格変更券を受け取りました。',
  packsTitle: 'ストアで購入',
  rerollPack: (p) => `リロール券${p.n}枚`,
  boostPack: (p) => `ポテンシャル強化券${p.n}枚`,
  renamePack: (p) => `選手名変更券${p.n}枚`,
  busy: '決済中…',
  loading: 'ストアを確認中…',
  storeFail: 'ストアに接続できませんでした。しばらくしてからもう一度お試しください。',
  payStartFail: '決済を開始できませんでした。しばらくしてからもう一度お試しください。',
  payFail: '決済できませんでした。しばらくしてからもう一度お試しください。',
  pending: '決済の承認を待っています。承認されると自動で受け取れます。',
  rerollDone: (p) => `リロール券を受け取りました。現在${p.n}枚です。`,
  boostDone: (p) => `ポテンシャル強化券を受け取りました。現在${p.n}枚です。`,
  renameDone: (p) => `選手名変更券を受け取りました。現在${p.n}枚です。`,
  claimFail:
    '決済は完了しました。受け取り中に問題が起きました。「受け取りを再確認」を押すか、次にアプリを開くと受け取れます。',
  loadFail: '商品を読み込めませんでした。',
  retry: 'もう一度確認',
  loginHint: 'ログインするとストアで購入できます。',
  claimLeft: '決済済みでまだ受け取っていない商品があります。',
  claimRetry: '受け取りを再確認',
  claimNone: '受け取っていない決済はありません。',
  rerollNote:
    'リロール券は新しい選手を作るときに候補3人を引き直すのに使います。決済はストアのアカウントで行い、このオーナーアカウントに届きます。',
  boostBuyLead: '強化券なら広告なしですぐに、回数の上限なしで挑戦できます。',
  boostNote: (p) =>
    `強化券1枚で1回挑戦でき、今シーズンの挑戦後や資金が足りないときに使えます。広告・クラブ資金の追加挑戦と違って回数の上限はありません。現在の成功確率は${p.chance}%です（失敗すると次の確率が上がります）。`,
  shopTitle: 'ポテンシャル強化券ショップ',
  shopSub: '選手タブのポテンシャル強化で使います',
  shopSubHave: (p) => `所持 ${p.n}枚 · 選手タブのポテンシャル強化で使います`,
  shopNote:
    '強化券1枚で1回挑戦でき、今シーズンの挑戦後や資金が足りないときに使えます。広告・クラブ資金の追加挑戦と違って回数の上限はなく、成功確率は同じです。決済はストアのアカウントで行い、このオーナーアカウントに届きます。',
  shopWeb: '強化券はアプリで購入できます。',
};
