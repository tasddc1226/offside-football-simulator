// T-11-998 보상형 광고가 연달아 실패해 쉬는 동안의 버튼 문구(앱 ui/RewardBtn.tsx). 웹 첫 화면에 실리는 ko/ad.ts와 따로 둔다.
import { ns } from '../core';

const ko = {
  /** 버튼 배지. t는 1:32 꼴. */
  left: (p: { t: string }) => `${p.t} 남음`,
  note: '지금은 광고를 잠시 쉬고 있어요. 시간이 지나면 버튼이 다시 켜져요.',
  /** 화면 낭독용 버튼 이름. min은 분 단위로만 바뀐다. */
  aria: (p: { name: string; min: number }) =>
    `${p.name}. 광고를 잠시 쉬고 있어서 지금은 누를 수 없어요. ${p.min}분 안에 다시 켜져요.`,
};

export type AdPauseMsgs = typeof ko;
export const adPauseText = ns('adPause', ko);
