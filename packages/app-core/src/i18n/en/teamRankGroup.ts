import type { Translation } from '../core';
import type { TeamRankGroupMsgs } from '../ko/teamRankGroup';

export const teamRankGroup: Translation<TeamRankGroupMsgs> = {
  tabsAria: 'OVR band',
  tabAll: 'All',
  rookie: 'Rookies',
  ovr0: 'Under 90',
  ovr90: '90–94',
  ovr95: '95–99',
  ovr100: '100+',
  rookieName: 'Rookies this season',
  ovrName: (p) => `OVR ${p.band}`,
  groupRank: (p) => `#${p.rank} in OVR ${p.band}`,
  rookieRank: (p) => `#${p.rank} among rookies`,
  homeLabel: 'My team rank',
  homeAria: (p) => `My team rank: ${p.line}. Open team ranking`,
  emptyGroup: 'No teams in this band yet.',
  emptyRookie: 'No owner has made their first team this season yet.',
  notInGroup: 'Your team is not in this tab.',
  foot: 'Bands use team OVR including enhancements. Rookies are owners who made their first team this season.',
};
