// T-11-864b 가입 3일 안 홈 '오늘 할 3가지' 단계 카드(웹 HomeOnboarding.svelte · 앱 screens/home/HomeOnboarding.tsx).
import { ns } from '../core';

const ko = {
  title: '오늘 할 3가지',
  /** 남은 기간(제목 옆 작은 글자). */
  daysLeft: (p: { days: number }) => `${p.days}일 남음`,
  retire: '선수 한 명 은퇴시키기',
  team: '은퇴 선수로 팀 만들기',
  ranked: '랭크 경기 1번 하기',
  /** 다음 단계 버튼. */
  goRetire: '커리어 시작',
  goTeam: '팀 만들기',
  goRanked: '경기하기',
  doneAria: '완료',
  todoAria: '아직',
  note: '하루 할당량은 없어요. 리롤하지 않아도 끝까지 할 수 있어요.',
  allDone: '3가지를 다 했어요. 이제 랭크 경기로 팀을 키워요.',
  close: '안내 닫기',
  // T-11-900 '지금 할 1가지'(현재 단계만 크게 + 첫 은퇴 진행 막대).
  nowTitle: '지금 할 1가지',
  stepOf: (p: { n: number; total: number }) => `${p.n}/${p.total}단계`,
  retireDesc: '선수를 키워 은퇴시키면 그 선수가 내 팀 카드가 돼요.',
  retireBar: (p: { n: number; total: number }) => `첫 은퇴까지 ${p.n}/${p.total}시즌`,
  retireHint: '빠르면 25세에 은퇴할 수 있어요.',
  goContinue: '이어 하기',
  teamDesc: '은퇴한 선수로 팀을 만들면 다른 구단주와 겨룰 수 있어요.',
  rankedDesc: '랭크 경기 한 판으로 내 팀의 첫 순위를 받아요.',
  doneLabel: '끝낸 단계',
};
export type OnboardingMsgs = typeof ko;
export const onboardingText = ns('onboarding', ko);
