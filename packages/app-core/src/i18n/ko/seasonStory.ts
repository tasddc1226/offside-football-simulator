// T-11-1005 이야기로 보는 시즌 결산(웹 ui/story · 앱 screens/owner/story · seasonStory.ts). led는 전광판에 그리는 짧은 말이다.
import type { StoryKind, StoryMetric } from '@offside/contracts';
import { iGa } from '@offside/game/i18n/particles';
import { ns } from '../core';

type PosKey = 'FW' | 'MF' | 'DF' | 'GK';
const POS: Record<PosKey, string> = { FW: '공격수', MF: '미드필더', DF: '수비수', GK: '골키퍼' };
const METRIC: Record<StoryMetric, string> = {
  goals: '통산 득점',
  apps: '통산 출전',
  trophies: '통산 우승',
  streak: '최다 연승',
};
const UNIT: Record<StoryMetric, string> = {
  goals: '골',
  apps: '경기',
  trophies: '회',
  streak: '연승',
};
const KIND: Record<StoryKind, string> = {
  streak: '연승 본능',
  veteran: '끝까지 간다',
  positions: '전 포지션',
  leagues: '세계 일주',
  loyal: '한 팀만 판다',
};
const KIND_RULE: Record<StoryKind, (n: number) => string> = {
  streak: (n) => `랭크전 ${n}연승 이상`,
  veteran: (n) => `${n}세 이상까지 뛴 선수가 있음`,
  positions: () => '네 포지션 선수가 모두 은퇴',
  leagues: (n) => `대표 리그 ${n}곳 이상`,
  loyal: (n) => `대표 구단이 같은 선수 ${n}명 이상`,
};

const ko = {
  enter: '이야기로 보기',
  enterLead: '내 선수와 팀의 한 시즌을 한 장씩 넘겨 보세요.',
  aria: (p: { season: string }) => `${p.season} 결산 이야기`,
  close: '닫기',
  back: '이전',
  next: '다음',
  replay: '다시 보기',
  reveal: '정답 보기',
  page: (p: { n: number; total: number }) => `${p.n} / ${p.total}`,
  musicOn: '음악 켜기',
  musicOff: '음악 끄기',
  // 큰 수를 전광판에 짧게 쓴다.
  short: (p: { n: number; full: string }) =>
    p.n >= 10_000 ? `${Math.floor(p.n / 10_000).toLocaleString('ko-KR')}만` : p.full,
  pos: (p: { pos: PosKey }) => POS[p.pos],
  // 모두의 기록
  openSmall: (p: { season: string }) => `${p.season} 모든 유저`,
  openTitle: '은퇴 선수들이 넣은 골',
  openBody: (p: { n: string; goals: string }) => `은퇴 선수 ${p.n}명이 ${p.goals}골을 넣었어요.`,
  // 내 기록
  mineSmall: (p: { n: string }) => `내 은퇴 선수 ${p.n}명이`,
  mineGoals: '함께 넣은 골',
  mineApps: '함께 뛴 경기',
  mineOne: '통산 기록',
  mineActiveSmall: (p: { season: string }) => `${p.season}에 키운 선수`,
  mineActive: '은퇴를 앞둔 선수',
  goals: (p: { n: string }) => `${p.n}골`,
  games: (p: { n: string }) => `${p.n}경기`,
  people: (p: { n: string }) => `${p.n}명`,
  mineBody: (p: { apps: string; trophies: string; caps: string }) =>
    `${p.apps}경기 · 우승 ${p.trophies}회 · A매치 ${p.caps}경기`,
  // 퀴즈
  quizSmall: '퀴즈',
  quizTitle: (p: { goals: string }) => `${p.goals}골 중에서\n최다 득점 선수가 넣은 골은?`,
  quizRight: (p: { goals: string }) => `맞혔어요! ${p.goals}골이에요.`,
  quizWrong: (p: { goals: string }) => `정답은 ${p.goals}골이에요.`,
  goalSmall: '내 최다 득점 선수',
  goalBody: (p: { total: string; pct: number }) => `내 선수들이 넣은 ${p.total}골의 ${p.pct}%예요.`,
  // 풀타임
  timeSmall: '내 선수들의 경기를',
  timeSmallOne: '내 선수의 경기를',
  timeTitle: '처음부터 끝까지 다 보면',
  days: (p: { n: string }) => `${p.n}일`,
  hours: (p: { n: string }) => `${p.n}시간`,
  timeBody: (p: { apps: string }) => `${p.apps}경기 × 90분`,
  // 스쿼드 · 팀
  squadSmall: (p: { season: string }) => `${p.season} 내 스쿼드`,
  squadTitle: (p: { team: string }) => `${p.team} 선발 11명`,
  squadTitleAnon: '내 팀 선발 11명',
  teamOvr: (p: { n: number }) => `팀 OVR ${p.n}`,
  raised: (p: { n: number }) => `직접 키운 선수 ${p.n}명`,
  signed: (p: { n: number }) => `영입 ${p.n}명`,
  youth: (p: { n: number }) => `유스 ${p.n}명`,
  youthName: '유스',
  teamSmall: '팀 성적',
  teamStreak: (p: { team: string }) => `${p.team}의 최다 연승`,
  teamWins: (p: { team: string }) => `${p.team}의 승리`,
  streak: (p: { n: string }) => `${p.n}연승`,
  wins: (p: { n: string }) => `${p.n}승`,
  record: (p: { w: string; d: string; l: string }) => `${p.w}승 ${p.d}무 ${p.l}패`,
  won: '승',
  drawn: '무',
  lost: '패',
  winRate: '승률',
  // 포지션
  posSmall: '선수를 은퇴시켜 본 유저 기준',
  posTitle: (p: { n: number; pos: PosKey }) => `100명 중 ${p.n}명이\n${POS[p.pos]}를 키웠어요`,
  posShare: (p: { n: number }) => `${p.n}명`,
  posMine: (p: { n: number }) => `내 선수 ${p.n}명`,
  // 순위
  rankSmall: (p: { season: string }) => `${p.season} 모든 유저 중`,
  metric: (p: { metric: StoryMetric }) => METRIC[p.metric],
  metricValue: (p: { metric: StoryMetric; n: string }) => `${p.n}${UNIT[p.metric]}`,
  metricTitle: (p: { metric: StoryMetric; n: string }) =>
    `${METRIC[p.metric]} ${p.n}${UNIT[p.metric]}`,
  top: (p: { pct: number }) => `상위 ${p.pct}%`,
  rankBody: (p: { pct: number }) => `100명이 줄을 서면 앞에서 ${p.pct}명 안에 들어요.`,
  rankBodyFirst: '100명이 줄을 서면 맨 앞이에요.',
  // 유형
  kindSmall: '내 플레이 유형',
  kind: (p: { kind: StoryKind }) => KIND[p.kind],
  kindRule: (p: { kind: StoryKind; n: number }) => KIND_RULE[p.kind](p.n),
  kindBody: (p: { pct: string }) => `유저의 ${p.pct}%만 이 기준을 채웠어요.`,
  kindShare: (p: { pct: string }) => `유저의 ${p.pct}%`,
  // 주인공
  champSmall: (p: { season: string }) => `${p.season}의 주인공`,
  champTitle: '개인상을 받은 선수',
  mvp: 'MVP',
  topScorer: '득점왕',
  topAssist: '도움왕',
  champMine: '내 선수',
  // 다음 시즌
  nextSmall: '다음 시즌',
  nextTitle: (p: { season: string }) => `${p.season}${iGa(p.season)} 열렸어요`,
  age: (p: { n: number }) => `${p.n}세`,
  nextBody: (p: { season: string; n: number }) => `${p.season} 선수는 ${p.n}세까지 뛸 수 있어요.`,
  create: '새 선수 만들기',
  askTitle: '이번 결산은 어땠어요?',
  askThanks: '알려줘서 고마워요.',
  fun: '재미있었어요',
  soso: '보통이에요',
  bad: '아쉬웠어요',
  // 공유 카드
  share: '공유',
  cardsTitle: '공유 카드',
  cardScorer: '최다 득점',
  cardSquad: '내 스쿼드',
  cardKind: '내 유형',
  cardMine: '통산 기록',
  story: '스토리',
  feed: '피드',
  names: '이름 넣기',
  shareNow: '공유하기',
  save: '이미지 저장',
  saveShort: '저장',
  copy: '문구 복사',
  saved: '이미지를 저장했어요.',
  copied: '문구를 복사했어요.',
  copyFail: '복사하지 못했어요.',
  makeFail: '이미지를 만들지 못했어요. 다시 시도해 주세요.',
  preview: (p: { card: string }) => `${p.card} 카드 미리보기. 누르면 다음 카드를 보여줘요.`,
  recapName: (p: { season: string }) => `${p.season} 결산`,
  scorerTitle: (p: { name: string }) => `${p.name} 선수가 넣은 골`,
  scorerTitleAnon: (p: { pos: PosKey }) => `${POS[p.pos]} 한 명이 넣은 골`,
  oneTitleAnon: (p: { pos: PosKey }) => `내 ${POS[p.pos]}의 통산 기록`,
  askScorer: '여러분의 득점왕은 몇 골 넣었어요?',
  askSquad: '여러분 팀은 OVR 몇이에요?',
  askTime: '여러분은 며칠 나왔어요?',
  askRank: '여러분은 상위 몇 %예요?',
  askKind: '여러분은 어떤 유형이에요?',
  askMine: '여러분의 선수는 어떤 기록을 남겼어요?',
  // 이미지 설명을 겸하는 공유 문구: 제목과 전광판 말을 잇는다.
  shareText: (p: { season: string; title: string; led: string; ask: string; url: string }) =>
    `${p.title} ${p.led}. ${p.ask}\n오프사이드 ${p.season} 결산 ${p.url}`,
};

export type SeasonStoryMsgs = typeof ko;
export const seasonStoryText = ns('seasonStory', ko);
