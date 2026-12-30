import { RELEASE_MAX } from './market-value.js';
import { z } from 'zod';
import {
  CareerIdParamSchema,
  CareerPosSchema,
  DetailPosSchema,
  PeakProfileSchema,
} from './careers.js';
import { MARKET_CHART_RANGES, MARKET_TYPES, type MarketType } from './market-value.js';
import { IsoUtcSchema } from './primitives.js';
import {
  ENHANCE_AUTO_CHUNK,
  ENHANCE_AUTO_STOPS,
  ENHANCE_MAX,
  ENHANCE_TIERS,
} from './card-enhance.js';
import { FocusStateSchema, FocusTallySchema } from './focus-training-api.js';
import { FUNDS_ITEMS, type FundsItem } from './cup.js';
import { NATION_BY_CODE } from './nations.js';
import { LEAGUE_BASE, isAmateurClubId, isDefaultClubId } from './club-names.js';

export {
  MARKET_CHART_DAYS,
  MARKET_CHART_RANGES,
  MARKET_TYPES,
  type MarketChartRange,
  type MarketType,
} from './market-value.js';

// T-11-080 이적시장 · 구단 자금 · 방출. 설계: docs/tracking/owner-funds-card-market-plan.md.
// 거래는 지금 팀 시즌(teamSeasonAt) 카드끼리만 한다. 금액은 모두 만 원 단위 정수.

export const MARKET_PER_PAGE = 20;
export const MARKET_SORTS = ['new', 'price', 'ovr'] as const;
export type MarketSort = (typeof MARKET_SORTS)[number];
const MarketTypeSchema = z.enum(
  Object.values(MARKET_TYPES).flat() as [MarketType, ...MarketType[]],
);
export { RELEASE_MAX } from './market-value.js';

const man = z.number().int().min(0);

export const ListingIdSchema = z.string().regex(/^lst_[0-9a-f-]{36}$/);

/** 시장에 보이는 카드. 서버에는 선수 이름이 없다 — 공개한 이름(publicName)만 있다. */
export const MarketCardSchema = z.strictObject({
  careerId: z.string(),
  /** 은퇴 때 굳은 꾸미기 코드. 옛 응답은 커리어 ID로 기본 얼굴을 그린다. */
  look: z.string().nullable().optional(),
  pos: CareerPosSchema,
  dpos: DetailPosSchema.nullable(),
  /** 선수 국적(없으면 기본 국적). 카드 상세에 그린다. */
  nation: z.string().nullable(),
  peak: z.number().int(),
  number: z.number().int().nullable(),
  publicName: z.string().nullable(),
  legendScore: z.number().int(),
  /** 카드 능력치 6개(옛 기록은 null). */
  attrs: PeakProfileSchema.shape.attrs.nullable(),
  /** T-11-164 커리어 유형 id(만들 때 고른 주력 — 스피드스터·윙어 등). 옛 응답에는 없다. */
  type: z.string().nullable().optional(),
  /** T-11-180 키(cm)·몸무게(kg). 체격이 없는 옛 커리어·옛 응답에는 없다. */
  height: z.number().int().optional(),
  weight: z.number().int().optional(),
  /** T-11-211 주발(오른발·왼발·양발, 한국어 저장값). 옛 응답에는 없다. */
  foot: z.string().optional(),
  /** 기준가(만 원). */
  cardValue: man,
  /** 지금까지 팔린 횟수. */
  transfers: z.number().int().min(0),
  season: z.number().int().min(0),
  /** T-11-500 가장 오래 뛴 프로 리그 · 클럽 id(시너지와 같은 기준). 모르면 null, 옛 응답에는 없다. */
  league: z.string().nullable().optional(),
  club: z.string().nullable().optional(),
  /** T-11-373 카드 강화 단계(1~5). 강화하지 않은 카드 · 옛 응답에는 없다. 판매 가격 범위의 기준 가치에 강화 가치가 더해진다. */
  enhance: z.number().int().min(1).max(ENHANCE_MAX).optional(),
});
export type MarketCard = z.infer<typeof MarketCardSchema>;

export const MarketListingSchema = z.strictObject({
  id: ListingIdSchema,
  price: man,
  createdAt: IsoUtcSchema,
  card: MarketCardSchema,
});
export type MarketListing = z.infer<typeof MarketListingSchema>;

/** 서버가 지금 쓰는 시장 수치(운영 도구 밸런스 설정). 화면이 가격 범위·수수료를 미리 보여 준다. */
export const MarketRulesSchema = z.strictObject({
  releaseRate: z.number(),
  feeRate: z.number(),
  priceMin: z.number(),
  priceMax: z.number(),
  /**
   * T-11-1001 집중 훈련(새 방식)이 켜졌을 때만 true로 있다(꺼져 있으면 필드가 없다). 판매 등록 화면이 '팔리면 집중력과 횟수가
   * 사라져요'를 보일지 이 값으로 고른다.
   */
  focusTraining: z.literal(true).optional(),
});
export type MarketRules = z.infer<typeof MarketRulesSchema>;

const PRO_LEAGUES = new Set(LEAGUE_BASE.filter((l) => !l.amateur).map((l) => l.id));

export const MarketListQuerySchema = z.strictObject({
  pos: CareerPosSchema.optional(),
  /** T-11-474 세부 포지션 · 선수 유형(명예의 전당처럼 포지션군 안에서 더 좁힌다). */
  dpos: DetailPosSchema.optional(),
  type: MarketTypeSchema.optional(),
  /** T-11-500 국적 · 가장 오래 뛴 리그 · 클럽(시너지와 같은 기준). 게임에 있는 값만 받는다. */
  nation: z
    .string()
    .refine((c) => NATION_BY_CODE.has(c))
    .optional(),
  league: z
    .string()
    .refine((id) => PRO_LEAGUES.has(id))
    .optional(),
  club: z
    .string()
    .refine((id) => isDefaultClubId(id) && !isAmateurClubId(id))
    .optional(),
  /** T-11-596 카드가 나온 시즌(0 프리시즌). 없으면 모든 시즌. */
  cardSeason: z.coerce.number().int().min(0).max(99).optional(),
  sort: z.enum(MARKET_SORTS).default('new'),
  page: z.coerce.number().int().min(0).max(10).default(0),
});

/** 이번 시즌에 팔린 선수(이적시장 화면의 '방금 이적' 띠). 판 사람·산 사람은 싣지 않는다. */
export const MarketSaleSchema = z.strictObject({
  id: ListingIdSchema,
  price: man,
  soldAt: IsoUtcSchema,
  card: MarketCardSchema,
});
export type MarketSale = z.infer<typeof MarketSaleSchema>;
/** '방금 이적' 띠에 싣는 최근 거래 수. */
export const MARKET_RECENT = 10;

/**
 * GET /v1/market — 열린 등록(T-11-425부터 모든 시즌 카드). 시즌 사이 휴식기면 season null · 빈 목록. 모두에게 같은 응답이라 엣지에
 * 담는다 — 내 등록인지는 화면이 /v1/market/me의 listings와 id로 맞춘다.
 */
/** `GET /v1/market/listings/:id` 열린 등록 하나(라운지 공유에서 구매창을 연다). 없으면 409 LISTING_GONE. */
export const MarketListingResponseSchema = z.strictObject({ listing: MarketListingSchema });
export type MarketListingResponse = z.infer<typeof MarketListingResponseSchema>;
export const MarketListResponseSchema = z.strictObject({
  season: z.number().int().min(0).nullable(),
  items: z.array(MarketListingSchema),
  hasMore: z.boolean(),
  /** 첫 페이지에만 싣는다(다음 페이지는 빈 배열). */
  recent: z.array(MarketSaleSchema),
});
export type MarketListResponse = z.infer<typeof MarketListResponseSchema>;

const FacetSchema = z.strictObject({ id: z.string(), n: z.number().int().min(1) });
/**
 * T-11-500 GET /v1/market/facets — 열린 매물이 있는 국적 · 리그 · 클럽과 매물 수(많은 순). 이적시장의 '국적 · 팀' 시트를 열 때만
 * 부른다. 모두에게 같은 응답이라 엣지에 담는다. 시즌 사이 휴식기면 빈 목록.
 */
export const MarketFacetsResponseSchema = z.strictObject({
  nations: z.array(FacetSchema),
  leagues: z.array(FacetSchema),
  clubs: z.array(FacetSchema),
});
export type MarketFacetsResponse = z.infer<typeof MarketFacetsResponseSchema>;

/** 시세 차트 조회. pos·band를 함께 주면 그 묶음(포지션군 · OVR대), 둘 다 없으면 시장 전체. */
export const MarketChartQuerySchema = z
  .strictObject({
    range: z.enum(MARKET_CHART_RANGES).default('week'),
    pos: CareerPosSchema.optional(),
    band: z.coerce.number().int().min(0).max(100).multipleOf(5).optional(),
  })
  .refine((q) => (q.pos === undefined) === (q.band === undefined), {
    message: 'pos와 band는 함께 보낸다.',
  });
export type MarketChartQuery = z.infer<typeof MarketChartQuerySchema>;

/** 하루치 시세(KST 일자). 비율은 기준가 대비 천분율(1000 = 기준가 그대로), 거래 대금은 만 원. */
export const MarketChartPointSchema = z.strictObject({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  trades: z.number().int().min(1),
  volume: man,
  avg: z.number().int(),
  min: z.number().int(),
  max: z.number().int(),
});
export type MarketChartPoint = z.infer<typeof MarketChartPointSchema>;

/** GET /v1/market/chart — 모두에게 같은 응답이라 엣지에 담는다(1분). 시즌 사이 휴식기면 season null · 빈 배열. */
export const MarketChartResponseSchema = z.strictObject({
  season: z.number().int().min(0).nullable(),
  points: z.array(MarketChartPointSchema),
});
export type MarketChartResponse = z.infer<typeof MarketChartResponseSchema>;

/** GET /v1/market/cards/:careerId/trades — 이 선수가 팔린 기록(최신순). 판 사람·산 사람은 싣지 않는다. */
export const MarketCardTradesResponseSchema = z.strictObject({
  trades: z.array(z.strictObject({ price: man, ratio: z.number().int(), soldAt: IsoUtcSchema })),
});
export type MarketCardTradesResponse = z.infer<typeof MarketCardTradesResponseSchema>;

export const MarketTradeSchema = z.strictObject({
  id: z.string(),
  kind: z.enum(['sold', 'bought', 'released']),
  /** 판매는 받은 돈(가격 − 수수료), 영입은 낸 돈, 방출은 받은 자금. */
  amount: man,
  at: IsoUtcSchema,
  card: z.strictObject({
    careerId: z.string(),
    pos: CareerPosSchema,
    peak: z.number().int(),
    number: z.number().int().nullable(),
    publicName: z.string().nullable(),
  }),
});
export type MarketTrade = z.infer<typeof MarketTradeSchema>;

/** 구단 자금으로 산 것 하나(리롤권 · 광고 대신 받은 보상). 거래(trades)와 따로 둬 옛 앱이 모르는 줄을 그리다 깨지지 않게 한다. */
export const FundsSpendSchema = z.strictObject({
  id: z.string(),
  item: z.enum(FUNDS_ITEMS as unknown as [FundsItem, ...FundsItem[]]),
  amount: man,
  at: IsoUtcSchema,
});
export type FundsSpend = z.infer<typeof FundsSpendSchema>;

/**
 * T-11-823 랭크 경기 수입 줄의 id 머리. 옛 앱이 모르는 kind 대신 bonus로 보내고 id를 `match:<한국 날짜>:<경기 수>`로 준다
 * (하루치를 한 줄로 묶는다).
 */
export const FUNDS_MATCH_ID = 'match:';
/** 랭크 경기 수입 줄이면 그날 경기 수, 아니면 null. */
export const fundsMatchCount = (id: string): number | null =>
  id.startsWith(FUNDS_MATCH_ID) ? Number(id.split(':')[2]) || 0 : null;

/** T-11-825 원정 투어 대전료 줄의 id 머리(`tour:<주>:<경기 번호>`). 랭크 경기 수입처럼 bonus로 보낸다. */
export const FUNDS_TOUR_ID = 'tour:';
/** 원정 투어 대전료 줄이면 경기 번호, 아니면 null. */
export const fundsTourStage = (id: string): number | null =>
  id.startsWith(FUNDS_TOUR_ID) ? Number(id.split(':')[2]) || 0 : null;

/** 자금 내역 한 줄(GET /v1/market/funds/history). amount는 잔액 변화(받으면 +, 쓰면 −). */
export const FundsHistoryEntrySchema = z.strictObject({
  id: z.string(),
  kind: z.enum(['released', 'bonus', 'sold', 'bought', 'spent']),
  /** spent일 때 산 것. */
  item: z.enum(FUNDS_ITEMS as unknown as [FundsItem, ...FundsItem[]]).nullable(),
  amount: z.number().int(),
  /** sold일 때 뗀 수수료. */
  fee: man.nullable(),
  at: IsoUtcSchema,
  card: MarketTradeSchema.shape.card.nullable(),
});
export type FundsHistoryEntry = z.infer<typeof FundsHistoryEntrySchema>;

export const FundsHistoryQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(0).max(1000).default(0),
});

/** GET /v1/market/funds/history — 구단 자금 내역(최근 순, 페이지)과 지금까지 출처별 합. */
export const FundsHistoryResponseSchema = z.strictObject({
  balance: man,
  totals: z.strictObject({
    /** 방출로 받은 자금. */
    released: man,
    /** T-11-163 은퇴 장려금으로 받은 자금. */
    bonus: man,
    /** 판매로 받은 자금(수수료 뺀 값). */
    sold: man,
    /** 영입에 쓴 자금. */
    bought: man,
    /** 리롤권 · 광고 대신 받은 보상에 쓴 자금. */
    spent: man,
    /** T-11-823 랭크 경기로 받은 자금(중계권료 + 승리 수당). 배포 전 응답엔 없다. */
    matchIncome: man.optional(),
  }),
  items: z.array(FundsHistoryEntrySchema),
  hasMore: z.boolean(),
});
export type FundsHistoryResponse = z.infer<typeof FundsHistoryResponseSchema>;

/** GET /v1/market/funds — 구단주 화면 요약용 구단 자금 · 구단 가치(이적시장 화면은 /v1/market/me). */
export const MarketFundsResponseSchema = z.strictObject({ balance: man, clubValue: man });
export type MarketFundsResponse = z.infer<typeof MarketFundsResponseSchema>;

/** GET /v1/market/me — 내 자금 · 구단 가치 · 열린 등록 · 최근 거래. */
export const MarketMeResponseSchema = z.strictObject({
  season: z.number().int().min(0).nullable(),
  balance: man,
  /** 구단 가치 = 자금 + 내가 가진 카드의 기준가 합(T-11-109). */
  clubValue: man,
  listings: z.array(MarketListingSchema),
  trades: z.array(MarketTradeSchema),
  /** T-11-153 구단 자금으로 산 것(최근 순). 자금 내역에 거래와 시각순으로 섞어 그린다. */
  spends: z.array(FundsSpendSchema),
  /** 오늘(한국 시각) 남은 영입 수. */
  /** 오늘(KST) 영입한 수. T-11-474 하루 영입 제한은 없앴고 화면 통계로만 쓴다. */
  boughtToday: z.number().int().min(0),
  rules: MarketRulesSchema,
});
export type MarketMeResponse = z.infer<typeof MarketMeResponseSchema>;

export const CreateListingBodySchema = z.strictObject({
  careerId: CareerIdParamSchema,
  price: z.number().int().min(1),
});
export type CreateListingBody = z.infer<typeof CreateListingBodySchema>;
export const CreateListingResponseSchema = z.strictObject({ listing: MarketListingSchema });
export type CreateListingResponse = z.infer<typeof CreateListingResponseSchema>;

/** 구매는 화면에서 본 가격을 함께 보낸다 — 그 사이 값이 바뀌었으면 사지 않는다. */
export const BuyListingBodySchema = z.strictObject({ price: z.number().int().min(1) });
export type BuyListingBody = z.infer<typeof BuyListingBodySchema>;
export const BuyListingResponseSchema = z.strictObject({ balance: man });
export type BuyListingResponse = z.infer<typeof BuyListingResponseSchema>;

/** T-11-188 선수 잠금. 잠긴 선수는 내놓거나 방출할 수 없다. */
export const CardLockBodySchema = z.strictObject({
  careerId: CareerIdParamSchema,
  locked: z.boolean(),
});
export type CardLockBody = z.infer<typeof CardLockBodySchema>;
export const CardLockResponseSchema = z.strictObject({ locked: z.boolean() });

const enhanceLevelSchema = z.number().int().min(0).max(ENHANCE_MAX);

/** T-11-373 카드 강화 수치(운영 도구 밸런스의 활성 버전). 화면이 확률 · 비용을 card-enhance.ts로 그린다. */
export const EnhanceRulesSchema = z.strictObject({
  open: z.boolean(),
  costScale: z.number(),
  rateScale: z.number(),
  /** T-11-864c 새 구단주 강화 할인(첫 팀 뒤 기간 안인 로그인 구단주에게만). until 전까지 +1~+4 시도 비용 × scale. */
  rookie: z.strictObject({ until: z.string(), scale: z.number() }).optional(),
  /** T-11-939 강화 게이지 규칙(켜졌을 때만). from 이상 단계의 실패마다 step, max에 닿으면 다음 시도 확정 성공. */
  gauge: z
    .strictObject({
      from: z.number().int(),
      step: z.number().positive(),
      max: z.number().positive(),
    })
    .optional(),
});

/** 카드 하나의 강화 상태. */
export const EnhanceCardStateSchema = z.strictObject({
  level: enhanceLevelSchema,
  fails: z.number().int().min(0),
  tier: z.enum(ENHANCE_TIERS),
  /** T-11-939 강화 게이지(게이지가 켜졌을 때만). */
  gauge: z.number().min(0).optional(),
});

/** GET /v1/cards/:careerId/enhance — 강화 창을 열 때 한 번. 그 카드 상태 · 잔액 · 수치. */
export const EnhanceStateResponseSchema = z.strictObject({
  rules: EnhanceRulesSchema,
  card: EnhanceCardStateSchema,
  balance: z.number().int(),
  /**
   * T-11-1001 집중 훈련(새 방식)이 켜졌을 때만 있다. 화면은 저장된 밸런스가 아니라 이 값이 있는지로 새 화면 / 지금 화면을 고른다.
   * 있을 때 rules.open은 늘 false다(새 방식을 모르는 옛 화면이 '쉬고 있어요'로 멈춘다).
   */
  focus: FocusStateSchema.optional(),
});
export type EnhanceStateResponse = z.infer<typeof EnhanceStateResponseSchema>;

/** T-11-758 표시 확률 하나에 모인 실제 결과. */
export const EnhanceStatsRowSchema = z.strictObject({
  /** 그때 화면에 보여 준 성공 확률(만분율). */
  rateBp: z.number().int().min(0).max(10_000),
  attempts: z.number().int().nonnegative(),
  success: z.number().int().nonnegative(),
});
export type EnhanceStatsRow = z.infer<typeof EnhanceStatsRowSchema>;

/**
 * T-11-758 GET /v1/card-enhance/stats — 최근 강화 시도를 표시 확률별로 묶은 실제 성공 수. 누구에게나 같은 응답이고 세션을 읽지 않는다.
 * 시도가 적은 확률은 rows에서 빠지지만 attempts(전체 시도 수)에는 들어 있다.
 */
export const EnhanceStatsResponseSchema = z.strictObject({
  generatedAt: z.string(),
  attempts: z.number().int().nonnegative(),
  /** 집계한 시도 가운데 가장 오래된 시각(UTC ISO). 기록이 없으면 null. */
  since: z.string().nullable(),
  /** 표시 확률이 높은 순. */
  rows: z.array(EnhanceStatsRowSchema),
  /** T-11-1001 새 방식 시도의 대성공 · 확정 성공(기록이 있을 때만). rows의 success는 대성공을 합친 값이다. */
  focus: FocusTallySchema.optional(),
});
export type EnhanceStatsResponse = z.infer<typeof EnhanceStatsResponseSchema>;

/** T-11-938 내 강화 기록 한 단계(시도 전 단계 from → from + 1). */
export const EnhanceMineStepSchema = z.strictObject({
  from: z.number().int().min(0),
  tries: z.number().int().nonnegative(),
  success: z.number().int().nonnegative(),
  /** 시도마다 화면에 보여 준 성공 확률(만분율)의 합. 10000으로 나누면 표시 확률대로였을 때 기대 성공 수. */
  expectedBp: z.number().int().nonnegative(),
});
export type EnhanceMineStep = z.infer<typeof EnhanceMineStepSchema>;

/**
 * T-11-938 GET /v1/card-enhance/mine — 로그인한 구단주 본인의 강화 시도 요약(card_enhance_log, 11-05부터). 팔거나 은퇴한 카드의
 * 시도도 들어간다. 사람마다 다른 응답이라 엣지에 담지 않는다.
 */
export const EnhanceMineResponseSchema = z.strictObject({
  tries: z.number().int().nonnegative(),
  success: z.number().int().nonnegative(),
  expectedBp: z.number().int().nonnegative(),
  /** 쓴 구단 자금 합(만 원). */
  spent: z.number().int().nonnegative(),
  /** 첫 시도 시각(UTC ISO). 기록이 없으면 null. */
  since: z.string().nullable(),
  /** 시도 전 단계가 낮은 순. */
  steps: z.array(EnhanceMineStepSchema),
  /** T-11-1001 새 방식 시도의 대성공 · 확정 성공(기록이 있을 때만). */
  focus: FocusTallySchema.optional(),
});
export type EnhanceMineResponse = z.infer<typeof EnhanceMineResponseSchema>;

/**
 * POST /v1/cards/:careerId/enhance — 화면에서 본 단계 · 실패 수 · 비용 · 확률(만분율)을 함께 보낸다. 그 사이 다른 기기에서
 * 강화했거나 운영 수치가 바뀌어 다르면 409(ENHANCE_STALE). 같은 시도의 재시도는 Idempotency-Key를 그대로 보내 한 번만 판정 · 차감한다.
 */
export const EnhanceBodySchema = z.strictObject({
  level: enhanceLevelSchema,
  fails: z.number().int().min(0),
  cost: man,
  rateBp: z.number().int().min(0).max(10_000),
  downBp: z.number().int().min(0).max(10_000),
  /** T-11-939 화면이 본 게이지(게이지가 켜졌을 때만 보낸다. 옛 화면은 보내지 않는다). */
  gauge: z.number().min(0).optional(),
});
export type EnhanceBody = z.infer<typeof EnhanceBodySchema>;

export const EnhanceResponseSchema = z.strictObject({
  success: z.boolean(),
  from: enhanceLevelSchema,
  to: enhanceLevelSchema,
  cost: man,
  balance: z.number().int(),
  /** 시도 뒤 카드 상태. */
  card: EnhanceCardStateSchema,
  /** T-11-939 게이지가 가득 차 확정 성공한 시도면 true(그 밖에는 생략). */
  sure: z.literal(true).optional(),
  /** 이 시도로 새로 받은 칭호(없으면 생략). */
  titles: z.array(z.string()).optional(),
});
export type EnhanceResponse = z.infer<typeof EnhanceResponseSchema>;

/**
 * T-11-679 POST /v1/cards/:careerId/enhance/auto — 목표 단계(target)까지, 쓸 금액 상한(budget, 만 원) 안에서 서버가 연달아
 * 시도한다. 본 단계 · 실패 수가 지금과 다르면 409(ENHANCE_STALE). 같은 요청의 재시도는 같은 Idempotency-Key로 보내 한 번만 판정한다.
 */
export const EnhanceAutoBodySchema = z.strictObject({
  level: enhanceLevelSchema,
  fails: z.number().int().min(0),
  target: z.number().int().min(1).max(ENHANCE_MAX),
  budget: z.number().int().min(1).max(1e13),
  /** T-11-939 화면이 본 게이지(게이지가 켜졌을 때만). */
  gauge: z.number().min(0).optional(),
});
export type EnhanceAutoBody = z.infer<typeof EnhanceAutoBodySchema>;

export const EnhanceAutoTrySchema = z.strictObject({
  success: z.boolean(),
  from: enhanceLevelSchema,
  to: enhanceLevelSchema,
  cost: man,
  /** T-11-939 게이지로 확정 성공한 시도면 true. */
  sure: z.literal(true).optional(),
});
export type EnhanceAutoTry = z.infer<typeof EnhanceAutoTrySchema>;

export const EnhanceAutoResponseSchema = z.strictObject({
  /** 이번 요청에서 굴린 시도(차례대로). */
  tries: z.array(EnhanceAutoTrySchema).max(ENHANCE_AUTO_CHUNK),
  /** 이번 요청에서 쓴 자금(만 원). */
  spent: man,
  balance: z.number().int(),
  card: EnhanceCardStateSchema,
  stop: z.enum(ENHANCE_AUTO_STOPS),
  titles: z.array(z.string()).optional(),
});
export type EnhanceAutoResponse = z.infer<typeof EnhanceAutoResponseSchema>;
export type CardLockResponse = z.infer<typeof CardLockResponseSchema>;

export const ReleaseCardsBodySchema = z.strictObject({
  careerIds: z.array(CareerIdParamSchema).min(1).max(RELEASE_MAX),
});
export type ReleaseCardsBody = z.infer<typeof ReleaseCardsBodySchema>;
export const ReleaseCardsResponseSchema = z.strictObject({
  released: z.number().int().min(0),
  amount: man,
  balance: man,
});
export type ReleaseCardsResponse = z.infer<typeof ReleaseCardsResponseSchema>;

export const SaleCeilingResponseSchema = z.strictObject({
  ceilingBase: z.number().int().nonnegative(),
});
export type SaleCeilingResponse = z.infer<typeof SaleCeilingResponseSchema>;
