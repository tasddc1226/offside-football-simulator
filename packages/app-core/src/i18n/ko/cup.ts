// 오프사이드 컵(T-11-145) 화면: 구단주 화면 배너 · 대회 화면 · 팀 편성 마감 띠 · 팀 프로필 컵 기록 · 선수 후보 리롤권.
// 웹·앱이 함께 쓰는 문구라 키 하나를 같이 쓴다.
import { ns } from '../core';

const ko = {
  scheduleMatches: '경기 일정',
  scheduleEntryDraw: '신청·조 추첨',
  bracketPrevious: '이전 라운드',
  bracketNext: '다음 라운드',
  bracketView: '대진표',
  bracketList: '경기 목록',
  bracketMine: '내 팀 위치',
  bracketHint:
    '좌우·위아래로 넘겨 대진을 볼 수 있어요. 경기를 누르면 승부예측과 기록을 볼 수 있어요.',
  bracketPending: '대진 미정',
  matchScheduled: '경기 예정',
  matchFinished: '경기 종료',
  matchProcessing: '결과 처리 중',
  adminCupTitle: '컵 관리',
  adminPredictionTitle: '시즌별 승부예측 관리',
  adminSeason: '시즌',
  adminCompetition: '대회',
  adminRefresh: '새로고침',
  adminTotal: '예측 수',
  adminPeople: '참여자',
  adminHits: '적중',
  adminGranted: '보상 지급',
  adminPending: '미정산',
  adminUnpaid: '보상 미지급',
  adminDetails: '예측 내역 보기',
  adminMore: '더 보기',
  adminClose: '닫기',
  adminReason: '재처리 사유 (5자 이상)',
  adminRecover: '미정산·누락 보상 재처리',
  adminRecoverConfirm:
    '이 종료 경기의 미정산·누락 보상을 재처리할까요? 이미 지급된 보상은 다시 지급하지 않아요.',
  adminRecovered: '재처리를 완료했어요.',
  adminPredictionNote:
    '맞힌 경기마다 리롤권 1장. 경기 결과에 따라 정산하며, 재처리 사유와 운영자를 감사 로그에 남겨요.',
  adminNoCups: '대회가 없어요.',
  lineupOpen: '팀 상세·스쿼드 보기',
  predictionLoginTitle: '승부예측으로 컵에 함께해요',
  predictionLoginButton: '구글로 로그인하고 승부예측 참여하기',
  predictionPick: '예측하기',
  predictionKnockout: '토너먼트는 승부차기를 포함한 최종 승리 팀을 맞혀요.',
  predictionPending: '결과 집계 중',
  predictionSaving: '예측 저장 중…',
  predictionShares: '구단주 예측 비율',
  predictionTitle: '승부예측',
  predictionIntro:
    '컵에 신청하지 않아도 모든 경기의 결과를 예측할 수 있어요. 맞힌 경기마다 선수 후보 리롤권 1장을 받아요.',
  predictionCap: (p: { n: number }) => `한 대회에서 받는 예측 보상은 최대 ${p.n}장이에요.`,
  predictionHome: '홈 승',
  predictionDraw: '무승부',
  predictionAway: '원정 승',
  predictionEmpty: '아직 예측이 없어요.',
  predictionLogin: '로그인하면 승부예측에 참여할 수 있어요.',
  predictionClosed: '예측 마감',
  predictionSelected: '내 선택',
  predictionHit: '적중',
  predictionMiss: '미적중',
  predictionRewarded: '리롤권 1장 지급 완료',
  predictionFail: '승부예측을 불러오지 못했어요. 다시 시도해 주세요.',
  predictionSaved: '선택은 경기 시작 전까지 바꿀 수 있어요.',
  predictionRetry: '다시 시도',
  predictionLoading: '승부예측을 불러오는 중…',
  title: '오프사이드 컵',
  edition: (p: { n: number }) => `제${p.n}회`,
  // T-11-410 d = 구간 이름(구간 대회만).
  fullTitle: (p: { n: number; d?: string | undefined }) =>
    `제${p.n}회 오프사이드 컵${p.d ? ` ${p.d}` : ''}`,
  champTitle: (p: { n: number; d?: string | undefined }) =>
    `제${p.n}회 오프사이드 컵${p.d ? ` ${p.d}` : ''} 챔피언`,
  open: '대회 보기',
  loadFail: '대회 정보를 불러오지 못했어요.',
  loading: '불러오는 중…',
  // 날짜. month·day는 숫자, time은 "21:00".
  dayTime: (p: { month: number; day: number; time: string }) => `${p.month}월 ${p.day}일 ${p.time}`,
  whenToday: (p: { time: string }) => `오늘 ${p.time}`,
  // 대회 단계
  phaseSoon: '접수 예정',
  phaseOpen: '접수 중',
  phaseClosed: '추첨 대기',
  phaseGroup: '조별 예선',
  phaseKnockout: '토너먼트',
  phaseDone: '종료',
  phaseCancelled: '열리지 않음',
  // 성적·라운드
  stageChampion: '우승',
  stageRunnerup: '준우승',
  stageSf: '4강',
  stageQf: '8강',
  stageR16: '16강',
  stageR32: '32강',
  stageR64: '64강',
  stageGroup: '조별 예선',
  roundG1: '조별 1경기',
  roundG2: '조별 2경기',
  roundG3: '조별 3경기',
  roundR64: '64강',
  roundR32: '32강',
  roundR16: '16강',
  roundQf: '8강',
  roundSf: '4강',
  roundF: '결승',
  // 배너 한 줄
  soonLine: (p: { at: string }) => `${p.at}부터 신청받아요.`,
  openLine: (p: { entries: number; cap: number; until: string }) =>
    `${p.entries}/${p.cap}팀 신청 · ${p.until}까지`,
  closedLine: (p: { at: string }) => `${p.at}에 조를 추첨해요.`,
  groupLine: (p: { teams: number }) => `${p.teams}팀이 조별 예선을 치르고 있어요.`,
  knockoutLine: (p: { round: string }) => `${p.round} 진행 중이에요.`,
  doneLine: (p: { team: string }) => `우승 ${p.team}`,
  cancelledLine: '신청한 팀이 모자라 이번 대회는 열리지 않았어요.',
  // 내 상태
  registeredTeam: '신청한 내 팀',
  entered: '신청 완료',
  enter: '컵 신청하기',
  entering: '신청 중…',
  withdraw: '신청 취소',
  withdrawing: '취소 중…',
  withdrawConfirm: '컵 신청을 취소할까요? 접수 기간 안에는 다시 신청할 수 있어요.',
  toastEntered: '컵에 신청했어요.',
  toastWithdrawn: '신청을 취소했어요.',
  loginToEnter: '구글로 로그인하면 신청할 수 있어요.',
  /** T-11-443 웹 비로그인 대회 화면 로그인 카드 · 신청 확인 · 신청 불가 사유에서 편성으로. */
  loginCardNote: '로그인하면 컵에 신청하고 승부예측에도 참여할 수 있어요.',
  enterAskTitle: '컵에 신청할까요?',
  enterAskWithdraw: '접수 기간 안에는 신청을 취소할 수 있어요.',
  enterAskOk: '신청하기',
  enterAskCancel: '취소',
  toLineup: '편성으로 가기',
  toMakeTeam: '팀 만들러 가기',
  readyLineup: (p: { filled: number }) => `선발 ${p.filled}명 · 참가 가능`,
  enterLockNote: '신청하면 선발 선수는 이적시장에 올리거나 방출할 수 없어요. 탈락하면 풀려요.',
  reasonNoTeam: '이번 시즌 구단이 있어야 신청할 수 있어요.',
  reasonNotEnough: (p: { filled: number; min: number }) =>
    `선발에 내 선수가 ${p.min}명 이상 있어야 해요. 지금은 ${p.filled}명이에요.`,
  reasonListed: '이적시장에 올린 선수가 선발에 있어요. 선발에서 빼거나 판매를 취소해 주세요.',
  reasonFull: '정원이 다 찼어요.',
  reasonClosed: '지금은 신청 기간이 아니에요.',
  // T-11-410 OVR 구간별 대회
  reasonOverCap: (p: { ovr: number; cap: number }) =>
    `팀 OVR(${p.ovr})이 이 구간 상한(${p.cap})보다 높아요. 윗 구간에 신청할 수 있어요.`,
  reasonPastCards: (p: { n: number }) =>
    `이번 컵은 이번 시즌 선수만 나가요. 컵 명단에서 지난 시즌 선수 ${p.n}명을 빼 주세요.`,
  reasonEnteredOther: '이번 회차 다른 구간에 신청했어요. 그 신청을 취소하면 옮길 수 있어요.',
  divisionJunior: '주니어',
  divisionSenior: '시니어',
  divisionMaster: '마스터',
  divisionTabs: 'OVR 구간',
  divisionCap: (p: { n: number }) => `OVR ${p.n} 이하`,
  divisionNoCap: 'OVR 제한 없음',
  divisionCapPending: '상한은 접수가 열리면 정해져요',
  divisionEntries: (p: { n: number }) => `${p.n}팀 신청`,
  divisionMine: '내 구간',
  divisionFit: (p: { ovr: number; division: string }) =>
    `내 팀 OVR(${p.ovr})이라 ${p.division}부터 신청할 수 있어요. 조 추첨 때 신청한 팀들의 OVR로 구간을 다시 나눠요.`,
  divisionLockNote: (p: { cap: number }) =>
    `조 추첨부터 탈락할 때까지 팀 OVR 상한(${p.cap})을 넘는 명단으로는 바꿀 수 없어요.`,
  ruleDivisions:
    '팀 OVR 구간(주니어 · 시니어 · 마스터)마다 따로 대회를 열어요. 내 OVR이 상한 이하인 구간에 신청할 수 있고, 한 회차에 한 구간만 참가해요.',
  ruleDivisionMove:
    '조 추첨 때 신청한 팀이 30팀 이상이면 신청 팀 OVR을 셋으로 나눠 상한을 다시 정하고, 모든 팀을 OVR에 맞는 구간으로 옮겨요. 8팀보다 적은 구간은 윗 구간과 함께 치러요.',
  notEntered: '이번 대회에는 신청하지 않았어요.',
  nextMatch: (p: { round: string; vs: string; at: string }) =>
    `다음 경기 ${p.round} · ${p.vs} · ${p.at}`,
  nextPending: '다음 경기 상대가 정해지는 중이에요.',
  lockNote: (p: { when: string }) => `${p.when} 명단 마감`,
  // T-11-405 다음 경기 예상(지금 두 팀 명단 기준, 90분)
  oddsLine: (p: { win: number; draw: number; loss: number }) =>
    `예상 승 ${p.win}% · 무 ${p.draw}% · 패 ${p.loss}%`,
  oddsNote: '지금 두 팀 명단으로 계산했어요. 명단은 경기 1시간 전에 잠겨요.',
  oddsKoNote: '예상 승·무·패는 90분 기준이에요. 토너먼트에서 비기면 승부차기로 결정해요.',
  pensNote: '90분 동안 비겨서 승부차기로 승패가 갈렸어요. 경기 전 승률에는 승부차기가 빠져 있어요.',
  // T-11-407 모든 경기 예상(경기 줄 아래 막대).
  matchOddsLabel: '예상',
  matchOddsBefore: '경기 전 예상',
  matchOddsDraw: (p: { n: number }) => `무 ${p.n}%`,
  matchOddsAria: (p: {
    label: string;
    home: string;
    away: string;
    h: number;
    d: number;
    a: number;
  }) => `${p.label}: ${p.home} 승 ${p.h}%, 무승부 ${p.d}%, ${p.away} 승 ${p.a}%`,
  matchOddsPending: '예상 승 · 무 · 패는 경기 1시간 전, 명단이 잠기면 나와요.',
  lockedNow: '명단이 잠겼어요. 경기가 끝나면 다시 바꿀 수 있어요.',
  myResult: (p: { stage: string }) => `내 성적 ${p.stage}`,
  youWon: '우승했어요!',
  // 편성 화면 띠
  lineupLocked: '컵 경기 명단이 잠겼어요. 경기가 끝나면 다시 바꿀 수 있어요.',
  lineupBand: (p: { when: string }) =>
    `${p.when} 컵 명단이 마감돼요. 마감부터 그 경기가 끝날 때까지 바꿀 수 없어요.`,
  // T-11-436 편성 화면 컵 규칙 줄(팀 OVR · 상한, 선발 인원)
  barOvrCap: (p: { ovr: number; cap: number; division: string }) =>
    `팀 OVR ${p.ovr} / 상한 ${p.cap}(${p.division})`,
  barOvrNoCap: (p: { ovr: number; division: string }) =>
    `팀 OVR ${p.ovr} · ${p.division}(상한 없음)`,
  barFilled: (p: { n: number; min: number }) => `선발 ${p.n}/최소 ${p.min}`,
  // T-11-570 컵 명단 프리셋을 고른 팀
  barPreset: (p: { name: string }) =>
    `컵 경기는 '${p.name}' 프리셋으로 뛰어요. 리그 경기는 아래 팀 명단으로 뛰어요.`,
  barOverCapBlock: (p: { division: string; cap: number }) =>
    `${p.division} 상한(${p.cap})을 넘어서 저장할 수 없어요. 팀 OVR을 ${p.cap} 이하로 맞춰 주세요.`,
  barOverCapMove: (p: { division: string }) =>
    `${p.division} 상한을 넘었어요. 이대로면 조 추첨 때 OVR에 맞는 구간으로 옮겨져요.`,
  barShortBlock: (p: { min: number }) =>
    `컵 참가 중에는 선발에 내 선수가 ${p.min}명 이상 있어야 저장할 수 있어요.`,
  // T-11-657 이번 시즌 선수 컵 편성 안내
  barPastBlock: (p: { n: number }) =>
    `이번 컵은 이번 시즌 선수만 나가요. 컵 명단에 지난 시즌 선수 ${p.n}명이 있어 저장할 수 없어요.`,
  barPastEntry: (p: { n: number }) =>
    `이번 컵은 이번 시즌 선수만 나가요. 신청하려면 컵 명단에서 지난 시즌 선수 ${p.n}명을 빼야 해요.`,
  barMakeSeasonCup: '이번 시즌 선수로 컵 명단 만들기',
  seasonCupName: (p: { badge: string }) => `${p.badge} 컵 명단`,
  seasonCupMade: (p: { name: string }) =>
    `'${p.name}' 프리셋을 컵 명단으로 정했어요. 팀 명단은 그대로예요.`,
  seasonCupFull: '프리셋이 가득 찼어요. 하나를 지운 뒤 다시 눌러 주세요.',
  seasonCupEmpty: '이번 시즌 선수가 아직 없어요.',
  barShortEntry: (p: { min: number }) =>
    `컵에 신청하려면 선발에 내 선수가 ${p.min}명 이상 있어야 해요.`,
  // 대회 화면
  secMine: '내 대회',
  secRules: '규칙',
  secSchedule: '일정',
  secRewards: '보상',
  secGroups: '조별 예선',
  secBracket: '토너먼트',
  secEntrants: '신청한 팀',
  entrantsNote: '먼저 신청한 순서예요. 신청이 끝나면 조를 추첨해요.',
  mineTeam: '내 팀',
  rulePlay: (p: { min: number; cap: number }) =>
    `선발에 내 선수가 ${p.min}명 이상 있는 이번 시즌 팀이 신청할 수 있어요. 정원은 ${p.cap}팀이고 먼저 신청한 순서로 받아요.`,
  ruleGroup:
    '신청이 끝나면 팀 OVR을 기준으로 조를 추첨해요. 조마다 한 번씩 겨루고, 조 1·2위가 토너먼트에 올라가요.',
  rulePoints: '승점은 승 3점, 무 1점, 패 0점이에요. 같으면 득실차, 다득점 순으로 가려요.',
  ruleKnockout: '토너먼트는 단판이고, 비기면 승부차기로 가려요.',
  ruleDaily: (p: { time: string }) =>
    `경기는 하루에 한 번 ${p.time}에 서버가 치러요. 앱이나 웹을 켜 두지 않아도 돼요.`,
  ruleLock: (p: { time: string }) =>
    `명단은 경기 1시간 전(${p.time})에 잠기고 그 경기가 끝나면 풀려요. 컵 경기는 홈 이점이 없고 일반 경기의 전적·레이팅에 들어가지 않아요.`,
  /** T-11-800 시즌 2부터 열린 컵(teamScore.ts가 컵 시즌으로 고른다). */
  ruleLockRp: (p: { time: string }) =>
    `명단은 경기 1시간 전(${p.time})에 잠기고 그 경기가 끝나면 풀려요. 컵 경기는 홈 이점이 없고 일반 경기의 전적·RP에 들어가지 않아요.`,
  // T-11-656 이번 시즌 선수 컵(제5회부터)
  ruleSeasonCards:
    '이번 컵은 이번 시즌에 키우거나 영입한 선수만 컵 명단에 넣을 수 있어요. 리그 · 랭크 · 친선전은 지금처럼 모든 선수를 써요.',
  ruleForfeit:
    '참가 중인 선발 선수는 이적시장에 올리거나 방출할 수 없어요. 경기에 나오지 못하면 0:3 패배로 처리돼요.',
  schedEntry: '신청',
  schedDraw: '조 추첨',
  rewardStage: '성적',
  rewardItem: '보상',
  rewardReroll: (p: { n: number }) => `선수 후보 리롤권 ${p.n}장`,
  rewardScout: (p: { n: number }) => `프리미엄 스카우트권 ${p.n}장`,
  plateEdition: (p: { n: number }) => `제${p.n}회`,
  rewardBoost: (p: { n: number }) => `잠재력 강화권 ${p.n}장`,
  rewardTrophy: '트로피·칭호',
  rewardNote:
    '리롤권은 새 선수를 만들 때 후보 3명을 다시 뽑는 데 써요. 탈락이 정해지면 바로 받아요.',
  groupName: (p: { no: number }) => `${p.no}조`,
  myGroup: '내 조',
  teamOwnerLabel: '구단주',
  // T-11-290 승부예측 줄의 팀·구단주 누르기
  teamProfileOpen: (p: { team: string }) => `${p.team} 팀 프로필 보기`,
  ownerProfileOpen: (p: { owner: string }) => `구단주 ${p.owner} 프로필 보기`,
  // T-11-290 우승 팝업(앱·웹을 열 때 한 번)
  championPopupAria: '오프사이드 컵 우승 소식',
  championPopupEyebrow: (p: { n: number }) => `Offside Cup · 제${p.n}회`,
  championPopupTitle: (p: { n: number; d?: string | undefined }) =>
    `제${p.n}회 오프사이드 컵${p.d ? ` ${p.d}` : ''} 우승`,
  championPopupBody: '결승에서 이기고 트로피를 들었어요.',
  championPopupOwner: (p: { owner: string }) => `구단주 ${p.owner}`,
  championPopupTeam: '우승 팀 보기',
  championPopupClose: '닫기',
  championPopupNoMore: '다시 보지 않기',
  standingsScroll: '옆으로 밀면 전체 기록을 볼 수 있어요.',
  standingsRule: '순위는 승점, 골득실, 다득점, 맞대결, 추첨 순서로 정해요.',
  thTeam: '팀',
  thP: '경기',
  thW: '승',
  thD: '무',
  thL: '패',
  thGd: '득실',
  thPts: '승점',
  advanceNote: '초록으로 표시한 1·2위가 토너먼트에 올라가요.',
  noGroups: '추첨이 끝나면 조 편성과 순위가 여기에 나와요.',
  noBracket: '조별 예선이 끝나면 대진표가 나와요.',
  tbd: '미정',
  forfeit: '몰수',
  mineTag: '내 경기',
  pens: (p: { home: number; away: number }) => `승부차기 ${p.home}:${p.away}`,
  matchAria: (p: { home: string; away: string; hg: number; ag: number }) =>
    `${p.home} ${p.hg} 대 ${p.ag} ${p.away}, 경기 상세 보기`,
  teamsCount: (p: { n: number }) => `${p.n}팀`,
  // 경기 상세
  detailBack: '대회로 돌아가기',
  detailFail: '경기를 불러오지 못했어요.',
  detailRound: (p: { round: string; group: number | null }) =>
    p.group ? `${p.round} · ${p.group}조` : p.round,
  noGoals: '골이 없었어요.',
  assist: (p: { name: string }) => `도움 ${p.name}`,
  penWinner: (p: { team: string }) => `${p.team} 승부차기 승`,
  winner: (p: { team: string }) => `${p.team} 승`,
  draw: '무승부',
  forfeitNote: '한 팀이 나오지 못해 0:3 몰수패로 끝났어요.',
  // 팀 프로필 컵 기록
  honorsTitle: '컵 기록',
  honorResult: (p: { edition: number; stage: string; d?: string | undefined }) =>
    `제${p.edition}회 오프사이드 컵${p.d ? ` ${p.d}` : ''} ${p.stage}`,
  honorTeam: (p: { team: string }) => `참가 팀 ${p.team}`,
  // 선수 만들기 리롤권
  rerollBtn: (p: { n: number }) => `후보 다시 뽑기 (리롤권 ${p.n}장)`,
  rerollBusy: '다시 뽑는 중…',
  rerollConfirm: (p: { n: number }) =>
    `리롤권 1장을 써서 후보 3명을 다시 뽑을까요? 지금 후보와 광고로 확인한 잠재력 범위는 사라지고, 리롤권은 ${p.n}장 남아요.`,
  rerollDone: (p: { n: number }) => `후보를 다시 뽑았어요. 리롤권 ${p.n}장 남았어요.`,
  rerollFail: '리롤권을 쓰지 못했어요.',
  // T-11-248 리롤권 마일리지(contracts REROLL_MILEAGE)
  rerollMileage: (p: { n: number; need: number }) =>
    `리롤권 ${p.need}장마다 프리미엄 스카우트권 1장을 받아요. 다음까지 ${p.n}장 남았어요.`,
  rerollMileageDone: (p: { n: number; need: number }) =>
    `후보를 다시 뽑았어요. 리롤권 ${p.need}장을 채워 프리미엄 스카우트권 1장을 받았어요. 리롤권은 ${p.n}장 남았어요.`,
  // T-11-152 구단 자금으로 사는 리롤권
  shopTitle: '리롤권 상점',
  shopSub: '구단 자금으로 선수 후보 리롤권을 사요',
  shopSubHave: (p: { n: number }) => `가진 리롤권 ${p.n}장 · 구단 자금으로 더 살 수 있어요`,
  createShopHint: '리롤권이 없어요. 구단 자금으로 리롤권을 사면 후보를 다시 뽑을 수 있어요.',
  createShopGo: '리롤권 상점 가기',
  shopOpen: '열기',
  shopClose: '접기',
  shopHave: (p: { n: number }) => `가진 리롤권 ${p.n}장`,
  shopFunds: (p: { funds: string }) => `구단 자금 ${p.funds}`,
  shopPrice: (p: { price: string }) => `다음 한 장 ${p.price}`,
  shopToday: (p: { bought: number; cap: number }) => `오늘 ${p.bought}/${p.cap}장`,
  shopNote:
    '같은 날 더 살수록 비싸져요. 매일 0시(한국 시간)에 가격과 횟수가 처음으로 돌아가요. 리롤권은 새 선수를 만들 때 후보 선택 화면에서 써요.',
  shopBuy: (p: { price: string }) => `${p.price}에 사기`,
  shopBusy: '사는 중…',
  shopSoldOut: '오늘 살 수 있는 만큼 다 샀어요. 내일 0시(한국 시간)에 다시 살 수 있어요.',
  shopClosed: '지금은 리롤권을 팔지 않아요.',
  // T-11-442 얼마나 모자라는지와 자금을 만드는 곳(방출)
  shopShort: (p: { short: string }) =>
    `구단 자금이 ${p.short} 모자라요. 직접 키운 선수를 방출하면 자금이 생겨요.`,
  shopGoRelease: '방출하러 가기',
  shopConfirm: (p: { price: string; balance: string }) =>
    `리롤권 1장을 ${p.price}에 살까요? 산 뒤 구단 자금은 ${p.balance} 남고, 되돌릴 수 없어요.`,
  shopDone: (p: { n: number }) => `리롤권을 샀어요. 이제 ${p.n}장 있어요.`,
  shopFail: '리롤권을 사지 못했어요.',
  shopLoadFail: '상점을 불러오지 못했어요.',
};

export type CupMsgs = typeof ko;
export const cupText = ns('cup', ko);
