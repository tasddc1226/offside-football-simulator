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
};
export type OnboardingMsgs = typeof ko;
export const onboardingText = ns('onboarding', ko);
