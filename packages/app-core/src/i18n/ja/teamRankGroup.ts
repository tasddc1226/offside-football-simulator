import type { Translation } from '../core';
import type { TeamRankGroupMsgs } from '../ko/teamRankGroup';

export const teamRankGroup: Translation<TeamRankGroupMsgs> = {
  tabsAria: 'OVR帯',
  tabAll: 'すべて',
  rookie: 'ルーキー',
  ovr0: '90未満',
  ovr90: '90〜94',
  ovr95: '95〜99',
  ovr100: '100+',
  rookieName: '今シーズンのルーキー',
  ovrName: (p) => `OVR ${p.band}`,
  groupRank: (p) => `OVR ${p.band}帯 ${p.rank}位`,
  rookieRank: (p) => `ルーキー ${p.rank}位`,
  homeLabel: 'マイチームの順位',
  homeAria: (p) => `マイチームの順位 ${p.line}、チームランキングを開く`,
  emptyGroup: 'この帯にはまだチームがありません。',
  emptyRookie: '今シーズン初めてチームを作ったオーナーはまだいません。',
  notInGroup: 'マイチームはこのタブにいません。',
  foot: 'OVR帯は強化を含むチームOVRで分けます。ルーキーは今シーズン初めてチームを作ったオーナーです。',
};
