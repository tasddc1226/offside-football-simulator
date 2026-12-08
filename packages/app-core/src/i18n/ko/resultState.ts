// 빈 화면 · 오류 · 없는 화면 · 로그인 게이트 한 틀(T-11-895e, 웹 ui/ResultState.svelte · 앱 ui/ResultState.tsx).
import { ns } from '../core';

const ko = {
  errorTitle: '불러오지 못했어요',
  loginTitle: '로그인하면 쓸 수 있어요',
  notFoundTitle: '찾는 화면이 없어요',
  notFoundBody: '주소가 바뀌었거나 없어진 화면이에요.',
  notFoundHome: '홈으로',
};

export type ResultStateMsgs = typeof ko;
export const resultStateText = ns('resultState', ko);
