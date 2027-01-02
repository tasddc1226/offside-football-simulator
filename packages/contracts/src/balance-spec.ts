/**
 * T-10-016. 서버에서 조정하는 게임 밸런스 수치. zod가 없는 서브패스(`@offside/contracts/balance`)라
 * 웹이 값으로 가져와도 번들에 zod가 들어가지 않는다 — 게임(웹)·API 검증·밸런스 시뮬레이터가 같은
 * 기본값과 허용 범위를 쓴다.
 *
 * 서버에는 기본값과 다른 값(overrides)만 저장한다. 게임은 `resolveBalance(overrides)`로 전체 값을 만든다.
 * 수치를 새로 열 때는 여기에 키를 더하고, 게임 코드가 `BAL.<키>`를 읽게 한다(기본값 = 지금까지 하드코딩된 값).
 * 운영 도구에 보이는 구분·이름·설명은 `./balance-text`(BALANCE_TEXT)에 같은 키로 더한다(T-11-157c).
 */

export interface BalanceKnob {
  def: number;
  min: number;
  max: number;
  /** 입력 칸 증감 단위. */
  step: number;
  /** T-11-141 공개 이력의 표시 단위: 확률(%)·배율(×)·금액(만 원, T-11-152). 없으면 숫자 그대로. */
  unit?: 'pct' | 'x' | 'man';
}

/** T-11-093 프리시즌에 만든 선수의 잠재력 추첨(평균·편차). 서버 설정과 상관없이 고정이라 예전과 같은 선수가 나온다. */
export const PRESEASON_POT = { mean: 74, sd: 8 } as const;

export const BALANCE_SPEC = {
  eventRatePreseason: {
    def: 0.55,
    min: 0,
    max: 1,
    step: 0.01,
    unit: 'pct',
  },
  eventRateSeason: {
    def: 0.7,
    min: 0,
    max: 1,
    step: 0.01,
    unit: 'pct',
  },
  eventTwist: {
    def: 0.3,
    min: 0,
    max: 1,
    step: 0.01,
    unit: 'pct',
  },
  // 큰 무대 장면(발롱도르 시상식 · 월드컵 가는 길 등)을 자격을 갖춘 커리어에 처음 한 번 꼭 보여 준다. 0이면 다른 이벤트와 함께 추첨한다.
  bigMoments: {
    def: 0,
    min: 0,
    max: 1,
    step: 1,
  },
  // 아시안게임 · 올림픽에 뽑힐 23세 이하 해외파 미필 선수에게 차출 협상 장면을 꼭 보여 준다. 0이면 장면이 안 뜰 때 agRelease · olyRelease로 정해진다.
  releaseTalk: {
    def: 0,
    min: 0,
    max: 1,
    step: 1,
  },
  // 이 나이부터 만료 재계약을 지난 시즌 활약(10경기 · 평점 6.8)으로 정한다. 41이면 38~40세에는 재계약 제안이 없다. 38이면 공백이 없다.
  veteranRenewAge: {
    def: 41,
    min: 38,
    max: 41,
    step: 1,
  },
  growthScale: {
    def: 1,
    min: 0.5,
    max: 1.5,
    step: 0.01,
    unit: 'x',
  },
  potGrowthFloor: {
    def: 0.15,
    min: 0.01,
    max: 0.5,
    step: 0.01,
    unit: 'x',
  },
  targetManRole: {
    def: 1,
    min: 0,
    max: 1,
    step: 1,
  },
  wingerRole: {
    def: 1,
    min: 0,
    max: 1,
    step: 1,
  },
  investGain: {
    def: 0.4,
    min: 0,
    max: 1,
    step: 0.05,
    unit: 'pct',
  },
  investCost: {
    def: 1,
    min: 0.25,
    max: 4,
    step: 0.05,
    unit: 'x',
  },
  boostCost: {
    def: 1,
    min: 0.25,
    max: 4,
    step: 0.05,
    unit: 'x',
  },
  boostExtraTotal: {
    def: 2,
    min: 0,
    max: 5,
    step: 1,
  },
  /** T-11-593 잠재력 강화 성공 중 대성공(두 단계) 비율. 0이면 대성공이 없다. */
  boostGreat: {
    def: 0.2,
    min: 0,
    max: 0.5,
    step: 0.05,
    unit: 'pct',
  },
  careCost: {
    def: 1,
    min: 0.25,
    max: 4,
    step: 0.05,
    unit: 'x',
  },
  /** T-11-733 전성기 연장 비용 배율. */
  primeCost: {
    def: 1,
    min: 0.25,
    max: 4,
    step: 0.05,
    unit: 'x',
  },
  /** T-11-733 전성기 연장 성공 중 대성공(두 단계) 비율. */
  primeGreat: {
    def: 0.15,
    min: 0,
    max: 0.5,
    step: 0.05,
    unit: 'pct',
  },
  /** T-11-733 자금이 모자랄 때 광고로 시도하는 횟수(커리어 전체). */
  primeAdTotal: {
    def: 2,
    min: 0,
    max: 5,
    step: 1,
  },
  /** T-11-735 인기 스폰서 수입: 시즌이 끝날 때 연봉 × 인기(100까지)/100 × 이 값. */
  fameSponsor: {
    def: 0.2,
    min: 0,
    max: 1,
    step: 0.05,
    unit: 'pct',
  },
  /** T-11-735 명품 경매품 값 배율(연봉 × 0.5, 최소 3,000만에 곱한다). */
  auctionCost: {
    def: 1,
    min: 0.25,
    max: 4,
    step: 0.05,
    unit: 'x',
  },
  potMean: {
    def: 75,
    min: 65,
    max: 85,
    step: 1,
  },
  potSd: {
    def: 6,
    min: 4,
    max: 12,
    step: 0.5,
  },
  potScoutSd: {
    def: 3,
    min: 0,
    max: 6,
    step: 0.5,
  },
  // T-11-544 숨은 잠재력(bloom)의 해마다 흔들림(표준편차)과 그 흔들림이 멈추는 나이. 시즌 1은 1.2 · 25, 시즌 2부터 1.0.
  bloomDrift: {
    def: 1,
    min: 0,
    max: 3,
    step: 0.1,
  },
  bloomAge: {
    def: 25,
    min: 19,
    max: 30,
    step: 1,
  },
  // T-11-544 스카우트 재평가(21세 · 24세)가 숨은 잠재력 중 평가에 반영하는 몫. 기본 0.5 · 0.8 = 시즌 1 그대로.
  rescoutShare1: {
    def: 0.5,
    min: 0,
    max: 1,
    step: 0.05,
    unit: 'pct',
  },
  rescoutShare2: {
    def: 0.8,
    min: 0,
    max: 1,
    step: 0.05,
    unit: 'pct',
  },
  // T-11-544 재평가가 잠재력을 깎을 때 실제로 깎는 비율과 한 번에 깎는 최대 폭. 덜 깎은 몫은 없던 일로 한다(숨은 잠재력에
  // 남기지 않는다). 시즌 1은 1 · 99(그대로 깎는다), 시즌 2부터 0.7 · 3 — 두 재평가 합이 −5 이하인 커리어가 11% → 3%.
  rescoutDownScale: {
    def: 0.7,
    min: 0,
    max: 1,
    step: 0.05,
    unit: 'x',
  },
  rescoutDropCap: {
    def: 3,
    min: 0,
    max: 99,
    step: 1,
  },
  // T-11-450 프리미엄 스카우트 후보의 S 확률 배수(일반 후보 대비). 기본 2 = T-11-196 그대로.
  premiumSMult: {
    def: 2,
    min: 1,
    max: 5,
    step: 0.5,
    unit: 'x',
  },
  injuryRate: {
    def: 0.012,
    min: 0,
    max: 0.05,
    step: 0.001,
    unit: 'pct',
  },
  bigInjuryShare: {
    def: 0.12,
    min: 0,
    max: 0.5,
    step: 0.01,
    unit: 'pct',
  },
  mlsYoungPull: {
    def: 0.1,
    min: 0,
    max: 1,
    step: 0.01,
  },
  newLeagues: {
    def: 0,
    min: 0,
    max: 1,
    step: 1,
  },
  eraRival: {
    def: 1,
    min: 0,
    max: 1,
    step: 1,
  },
  richYoungPull: {
    def: 0.15,
    min: 0,
    max: 1,
    step: 0.01,
  },
  braPull: {
    def: 0.3,
    min: 0,
    max: 1,
    step: 0.01,
  },
  // T-11-925 오퍼 다양화(건의 vox_9570). 기본값은 지금 동작 그대로다.
  offerSpread: {
    def: 20,
    min: 10,
    max: 120,
    step: 1,
  },
  offerEliteFloor: {
    def: 6,
    min: 6,
    max: 20,
    step: 1,
  },
  offerPlayedMult: {
    def: 1,
    min: 0.1,
    max: 1,
    step: 0.05,
  },
  koreaStr: {
    def: 75,
    min: 60,
    max: 90,
    step: 1,
  },
  agKoreaBonus: { def: 6, min: 0, max: 15, step: 1 },
  koreaU23: {
    def: 69,
    min: 55,
    max: 85,
    step: 1,
  },
  wcQual: {
    def: 0.9,
    min: 0,
    max: 1,
    step: 0.01,
    unit: 'pct',
  },
  olympicQual: {
    def: 0.85,
    min: 0,
    max: 1,
    step: 0.01,
    unit: 'pct',
  },
  agRelease: {
    def: 0.6,
    min: 0,
    max: 1,
    step: 0.01,
    unit: 'pct',
  },
  olyRelease: {
    def: 0.7,
    min: 0,
    max: 1,
    step: 0.01,
    unit: 'pct',
  },
  sangmuBase: {
    def: 0.28,
    min: 0,
    max: 1,
    step: 0.01,
    unit: 'pct',
  },
  /** T-11-1018 이 OVR부터 상무에 반드시 합격한다. 99보다 크면 끈 것과 같다. */
  sangmuSureOvr: {
    def: 85,
    min: 70,
    max: 100,
    step: 1,
  },
  marketReleaseRate: {
    def: 1,
    min: 0,
    max: 2,
    step: 0.05,
    unit: 'pct',
  },
  // T-11-163 키운 선수를 방출하지 않고도 구단 자금을 조금 받는다. 방출(기준가 100%)보다 훨씬 적게 둔다.
  marketRetireBonusRate: {
    def: 0.1,
    min: 0,
    max: 0.5,
    step: 0.01,
    unit: 'pct',
  },
  marketFeeRate: {
    def: 0.05,
    min: 0,
    max: 0.5,
    step: 0.01,
    unit: 'pct',
  },
  marketPriceMin: {
    def: 0.5,
    min: 0.1,
    max: 1,
    step: 0.05,
    unit: 'x',
  },
  marketPriceMax: {
    def: 3,
    min: 1,
    max: 10,
    step: 0.1,
    unit: 'x',
  },
  // 하루 랭크 경기를 다 치른 뒤 1경기가 더 열리는 간격(분, 0이면 끔).
  teamMatchRechargeMin: {
    def: 180,
    min: 0,
    max: 1440,
    step: 30,
  },
  // T-11-823 중계권료: 랭크 경기를 건 구단주가 경기마다 받는 구단 자금(만 원, 0이면 끔). 승패와 상관없이 받는다.
  rankMatchIncome: {
    def: 30000,
    min: 0,
    max: 1000000,
    step: 1000,
  },
  // T-11-823 승리 수당: 랭크 경기를 건 구단주가 이기면 중계권료에 더 받는 구단 자금(만 원, 0이면 끔).
  rankWinIncome: {
    def: 20000,
    min: 0,
    max: 1000000,
    step: 1000,
  },
  // T-11-418e 오프사이드 리그 홈 팀의 기대 득점 배율(랭크 경기 · 친선과 같은 값에서 시작, 컵은 중립이라 없음).
  leagueHomeAdv: {
    def: 1.08,
    min: 1,
    max: 1.3,
    step: 0.01,
    unit: 'x',
  },
  // T-11-571 리그 체력: 리그 경기에 연속 선발로 나간 선수의 자리 실력을 단계마다 이만큼 깎는다(0이면 끔). 기획은
  // docs/tracking/league-fatigue-plan.md, 단계는 league.ts leagueFatigueSteps.
  leagueFatigue: {
    def: 0,
    min: 0,
    max: 0.1,
    step: 0.01,
    unit: 'pct',
  },
  // T-11-965 오프사이드 리그 경기의 공격 계수(공격 − 상대 벽 10점당 지수). 기본 0.3 = 리그 시작 때부터 쓰던 값(SIM.atkK).
  // 리그 배치 때 league_state.atk_k에 고정돼 바꾼 값은 다음 리그 시즌부터 적용된다(진행 중 리그는 그대로).
  leagueAtkK: {
    def: 0.3,
    min: 0.2,
    max: 0.6,
    step: 0.01,
  },
  // T-11-409 오프사이드 컵 경기의 공격 계수(공격 − 상대 벽 10점당 지수). 3회 컵부터 랭크 경기(T-11-510)와 같은 0.45.
  cupAtkK: {
    def: 0.45,
    min: 0.2,
    max: 0.6,
    step: 0.01,
  },
  // T-11-626 랭크 경기(시즌 2부터)의 공격 계수. 컵과 따로 조정한다.
  rankAtkK: {
    def: 0.45,
    min: 0.3,
    max: 0.7,
    step: 0.01,
  },
  // T-11-1009 전력 차가 큰 경기의 보정(줄 힘 차이 3점을 넘는 1점마다 기대 득점 지수 k/10). 서비스 시즌 3부터만 읽는다(sim.ts gapBoost).
  matchGapK: {
    def: 1,
    min: 0,
    max: 1.5,
    step: 0.1,
  },
  // T-11-807 랭크 경기에서 도전받은 쪽이 질 때 감점 배율. 서비스 시즌 3부터만 읽고(rankDefenderLoss), 시즌 2까지는 0.5 그대로다.
  rankDefLoss: {
    def: 0.75,
    min: 0.5,
    max: 1,
    step: 0.05,
  },
  // T-11-152 구단 자금으로 사는 선수 후보 리롤권. 쌓이기만 하는 구단 자금을 없애려고 비싸게 판다.
  rerollPrice: {
    def: 1_000_000,
    min: 10_000,
    max: 100_000_000,
    step: 100_000,
    unit: 'man',
  },
  rerollPriceGrowth: {
    def: 2,
    min: 1,
    max: 5,
    step: 0.5,
    unit: 'x',
  },
  rerollDailyCap: {
    def: 3,
    min: 0,
    max: 20,
    step: 1,
  },
  // T-11-244 구단 자금으로 사는 프리미엄 스카우트권. 한 주(월요일 0시 한국 시각부터)에 scoutWeeklyCap장까지 같은 가격.
  scoutPrice: {
    def: 5_000_000,
    min: 100_000,
    max: 100_000_000,
    step: 100_000,
    unit: 'man',
  },
  scoutWeeklyCap: {
    def: 1,
    min: 0,
    max: 7,
    step: 1,
  },
  // T-11-374 카드 과제: 오늘 과제 세 개를 모두 낸 날 한 번 받는 아이템 수. 서버가 내기 · 내 낸 횟수 조회 때 활성 버전을 바로 읽는다.
  exchangeRewardReroll: {
    def: 2,
    min: 0,
    max: 20,
    step: 1,
  },
  exchangeRewardBoost: {
    def: 1,
    min: 0,
    max: 10,
    step: 1,
  },
  exchangeRewardScout: {
    def: 0,
    min: 0,
    max: 5,
    step: 1,
  },
  // T-11-153 앱의 보상형 광고 자리(후보 잠재력 · 시즌 평가 보기 · 자금이 모자란 시즌의 강화)를 광고 대신 구단 자금으로
  // 받는다. 웹은 광고가 없어 후보 잠재력 · 강화만 구단 자금으로 받는다.
  rewardPriceCandidates: {
    def: 300_000,
    min: 10_000,
    max: 100_000_000,
    step: 10_000,
    unit: 'man',
  },
  rewardPricePeek: {
    def: 200_000,
    min: 10_000,
    max: 100_000_000,
    step: 10_000,
    unit: 'man',
  },
  rewardPriceBoost: {
    def: 500_000,
    min: 10_000,
    max: 100_000_000,
    step: 10_000,
    unit: 'man',
  },
  rewardPriceGrowth: {
    def: 2,
    min: 1,
    max: 5,
    step: 0.5,
    unit: 'x',
  },
  rewardDailyCap: {
    def: 5,
    min: 0,
    max: 50,
    step: 1,
  },
  surePrice: {
    def: 2_000_000,
    min: 10_000,
    max: 100_000_000,
    step: 10_000,
    unit: 'man',
  },
  sureDailyCap: {
    def: 3,
    min: 0,
    max: 20,
    step: 1,
  },
  // T-11-375 구단 디비전. 게임(웹)은 표시에만 쓰고, 서버가 랭크 경기 · 디비전 랭킹 · 시즌 마감 때 활성 버전을 바로 읽는다.
  // teamDiv1~7은 다음 디비전으로 올라가는 경계(아마추어 → 세미프로 II → … → 마스터). T-11-510 시즌 2부터 디비전은 RP 사다리
  // 위에서 돌아 경계도 RP다(시즌 1 엘로 레이팅에는 디비전을 보이지 않는다). 바꾸면 다음 경기부터 적용된다.
  teamDiv1: {
    def: 1050,
    min: 500,
    max: 3000,
    step: 5,
  },
  teamDiv2: {
    def: 1200,
    min: 500,
    max: 3000,
    step: 5,
  },
  teamDiv3: {
    def: 1400,
    min: 500,
    max: 3000,
    step: 5,
  },
  teamDiv4: {
    def: 1700,
    min: 500,
    max: 3000,
    step: 5,
  },
  teamDiv5: {
    def: 1800,
    min: 500,
    max: 3000,
    step: 5,
  },
  teamDiv6: {
    def: 1900,
    min: 500,
    max: 3000,
    step: 5,
  },
  teamDiv7: {
    def: 2000,
    min: 500,
    max: 3000,
    step: 5,
  },
  teamDivGuard: {
    def: 30,
    min: 0,
    max: 200,
    step: 5,
  },
  teamDivRewardFrom: {
    def: 2,
    min: 1,
    max: 999,
    step: 1,
  },
  teamDivMinMatches: {
    def: 20,
    min: 0,
    max: 500,
    step: 1,
  },
  // T-11-864a 팀 랭킹 구간(OVR 90 미만 · 90~94 · 95~99 · 100+) · 이번 시즌 루키 탭과 홈 · 팀 화면의 '구간 n위'. 1이면 보인다. 보상은 없다.
  rankGroupsOpen: { def: 1, min: 0, max: 1, step: 1 },
  // T-11-918 첫 시즌 국적 바꾸기(커리어당 한 번, 무료). 기본 1(열림)이고 0이면 선수 정보 고치기에서 국적 칸을 숨긴다. 이미 바꾼 국적은 그대로.
  nationEditOpen: { def: 1, min: 0, max: 1, step: 1 },
  // T-11-839 은퇴 카드 체격 변경권. 기본 0(닫힘)이고 1이면 상품 노출 · 구매 · 편집이 열린다. 닫아도 잔액과 바꾼 체격은 그대로.
  retiredPhysiqueOpen: { def: 0, min: 0, max: 1, step: 1 },
  // T-11-886 끝낸 감독 카드의 성향을 구단 자금으로 바꾸기. 기본 0(닫힘)이고 1이면 열린다. 닫아도 이미 바꾼 성향은 그대로.
  managerStyleOpen: { def: 0, min: 0, max: 1, step: 1 },
  managerStylePrice: {
    def: 3_000_000,
    min: 100_000,
    max: 100_000_000,
    step: 100_000,
    unit: 'man',
  },
  // T-11-850 앱 홈 스타터팩 카드. 0 = 끔, 1 = 정한 기간(starter-pack-rules STARTER_HOME_FROM ~ UNTIL)만, 2 = 기간이 시작된 뒤 계속.
  // 카드 노출만 정한다. 판매 · 계정당 1회 규칙은 그대로이고 상점 · 은퇴 화면 카드와도 무관하다.
  starterHomeCard: { def: 1, min: 0, max: 2, step: 1 },
  // T-11-373 카드 강화(card-enhance.ts). 단계별 확률 · 비용 · 강화 OVR의 모양은 contracts 표에 고정하고, 열기 · 시도권 경기 수 ·
  // 비용 · 확률 배율만 연다. 기본은 열림이고, enhanceOpen = 0이면 시도를 닫는다(이미 올린 단계의 효과는 그대로).
  enhanceOpen: {
    def: 1,
    min: 0,
    max: 1,
    step: 1,
  },
  // T-11-1001 집중 훈련(카드 강화 새 방식, focus-training.ts). 1이면 서버의 강화 조회 · 판정이 새 방식으로 바뀌고 옛 강화 주소는 쉰다.
  // 확률 · 코치비 · 확정 횟수는 contracts 표에 고정한다. enhanceOpen = 0이면 새 방식도 시도를 닫는다.
  focusTraining: { def: 0, min: 0, max: 1, step: 1 },
  // T-11-864b 가입 3일 안 홈 '오늘 할 3가지' 단계 카드. 0이면 끈다(보상 없음).
  onboardingOpen: { def: 1, min: 0, max: 1, step: 1 },
  // T-11-898 은퇴 화면 → 팀 다리. 1이면 이번 시즌 팀이 없는 사람의 은퇴 첫 화면에 '이 선수로 내 팀 만들기' 카드를 둔다. 게임 엔진은 읽지 않는다.
  retireTeamBridge: { def: 1, min: 0, max: 1, step: 1 },
  // T-11-825 원정 투어(주간 스쿼드 챌린지). 화면이 나가기 전에는 닫아 둔다. 1이면 도전 · 순위를 받는다.
  tourOpen: {
    def: 0,
    min: 0,
    max: 1,
    step: 1,
  },
  // T-11-834 크리스마스 이벤트. 기간(contracts xmas-rules)은 코드에 있고, 0이면 기간이어도 닫는다(문제가 생겼을 때 끄는 스위치).
  xmasEvent: {
    def: 1,
    min: 0,
    max: 1,
    step: 1,
  },
  // T-11-865 데일리 시드 챌린지(오늘의 커리어). 화면 · 0시 확정이 나가기 전에는 닫아 둔다. 1이면 그날 챌린지를 발행하고 도전을 받는다.
  dailyOpen: {
    def: 0,
    min: 0,
    max: 1,
    step: 1,
  },
  // T-11-860 길드(구단주 모임 · 길드 채팅). 화면이 나가기 전에는 닫아 둔다. 1이면 목록 · 만들기 · 가입 · 채팅을 받는다.
  guildOpen: {
    def: 0,
    min: 0,
    max: 1,
    step: 1,
  },
  // T-11-860e 길드 주간 미션 개인 보상 상한(주당 장수). 단계 보상표(1단계 스카우트 1, 2 · 3단계 리롤 1씩)를 이 안에서 준다.
  guildRewardScout: {
    def: 1,
    min: 0,
    max: 1,
    step: 1,
  },
  guildRewardReroll: {
    def: 2,
    min: 0,
    max: 2,
    step: 1,
  },
  // T-11-860f 길드 추천 카드 노출 실험(신규 로그인 구단주 반씩, 2주). 1이면 켠다. guildOpen이 꺼져 있으면 무시한다.
  guildPromo: {
    def: 0,
    min: 0,
    max: 1,
    step: 1,
  },
  // T-11-950 새 구단주 신규 환영 길드 추천. 1이면 길드에 없고 첫 구단주 팀을 만든 지 guildWelcomeDays일 안인 구단주 홈에 길드 카드를
  // 보이고, 누르면 찾기 화면을 '신규 환영만'으로 연다. guildOpen이 꺼져 있으면 무시한다. guildPromo 실험 대상(A · B군)은 실험이 정한다.
  // T-11-981 2면 카드가 추천 길드 한 곳과 '바로 가입' 버튼을 보이고 노출을 줄인다(하루 3번 · 닫으면 3일 · 모두 7일).
  // 2를 모르는 옛 앱은 범위에 맞춰 1(옛 카드)로 읽는다.
  guildWelcome: {
    def: 0,
    min: 0,
    max: 2,
    step: 1,
  },
  // T-11-950 신규 환영 길드 추천 대상 일수(첫 구단주 팀을 만든 뒤).
  guildWelcomeDays: {
    def: 7,
    min: 1,
    max: 30,
    step: 1,
  },
  // T-11-860i 길드 오픈 첫 주 예외. 첫 주 월요일 KST 날짜(YYYYMMDD)와 가입 마감 KST 시각(YYYYMMDDHH). 둘 다 있어야 켜진다.
  // 그 주에는 마감 전에 가입한 길드원의 기여를 '그 주 시작 전 가입 · 3일' 규칙 없이 인정한다(contracts/guild guildLaunchRule).
  guildLaunchWeek: {
    def: 0,
    min: 0,
    max: 20991231,
    step: 1,
  },
  guildLaunchJoinBy: {
    def: 0,
    min: 0,
    max: 2099123123,
    step: 1,
  },
  // T-11-927 오래(14일 넘게) 접속하지 않은 길드원 자리 정리. 1이면 공개 길드 페이지에 미접속 표시를 싣고 정리 요청을 받는다.
  guildTidyOpen: {
    def: 0,
    min: 0,
    max: 1,
    step: 1,
  },
  // T-11-928 길드 레벨 정산. 1이면 월요일 마감 뒤 cron이 길드 경험치 · 주간 점수 · 순위를 굳히고 응답에 레벨을 싣는다.
  guildLevel: {
    def: 0,
    min: 0,
    max: 1,
    step: 1,
  },
  // T-11-928 주간 길드 순위 공개. 1이면 순위 API와 순위 탭이 열린다(guildLevel이 0이면 무시).
  guildRank: {
    def: 0,
    min: 0,
    max: 1,
    step: 1,
  },
  enhanceCostScale: {
    def: 1,
    min: 0.1,
    max: 10,
    step: 0.05,
    unit: 'x',
  },
  enhanceRateScale: {
    def: 1,
    min: 0.5,
    max: 1.5,
    step: 0.01,
    unit: 'x',
  },
  // T-11-864c 첫 팀을 만든 뒤 rookieEnhanceDays일 동안 강화 +1~+4 시도 비용에 곱하는 배율(로그인 구단주, 서버가 계산). 0일이면 끔(기본값, 배포 뒤 운영 도구에서 30으로 켠다).
  // T-11-939 강화 게이지(실패 누적 → 확정 성공). 지금 단계가 enhanceGaugeFrom 이상인 시도에서 실패할 때마다 카드 게이지가
  // enhanceGaugeStep 쌓이고, enhanceGaugeMax에 닿으면 다음 시도는 확정 성공(성공하면 0). Step · Max 중 하나라도 0이면 끔(기본값).
  enhanceGaugeFrom: { def: 5, min: 0, max: 9, step: 1 },
  enhanceGaugeStep: { def: 0, min: 0, max: 100, step: 1 },
  enhanceGaugeMax: { def: 0, min: 0, max: 1000, step: 1 },
  rookieEnhanceDays: { def: 0, min: 0, max: 90, step: 1 },
  rookieEnhanceScale: { def: 0.5, min: 0.1, max: 1, step: 0.05, unit: 'x' },
  // T-11-901 첫 팀을 만든 뒤 rookieLoanDays일 동안 랭크 · 친선 경기의 빈 선발 자리를 이 OVR의 임대 선수로 채운다(서버가 계산).
  // 50(유스 선수와 같음)이면 끔(기본값). 팀 OVR · 매칭 · 판매 · 강화 · 가치 · 시너지에는 넣지 않는다.
  rookieLoanOvr: { def: 50, min: 50, max: 70, step: 1 },
  rookieLoanDays: { def: 30, min: 0, max: 60, step: 1 },
  teamDivReward3: {
    def: 1,
    min: 0,
    max: 20,
    step: 1,
  },
  teamDivReward4: {
    def: 2,
    min: 0,
    max: 20,
    step: 1,
  },
  teamDivReward5: {
    def: 3,
    min: 0,
    max: 20,
    step: 1,
  },
  teamDivReward6: {
    def: 4,
    min: 0,
    max: 20,
    step: 1,
  },
  teamDivReward7: {
    def: 6,
    min: 0,
    max: 20,
    step: 1,
  },
  // T-11-720 앱 시즌 결산 광고 보너스(선수 자금): 이번 계약 연봉의 비율과 하한(만 원). 둘 다 0이면 보너스 칸이 없다.
  adSeasonBonus: {
    def: 0.1,
    min: 0,
    max: 0.5,
    step: 0.01,
    unit: 'pct',
  },
  adSeasonBonusMin: {
    def: 200,
    min: 0,
    max: 2000,
    step: 10,
    unit: 'man',
  },
  // T-11-669 은퇴 화면 실험 비율. 게임 엔진은 읽지 않는다. 앱이 서버 최신 값(latestBalance)을 은퇴 화면에서 바로 읽는다.
  retireExpShare: {
    def: 0,
    min: 0,
    max: 0.5,
    step: 0.05,
    unit: 'pct',
  },
  // T-11-856 은퇴 화면 '다음 선수'. T-11-996부터 끄는 스위치(0이면 끔, 0보다 크면 켬). 옛 앱만 실험 비율로 읽는다.
  // 게임 엔진은 읽지 않는다(은퇴 화면이 latestBalance를 바로 읽는다).
  nextRunExpShare: {
    def: 0,
    min: 0,
    max: 0.5,
    step: 0.05,
    unit: 'pct',
  },
} as const satisfies Record<string, BalanceKnob>;

export type BalanceKey = keyof typeof BALANCE_SPEC;
export const BALANCE_KEYS = Object.keys(BALANCE_SPEC) as BalanceKey[];

/** 이벤트별 등장 가중치 배율(기본 1)과 선택지별 성공 확률 가감(기본 0, `이벤트id:선택지번호`). */
export const EVENT_WEIGHT_RANGE = { min: 0, max: 5 } as const;
export const CHOICE_BONUS_RANGE = { min: -0.5, max: 0.5 } as const;
export const EVENT_ID_PATTERN = /^[a-z0-9-]{1,40}$/;
export const CHOICE_KEY_PATTERN = /^[a-z0-9-]{1,40}:\d{1,2}$/;
/** 버전 메모 최대 길이. */
export const BALANCE_NOTE_MAX = 200;

/** 서버에 저장·전송되는 형태: 기본값과 다른 값만(zod 스키마의 추론 타입과 맞도록 undefined도 허용). */
export type BalanceOverrides = { [K in BalanceKey]?: number | undefined } & {
  eventWeight?: Record<string, number> | undefined;
  choiceBonus?: Record<string, number> | undefined;
};
/** 게임이 읽는 전체 값. */
export type BalanceValues = Record<BalanceKey, number> & {
  eventWeight: Record<string, number>;
  choiceBonus: Record<string, number>;
};

export const clampTo = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function sanitizeMap(
  raw: unknown,
  pattern: RegExp,
  range: { min: number; max: number },
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw))
    if (pattern.test(k) && isNum(v)) out[k] = clampTo(v, range.min, range.max);
  return out;
}

/** 믿을 수 없는 입력(서버 응답·저장)에서 알려진 키의 숫자만 남기고 범위로 자른다. */
export function sanitizeBalance(raw: unknown): BalanceOverrides {
  const out: BalanceOverrides = {};
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const k of BALANCE_KEYS) {
    const v = r[k];
    if (isNum(v)) out[k] = clampTo(v, BALANCE_SPEC[k].min, BALANCE_SPEC[k].max);
  }
  const eventWeight = sanitizeMap(r.eventWeight, EVENT_ID_PATTERN, EVENT_WEIGHT_RANGE);
  const choiceBonus = sanitizeMap(r.choiceBonus, CHOICE_KEY_PATTERN, CHOICE_BONUS_RANGE);
  if (Object.keys(eventWeight).length) out.eventWeight = eventWeight;
  if (Object.keys(choiceBonus).length) out.choiceBonus = choiceBonus;
  return out;
}

export function resolveBalance(overrides: BalanceOverrides = {}): BalanceValues {
  const o = sanitizeBalance(overrides);
  const values = {
    eventWeight: o.eventWeight ?? {},
    choiceBonus: o.choiceBonus ?? {},
  } as BalanceValues;
  for (const k of BALANCE_KEYS) values[k] = o[k] ?? BALANCE_SPEC[k].def;
  return values;
}
