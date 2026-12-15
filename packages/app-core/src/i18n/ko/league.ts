import { leagueTitles } from '@offside/contracts/league-names';
// 오프사이드 리그(T-11-418) 화면: 홈 배너 · 리그 화면(일정 · 규칙 · 신청). 웹 · 앱이 함께 쓰는 문구라 키 하나를 같이 쓴다.
// 날짜는 컵 문구(cup.dayTime)로 만든 값을 넘긴다.
import { ns } from '../core';

const ko = {
  cyclePitch:
    '8팀이 매일 한 라운드씩, 같은 상대와 네 번 만나 28라운드를 치러요. 리그가 끝나면 보상과 승강을 정하고 다음 회차를 열어요.',
  cycleEntry:
    '회차가 끝나면 결과를 하루 보여 준 뒤 하루 동안 신청받고, 다음 날 09:00에 배치해요. 배치 때 선발에 내 은퇴 선수가 8명 있어야 해요.',
  cycleLate:
    '첫 배치 14일 뒤 한 번 늦은 참가를 받아요. 새 조에서 홈 · 원정 14라운드를 치르고 같은 순위 보상을 받아요.',
  cycleMove: '각 리그 1위는 다음 회차에 한 부 위로, 7 · 8위는 한 부 아래로 가요.',
  cycleReward:
    '마지막 경기 뒤 순위와 보상을 확정해요. 회차마다 같은 보상표를 쓰고, 완주 보상은 기권이 없어야 받아요.',
  cycleForfeit:
    '선발 실카드가 8명보다 적으면 0:3 패예요. 3번 기권하면 남은 경기도 기권패가 되고 다음 회차는 맨 아래 부에서 시작해요.',
  cycleTeam: (p: { season: number }) =>
    `시즌 ${p.season} 팀으로 경기해요. 서비스 시즌이 바뀌어도 이 리그가 끝날 때까지 같은 팀의 선발을 고칠 수 있어요.`,
  title: '오프사이드 리그',
  seasonTitle: (p: { season: number }) =>
    p.season >= 3 ? `제${p.season}기 오프사이드 리그` : `시즌 ${p.season} 오프사이드 리그`,
  open: '리그 보기',
  loadFail: '리그 정보를 불러오지 못했어요.',
  pitch:
    '8팀이 한 리그에서 매일 한 라운드씩 홈 · 원정으로 28라운드를 치러요. 마지막 순위로 다음 리그의 부가 오르내려요.',
  // 단계
  phaseSoon: '접수 예정',
  phaseOpen: '접수 중',
  phaseClosed: '배치 대기',
  phaseRunning: '진행 중',
  phaseDone: '종료',
  // 배너 한 줄
  soonLine: (p: { at: string }) => `${p.at}부터 신청받아요.`,
  openLine: (p: { entries: number; until: string }) => `${p.entries}팀 신청 · ${p.until}까지`,
  closedLine: (p: { at: string }) => `${p.at}에 부와 리그 배치를 발표해요.`,
  runningLine: '리그 경기가 진행 중이에요.',
  doneLine: '이번 리그가 끝났어요.',
  // 일정
  scheduleTitle: '일정',
  scheduleEntry: '신청',
  scheduleSeason: (p: { season: number }) =>
    p.season >= 3 ? `제${p.season}기 접수 시작` : `시즌 ${p.season} 개막`,
  scheduleDraw: '배치 · 대진 발표',
  scheduleRounds: (p: { n: number }) => `1 ~ ${p.n}라운드`,
  date: (p: { month: number; day: number }) => `${p.month}월 ${p.day}일`,
  range: (p: { from: string; to: string }) => `${p.from} ~ ${p.to}`,
  daily: (p: { from: string; to: string; time: string }) =>
    `${p.from} ~ ${p.to}, 매일 ${p.time}부터`,
  // 규칙
  rulesTitle: '규칙',
  ruleEntry:
    '새 시즌 개막 뒤 5일까지 신청할 수 있어요. 배치 때 그 시즌 팀 선발에 내 은퇴 선수가 8명보다 적으면 리그에서 빠져요.',
  ruleTiers:
    '1부는 리그 1개, 2부는 2개처럼 아래 부로 갈수록 리그가 두 배로 늘어요. 첫 시즌은 접수 마감 때 팀 OVR 순으로 위 부부터 채워요. 참가 팀 수에 따라 7팀 리그도 생기고, 7팀 리그는 라운드마다 한 팀이 쉬어요.',
  rulePoints:
    '홈 팀이 조금 유리해요. 승리 3점, 무승부 1점이에요. 승점이 같으면 득실차, 다득점, 승자승 순으로 가려요.',
  ruleMove: '리그마다 1위는 다음 리그에서 한 부 위로, 7 · 8위는 한 부 아래로 가요.',
  ruleLock:
    '경기 1시간 전부터 경기가 끝날 때까지 팀 명단을 바꿀 수 없어요. 이적시장은 막지 않아요.',
  ruleForfeit:
    '경기 때 선발에 내 은퇴 선수가 8명보다 적으면 0:3 패예요. 3번 기권하면 남은 경기도 모두 0:3 패가 되고, 다음 리그는 맨 아래 부에서 시작해요.',
  ruleReward: '보상은 구단 자금이 아니라 트로피 · 칭호 · 아이템이에요. 28라운드를 마치면 받아요.',
  // 내 신청
  entries: (p: { n: number }) => `신청 ${p.n}팀`,
  loginToEnter: '로그인하면 리그에 신청할 수 있어요.',
  enter: '리그 신청',
  entering: '신청하는 중…',
  entered: '신청 완료',
  withdraw: '신청 취소',
  withdrawing: '취소하는 중…',
  withdrawConfirm: '리그 신청을 취소할까요? 접수 기간에는 다시 신청할 수 있어요.',
  toastEntered: '리그에 신청했어요.',
  toastWithdrawn: '리그 신청을 취소했어요.',
  enteredNote: (p: { at: string }) =>
    `${p.at}에 배치를 발표해요. 그때 팀 OVR로 부와 리그가 정해져요.`,
  myOvr: (p: { ovr: number }) => `지금 내 팀 OVR ${p.ovr}`,
  presignNote: (p: { season: number; at: string }) =>
    `시즌 ${p.season} 개막 전이라도 미리 신청할 수 있어요. 시즌 ${p.season} 팀은 ${p.at} 개막부터 만들 수 있어요.`,
  readyOk: (p: { filled: number; min: number }) =>
    `준비 완료 · 선발에 내 은퇴 선수 ${p.filled}명(자격 ${p.min}명)`,
  readyShort: (p: { filled: number; min: number }) =>
    `선발에 내 은퇴 선수가 ${p.filled}/${p.min}명이에요. 배치 전까지 ${p.min}명을 채워야 리그에 들어가요.`,
  readyNoTeam: (p: { season: number; min: number }) =>
    `아직 시즌 ${p.season} 팀이 없어요. 배치 전까지 팀을 만들고 선발에 내 은퇴 선수 ${p.min}명을 채워야 리그에 들어가요.`,
  // T-11-430 신청 카드: 자격 · 기권 안내, 사전 신청 기간의 지금 시즌 팀 선발 수, 팀 선발 고치기.
  readyPresign: (p: { season: number; next: number; filled: number; min: number }) =>
    `지금 시즌 ${p.season} 팀 선발에 내 은퇴 선수가 ${p.filled}명이에요. 시즌 ${p.next} 팀은 개막 뒤에 만들고, 배치 전까지 선발에 ${p.min}명을 채워야 리그에 들어가요.`,
  entryRuleEligible: (p: { season: number; min: number }) =>
    `참가 자격: 배치 때 시즌 ${p.season} 팀 선발에 내 은퇴 선수가 ${p.min}명 있어야 해요. 모자라면 리그에서 빠져요.`,
  entryRuleForfeit: (p: { min: number; limit: number }) =>
    `기권: 경기 때 선발에 내 은퇴 선수가 ${p.min}명보다 적으면 0:3 패예요. ${p.limit}번 기권하면 남은 경기도 모두 0:3 패가 되고, 다음 시즌은 맨 아래 부에서 시작해요.`,
  fixLineup: '팀 선발 고치기',
  makeTeam: '팀 만들기',
  notEntered: '이번 시즌 리그에 신청하지 않았어요.',
  drawPending: '배치 · 대진은 발표 뒤 이 화면에 올라와요.',
  // T-11-418b 배치 뒤: 내 배치 · 리그 고르기 · 순위표 · 라운드 경기 · 경기 상세.
  runningRounds: (p: { n: number; total: number }) =>
    `${p.total}라운드 중 ${p.n}라운드를 치렀어요.`,
  // T-11-640 리그 이름(1부 1리그부터 차례로). 이름표는 contracts league-names.
  leagueTitleAt: (p: { at: number }) => leagueTitles('ko')[p.at] ?? '',
  weekday: (p: { d: number }) => ['일', '월', '화', '수', '목', '금', '토'][p.d] ?? '',
  fixtureDay: (p: { date: string; wd: string }) => `${p.date} ${p.wd}요일`,
  roundRange: (p: { date: string; from: string; to: string }) =>
    `${p.date} ${p.from} ~ ${p.to} 한국 시간`,
  tierGroup: (p: { tier: number; n: number }) => `${p.tier}부 · 리그 ${p.n}개`,
  sheetClose: '닫기',
  fixtureOpen: '시즌 일정',
  myMatchTitle: '내 경기',
  myMatchLast: '지난 경기',
  myMatchNext: '다음 경기',
  myMatchWatch: '경기 보기',
  // T-11-965 리그 경기 전 예상(명단이 잠긴 뒤 경기와 같은 계산).
  myMatchOddsNote: '잠긴 두 팀 명단으로 경기와 같은 계산을 했어요. 결과는 이 확률대로 정해져요.',
  myMatchOddsPending: '예상 승 · 무 · 패는 경기 1시간 전, 명단이 잠기면 나와요.',
  matchOdds: (p: { h: number; d: number; a: number }) => `${p.h}% · 무 ${p.d}% · ${p.a}%`,
  matchOddsAria: (p: { home: string; away: string; h: number; d: number; a: number }) =>
    `예상: ${p.home} 승 ${p.h}%, 무승부 ${p.d}%, ${p.away} 승 ${p.a}%`,
  fixtureTitle: '시즌 일정',
  fixtureRest: '쉬는 라운드',
  fixtureDone: '끝남',
  fixtureLater: '예정',
  fixtureNow: '이번 라운드',
  fixtureHome: '홈',
  fixtureAway: '원정',
  leaguePrev: '이전 리그',
  leagueNext: '다음 리그',
  ruleKickoff:
    '경기는 13:00 · 16:00 · 19:00 · 21:00(한국 시간)에 나눠 열려요. 시간은 라운드마다 돌아가고, 마지막 라운드는 모두 21:00에 함께 열려요.',
  leagueName: (p: { tier: number; league: number }) => `${p.tier}부 ${p.league}리그`,
  tierTitle: (p: { tier: number; title: string }) => `${p.tier}부 ${p.title}`,
  tierName: (p: { tier: number }) => `${p.tier}부`,
  goMyLeague: '내 리그로',
  trophyTitle: '이 리그 우승 트로피',
  trophyNote: '시즌이 끝날 때 1위 구단주의 이름이 새겨져요.',
  honorsTitle: '리그 우승',
  honorChampion: ({ title }: { title: string }) => `${title} 우승`,
  placedLine: (p: { tier: number; title: string; rank: number }) =>
    `${p.tier}부 ${p.title} · 지금 ${p.rank}위`,
  droppedLine: '이번 시즌 리그에 들어가지 못했어요. 다음 시즌에 다시 신청할 수 있어요.',
  droppedShortLine:
    '배치 때 선발에 내 은퇴 선수가 모자라 이번 시즌 리그에 들어가지 못했어요. 다음 시즌에 다시 신청할 수 있어요.',
  droppedCapacityLine:
    '자격은 갖췄지만 참가 팀 수에 맞춰 리그를 꾸리면서 빠졌어요. 다음 시즌에 다시 신청할 수 있어요.',
  droppedCancelledLine:
    '참가 팀이 모자라 이번 시즌 리그가 열리지 않았어요. 다음 시즌에 다시 신청할 수 있어요.',
  forfeitedLine: '기권이 3번 쌓여 남은 경기는 모두 0:3 패로 기록돼요.',
  // T-11-418e 결산.
  finalTitle: '시즌 결산',
  finalLine: (p: { tier: number; title: string; rank: number }) =>
    `${p.tier}부 ${p.title} 최종 ${p.rank}위`,
  outcomeChampion: '우승',
  outcomePromoted: '승격',
  outcomeStayed: '잔류',
  outcomeRelegated: '강등',
  outcomeForfeited: '기권 퇴출',
  finalChampionTitle: (p: { season: number }) =>
    p.season >= 3
      ? `대표 칭호 '제${p.season}기 리그 챔피언'을 받았어요.`
      : `대표 칭호 '시즌 ${p.season} 리그 챔피언'을 받았어요.`,
  rewardReroll: (p: { n: number }) => `리롤권 ${p.n}장`,
  rewardScout: (p: { n: number }) => `프리미엄 스카우트권 ${p.n}장`,
  rewardBoost: (p: { n: number }) => `잠재력 강화권 ${p.n}장`,
  rewardNone: '보상 없음',
  finalNext: (p: { tier: number }) => `다음 리그에 신청하면 ${p.tier}부에서 시작해요.`,
  finalNextBottom: '기권이 쌓여 다음 리그는 맨 아래 부에서 시작해요.',
  myLeague: '내 리그',
  pickLeague: '리그 고르기',
  standingsTitle: '순위표',
  zoneUp: '승격권',
  zoneDown: '강등권',
  forfeitsTag: (p: { n: number; limit: number }) => `기권 ${p.n}/${p.limit}`,
  roundsTitle: '라운드',
  roundName: (p: { n: number }) => `${p.n}라운드`,
  roundPrev: '이전 라운드',
  roundNext: '다음 라운드',
  goThisRound: '이번 라운드로',
  restTeam: (p: { team: string }) => `쉬는 팀 · ${p.team}`,
  forfeitScore: '기권',
  tableFail: '순위표를 불러오지 못했어요.',
  detailTitle: (p: { tier: number; league: number; round: number }) =>
    `${p.tier}부 ${p.league}리그 ${p.round}라운드`,
  detailBack: '리그로 돌아가기',
  // T-11-418d 확정 배지 · 리그 기록 · 마지막 라운드 동시 중계.
  clinchChampion: '우승 확정',
  clinchUp: '승격 확정',
  clinchSafe: '잔류 확정',
  clinchDown: '강등 확정',
  clinchNote: '남은 경기 결과와 상관없이 바뀌지 않는 자리에 확정 배지가 붙어요.',
  recordsTitle: '리그 기록',
  topScorers: '득점 순위',
  goalsN: (p: { n: number }) => `${p.n}골`,
  winStreak: '최다 연승',
  unbeatenRun: '최장 무패',
  runValue: (p: { team: string; n: number }) => `${p.team} · ${p.n}경기`,
  finalLive: '마지막 라운드 동시 중계',
  finalLiveNote: '같은 리그 경기를 한 화면에서 같이 봐요. 골이 들어가면 순위표가 움직여요.',
  liveTable: '지금 순위',
  liveSkip: '결과 바로 보기',
  liveReplay: '다시 보기',
  liveClose: '닫기',
  liveFullTime: '경기 끝',
  liveClock: (p: { minute: number }) => `${p.minute}'`,
  // T-11-444 신청 확인 · 마감 뒤 취소 불가 · 내 신청 조회 실패 · 한국 시간 · 지난 시즌 결산 · 용어 · 부별 승강 범례.
  enterAskTitle: '리그에 신청할까요?',
  enterAskDeadline: (p: { until: string }) =>
    `${p.until}까지는 신청을 취소할 수 있어요. 접수가 끝나면 취소할 수 없어요.`,
  askClose: '닫기',
  entryLocked: (p: { at: string }) =>
    `접수가 끝나 신청을 취소할 수 없어요. ${p.at}에 부와 리그 배치를 발표해요.`,
  meFail: '내 신청 정보를 불러오지 못했어요.',
  kstNote: '시간은 모두 한국 시간(KST)이에요.',
  roundAt: (p: { when: string }) => `${p.when} 한국 시간`,
  lastFinalTitle: (p: { season: number }) =>
    p.season >= 3 ? `제${p.season}기 리그 결산` : `시즌 ${p.season} 결산`,
  lastFinalNext: (p: { tier: number }) => `이번 시즌에 신청하면 ${p.tier}부에서 시작해요.`,
  lastFinalNextBottom: '기권이 쌓여 이번 시즌은 맨 아래 부에서 시작해요.',
  termTier: '부: 실력 단계예요. 1부가 가장 높아요.',
  termLeague: '리그: 한 부 안에서 7 ~ 8팀씩 나눈 묶음이에요. 아래 부로 갈수록 리그가 많아요.',
  moveSolo: '부가 하나뿐이라 오르내리는 팀은 없어요. 1위가 우승이에요.',
  moveTop: (p: { down: number }) => `1위는 우승, 7 · 8위는 다음 시즌 ${p.down}부로 내려가요.`,
  moveBottom: (p: { up: number }) =>
    `1위는 다음 시즌 ${p.up}부로 올라가요. 맨 아래 부라 강등은 없어요.`,
  moveMid: (p: { up: number; down: number }) =>
    `1위는 다음 시즌 ${p.up}부로 올라가고, 7 · 8위는 ${p.down}부로 내려가요.`,
  // T-11-564 늦은 참가.
  ruleLate:
    '리그가 시작한 뒤에도 신청할 수 있어요. 매주 배치 시각에 늦게 신청한 팀끼리 7~8팀 리그를 만들어 맨 아래 부에 더해요. 팀이 모자라면 다음 주 배치로 넘어가요.',
  lateEnterNote: (p: { at: string }) =>
    `${p.at}에 늦게 신청한 팀끼리 리그를 만들어요. 그날부터 리그가 끝날 때까지 매일 경기해요.`,
  lateWaiting: (p: { at: string }) => `${p.at} 배치를 기다리고 있어요.`,
  lateAskDeadline: (p: { at: string }) =>
    `${p.at} 배치 전까지는 신청을 취소할 수 있어요. 함께 리그를 꾸릴 팀이 모자라면 다음 주 배치로 넘어가요.`,
};

export type LeagueMsgs = typeof ko;
export const leagueText = ns('league', ko);
