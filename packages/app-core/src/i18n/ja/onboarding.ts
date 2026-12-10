import type { Translation } from '../core';
import type { OnboardingMsgs } from '../ko/onboarding';

export const onboarding: Translation<OnboardingMsgs> = {
  title: '今日やる3つ',
  daysLeft: (p) => `残り${p.days}日`,
  retire: '選手を1人引退させる',
  team: '引退選手でチームを作る',
  ranked: 'ランク戦を1回する',
  goRetire: 'キャリア開始',
  goTeam: 'チームを作る',
  goRanked: '試合する',
  doneAria: '完了',
  todoAria: '未完了',
  note: '1日のノルマはありません。リロールしなくても最後まで進められます。',
  allDone: '3つともできました。ランク戦でチームを育てましょう。',
  close: 'ガイドを閉じる',
};
