/**
 * T-11-157c 운영 도구(밸런스 화면)에만 쓰는 밸런스 수치의 구분·이름·설명. 게임이 읽는 숫자(`./balance`)와 나눠
 * 첫 화면 번들에 이 문구가 실리지 않게 한다. 키는 BALANCE_SPEC과 같다(타입으로 검사). 이름은 공개 이력용
 * app-core `i18n/ko/balanceKeys.ts`와 같아야 한다(fairness.test.ts가 검사).
 */
import type { BalanceKey } from './balance-spec.js';

export const BALANCE_GROUPS = {
  event: '이벤트',
  growth: '성장 · 부상',
  transfer: '이적',
  national: '대표팀',
  military: '병역',
  // T-11-080 이적시장. 게임(웹)은 읽지 않고, 서버가 방출·등록·구매 요청 때 활성 버전을 바로 읽는다(커리어별 고정 아님).
  market: '이적시장',
  // T-11-376 구단 팀 편성. 서버가 팀 저장·조회 때 활성 버전을 바로 읽는다(커리어별 고정 아님).
  team: '구단 팀',
  // T-11-374 카드 과제. 서버가 내기 · 조회 때 활성 버전을 바로 읽는다(커리어별 고정 아님).
  exchange: '카드 과제',
  // T-11-375 구단 디비전. 서버가 랭크 경기 · 디비전 랭킹 · 시즌 마감 때 활성 버전을 바로 읽는다.
  division: '구단 디비전',
  // T-11-669 화면 실험. 게임 결과는 바꾸지 않고, 앱이 은퇴 화면을 열 때 서버 최신 값을 바로 읽는다(커리어별 고정 아님).
  experiment: '화면 실험', // i18n-ignore 운영 도구 문구는 한국어로 둔다(CLAUDE.md 다국어 규칙)
} as const;
export type BalanceGroup = keyof typeof BALANCE_GROUPS;

interface BalanceKnobText {
  group: BalanceGroup;
  label: string;
  desc: string;
}

export const BALANCE_TEXT: Record<BalanceKey, BalanceKnobText> = {
  eventRatePreseason: {
    group: 'event',
    label: '프리시즌 이벤트 확률',
    desc: '프리시즌 구간마다 확률 이벤트가 생길 확률',
  },
  eventRateSeason: {
    group: 'event',
    label: '전·후반기 이벤트 확률',
    desc: '전반기·후반기 구간마다 확률 이벤트가 생길 확률',
  },
  eventTwist: {
    group: 'event',
    label: '선택 뒤 반전 확률',
    desc: '선택지를 고른 뒤 능력치 반전이 붙을 확률',
  },
  bigMoments: {
    group: 'event',
    label: '큰 무대 장면 첫 회 보장', // i18n-ignore 운영 도구 설명
    desc: '1이면 발롱도르 시상식 · 월드컵 가는 길 같은 큰 무대 장면 10개가 자격을 갖춘 커리어에 처음 한 번은 추첨 없이 나온다. 구간마다 하나씩이고 두 번째부터는 추첨한다', // i18n-ignore 운영 도구 설명
  },
  releaseTalk: {
    group: 'national',
    label: '차출 협상 장면 보장', // i18n-ignore 운영 도구 설명
    desc: '1이면 아시안게임 · 올림픽에 뽑힐 만한 23세 이하 해외파(병역이 남은 선수 · 다른 국적)에게 차출 협상 장면이 꼭 나온다. 0이면 장면이 안 뜰 때 허락 확률로 정해진다', // i18n-ignore 운영 도구 설명
  },
  veteranRenewAge: {
    group: 'transfer',
    label: '노장 재계약 시작 나이', // i18n-ignore 운영 도구 설명
    desc: '이 나이부터 계약이 끝나면 지난 시즌 활약(10경기 이상 · 평균 평점 6.8 이상)으로 1년 재계약할 수 있다. 41이면 38~40세에는 구단이 재계약을 제안하지 않는다', // i18n-ignore 운영 도구 설명
  },
  growthScale: {
    group: 'growth',
    label: '성장 배율',
    desc: '경기·훈련으로 오르는 능력치에 곱하는 값',
  },
  potGrowthFloor: {
    group: 'growth',
    label: '잠재력 근처 최소 성장',
    desc: 'OVR이 잠재력에 닿거나 넘었을 때도 남는 성장 배율의 하한',
  },
  targetManRole: {
    group: 'growth',
    label: '타깃맨 전용 OVR',
    desc: '1이면 타깃맨 유형 스트라이커의 OVR을 헤딩·몸싸움·점프 비중이 큰 타깃맨 역할로 계산',
  },
  wingerRole: {
    group: 'growth',
    label: '측면 미드필더 윙어 OVR',
    desc: '1이면 윙어 유형 좌·우 미드필더의 OVR을 중앙 미드필더·윙어 역할 중 높은 쪽으로 계산',
  },
  investGain: {
    group: 'growth',
    label: '특훈 성장 비율',
    desc: '자기 투자 특훈(약점 보강·강점 특화)이 능력치 훈련 한 번의 몇 배만큼 올리는지',
  },
  investCost: {
    group: 'growth',
    label: '자기 투자 비용 배율',
    desc: '자기 투자 비용(연봉 비례·최소 금액)에 곱하는 값',
  },
  boostCost: {
    group: 'growth',
    label: '잠재력 강화 비용 배율',
    desc: '잠재력 강화 비용(단계별 연봉 비례·최소 금액)에 곱하는 값',
  },
  boostExtraTotal: {
    group: 'growth',
    label: '커리어당 추가 강화 횟수',
    desc: '자금이 모자란 시즌의 강화 추가 시도 횟수(커리어 전체). 0이면 없다',
  },
  boostGreat: {
    group: 'growth',
    label: '잠재력 강화 대성공 비율',
    desc: '강화 성공 중 두 단계를 한 번에 올리는 비율(대성공 확률 = 성공 확률 × 이 값). 마지막 단계 시도엔 없다. 0이면 끈다',
  },
  careCost: {
    group: 'growth',
    label: '몸 관리 비용 배율',
    desc: '30대 몸 관리 비용(단계별 연봉 비례·최소 금액·하락 깊이)에 곱하는 값',
  },
  primeCost: {
    group: 'growth',
    label: '전성기 연장 비용 배율', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '전성기 연장 비용(단계별 연봉 비례·최소 금액)에 곱하는 값',
  },
  primeGreat: {
    group: 'growth',
    label: '전성기 연장 대성공 비율', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '연장 성공 중 두 단계를 한 번에 올리는 비율(대성공 확률 = 성공 확률 × 이 값). 마지막 단계 시도엔 없다. 0이면 끈다',
  },
  primeAdTotal: {
    group: 'growth',
    label: '커리어당 광고 연장 횟수', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '자금이 모자란 시즌에 광고로 전성기 연장을 시도하는 횟수(커리어 전체). 0이면 없다',
  },
  auctionCost: {
    group: 'growth',
    label: '명품 경매품 값 배율', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '명품 경매품 한 개 값(연봉 × 0.5, 최소 3,000만)에 곱하는 값. 소장품 가치는 은퇴 유산에 더해지고, 한 종류 네 등급 세트는 경기력에 작은 보정을 준다',
  },
  fameSponsor: {
    group: 'growth',
    label: '인기 스폰서 수입 비율', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '시즌이 끝날 때 연봉 × 인기(100까지)/100 × 이 값을 스폰서 수입으로 준다. 0이면 끈다',
  },
  potMean: {
    group: 'growth',
    label: '잠재력 평균',
    desc: '새 선수의 실제 잠재력 추첨 평균 — 높을수록 S·A가 늘고 D가 줄어든다. 시즌에 만든 새 커리어에만 쓰인다',
  },
  potSd: {
    group: 'growth',
    label: '잠재력 편차',
    desc: '새 선수의 실제 잠재력 추첨 표준편차 — 클수록 S와 D가 늘어난다. 시즌에 만든 새 커리어에만 쓰인다',
  },
  potScoutSd: {
    group: 'growth',
    label: '스카우트 평가 오차',
    desc: '화면에 보이는 스카우트 평가가 실제 잠재력에서 벗어나는 표준편차 — 0이면 평가가 정확하다',
  },
  bloomDrift: {
    group: 'growth',
    label: '숨은 잠재력 흔들림',
    desc: '스카우트 평가에 안 보이는 숨은 잠재력이 해마다 흔들리는 표준편차 — 클수록 재평가에서 크게 오르내린다',
  },
  bloomAge: {
    group: 'growth',
    label: '숨은 잠재력 고정 나이',
    desc: '이 나이까지 숨은 잠재력이 해마다 흔들리고, 그 뒤로는 멈춘다',
  },
  rescoutShare1: {
    group: 'growth',
    label: '21세 재평가 반영 몫',
    desc: '21세 스카우트 재평가가 그때까지 쌓인 숨은 잠재력 중 평가에 옮기는 비율',
  },
  rescoutShare2: {
    group: 'growth',
    label: '24세 재평가 반영 몫',
    desc: '24세 스카우트 재평가가 남은 숨은 잠재력 중 평가에 옮기는 비율',
  },
  rescoutDownScale: {
    group: 'growth',
    label: '재평가 하락 비율',
    desc: '재평가가 잠재력을 깎을 때 실제로 깎는 비율 — 1이면 그대로, 0.7이면 30%는 없던 일로 한다',
  },
  rescoutDropCap: {
    group: 'growth',
    label: '재평가 한 번 최대 하락',
    desc: '재평가 한 번에 잠재력이 내려가는 최대 폭(99면 제한 없음). 넘는 몫은 없던 일로 한다',
  },
  premiumSMult: {
    group: 'growth',
    label: '프리미엄 스카우트 S 배수',
    desc: '프리미엄 스카우트권 후보 한 명이 S일 확률을 일반 후보의 몇 배로 할지. 확률 공개표도 이 값으로 계산한다',
  },
  injuryRate: {
    group: 'growth',
    label: '경기당 부상 확률',
    desc: '한 경기를 뛸 때 다칠 기본 확률(체력·나이·특성 보정 전)',
  },
  bigInjuryShare: {
    group: 'growth',
    label: '큰 부상 비율',
    desc: '부상 중 8~18경기 결장하는 큰 부상의 비율',
  },
  mlsYoungPull: {
    group: 'transfer',
    label: '30세 미만 MLS 오퍼 가중치',
    desc: '30세 미만 선수에게 MLS 구단이 오퍼를 낼 가중치(30세 이상은 1)',
  },
  newLeagues: {
    group: 'transfer',
    label: '시즌 2 새 리그 열기',
    desc: '1이면 브라질 · 포르투갈 · 사우디 · 중국 리그 구단이 이적 · 임대 제의를 내고 대륙 대회 상대로 나온다(진행 중 커리어는 다음 시즌부터)',
  },
  eraRival: {
    group: 'event',
    label: '시대의 라이벌',
    desc: '1이면 눈에 띈 시즌(25세 이하)에 또래 라이벌이 나타나 따로 성장하고 시즌마다 기록 · 수상을 비교한다(내 결과는 바뀌지 않는다)',
  },
  richYoungPull: {
    group: 'transfer',
    label: '28세 미만 사우디 · 중국 오퍼 가중치',
    desc: '28세 미만 선수에게 사우디 · 중국 구단이 오퍼를 낼 가중치(28세 이상은 1)',
  },
  braPull: {
    group: 'transfer',
    label: '브라질 오퍼 가중치',
    desc: '브라질 구단이 오퍼를 낼 가중치(1이면 다른 리그와 같다). 한국 선수의 브라질행은 드물어 낮게 둔다',
  },
  offerSpread: {
    group: 'transfer',
    label: '오퍼 구단 폭', // i18n-ignore 운영 도구 설명
    desc: '이적 제의 구단을 고르는 가중치 폭(exp(-전력차²/값)). 클수록 평가값에서 먼 구단도 제의를 낸다. 20이 예전 값', // i18n-ignore 운영 도구 설명
  },
  offerEliteFloor: {
    group: 'transfer',
    label: '최상위 오퍼 하한 폭', // i18n-ignore 운영 도구 설명
    desc: '평가값이 아주 높은 선수의 제의 하한을 최상위 구단 전력에서 이만큼 뺀 값까지 내린다. 새로 들어온 구단은 전력 차가 커서 오퍼 구단 폭(offerSpread)을 함께 넓혀야 실제로 제의가 온다. 6이 예전 값', // i18n-ignore 운영 도구 설명
  },
  offerPlayedMult: {
    group: 'transfer',
    label: '뛴 구단 오퍼 배수', // i18n-ignore 운영 도구 설명
    desc: '선수가 이미 뛰었던 구단이 다시 제의를 낼 가중치 배수(1이면 차이 없음). 낮출수록 새 구단 제의가 늘어난다', // i18n-ignore 운영 도구 설명
  },
  koreaStr: {
    group: 'national',
    label: 'A대표팀 전력',
    desc: '월드 챔피언십·아시안컵·A매치에서 한국 대표팀 전력',
  },
  agKoreaBonus: {
    group: 'national',
    label: '아시안게임 한국 전력 보정', // i18n-ignore admin-only copy
    desc: '아시안게임에서만 한국 U-23 전력에 더한다. 올림픽과 다른 국적에는 적용하지 않는다', // i18n-ignore admin-only copy
  },
  koreaU23: {
    group: 'national',
    label: 'U-23 대표팀 전력',
    desc: '아시안게임·올림픽에서 한국 U-23 대표팀 전력',
  },
  wcQual: {
    group: 'national',
    label: '월드 챔피언십 예선 통과 확률',
    desc: '월드 챔피언십 아시아 예선을 통과할 확률',
  },
  olympicQual: {
    group: 'national',
    label: '올림픽 예선 통과 확률',
    desc: '올림픽 아시아 예선(AFC U-23 아시안컵)을 통과할 확률',
  },
  agRelease: {
    group: 'national',
    label: '아시안게임 해외 구단 차출 허락',
    desc: '협상 이벤트 없이 해외 구단이 아시안게임 차출을 허락할 확률',
  },
  olyRelease: {
    group: 'national',
    label: '올림픽 해외 구단 차출 허락',
    desc: '협상 이벤트 없이 해외 구단이 올림픽 차출을 허락할 확률',
  },
  sangmuBase: {
    group: 'military',
    label: '상무 기본 합격률',
    desc: 'OVR 63 · 명성 30 기준 상무 합격률(리그·나이 보정 전)',
  },
  marketReleaseRate: {
    group: 'market',
    label: '방출 지급률',
    desc: '선수를 방출하면 카드 기준가에 이 값을 곱한 만큼 구단 자금이 생긴다',
  },
  marketRetireBonusRate: {
    group: 'market',
    label: '은퇴 장려금 비율',
    desc: '선수가 은퇴해 카드가 생길 때 카드 기준가에 이 값을 곱한 만큼 키운 사람에게 구단 자금을 준다. 0이면 주지 않는다',
  },
  marketFeeRate: {
    group: 'market',
    label: '거래 수수료율',
    desc: '선수가 팔리면 판매가에서 이 비율만큼 떼고 판매자에게 준다',
  },
  marketPriceMin: {
    group: 'market',
    label: '최저 판매가(기준가 배수)',
    desc: '판매가를 기준가의 이 배수 아래로 정할 수 없다',
  },
  marketPriceMax: {
    group: 'market',
    label: '최고 판매가(기준가 배수)',
    desc: '판매가를 기준가의 이 배수 위로 정할 수 없다',
  },
  teamMatchRechargeMin: {
    group: 'team',
    label: '랭크 경기 충전 간격(분)',
    desc: '하루 랭크 경기를 다 치른 뒤 이 시간마다 1경기가 더 열린다. 자정에 처음으로 돌아간다. 0이면 충전하지 않는다',
  },
  rankMatchIncome: {
    group: 'team',
    label: '랭크 중계권료(만 원)',
    desc: '랭크 경기를 건 구단주가 경기마다 받는 구단 자금. 승패와 상관없이 받고 받은 쪽은 받지 않는다. 0이면 주지 않는다',
  },
  rankWinIncome: {
    group: 'team',
    label: '랭크 승리 수당(만 원)',
    desc: '랭크 경기를 건 구단주가 이기면 중계권료에 더 받는 구단 자금. 0이면 주지 않는다',
  },
  leagueHomeAdv: {
    group: 'team',
    label: '리그 홈 이점',
    desc: '오프사이드 리그 경기에서 홈 팀 기대 득점에 곱하는 배율. 1이면 홈 이점 없음. 랭크 경기 · 친선은 1.08 고정',
  },
  leagueFatigue: {
    group: 'team',
    label: '리그 체력',
    desc: '오프사이드 리그에 연속 선발로 나간 선수의 자리 실력을 단계마다 깎는 비율. 3경기 연속부터 1단계, 최대 3단계이고 한 경기 쉬면 회복한다. 0이면 끈다. 랭크 경기 · 친선 · 컵에는 없다',
  },
  leagueAtkK: {
    group: 'team',
    label: '리그 전력 차이 반영', // i18n-ignore admin-only copy
    desc: '오프사이드 리그 경기에서 공격과 상대 수비벽 10점 차이가 기대 득점에 주는 무게(지수). 0.3이 지금까지 값이고 높일수록 강한 팀이 이변 없이 이긴다. 리그 배치 때 고정돼 다음 리그 시즌부터 적용되고, 경기 전 예상에도 같이 쓴다', // i18n-ignore admin-only copy
  },
  cupAtkK: {
    group: 'team',
    label: '컵 전력 차이 반영',
    desc: '오프사이드 컵 경기에서 공격과 상대 수비벽 10점 차이가 기대 득점에 주는 무게(지수). 0.3이면 2회 컵까지, 0.45면 랭크 경기와 같다. 경기 전 예상에도 같이 쓴다',
  },
  rankAtkK: {
    group: 'team',
    label: '랭크 전력 차이 반영', // i18n-ignore admin-only copy
    desc: '시즌 2부터 랭크 경기에서 공격과 상대 수비벽 10점 차이가 기대 득점에 주는 무게(지수). 높일수록 강한 팀이 이변 없이 이긴다. 시작하는 경기부터 적용된다', // i18n-ignore admin-only copy
  },
  rankDefLoss: {
    group: 'team',
    label: '랭크 받은 쪽 패배 감점', // i18n-ignore admin-only copy
    desc: '시즌 3부터 랭크 경기에서 도전받은 팀이 질 때 원래 감점의 몇 배를 깎을지. 0.5면 시즌 2처럼 절반, 1이면 도전한 쪽과 같다. 무승부는 늘 절반. 시작하는 경기부터 적용된다', // i18n-ignore admin-only copy
  },
  rerollPrice: {
    group: 'market',
    label: '리롤권 가격',
    desc: '그날 첫 리롤권 가격(만 원). 같은 날 더 살 때마다 가격 상승 배율을 곱한다',
  },
  rerollPriceGrowth: {
    group: 'market',
    label: '리롤권 가격 상승 배율',
    desc: '같은 날(0시 한국 시각부터) 한 장 더 살 때마다 가격에 곱한다',
  },
  rerollDailyCap: {
    group: 'market',
    label: '하루 리롤권 구매 수',
    desc: '한 구단주가 하루(한국 시각)에 구단 자금으로 살 수 있는 리롤권 수. 0이면 팔지 않는다',
  },
  scoutPrice: {
    group: 'market',
    label: '프리미엄 스카우트권 가격',
    desc: '구단 자금으로 사는 프리미엄 스카우트권 한 장 가격(만 원)',
  },
  scoutWeeklyCap: {
    group: 'market',
    label: '주간 프리미엄 스카우트권 구매 수',
    desc: '한 구단주가 한 주(월요일 0시 한국 시각부터)에 구단 자금으로 살 수 있는 프리미엄 스카우트권 수. 0이면 팔지 않는다',
  },
  exchangeRewardReroll: {
    group: 'exchange',
    label: '카드 과제 완료 리롤권',
    desc: '오늘 카드 과제 세 개를 모두 낸 날 한 번 받는 선수 후보 리롤권 수',
  },
  exchangeRewardBoost: {
    group: 'exchange',
    label: '카드 과제 완료 잠재력 강화권',
    desc: '오늘 카드 과제 세 개를 모두 낸 날 한 번 받는 잠재력 강화권 수',
  },
  exchangeRewardScout: {
    group: 'exchange',
    label: '카드 과제 완료 프리미엄 스카우트권',
    desc: '오늘 카드 과제 세 개를 모두 낸 날 한 번 받는 프리미엄 스카우트권 수',
  },
  rewardPriceCandidates: {
    group: 'market',
    label: '후보 잠재력 보기 가격',
    desc: '광고 대신 구단 자금으로 후보 3명의 잠재력을 볼 때 그날 첫 가격(만 원). 같은 날 더 쓸 때마다 상승 배율을 곱한다',
  },
  rewardPricePeek: {
    group: 'market',
    label: '시즌 평가 보기 가격',
    desc: '광고 대신 구단 자금으로 이번 시즌 스카우트 평가를 볼 때 그날 첫 가격(만 원)',
  },
  rewardPriceBoost: {
    group: 'market',
    label: '잠재력 강화 가격',
    desc: '선수 자금이 모자란 시즌에 광고 대신 구단 자금으로 강화를 한 번 시도할 때 그날 첫 가격(만 원)',
  },
  rewardPriceGrowth: {
    group: 'market',
    label: '광고 대신 구단 자금 가격 상승 배율',
    desc: '같은 날(0시 한국 시각부터) 같은 보상을 한 번 더 받을 때마다 가격에 곱한다',
  },
  rewardDailyCap: {
    group: 'market',
    label: '광고 대신 구단 자금 하루 횟수',
    desc: '보상마다 한 구단주가 하루(한국 시각)에 구단 자금으로 받을 수 있는 횟수(잠재력 강화는 횟수 없음). 0이면 구단 자금으로 받지 않는다',
  },
  surePrice: {
    group: 'market',
    label: '확정 강화 가격',
    desc: '구단 자금으로 확률 없이 잠재력 강화 한 단계를 받을 때 그날 첫 가격(만 원). 같은 날 다시 사면 보상 가격 상승 배율만큼 오른다',
  },
  sureDailyCap: {
    group: 'market',
    label: '확정 강화 하루 횟수',
    desc: '구단 자금 확정 강화를 하루에 받을 수 있는 횟수(구단주 기준, 선수마다 한 번). 0이면 팔지 않는다',
  },
  teamDiv1: {
    group: 'division',
    label: '세미프로 II 승격 RP',
    desc: '팀 RP가 이 값 이상이면 세미프로 II 디비전으로 오른다. 앞 경계보다 낮게 두면 앞 경계 값을 쓴다',
  },
  teamDiv2: {
    group: 'division',
    label: '세미프로 I 승격 RP',
    desc: '팀 RP가 이 값 이상이면 세미프로 I 디비전으로 오른다. 앞 경계보다 낮게 두면 앞 경계 값을 쓴다',
  },
  teamDiv3: {
    group: 'division',
    label: '프로 II 승격 RP',
    desc: '팀 RP가 이 값 이상이면 프로 II 디비전으로 오른다. 앞 경계보다 낮게 두면 앞 경계 값을 쓴다',
  },
  teamDiv4: {
    group: 'division',
    label: '프로 I 승격 RP',
    desc: '팀 RP가 이 값 이상이면 프로 I 디비전으로 오른다. 앞 경계보다 낮게 두면 앞 경계 값을 쓴다',
  },
  teamDiv5: {
    group: 'division',
    label: '엘리트 II 승격 RP',
    desc: '팀 RP가 이 값 이상이면 엘리트 II 디비전으로 오른다. 앞 경계보다 낮게 두면 앞 경계 값을 쓴다',
  },
  teamDiv6: {
    group: 'division',
    label: '엘리트 I 승격 RP',
    desc: '팀 RP가 이 값 이상이면 엘리트 I 디비전으로 오른다. 앞 경계보다 낮게 두면 앞 경계 값을 쓴다',
  },
  teamDiv7: {
    group: 'division',
    label: '마스터 승격 RP',
    desc: '팀 RP가 이 값 이상이면 마스터 디비전으로 오른다. 앞 경계보다 낮게 두면 앞 경계 값을 쓴다',
  },
  teamDivGuard: {
    group: 'division',
    label: '디비전 강등 보호 점수',
    desc: '올라간 디비전은 RP가 그 경계보다 이만큼 더 떨어져야 내려간다',
  },
  teamDivRewardFrom: {
    group: 'division',
    label: '디비전 보상 시작 시즌',
    desc: '이 시즌 마감부터 디비전 배지 · 리롤권을 준다. 그 전 시즌은 디비전을 보여 주기만 한다',
  },
  teamDivMinMatches: {
    group: 'division',
    label: '디비전 보상 최소 경기 수',
    desc: '시즌 마감 디비전 보상을 받으려면 그 시즌 팀이 치른 랭크 경기(건 경기 + 받은 경기) 수가 이만큼 있어야 한다',
  },
  rankGroupsOpen: {
    group: 'division',
    label: '팀 랭킹 구간 · 루키 탭', // i18n-ignore 운영 도구 설명
    desc: '1이면 팀 랭킹에 OVR 구간(90 미만 · 90~94 · 95~99 · 100+) · 이번 시즌 루키 탭을 보이고 홈 · 팀 화면에 구간 순위를 보인다. 0이면 숨긴다(보상 없음)', // i18n-ignore 운영 도구 설명
  },
  nationEditOpen: {
    group: 'national',
    label: '첫 시즌 국적 바꾸기', // i18n-ignore 운영 도구 설명
    desc: '1이면 첫 시즌 결산 전 선수 정보 고치기에서 국적을 한 번 무료로 바꿀 수 있다(대표팀 발탁 · 병역 결정 · 선택 대기 중에는 막힘). 0이면 국적 칸을 숨긴다. 이미 바꾼 국적은 그대로', // i18n-ignore 운영 도구 설명
  },
  retiredPhysiqueOpen: {
    group: 'team',
    label: '은퇴 카드 체격 변경권', // i18n-ignore 운영 도구 설명
    desc: '1이면 체격 변경권을 판매하고 카드 표시 체격을 편집할 수 있다', // i18n-ignore 운영 도구 설명
  },
  managerStyleOpen: {
    group: 'team',
    label: '감독 성향 바꾸기', // i18n-ignore 운영 도구 설명
    desc: '1이면 끝낸 감독 카드의 성향을 구단 자금으로 바꿀 수 있다. 0으로 닫아도 이미 바꾼 성향은 그대로', // i18n-ignore 운영 도구 설명
  },
  managerStylePrice: {
    group: 'team',
    label: '감독 성향 바꾸기 가격', // i18n-ignore 운영 도구 설명
    desc: '한 번 바꿀 때 드는 구단 자금(만 원)', // i18n-ignore 운영 도구 설명
  },
  starterHomeCard: {
    group: 'team',
    label: '홈 스타터팩 카드', // i18n-ignore 운영 도구 설명
    desc: '0이면 끔, 1이면 12/6 00:00 ~ 12/7 23:59(한국 시각)만, 2면 12/6부터 계속 앱 홈에 스타터팩 카드를 보인다. 아직 안 산 로그인 구단주에게만 보인다', // i18n-ignore 운영 도구 설명
  },
  onboardingOpen: {
    group: 'team',
    label: '첫 3일 안내 카드', // i18n-ignore 운영 도구 설명
    desc: '1이면 가입 3일 안의 사용자 홈에 "오늘 할 3가지"(선수 은퇴 → 팀 만들기 → 랭크 경기) 단계 카드를 보인다. 0이면 숨긴다(보상 없음)', // i18n-ignore 운영 도구 설명
  },
  retireTeamBridge: {
    group: 'team',
    label: '은퇴 화면 팀 만들기 카드', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    desc: '1이면 이번 시즌 팀이 없는 사람의 은퇴 첫 화면에 "이 선수로 내 팀 만들기" 카드를 두고, 첫 은퇴 3회까지는 다음 선수 버튼보다 먼저 보인다. 로그인 카드 문구도 팀 만들기로 바꾼다. 0이면 지금 화면 그대로다', // i18n-ignore 운영 도구 설명
  },
  enhanceOpen: {
    group: 'team',
    label: '카드 강화 열기',
    desc: '1이면 카드 강화 시도를 받는다. 0이면 닫는다(이미 올린 단계의 효과는 그대로다)',
  },
  focusTraining: {
    group: 'team',
    label: '집중 훈련(강화 새 방식) 켜기', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    desc: '1이면 카드 강화를 집중 훈련(코치 · 이어 치기 · 확정 성공)으로 바꾸고 지금 방식의 시도는 닫는다. 카드 게이지는 확정 성공까지 횟수로 옮겨 읽는다. 0이면 지금 방식이다(기본). 켤 때 rookieEnhanceScale을 0.6으로 함께 바꾼다. enhanceGauge* 값은 게이지를 옮기는 기준이라 그대로 둔다', // i18n-ignore 운영 도구 설명
  },
  tourOpen: {
    group: 'team',
    label: '원정 투어 열기',
    desc: '1이면 원정 투어 도전과 주간 순위를 받는다. 0이면 닫는다(쌓인 진행 · 순위는 그대로 남는다)',
  },
  xmasEvent: {
    group: 'team',
    label: '크리스마스 이벤트 켜기', // i18n-ignore 운영 도구 설명
    desc: '1이면 정해진 기간(12/19~1/4)에 크리스마스 이벤트를 연다. 0이면 기간이어도 닫는다(받은 보상 · 칭호는 그대로 남는다)', // i18n-ignore 운영 도구 설명
  },
  dailyOpen: {
    group: 'team',
    label: '오늘의 커리어 열기',
    desc: '1이면 매일 0시(한국 시각) 데일리 시드 챌린지를 발행하고 도전 · 결과를 받는다. 0이면 닫는다(쌓인 기록은 그대로 남는다)',
  },
  guildOpen: {
    group: 'team',
    label: '길드 열기', // i18n-ignore 운영 도구 설명
    desc: '1이면 길드 목록 · 만들기 · 가입 · 길드 채팅을 받는다. 0이면 닫는다(만든 길드 · 길드원은 그대로 남는다)', // i18n-ignore 운영 도구 설명
  },
  guildRewardScout: {
    group: 'team',
    label: '길드 주간 보상 스카우트 상한', // i18n-ignore 운영 도구 설명
    desc: '길드 주간 미션 1단계 이상 달성 때 길드원 한 명이 받는 프리미엄 스카우트권 최대 장수(주당)', // i18n-ignore 운영 도구 설명
  },
  guildRewardReroll: {
    group: 'team',
    label: '길드 주간 보상 리롤 상한', // i18n-ignore 운영 도구 설명
    desc: '길드 주간 미션 2 · 3단계 달성 때 길드원 한 명이 받는 선수 후보 리롤권 최대 장수(주당)', // i18n-ignore 운영 도구 설명
  },
  guildPromo: {
    group: 'team',
    label: '길드 추천 카드 실험', // i18n-ignore 운영 도구 설명
    desc: '1이면 가입 3일 안 로그인 구단주를 프로필 해시로 반씩 나눠 A군 홈에만 길드 추천 카드를 보인다(B군은 계측만). 2주 뒤 0으로 끈다', // i18n-ignore 운영 도구 설명
  },
  guildWelcome: {
    group: 'team',
    label: '신규 환영 길드 추천', // i18n-ignore 운영 도구 설명
    desc: "1이면 길드에 없고 첫 구단주 팀을 만든 지 '신규 환영 추천 일수' 안인 구단주 홈에 길드 카드를 보이고, 누르면 찾기 화면을 '신규 환영만'으로 연다. 2면 카드가 추천 길드 한 곳과 바로 가입 버튼을 보이고 노출을 줄인다(하루 3번, 닫으면 3일 숨김, 모두 7일). 길드 추천 카드 실험 대상은 실험이 정한다", // i18n-ignore 운영 도구 설명
  },
  guildWelcomeDays: {
    group: 'team',
    label: '신규 환영 추천 일수', // i18n-ignore 운영 도구 설명
    desc: '신규 환영 길드 추천 카드를 보일 기간(첫 구단주 팀을 만든 뒤 일수)', // i18n-ignore 운영 도구 설명
  },
  guildLaunchWeek: {
    group: 'team',
    label: '길드 오픈 첫 주', // i18n-ignore 운영 도구 설명
    desc: '오픈 첫 주의 월요일 날짜(한국 시간, 예: 20261208). 길드 오픈 첫 주 가입 마감과 함께 넣어야 켜진다. 0이면 예외 없음', // i18n-ignore 운영 도구 설명
  },
  guildLaunchJoinBy: {
    group: 'team',
    label: '길드 오픈 첫 주 가입 마감', // i18n-ignore 운영 도구 설명
    desc: '이 시각(한국 시간 YYYYMMDDHH, 예: 2026121004) 전에 가입한 길드원은 첫 주 기여를 그 주 시작 전 가입 · 3일 규칙 없이 인정한다. 그 주에 다른 길드에서 나왔거나 내보내진 사람은 빼고, 보상은 한 사람 한 번이다. 0이면 예외 없음', // i18n-ignore 운영 도구 설명
  },
  guildTidyOpen: {
    group: 'team',
    label: '길드 자리 정리 열기', // i18n-ignore 운영 도구 설명
    desc: '1이면 길드장 · 부길드장이 14일 넘게 접속하지 않은 길드원을 재가입 제한 없이 내보낼 수 있다(지난 2주 미션 기여자는 남는다). 0이면 닫는다', // i18n-ignore 운영 도구 설명
  },
  guildLevel: {
    group: 'team',
    label: '길드 레벨 정산', // i18n-ignore 운영 도구 설명
    desc: '1이면 월요일 주간 미션 마감 뒤 길드 경험치(10 × 단계 + 참여 인원 10명까지)와 주간 점수 · 순위를 굳히고, 길드 응답에 레벨 · 경험치 · 지난주 순위를 싣는다. 밀린 주는 오래된 주부터 한 번씩 정산한다. 켜려면 월요일 04:00(한국 시간) 전에 켠다. 0이면 정산하지 않는다', // i18n-ignore 운영 도구 설명
  },
  guildRank: {
    group: 'team',
    label: '주간 길드 순위 공개', // i18n-ignore 운영 도구 설명
    desc: '1이면 지난주 길드 순위 API와 순위 탭을 연다. 길드 레벨 정산(guildLevel)이 1일 때만 열린다. 0이면 닫는다', // i18n-ignore 운영 도구 설명
  },
  enhanceCostScale: {
    group: 'team',
    label: '카드 강화 비용 배율',
    desc: '카드 강화 단계별 비용표(10억 · 20억 · 40억 · 70억 · 100억)에 곱하는 배율',
  },
  enhanceRateScale: {
    group: 'team',
    label: '카드 강화 확률 배율',
    desc: '카드 강화 단계별 성공 확률표(90% · 75% · 60% · 45% · 30%)에 곱하는 배율. 정수 퍼센트로 자르고 100%를 넘지 않는다. 단계별 확정 천장은 그대로다',
  },
  enhanceGaugeFrom: {
    group: 'team',
    label: '강화 게이지 시작 단계', // i18n-ignore 운영 도구 설명
    desc: '지금 단계가 이 값 이상인 강화 시도의 실패(유지 · 하락)만 게이지를 쌓는다(5 = +5→+6 시도부터)', // i18n-ignore 운영 도구 설명
  },
  enhanceGaugeStep: {
    group: 'team',
    label: '강화 게이지 실패당 증가', // i18n-ignore 운영 도구 설명
    desc: '시작 단계 이상에서 한 번 실패할 때 카드 게이지에 더하는 값. 0이면 게이지를 끈다', // i18n-ignore 운영 도구 설명
  },
  enhanceGaugeMax: {
    group: 'team',
    label: '강화 게이지 최대치', // i18n-ignore 운영 도구 설명
    desc: '카드 게이지가 이 값에 닿으면 다음 강화 시도는 확정 성공이고, 성공하면 0으로 돌아간다. 카드마다 따로 쌓인다. 0이면 끈다(기본)', // i18n-ignore 운영 도구 설명
  },
  rookieEnhanceDays: {
    group: 'team',
    label: '새 구단주 강화 할인 기간', // i18n-ignore 운영 도구 설명
    desc: '첫 팀을 만든 뒤 이 날수 동안 카드 강화 +1~+4 시도 비용을 rookieEnhanceScale배로 받는다(로그인 구단주만, 서버 계산). 0이면 끈다. 판매 · 유료 상품과 섞지 않는다', // i18n-ignore 운영 도구 설명
  },
  rookieEnhanceScale: {
    group: 'team',
    label: '새 구단주 강화 할인 배율', // i18n-ignore 운영 도구 설명
    desc: '새 구단주 강화 할인 기간에 +1~+4 시도 비용에 곱하는 배율(0.5 = 반값). 카드 강화 비용 배율과 함께 곱한다', // i18n-ignore 운영 도구 설명
  },
  rookieLoanOvr: {
    group: 'team',
    label: '새 구단주 임대 선수 OVR', // i18n-ignore 운영 도구 설명
    desc: '첫 팀을 만든 뒤 rookieLoanDays일 동안 랭크 · 친선 경기의 빈 선발 자리를 이 실력의 임대 선수로 채운다(서버 계산). 50이면 유스 선수와 같아 꺼진다. 팀 OVR · 매칭 · 순위 · 판매 · 강화 · 가치 · 시너지에는 넣지 않는다', // i18n-ignore 운영 도구 설명
  },
  rookieLoanDays: {
    group: 'team',
    label: '새 구단주 임대 선수 기간', // i18n-ignore 운영 도구 설명
    desc: '임대 선수가 뛰는 날수(첫 팀을 만든 시각부터). 0이면 끈다', // i18n-ignore 운영 도구 설명
  },
  teamDivReward3: {
    group: 'division',
    label: '프로 II 시즌 보상 리롤권',
    desc: '시즌 마감 때 프로 II 디비전인 구단주가 받는 선수 후보 리롤권 장수',
  },
  teamDivReward4: {
    group: 'division',
    label: '프로 I 시즌 보상 리롤권',
    desc: '시즌 마감 때 프로 I 디비전인 구단주가 받는 선수 후보 리롤권 장수',
  },
  teamDivReward5: {
    group: 'division',
    label: '엘리트 II 시즌 보상 리롤권',
    desc: '시즌 마감 때 엘리트 II 디비전인 구단주가 받는 선수 후보 리롤권 장수',
  },
  teamDivReward6: {
    group: 'division',
    label: '엘리트 I 시즌 보상 리롤권',
    desc: '시즌 마감 때 엘리트 I 디비전인 구단주가 받는 선수 후보 리롤권 장수',
  },
  teamDivReward7: {
    group: 'division',
    label: '마스터 시즌 보상 리롤권',
    desc: '시즌 마감 때 마스터 디비전인 구단주가 받는 선수 후보 리롤권 장수',
  },
  adSeasonBonus: {
    group: 'growth',
    label: '시즌 결산 광고 보너스 비율', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '앱 시즌 결산 화면에서 광고를 끝까지 보면 이번 계약 연봉에 이 값을 곱한 선수 자금을 준다(시즌마다 한 번, 광고 제거 · 멤버십은 광고 없이 바로)',
  },
  adSeasonBonusMin: {
    group: 'growth',
    label: '시즌 결산 광고 보너스 하한', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '연봉이 없거나 적어도 이만큼은 준다(만 원). 비율과 하한이 모두 0이면 보너스 칸이 나오지 않는다',
  },
  // T-11-669 운영 도구 문구는 한국어로 둔다(CLAUDE.md 다국어 규칙). 공개 이력 이름은 app-core balanceKeys 4개 언어.
  retireExpShare: {
    group: 'experiment',
    label: '은퇴 화면 실험 비율', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '프로필 ID로 고정 배정해 이 비율만큼 실험군(대표 장면 · 내 구단 다음 행동), 같은 비율만큼 대조군(지금 화면)에 넣는다. 0이면 끈다. 나머지와 ID가 없는 사람은 지금 화면이다. 게임 결과는 바꾸지 않는다',
  },
  nextRunExpShare: {
    group: 'experiment',
    label: '은퇴 화면 다음 판 실험 비율', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '프로필 ID로 고정 배정해 이 비율만큼 실험군(아래 고정 다음 선수 버튼 · 같은 조건 후보 바로 보기), 같은 비율만큼 대조군(지금 화면)에 넣는다. 0이면 끈다. 게임 결과는 바꾸지 않는다',
  },
  // T-11-1004 완주 도장.
  completionStampNeed: {
    group: 'experiment',
    label: '완주 도장: 필요한 도장 수', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '35세 이상 은퇴를 이만큼 모으면 S 확정 프리미엄 스카우트권 1장을 준다. 0이면 꺼짐(화면 · 보상 · 쓰기 없음, 이미 준 확정권은 남는다)',
  },
  completionStampWeekCap: {
    group: 'experiment',
    label: '완주 도장: 한 주에 받는 확정권 상한', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '월요일 0시(한국 시간)부터 한 주에 받는 장수. 다 받은 뒤의 완주는 그 주에 세지 않는다',
  },
  completionStampShare: {
    group: 'experiment',
    label: '완주 도장: 여는 비율', // i18n-ignore 운영 도구 이름(ko balanceKeys와 같아야 한다)
    // i18n-ignore 운영 도구 설명
    desc: '50%면 계정으로 고정한 절반에게만 화면과 보상을 연다(나머지는 도장만 센다). 100%면 모두에게 열고 밀린 확정권을 한 번, 2장까지 준다. 100%로 올린 뒤에는 50%로 되돌리지 않는다',
  },
};
