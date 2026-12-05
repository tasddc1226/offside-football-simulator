import type { Translation } from '../core';
import type { OnboardingMsgs } from '../ko/onboarding';

export const onboarding: Translation<OnboardingMsgs> = {
  title: '今天做 3 件事',
  daysLeft: (p) => `剩 ${p.days} 天`,
  retire: '讓一名球員退役',
  team: '用退役球員組建球隊',
  ranked: '打一場排位賽',
  goRetire: '開始生涯',
  goTeam: '組建球隊',
  goRanked: '去比賽',
  doneAria: '已完成',
  todoAria: '未完成',
  note: '沒有每日配額。不用重骰也能一路完成。',
  allDone: '3 件事都完成了。用排位賽讓球隊成長吧。',
  close: '關閉指引',
};
