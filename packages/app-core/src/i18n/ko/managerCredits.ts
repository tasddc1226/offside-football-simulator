// T-11-971 감독 커리어 엔딩 크레딧(웹 ManagerCredits.svelte · 앱 screens/owner/ManagerCredits.tsx). 우승 · 승격 같은 말은
// manager, 능력치 이름은 manager3, 마지막 휘슬은 legend 사전을 함께 쓴다.
import { ns } from '../core';

const ko = {
  open: '엔딩 크레딧 보기',
  reportLabel: (p: { name: string }) => `${p.name} 감독 커리어 엔딩 크레딧`,
  role: '감독',
  endedAge: (p: { age: number }) => `${p.age}세 마침`,
  winRate: (p: { pct: number }) => `승률 ${p.pct}%`,
  statSeasons: '시즌',
  statGames: '경기',
  statWins: '승리',
  scrollCue: '스크롤해서 감독 커리어 돌아보기',
  /** list는 '3 · 5' 또는 '1 — 4', n은 시즌이 하나인지 여럿인지. */
  seasons: (p: { list: string; n: number }) => `${p.list}시즌`,
  times: (p: { n: number }) => `${p.n}회`,
  journeyTitle: '맡은 구단',
  bestTitle: '최고 시즌',
  bestRank: (p: { rank: number; teams: number }) => `${p.teams}팀 중 ${p.rank}위`,
  honoursTitle: '우승 · 수상',
  leagueTitle: (p: { league: string }) => `${p.league} 우승`,
  award: '올해의 감독',
  tacticsTitle: '전술',
  attrsTitle: '감독 능력치',
  playersTitle: '함께한 선수',
  playersNote: '시즌 팀 최다 득점 선수',
  starLine: (p: { seasons: number; goals: number }) => `${p.seasons}회 · ${p.goals}골`,
  youth: (p: { n: number }) => `리그 평균 이상으로 키운 유스 출신 ${p.n}명`,
  gradeTitle: '감독 카드 등급',
  toCard: '감독 카드로 가기',
};

export type ManagerCreditsMsgs = typeof ko;
export const managerCreditsText = ns('managerCredits', ko);
