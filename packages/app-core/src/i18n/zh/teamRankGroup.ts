import type { Translation } from '../core';
import type { TeamRankGroupMsgs } from '../ko/teamRankGroup';

export const teamRankGroup: Translation<TeamRankGroupMsgs> = {
  tabsAria: 'OVR 區間',
  tabAll: '全部',
  rookie: '新秀',
  ovr0: '未滿 90',
  ovr90: '90~94',
  ovr95: '95~99',
  ovr100: '100+',
  rookieName: '本賽季新秀',
  ovrName: (p) => `OVR ${p.band}`,
  groupRank: (p) => `OVR ${p.band} 區間第 ${p.rank} 名`,
  rookieRank: (p) => `新秀第 ${p.rank} 名`,
  homeLabel: '我的球隊排名',
  homeAria: (p) => `我的球隊排名 ${p.line}，開啟球隊排行榜`,
  emptyGroup: '這個區間還沒有球隊。',
  emptyRookie: '本賽季還沒有第一次建立球隊的球隊老闆。',
  notInGroup: '我的球隊不在這個分頁。',
  foot: '區間依包含強化的球隊 OVR 劃分。新秀是本賽季第一次建立球隊的球隊老闆。',
};
