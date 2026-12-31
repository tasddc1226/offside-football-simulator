// T-11-145 오프사이드 컵 서버 문구(한국어 원문). `{이름}` 자리는 cupText.ts의 fill로 채운다. 키는 en/ja와 같다.
export const CUP_KO = {
  leaguePlacedTitleCycle: '제{season}기 오프사이드 리그 배치 결과',
  leagueDroppedTitleCycle: '제{season}기 오프사이드 리그 참가가 취소됐어요',
  leagueCancelledTitleCycle: '제{season}기 오프사이드 리그가 열리지 않아요',
  leagueEndTitleCycle: '제{season}기 오프사이드 리그를 마쳤어요',
  leagueChampionTitleCycle: '제{season}기 오프사이드 리그 {tier}부 {title} 우승!',
  leagueEndBodyChampionCycle:
    '1부 우승! 제{season}기 리그 챔피언 칭호와 선수 후보 리롤권 {n}장, 프리미엄 스카우트권 {s}장, 잠재력 강화권 {b}장을 받았어요.',
  leagueFillBodyCycle:
    '위 부에 빈자리가 생겨 제{season}기에는 {tier}부에서 뛰어요. 프리미엄 스카우트권 {s}장을 받았어요.',
  completeTitle: '{cup} 결과가 나왔어요',
  completeBody: '컵 결과와 보상으로 받은 리롤권을 확인해 주세요.',
  predictionRewardBody: '컵 결과와 승부예측으로 받은 리롤권을 확인해 주세요.',
  predictionResultBody: '컵 결과와 내 승부예측 결과를 확인해 주세요.',
  predictionNotFinished: '아직 종료되지 않은 경기는 정산할 수 없어요.',
  predictionClosed: '경기가 시작됐거나 지금은 예측할 수 없는 경기예요.',
  title: '시즌 {season} 제{edition}회 오프사이드 컵',
  titleDivision: '시즌 {season} 제{edition}회 오프사이드 컵 {division}',
  junior: '주니어',
  senior: '시니어',
  master: '마스터',
  overCap: '팀 OVR이 이 구간 상한({n})보다 높아요. 위 구간에 신청해 주세요.',
  enteredOther: '이번 회차 다른 구간에 이미 신청했어요. 그 신청을 취소한 뒤 옮길 수 있어요.',
  ovrCap: '오프사이드 컵 {division} 참가 중에는 팀 OVR이 {n}을 넘는 명단으로 바꿀 수 없어요.',
  movedTitle: '{cup}로 옮겼어요',
  movedUpBody: '조 추첨 때 팀 OVR이 신청한 구간 상한보다 높아 위 구간으로 옮겼어요.',
  sortedBody:
    '조 추첨 때 신청한 팀들의 OVR로 구간을 다시 나눴어요. 팀 OVR {ovr}에 맞는 구간에서 뛰어요.',
  mergedBody: '신청한 구간 팀이 {n}팀보다 적어 위 구간과 함께 치러요.',
  adminCapOpen: '접수가 열린 대회의 상한은 바꿀 수 없어요.',
  adminCapMaster: '마스터 · 통합 대회에는 상한이 없어요.',
  g1: '조별 1차전',
  g2: '조별 2차전',
  g3: '조별 3차전',
  r64: '64강',
  r32: '32강',
  r16: '16강',
  qf: '8강',
  sf: '4강',
  f: '결승',
  win: '이겼어요',
  draw: '비겼어요',
  loss: '졌어요',
  notFound: '대회를 찾을 수 없어요.',
  matchNotFound: '경기를 찾을 수 없어요.',
  closed: '지금은 신청할 수 없어요.',
  noTeam: '시즌 {season} 구단이 있어야 신청할 수 있어요.',
  notEnough: '선발에 내 은퇴 선수가 {n}명 이상 있어야 해요.',
  listed: '이적시장에 내놓은 선수를 선발에서 빼거나 판매를 취소해 주세요.',
  full: '정원이 다 찼어요.',
  withdrawClosed: '접수가 끝나 취소할 수 없어요.',
  noReroll: '리롤권이 없어요.',
  noBoost: '잠재력 강화권이 없어요.',
  noScout: '프리미엄 스카우트권이 없어요.',
  // T-11-377 선수 이름 변경권.
  noRename: '선수 이름 변경권이 없어요.',
  renameNotMine: '내 선수만 이름을 바꿀 수 있어요.',
  renameHidden: '신고로 가려진 선수는 이름을 바꿀 수 없어요.',
  renameName: '쓸 수 없는 이름이에요. 다른 이름을 넣어 주세요.',
  renameSame: '지금 이름과 같아요.',
  giftClaimed: '이미 받은 선물이에요.',
  // T-11-360 출석 체크.
  attendanceChecked: '오늘은 이미 출석했어요.',
  attendanceAdNotChecked: '출석한 뒤에 한 번 더 받을 수 있어요.',
  attendanceAdTaken: '오늘은 이미 한 번 더 받았어요.',
  xmasClosed: '크리스마스 이벤트 기간이 아니에요.',
  xmasNotReady: '아직 받을 수 없어요. 조건을 먼저 채워 주세요.',
  xmasClaimed: '이미 받았어요.',
  // T-11-174 인앱 상품 구매 확인.
  iapInvalid: '구매를 확인하지 못했어요.',
  iapPending: '결제가 아직 끝나지 않았어요. 결제가 끝나면 자동으로 받아요.',
  iapOtherAccount: '다른 계정으로 산 구매예요. 산 계정으로 로그인해 주세요.',
  iapUnavailable: '지금은 구매를 확인할 수 없어요. 잠시 뒤 앱을 다시 열면 받아요.',
  // T-11-511 시즌 패스.
  passMissing: '이 시즌 패스가 없어요.',
  // T-11-454 웹 결제.
  webPayUnavailable: '지금은 결제를 확인할 수 없어요. 잠시 뒤 이 화면을 다시 열면 받아요.',
  shopClosed: '지금은 리롤권을 팔지 않아요.',
  shopDaily: '리롤권은 하루에 {n}장까지 살 수 있어요. 내일 0시(한국 시간)에 다시 살 수 있어요.',
  shopWeekly:
    '프리미엄 스카우트권은 한 주에 {n}장까지 살 수 있어요. 다음 주 월요일 0시(한국 시간)에 다시 살 수 있어요.',
  scoutClosed: '지금은 프리미엄 스카우트권을 팔지 않아요.',
  rewardClosed: '지금은 구단 자금으로 받을 수 없어요.',
  rewardDaily:
    '구단 자금으로는 하루에 {n}번까지 받을 수 있어요. 내일 0시(한국 시간)에 다시 받을 수 있어요.',
  rewardPriceChanged: '구단 자금 가격이 바뀌었어요. 다시 확인해 주세요.',
  shopPriceChanged: '리롤권 가격이 바뀌었어요. 다시 확인해 주세요.',
  lineupLocked: '오프사이드 컵 경기 1시간 전부터 경기가 끝날 때까지 명단을 바꿀 수 없어요.',
  minFilled: '오프사이드 컵 참가 중에는 선발에 내 은퇴 선수를 {n}명 이상 두어야 해요.',
  cardListed: '오프사이드 컵 참가 중에는 이적시장에 내놓은 선수를 선발에 넣을 수 없어요.',
  cardLocked: '오프사이드 컵에 참가 중인 선발 선수는 내놓을 수 없어요.',
  cardReleaseLocked: '오프사이드 컵에 참가 중인 선발 선수는 방출할 수 없어요.',
  cardManager: '오프사이드 컵에 참가 중인 선발 선수는 감독 커리어를 시작할 수 없어요.',
  // T-11-1001 집중 훈련(훈련 중인 카드 · 본 상태가 다름 · 방식이 바뀜)
  focusTraining: '훈련 중인 선수예요. 훈련을 멈춘 뒤 다시 시도해 주세요.',
  focusStale: '훈련 상태가 바뀌었어요. 다시 확인해 주세요.',
  focusClosed: '강화 방식이 바뀌었어요. 화면을 다시 열어 주세요.',
  cardEnhance:
    '오프사이드 컵 경기 1시간 전부터 경기가 끝날 때까지 컵 명단 선수를 강화할 수 없어요.',
  pastCards:
    '이번 오프사이드 컵은 시즌 {season} 선수만 나가요. 컵 명단에서 지난 시즌 선수를 빼 주세요.',
  enhanceCap:
    '강화에 성공하면 컵 명단 OVR이 {division} 상한(OVR {n})을 넘어요. 컵 명단을 바꾼 뒤 다시 시도해 주세요.',
  leagueEnhance:
    '오프사이드 리그 경기 1시간 전부터 경기가 끝날 때까지 선발 선수를 강화할 수 없어요.',
  droppedTitle: '{cup} 참가가 취소됐어요',
  droppedBody: '추첨 시각에 선발 선수가 {n}명보다 적어 참가할 수 없었어요.',
  cancelledTitle: '{cup} 개최가 취소됐어요',
  cancelledBody: '참가 팀이 너무 적어 이번 대회는 취소됐어요.',
  drawTitle: '{cup} 조 편성 완료',
  drawBody: '{team} 팀은 {group}조예요. 첫 경기는 오늘 {time}에 열려요.',
  matchTitle: '오프사이드 컵 {round} · {result}',
  champion: '우승',
  runnerup: '준우승',
  group: '조별 예선',
  championTitle: '{cup} 우승!',
  outTitle: '{cup} 일정을 마쳤어요',
  titleNotOwned: '받은 적 없는 칭호예요.',
  adminPast: '접수 시작은 지금보다 뒤여야 해요.',
  adminSeason: '대회 전체가 한 시즌 안에 있어야 해요.',
  adminOverlap: '제{edition}회 대회 기간과 겹쳐요.',
  adminStarted: '접수가 시작된 대회는 지울 수 없어요.',
  earlyTitle: '{cup} 정원이 다 차서 일정이 당겨졌어요',
  earlyBody: '조 추첨 {draw}, 첫 경기 {first}(한국 시간)에 열려요.',
  rewardBody: '최종 성적 {stage}. 선수 후보 리롤권 {n}장을 받았어요.',
  openTitle: '{cup} 접수가 열렸어요',
  openBodyDivision:
    '팀 OVR에 맞는 구간(주니어 · 시니어 · 마스터)을 골라 신청해 주세요. 구간마다 {n}팀까지예요.',
  openBody: '선착순 {n}팀이에요. 홈의 컵 배너에서 신청할 수 있어요.',
  rewardBodyBoost:
    '최종 성적 {stage}. 선수 후보 리롤권 {n}장, 프리미엄 스카우트권 {s}장, 잠재력 강화권 {b}장을 받았어요.',
  rewardBodyScout:
    '최종 성적 {stage}. 선수 후보 리롤권 {n}장과 프리미엄 스카우트권 {s}장을 받았어요.',
  grantTitle: '아이템이 도착했어요',
  grantReroll: '운영팀이 선수 후보 리롤권 {n}장을 보냈어요.',
  grantBoost: '운영팀이 잠재력 강화권 {n}장을 보냈어요.',
  grantScout: '운영팀이 프리미엄 스카우트권 {n}장을 보냈어요.',
  grantRename: '운영팀이 선수 이름 변경권 {n}장을 보냈어요.',
  // T-11-418b 오프사이드 리그.
  leagueDrawn: '배치가 끝난 리그는 일정을 미룰 수 없어요.',
  leagueLocked: '오프사이드 리그 경기 1시간 전부터 경기가 끝날 때까지 명단을 바꿀 수 없어요.',
  leagueRemindTitle: '오프사이드 리그 배치가 내일이에요',
  leagueRemindBody:
    '배치 때 시즌 {season} 팀 선발에 선수가 {n}명 있어야 참가할 수 있어요. 지금은 {filled}명이에요.',
  // T-11-644 명단 잠금 1시간 전 안내.
  leagueLineupTitle: '리그 명단이 1시간 뒤 잠겨요',
  leagueLineupBody:
    '{round}라운드 경기가 {time}에 열려요. {lock}부터 경기가 끝날 때까지 선발 명단을 바꿀 수 없으니 지금 확인해 주세요.',
  leagueLineupShortBody:
    '{round}라운드 경기가 {time}에 열려요. {lock}부터 명단이 잠기는데 선발이 {filled}/11명이라 빈 자리는 유스 선수가 뛰어요.',
  // T-11-801 실제 선발이 자격 수보다 적어 이대로면 기권패일 때(남은 기권 횟수 · 마지막 기권). 앱 푸시 본문은 160자에서
  // 잘리므로(push/personal.ts) 네 언어 모두 160자 안에 둔다(league.test.ts).
  leagueLineupForfeitBody:
    '선발이 {filled}명이라 이대로면 {time}에 열리는 {round}라운드 경기는 0:3 기권패예요. {lock}에 명단이 잠기기 전에 선발을 {min}명 이상 채워 주세요. 이번에 기권하면 {n}/{limit}번이 되고, {left}번 더 기권하면 남은 경기는 모두 0:3 패예요.',
  leagueLineupLastBody:
    '선발이 {filled}명이라 이대로면 {time}에 열리는 {round}라운드 경기는 0:3 기권패예요. {lock}에 명단이 잠기기 전에 선발을 {min}명 이상 채워 주세요. 이번에 기권하면 {limit}번째라 남은 경기는 모두 0:3 패가 돼요. 보상도 없고 다음 리그에 신청하면 맨 아래 부에서 시작해요.',
  leaguePlacedTitle: '시즌 {season} 오프사이드 리그 배치 결과',
  leaguePlacedBody: '{team} 팀은 {tier}부 {title}예요. 1라운드는 오늘 {time}부터 열려요.',
  // T-11-564 늦은 참가(첫 배치 뒤 매주 묶는 리그).
  leagueLatePlacedBody: '{team} 팀은 {tier}부 {title}예요. 첫 경기는 오늘 {time}부터 열려요.',
  leagueLateDroppedBody:
    '마지막 배치 시각에 시즌 {season} 팀 선발 선수가 {n}명보다 적었어요. 다음 시즌에 다시 신청할 수 있어요.',
  leagueLateLeftBody:
    '마지막 배치에서 함께 리그를 꾸릴 팀이 모자랐어요. 다음 시즌에 다시 신청할 수 있어요.',
  leagueDroppedTitle: '시즌 {season} 오프사이드 리그 참가가 취소됐어요',
  leagueDroppedBody:
    '배치 시각에 시즌 {season} 팀 선발 선수가 {n}명보다 적었어요. 다음 시즌에 다시 신청할 수 있어요.',
  leagueLeftBody:
    '참가 팀 수가 리그를 꾸리기에 맞지 않아 OVR이 낮은 팀부터 {n}팀이 빠졌어요. 다음 시즌에 다시 신청할 수 있어요.',
  leagueCancelledTitle: '시즌 {season} 오프사이드 리그가 열리지 않아요',
  leagueRoundTitle: '오프사이드 리그 {round}라운드 · {result}',
  leagueRoundBody: '{score} · 지금 {rank}위예요',
  // T-11-430 1 · 2번째 기권패(3번째는 leagueForfeitedBody가 따로 간다).
  leagueRoundForfeitBody:
    '{score} · 선발 선수가 모자라 기권패했어요. 기권 {n}/{limit}번, {left}번 더 기권하면 남은 경기는 모두 0:3 패예요.',
  // T-11-652 라운드 결과 알림에 붙는 그날 신문 1면(내 팀이 실렸으면 그 기사).
  leagueRoundDailyBody: '{line}\n오늘의 신문: {head}',
  leagueRoundMineBody: '{line}\n우리 팀이 신문에 실렸어요: {head}',
  dailyUpset: '{team}, OVR {gap} 차를 뒤집다',
  dailyComeback: '{team}, {n}골 차를 뒤집은 역전승',
  dailyLate: '{team}, {n}분 극장골로 승리',
  dailyHattrick: '{team}에서 해트트릭이 나왔어요',
  dailyDerby: '{team}, 순위 맞대결에서 웃다',
  dailyDerbyDraw: '{team}, 순위 맞대결에서 무승부',
  dailyGoalfest: '{team} 경기에서 {n}골 난타전',
  dailyFirstWin: '{team}, {n}경기 만에 시즌 첫 승',
  dailyStreak: '{team}, {n}연승 행진',
  dailyRout: '{team}, {n}골 차 완승',
  dailyLeaderNew: '{team}, {n}부 선두로',
  dailyLeaderKeep: '{team}, {n}부 선두 자리 지켜',
  leagueRest: '휴식',
  leagueRestBody: '이번 라운드는 쉬었어요 · 지금 {rank}위예요',
  leagueEndTitle: '시즌 {season} 오프사이드 리그를 마쳤어요',
  leagueEndBody: '{tier}부 {title} 최종 {rank}위예요.',
  leagueChampionTitle: '시즌 {season} 오프사이드 리그 {tier}부 {title} 우승!',
  // T-11-418e 결산(마지막 라운드 알림 본문 · 빈자리 승격).
  leagueEndBodyChampion:
    '1부 우승! 시즌 {season} 리그 챔피언 칭호와 선수 후보 리롤권 {n}장, 프리미엄 스카우트권 {s}장, 잠재력 강화권 {b}장을 받았어요.',
  leagueEndBodyAll:
    '{tier}부 {title} 최종 {rank}위예요. 선수 후보 리롤권 {n}장, 프리미엄 스카우트권 {s}장, 잠재력 강화권 {b}장을 받았어요. 다음 리그는 {date} 하루 동안 신청받고, 신청하면 {next}부에서 시작해요.',
  leagueEndBodyReroll:
    '{tier}부 {title} 최종 {rank}위예요. 선수 후보 리롤권 {n}장을 받았어요. 다음 리그는 {date} 하루 동안 신청받고, 신청하면 {next}부에서 시작해요.',
  leagueEndBodyNext:
    '{tier}부 {title} 최종 {rank}위예요. 다음 리그는 {date} 하루 동안 신청받고, 신청하면 {next}부에서 시작해요.',
  leagueEndBodyForfeited:
    '{tier}부 {title} 최종 {rank}위예요. 기권이 쌓여 보상은 없고, {date}에 신청받는 다음 리그는 맨 아래 부에서 시작해요.',
  leagueFillTitle: '오프사이드 리그 승격!',
  leagueFillBody:
    '위 부에 빈자리가 생겨 시즌 {season}에는 {tier}부에서 뛰어요. 프리미엄 스카우트권 {s}장을 받았어요.',
  leagueForfeitedTitle: '오프사이드 리그 남은 경기가 기권패로 처리돼요',
  leagueForfeitedBody: '경기에 {n}번 나오지 못했어요. 남은 경기는 모두 0:3 패로 기록돼요.',
  // T-11-463b 시즌 BEST 11 확정 보상.
  best11RewardTitle: '시즌 {season} BEST 11에 뽑혔어요',
  best11RewardBody:
    '{name} 선수가 시즌 {season} BEST 11로 확정됐어요. 선수 후보 리롤권 {n}장, 프리미엄 스카우트권 {s}장, 잠재력 강화권 {b}장을 받았어요.',
  // T-11-723 오늘의 랭킹 확정 보상.
  dailyRankTitle: '어제 오늘의 랭킹 {rank}위예요',
  dailyRankBodyBoth:
    '은퇴한 선수 카드에 {rank}위 표식이 남았어요. 프리미엄 스카우트권 {s}장과 선수 후보 리롤권 {n}장을 받았어요.',
  dailyRankBodyReroll:
    '은퇴한 선수 카드에 {rank}위 표식이 남았어요. 선수 후보 리롤권 {n}장을 받았어요.',
  dailyRankBodyMark:
    '은퇴한 선수 카드에 {rank}위 표식이 남았어요. 아이템은 한 주에 한 번이라 이번에는 표식만 받았어요.',
} as const;

export type CupTextKey = keyof typeof CUP_KO;
