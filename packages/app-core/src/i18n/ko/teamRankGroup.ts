// T-11-864a 팀 랭킹 구간 · 루키 탭(웹 team/TeamRanking · 앱 hof/team/TeamRanking)과 홈 · 팀 화면의 '구간 n위'.
import { ns } from '../core';

const ko = {
  tabsAria: '구간',
  tabAll: '전체',
  rookie: '루키',
  ovr0: '90 미만',
  ovr90: '90~94',
  ovr95: '95~99',
  ovr100: '100+',
  /** 구간 이름(문장 안). */
  rookieName: '이번 시즌 루키',
  ovrName: (p: { band: string }) => `OVR ${p.band}`,
  /** 팀 화면 · 홈 한 줄. */
  groupRank: (p: { band: string; rank: string }) => `OVR ${p.band} 구간 ${p.rank}위`,
  rookieRank: (p: { rank: string }) => `루키 ${p.rank}위`,
  homeLabel: '내 팀 순위',
  homeAria: (p: { line: string }) => `내 팀 순위 ${p.line}, 팀 랭킹 열기`,
  emptyGroup: '이 구간에는 아직 팀이 없어요.',
  emptyRookie: '이번 시즌에 처음 팀을 만든 구단주가 아직 없어요.',
  notInGroup: '내 팀은 이 탭에 없어요.',
  foot: '구간은 강화를 더한 팀 OVR로 나눠요. 루키는 이번 시즌에 처음 팀을 만든 구단주예요.',
};
export type TeamRankGroupMsgs = typeof ko;
export const teamRankGroupText = ns('teamRankGroup', ko);
