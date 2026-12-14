import type { Translation } from '../core';
import type { RetiredMsgs } from '../ko/retired';

export const retired: Translation<RetiredMsgs> = {
  newCareer: '新しいキャリアをキックオフ →',
  myClub: 'マイクラブを作る',
  seeHof: '殿堂を見る',
  play: 'キャリアを再生',
  stop: '停止',
  cohortTitle: (p) => `シーズン${p.season}に引退した${p.pos}${p.n}人の中で`,
  cohortTop: (p) => `上位${p.pct}%`,
  cohortNote: '記録は1日に1回集計しています。',
  cohortScore: 'レジェンドスコア',
  cohortPeak: '最高OVR',
  cohortApps: '通算出場',
  cohortGoals: '通算ゴール',
  cohortAssists: '通算アシスト',
  cohortTrophies: 'トロフィー',
  cohortCaps: '代表出場',
  cohortBallon: 'バロンドール',
  nextPlayer: '次の選手 →',
  nextTitle: '次の選手',
  nextSameText: (p: { pos: string; focus: string }) =>
    `引退した選手と同じ条件（${p.pos} · 主力 ${p.focus}）で候補をすぐに見られます。`,
  nextSame: 'この条件で候補を見る',
  nextOther: '別のポジションで',
  bridgeEyebrow: 'マイチーム',
  bridgeTitle: 'この選手でマイチームを作る',
  bridgeLoginBody:
    'ログインすると、引退したばかりの選手をマイチームのスタメンに入れて、ほかのオーナーとランク戦ができます。',
  bridgeLoginNote: 'GoogleかAppleでログインすると、そのままチーム作成画面に進みます。',
  bridgeTeamBody: '引退したばかりの選手をスタメンに入れて、最初のランク戦を始めます。',
  bridgeTeamBtn: 'マイチームを作る →',
  bridgeWaiting: '記録をアップロード中です。終わるとチームに入れられます。',
  bridgeLater: '先に次の選手へ',
};
