// T-11-1004 완주 도장 — 은퇴 화면 도장 칸 · 후보 화면 S 확정 · 확률과 공정성(웹 · 앱 공용).
import { ns } from '../core';

const ko = {
  title: '완주 도장',
  count: (p: { have: number; need: number }) => `${p.have}/${p.need}`,
  stamp: (p: { left: number }) => `${p.left}명을 더 완주하면 S 확정 스카우트권을 받아요.`,
  grant: (p: { need: number }) => `도장 ${p.need}개를 모아 S 확정 스카우트권 1장을 받았어요.`,
  capped: '이번 주 확정권을 받았어요. 도장은 월요일 0시(한국 시간)부터 다시 모여요.',
  guest: '계정을 연결하면 다음 완주부터 도장을 모을 수 있어요.',
  sureNext: (p: { n: number }) =>
    `S 확정 ${p.n}장. 다음 프리미엄 스카우트권에서 후보 1명이 S로 나와요.`,
  sureAfterPity: (p: { n: number }) =>
    `S 확정 ${p.n}장. 다음 장은 천장을 먼저 써요. 도장으로 받은 확정은 그다음 장에 써요.`,
  sureKeep: (p: { n: number }) =>
    `S 확정 ${p.n}장이 남아 있어요. 프리미엄 스카우트권을 다시 얻으면 쓸 수 있어요.`,
  done: (p: { n: number }) =>
    `완주 도장으로 받은 확정으로 S 후보가 나왔어요. 프리미엄 스카우트권이 ${p.n}장 남았어요.`,
  fairness: (p: {
    age: number;
    season: number;
    need: number;
    cap: number;
    s: number;
    floor?: number;
  }) =>
    `완주 도장: 로그인한 구단주는 ${p.age}세 이상까지 키우고 은퇴할 때마다 도장 1개를 받아요. ${p.need}개를 모으면 S 확정이 붙은 프리미엄 스카우트권 1장을 받아요. 한 주에 ${p.cap}장까지이고, 월요일 0시(한국 시간)부터 다시 모을 수 있어요. 시즌 ${p.season}부터 시작한 선수만 세고 오늘의 커리어는 세지 않아요. 도장으로 받은 확정은 후보 1명의 잠재력이 S(${p.s} 이상)예요. ${p.floor ? `${p.floor} 이상이 나오는 천장 확정과는 달라요. ` : '천장 확정과는 따로예요. '}천장이 찬 장에서는 천장을 먼저 쓰고 도장 확정은 남아요. 도장 확정을 써도 천장 장수는 그대로 이어지고, 누적 장수에는 1장으로 들어가요.`,
};

export type CompletionStampMsgs = typeof ko;
export const completionStampText = ns('completionStamp', ko);
