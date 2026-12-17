// 은퇴 직후 화면(Retired)·은퇴 선수 상세(Legend)의 버튼과 커리어 재생. 웹·앱 공용.
import { ns } from '../core';

const ko = {
  youthRole: (p: { slot: string }) => `내 팀의 ${p.slot} 자리에 유스 선수가 뛰고 있어요.`,
  lineup: '내 팀 선발 확인',
  goalPick: (pos: string) => `${pos}로 도전하기`,
  goalActive: '선택한 목표',
  goalBeat: (p: { pos: string; label: string; best: number; target: number }) =>
    `이 기기 기록 · ${p.pos} ${p.label} ${p.best} → 다음 목표 ${p.target}`,
  goalFirst: (p: { pos: string; label: string }) =>
    `다음 도전 · ${p.pos}로 ${p.label} 첫 기록 남기기`,
  newCareer: '새 커리어 킥오프 →',
  myClub: '내 구단 만들기',
  seeHof: '명예의 전당 보기',
  play: '커리어 재생',
  stop: '멈춤',
  // T-11-675 은퇴 동기 비교.
  cohortTitle: (p: { season: number; pos: string; n: string }) =>
    `시즌 ${p.season}에 은퇴한 ${p.pos} ${p.n}명 중에서`,
  cohortTop: (p: { pct: string }) => `상위 ${p.pct}%`,
  cohortNote: '하루 한 번 모은 기록이에요.',
  cohortScore: '레전드 점수',
  cohortPeak: '최고 OVR',
  cohortApps: '통산 경기',
  cohortGoals: '통산 골',
  cohortAssists: '통산 도움',
  cohortTrophies: '트로피',
  cohortCaps: 'A매치',
  cohortBallon: '발롱도르',
  // T-11-856 은퇴 화면 아래 고정 '다음 선수'(실험군).
  nextPlayer: '다음 선수 →',
  nextTitle: '다음 선수',
  nextSameText: (p: { pos: string; focus: string }) =>
    `방금 은퇴한 선수와 같은 조건(${p.pos} · 주력 ${p.focus})으로 후보를 바로 볼 수 있어요.`,
  nextSame: '이 조건으로 후보 보기',
  nextOther: '다른 포지션으로',
  // T-11-898 은퇴 화면 → 팀 다리(밸런스 retireTeamBridge).
  bridgeEyebrow: '내 팀',
  bridgeTitle: '이 선수로 내 팀 만들기',
  bridgeLoginBody:
    '로그인하면 방금 은퇴한 선수를 내 팀 선발에 넣고 다른 구단주와 랭크 경기를 할 수 있어요.',
  bridgeLoginNote: '구글이나 Apple로 로그인하면 바로 팀 만들기 화면으로 가요.',
  bridgeTeamBody: '방금 은퇴한 선수를 선발에 넣고 첫 랭크 경기를 시작해요.',
  bridgeTeamBtn: '내 팀 만들기 →',
  bridgeWaiting: '기록을 올리는 중이에요. 다 올라가면 팀에 넣을 수 있어요.',
  bridgeLater: '다음 선수부터 볼래요',
};

export type RetiredMsgs = typeof ko;
export const retiredText = ns('retired', ko);
