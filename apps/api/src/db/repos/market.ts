import {
  MARKET_PER_PAGE,
  MARKET_RECENT,
  type MarketSale,
  resolveBalance,
  type MarketChartPoint,
  type MarketFacetsResponse,
  type MarketListing,
  type MarketRules,
  type MarketSort,
  type MarketTrade,
  type MarketType,
} from '@offside/contracts';
import { enhanceValueSql, tradeValue } from '@offside/contracts/card-enhance';
import { CARD_VALUE_FLOOR, marketRatio } from '@offside/contracts/market-value';
import { DEFAULT_NATION } from '@offside/contracts/nations';
import type { DetailPos, PosGroup } from '@offside/contracts/positions';
import { and, asc, desc, eq, gte, isNotNull, sql } from 'drizzle-orm';
import { readSnapshotJson } from '../../careerSnapshots.js';
import { boundValueRows } from '../../plausibility.js';
import { retireAtOf } from '@offside/contracts/service-seasons';
import { saleCeilingBase, type ValueRow } from '@offside/contracts/market-value';
import type { Bindings } from '../../env.js';
import { displayBodyColumns } from '../displayBody.js';
import type { Db } from '../client.js';
import { getActiveBalance } from './balance.js';
import { FOCUS_CLEAR, focusGuardAfter, liveRunSql } from './focusTraining.js';
import { eventNotificationStatements } from '../../push/events.js';
import { bodyOf, peakOf } from './ownerTeams.js';
import {
  cards,
  careers,
  careerSeasons,
  marketDaily,
  marketListings,
  ownerFundLedger,
  ownerFunds,
} from '../schema.js';
import { cardPublicName } from '../cardName.js';

// T-11-080 이적시장 · 구단 자금 · 방출. 설계: docs/tracking/owner-funds-card-market-plan.md 5~7절.
// 쓰기는 D1 batch(한 트랜잭션)로 묶고, "이번 요청이 이겼는가"는 첫 문장의 조건부 UPDATE가 남긴 표식으로 판정한다.

/** 운영 도구 밸런스 설정의 이적시장 수치(활성 버전, 없으면 기본값). */
export async function marketRules(db: Db): Promise<MarketRules> {
  const b = resolveBalance((await getActiveBalance(db))?.values);
  return {
    releaseRate: b.marketReleaseRate,
    feeRate: b.marketFeeRate,
    priceMin: b.marketPriceMin,
    priceMax: b.marketPriceMax,
    ...(b.focusTraining >= 1 ? { focusTraining: true as const } : {}),
  };
}

const cardCols = {
  careerId: cards.careerId,
  pos: cards.pos,
  dpos: cards.dpos,
  nation: cards.nation,
  peak: cards.peak,
  number: cards.number,
  publicName: cardPublicName,
  look: careers.look,
  legendScore: cards.legendScore,
  peakProfile: cards.peakProfile,
  type: careers.type,
  foot: careers.foot,
  ...displayBodyColumns,
  cardValue: cards.cardValue,
  transfers: cards.transfers,
  season: cards.serviceSeason,
  mainLeague: careers.mainLeague,
  mainClub: careers.mainClub,
  enhance: cards.enhance,
};
const listingCols = {
  id: marketListings.id,
  price: marketListings.price,
  createdAt: marketListings.createdAt,
  ...cardCols,
};
type ListingRow = {
  id: string;
  price: number;
  createdAt: string;
} & { [K in keyof typeof cardCols]: unknown };

const toListing = (r: ListingRow): MarketListing => ({
  id: r.id,
  price: r.price,
  createdAt: r.createdAt,
  card: {
    careerId: r.careerId as string,
    ...(r.look ? { look: r.look as string } : {}),
    pos: r.pos as PosGroup,
    dpos: (r.dpos as MarketListing['card']['dpos']) ?? null,
    nation: (r.nation as string | null) ?? null,
    peak: r.peak as number,
    number: (r.number as number | null) ?? null,
    publicName: (r.publicName as string | null) ?? null,
    legendScore: r.legendScore as number,
    attrs: peakOf(r.peakProfile as string | null)?.attrs ?? null,
    type: (r.type as string | null) ?? null,
    ...(r.foot ? { foot: r.foot as string } : {}),
    ...bodyOf(r as { height: number | null; weight: number | null }),
    cardValue: (r.cardValue as number | null) ?? 0,
    transfers: r.transfers as number,
    season: r.season as number,
    league: (r.mainLeague as string | null) || null,
    club: (r.mainClub as string | null) || null,
    // T-11-373 강화한 카드만 단계를 싣는다.
    ...(r.enhance ? { enhance: r.enhance as number } : {}),
  },
});

const notHidden = sql`coalesce(${careers.hidden}, 0) = 0`;
const availableListing = and(
  eq(marketListings.status, 'open'),
  eq(cards.ownerId, marketListings.sellerId),
  notHidden,
);

/** 열린 등록 한 페이지(하나 더 읽어 다음 페이지가 있는지 본다). T-11-425부터 모든 시즌 카드를 함께 본다. */
/** 열린 등록 하나. 팔렸거나 내렸으면 null. */
export async function openListing(db: Db, id: string): Promise<MarketListing | null> {
  const [row] = await db
    .select(listingCols)
    .from(marketListings)
    .innerJoin(cards, eq(cards.careerId, marketListings.careerId))
    .leftJoin(careers, eq(careers.id, marketListings.careerId))
    .where(and(eq(marketListings.id, id), availableListing))
    .limit(1);
  return row ? toListing(row) : null;
}

export async function listOpenListings(
  db: Db,
  q: {
    pos?: PosGroup | undefined;
    dpos?: DetailPos | undefined;
    type?: MarketType | undefined;
    nation?: string | undefined;
    league?: string | undefined;
    club?: string | undefined;
    cardSeason?: number | undefined;
    sort: MarketSort;
    page: number;
  },
): Promise<{ items: MarketListing[]; hasMore: boolean }> {
  const rows = await db
    .select(listingCols)
    .from(marketListings)
    .innerJoin(cards, eq(cards.careerId, marketListings.careerId))
    .leftJoin(careers, eq(careers.id, marketListings.careerId))
    .where(
      and(
        availableListing,
        q.pos ? eq(cards.pos, q.pos) : undefined,
        // T-11-474 세부 포지션 · 유형도 열린 등록만 훑으니 따로 인덱스를 두지 않는다.
        q.dpos ? eq(cards.dpos, q.dpos) : undefined,
        q.type ? eq(careers.type, q.type) : undefined,
        // T-11-500 국적 · 가장 오래 뛴 리그 · 클럽도 같다. 대한민국은 국적을 비워 둔 카드가 많아 기본 국적으로 센다.
        q.nation ? sql`coalesce(${cards.nation}, ${DEFAULT_NATION}) = ${q.nation}` : undefined,
        q.league ? eq(careers.mainLeague, q.league) : undefined,
        q.club ? eq(careers.mainClub, q.club) : undefined,
        // T-11-596 카드가 나온 시즌. 열린 등록만 훑는 조건이라 위와 같이 인덱스를 따로 두지 않는다.
        q.cardSeason === undefined ? undefined : eq(cards.serviceSeason, q.cardSeason),
      ),
    )
    // T-11-180 OVR 순은 카드 쪽 값이라 인덱스로 받치지 못한다. 열린 등록(2026-10 운영 약 1,600건)만 정렬하고,
    // 첫 페이지는 엣지 캐시를 탄다.
    .orderBy(
      ...(q.sort === 'price'
        ? [asc(marketListings.price), desc(marketListings.createdAt)]
        : q.sort === 'ovr'
          ? [desc(cards.peak), asc(marketListings.price), desc(marketListings.createdAt)]
          : [desc(marketListings.createdAt)]),
    )
    .limit(MARKET_PER_PAGE + 1)
    .offset(q.page * MARKET_PER_PAGE);
  return {
    items: rows.slice(0, MARKET_PER_PAGE).map(toListing),
    hasMore: rows.length > MARKET_PER_PAGE,
  };
}

/**
 * T-11-500 열린 매물이 있는 국적 · 리그 · 클럽과 매물 수(많은 순). 열린 매물(2026-10 운영 약 2,200건)을 세 번 훑는 집계라
 * 엣지 캐시 뒤에서만 부른다.
 */
export async function marketFacets(db: Db): Promise<MarketFacetsResponse> {
  const count = sql<number>`count(*)`;
  const nation = sql<string>`coalesce(${cards.nation}, ${DEFAULT_NATION})`;
  const [nations, leagues, clubs] = await Promise.all([
    db
      .select({ id: nation, n: count })
      .from(marketListings)
      .innerJoin(cards, eq(cards.careerId, marketListings.careerId))
      .leftJoin(careers, eq(careers.id, marketListings.careerId))
      .where(availableListing)
      .groupBy(nation)
      .orderBy(desc(count)),
    db
      .select({ id: careers.mainLeague, n: count })
      .from(marketListings)
      .innerJoin(cards, eq(cards.careerId, marketListings.careerId))
      .innerJoin(careers, eq(careers.id, marketListings.careerId))
      .where(and(availableListing, sql`coalesce(${careers.mainLeague}, '') <> ''`))
      .groupBy(careers.mainLeague)
      .orderBy(desc(count)),
    db
      .select({ id: careers.mainClub, n: count })
      .from(marketListings)
      .innerJoin(cards, eq(cards.careerId, marketListings.careerId))
      .innerJoin(careers, eq(careers.id, marketListings.careerId))
      .where(and(availableListing, sql`coalesce(${careers.mainClub}, '') <> ''`))
      .groupBy(careers.mainClub)
      .orderBy(desc(count)),
  ]);
  const facet = (r: { id: string | null; n: number }) => ({ id: r.id ?? '', n: Number(r.n) });
  return { nations: nations.map(facet), leagues: leagues.map(facet), clubs: clubs.map(facet) };
}

/** 최근에 팔린 선수(최신순, 모든 시즌 카드). market_listings_sold_idx가 받친다. */
export async function recentSales(db: Db): Promise<MarketSale[]> {
  const rows = await db
    .select({ ...listingCols, soldAt: marketListings.closedAt })
    .from(marketListings)
    .innerJoin(cards, eq(cards.careerId, marketListings.careerId))
    .leftJoin(careers, eq(careers.id, marketListings.careerId))
    .where(and(eq(marketListings.status, 'sold'), notHidden))
    .orderBy(desc(marketListings.closedAt))
    .limit(MARKET_RECENT);
  return rows.map((r) => {
    const { id, price, card } = toListing(r);
    return { id, price, card, soldAt: r.soldAt as string };
  });
}

/** 한 등록(카드 포함). 열려 있지 않아도 돌려준다. */
export async function getListing(db: Db, id: string) {
  const [row] = await db
    .select({
      ...listingCols,
      status: marketListings.status,
      sellerId: marketListings.sellerId,
      hidden: sql<number>`coalesce(${careers.hidden}, 0)`,
    })
    .from(marketListings)
    .innerJoin(cards, eq(cards.careerId, marketListings.careerId))
    .leftJoin(careers, eq(careers.id, marketListings.careerId))
    .where(eq(marketListings.id, id));
  return row && { ...row, listing: toListing(row) };
}

/** 등록할 카드: 내가 가진 카드 + 키운 사람·숨김 + 열린 등록 여부. */
export async function cardForListing(db: Db, careerId: string) {
  const [row] = await db
    .select({
      ownerId: cards.ownerId,
      peak: cards.peak,
      snapshotKey: careers.snapshotKey,
      snapshotJson: careers.snapshotJson,
      season: cards.serviceSeason,
      cardValue: cards.cardValue,
      enhance: cards.enhance,
      locked: cards.locked,
      manager: cards.manager,
      hidden: sql<number>`coalesce(${careers.hidden}, 0)`,
      openListing: marketListings.id,
    })
    .from(cards)
    .leftJoin(careers, eq(careers.id, cards.careerId))
    .leftJoin(
      marketListings,
      and(eq(marketListings.careerId, cards.careerId), eq(marketListings.status, 'open')),
    )
    .where(eq(cards.careerId, careerId));
  return row;
}

/** Only resolve the selected card. Reuse retirement's trusted season bounds. */
export async function listingCeilingBase(
  db: Db,
  env: Pick<Bindings, 'BACKUP'>,
  careerId: string,
  card: NonNullable<Awaited<ReturnType<typeof cardForListing>>>,
) {
  const value = card.cardValue ?? 0;
  const json = await readSnapshotJson(env, card);
  if (!json) return value;
  const snapshot = JSON.parse(json) as { career?: (ValueRow & { year: number })[] };
  if (!Array.isArray(snapshot.career)) return value;
  const s = careerSeasons;
  const rows = await db
    .select({
      year: s.year,
      age: s.age,
      league: s.league,
      clubId: s.clubId,
      ovr: s.ovr,
      mil: s.mil,
    })
    .from(s)
    .where(eq(s.careerId, careerId));
  const verified = boundValueRows(
    snapshot.career,
    rows.map((r) => ({ ...r, mil: !!r.mil })),
    retireAtOf(card.season),
  );
  return saleCeilingBase(verified, card.peak, value);
}

/** T-11-145 이 선수들 중 시장에 내놓은(열린 매물) 수.
 * T-11-268 열린 매물의 선수 인덱스(부분 유니크)로 고정 — 플래너가 status 인덱스를 골라 열린 매물 전체(운영 1,600행)를 훑었다. */
export async function countOpenListingsAmong(
  db: Db,
  careerIds: readonly string[],
): Promise<number> {
  if (!careerIds.length) return 0;
  const row = await db.$client
    .prepare(
      `SELECT count(*) AS n FROM market_listings INDEXED BY market_listings_open_card_unique WHERE status = 'open' AND career_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(careerIds))
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export async function countBuysSince(db: Db, buyerId: string, sinceIso: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(marketListings)
    .where(and(eq(marketListings.buyerId, buyerId), gte(marketListings.closedAt, sinceIso)));
  return row?.n ?? 0;
}

export async function fundsOf(db: Db, profileId: string): Promise<number> {
  const [row] = await db
    .select({ balance: ownerFunds.balance })
    .from(ownerFunds)
    .where(eq(ownerFunds.profileId, profileId));
  return row?.balance ?? 0;
}

/**
 * 구단 가치에 더하는 선수 몫: 가진 카드의 기준가(없으면 방출 지급과 같이 CARD_VALUE_FLOOR). T-11-109 전에는 직접 키운
 * 선수를 은퇴 가치로 셌는데, 방출 지급이 기준가로 바뀌어(T-11-104) 같은 기준으로 맞춘다. T-11-650 강화한 카드는 판매가 범위와
 * 같은 강화 가치(tradeValue)를 더한다.
 */
const ENHANCE_VALUE = sql.raw(enhanceValueSql('enhance'));
async function ownedCardsValue(db: Db, profileId: string): Promise<number> {
  const [row] = await db
    .select({
      v: sql<number>`coalesce(sum(coalesce(${cards.cardValue}, ${CARD_VALUE_FLOOR}) + ${ENHANCE_VALUE}), 0)`,
    })
    .from(cards)
    .where(eq(cards.ownerId, profileId));
  return row?.v ?? 0;
}

/** 구단 자금과 구단 가치(자금 + 내가 가진 카드 몫). */
export async function marketFunds(db: Db, profileId: string) {
  const [balance, owned] = await Promise.all([
    fundsOf(db, profileId),
    ownedCardsValue(db, profileId),
  ]);
  return { balance, clubValue: balance + owned };
}

export async function myOpenListings(db: Db, sellerId: string): Promise<MarketListing[]> {
  const rows = await db
    .select(listingCols)
    .from(marketListings)
    .innerJoin(cards, eq(cards.careerId, marketListings.careerId))
    .leftJoin(careers, eq(careers.id, marketListings.careerId))
    .where(and(eq(marketListings.sellerId, sellerId), eq(marketListings.status, 'open')))
    .orderBy(desc(marketListings.createdAt));
  return rows.map(toListing);
}

export const TRADES = 30;
const tradeCard = {
  careerId: cards.careerId,
  pos: cards.pos,
  peak: cards.peak,
  number: cards.number,
  publicName: cardPublicName,
};

/** 최근 판매·영입·방출(각각 최근 TRADES건을 읽어 시각순으로 합친다). */
export async function myTrades(db: Db, profileId: string): Promise<MarketTrade[]> {
  const sold = and(eq(marketListings.sellerId, profileId), eq(marketListings.status, 'sold'));
  const [s, b, r] = await db.batch([
    db
      .select({
        id: marketListings.id,
        price: marketListings.price,
        fee: marketListings.fee,
        at: marketListings.closedAt,
        ...tradeCard,
      })
      .from(marketListings)
      .innerJoin(cards, eq(cards.careerId, marketListings.careerId))
      .leftJoin(careers, eq(careers.id, marketListings.careerId))
      .where(sold)
      .orderBy(desc(marketListings.closedAt))
      .limit(TRADES),
    db
      .select({
        id: marketListings.id,
        price: marketListings.price,
        fee: marketListings.fee,
        at: marketListings.closedAt,
        ...tradeCard,
      })
      .from(marketListings)
      .innerJoin(cards, eq(cards.careerId, marketListings.careerId))
      .leftJoin(careers, eq(careers.id, marketListings.careerId))
      .where(and(eq(marketListings.buyerId, profileId), isNotNull(marketListings.closedAt)))
      .orderBy(desc(marketListings.closedAt))
      .limit(TRADES),
    // 방출은 직접 키운 선수만 할 수 있어 키운 사람(careers.profile_id)이 곧 방출한 사람이다.
    db
      .select({
        amount: cards.releasedValue,
        at: cards.releasedAt,
        ...tradeCard,
      })
      .from(cards)
      .innerJoin(careers, eq(careers.id, cards.careerId))
      .where(and(eq(careers.profileId, profileId), isNotNull(cards.releasedAt)))
      .orderBy(desc(cards.releasedAt))
      .limit(TRADES),
  ]);
  const card = (x: {
    careerId: string;
    pos: PosGroup;
    peak: number;
    number: number | null;
    publicName: string | null;
  }) => ({
    careerId: x.careerId,
    pos: x.pos,
    peak: x.peak,
    number: x.number,
    publicName: x.publicName,
  });
  return [
    ...s.map((x) => ({
      id: x.id,
      kind: 'sold' as const,
      amount: x.price - x.fee,
      at: x.at!,
      card: card(x),
    })),
    ...b.map((x) => ({
      id: x.id,
      kind: 'bought' as const,
      amount: x.price,
      at: x.at!,
      card: card(x),
    })),
    ...r.map((x) => ({
      id: `rel_${x.careerId}`,
      kind: 'released' as const,
      amount: x.amount ?? 0,
      at: x.at!,
      card: card(x),
    })),
  ]
    .sort((a, z) => z.at.localeCompare(a.at))
    .slice(0, TRADES);
}

/**
 * 판매 등록. 지금도 내 카드이고 잠기지 않았고 감독이 아니고 열린 등록이 없을 때만 넣는다(그 사이 방출 · 잠금 · 감독 전향되면
 * 0행). 넣었으면 true.
 */
export async function insertListing(
  db: Db,
  l: {
    id: string;
    careerId: string;
    sellerId: string;
    price: number;
    enhance: number;
    /** T-11-1001 새 방식이 켜졌으면 훈련 중인 카드는 넣지 않는다. */
    focusOn: boolean;
    now: string;
  },
): Promise<boolean> {
  // T-11-373 가격 범위를 잰 강화 단계 그대로일 때만 넣는다(그 사이 강화했으면 범위가 바뀐다).
  const res = await db.$client
    .prepare(
      `INSERT OR IGNORE INTO market_listings (id, career_id, seller_id, season, price, enhance, status, created_at)
       SELECT ?, career_id, owner_id, service_season, ?, enhance, 'open', ? FROM cards
       WHERE career_id = ? AND owner_id = ? AND locked = 0 AND manager = 0 AND enhance = ?
         AND NOT ${liveRunSql()}`,
    )
    .bind(
      l.id,
      l.price,
      l.now,
      l.careerId,
      l.sellerId,
      l.enhance,
      focusGuardAfter(l.focusOn, l.now),
    )
    .run();
  return res.meta.changes === 1;
}

/** 내 열린 등록을 내린다. 내렸으면 true. */
export async function cancelListing(db: Db, id: string, sellerId: string, now: string) {
  const res = await db.$client
    .prepare(
      `UPDATE market_listings SET status = 'cancelled', closed_at = ?
       WHERE id = ? AND seller_id = ? AND status = 'open'`,
    )
    .bind(now, id, sellerId)
    .run();
  return res.meta.changes === 1;
}

/**
 * 구매. 1) 등록을 잡고(열려 있고 · 본 가격 그대로 · 내가 판 게 아닐 때) 2) 구매자 출금 3) 판매자 입금 4) 카드 주인을 바꾼다.
 * 2~5는 1이 남긴 표식(buyer_id · closed_at)이 있을 때만 바꾼다. 5) 시세 집계(market_daily)에 한 건 더한다. 잔액이 모자라면 CHECK 위반으로 batch 전체가 되돌아간다.
 * won = 샀다(아니면 이미 팔렸거나 내렸거나 가격이 바뀌었다). balance = 구매 뒤 내 잔액.
 */
export async function buyListing(
  db: Db,
  b: {
    id: string;
    buyerId: string;
    sellerId: string;
    price: number;
    fee: number;
    /** T-11-1001 새 방식이 켜졌으면 횟수 · 옛 게이지도 비운다(집중력은 늘 비운다). */
    focusOn: boolean;
    now: string;
    /** 시세 집계 묶음과 이 거래의 비율(라우트가 이미 읽은 카드로 계산한다). */
    daily: { season: number; posGroup: string; band: number; day: string; ratio: number };
  },
): Promise<{ won: boolean; balance: number }> {
  const d1 = db.$client;
  const won = `EXISTS (SELECT 1 FROM market_listings WHERE id = ? AND buyer_id = ? AND closed_at = ?)`;
  const mark = [b.id, b.buyerId, b.now] as const;
  const results = await d1.batch([
    d1
      .prepare(
        `UPDATE market_listings SET status = 'sold', buyer_id = ?, closed_at = ?, fee = ?
         WHERE id = ? AND status = 'open' AND price = ? AND seller_id <> ?
           AND EXISTS (SELECT 1 FROM cards c WHERE c.career_id = market_listings.career_id
                       AND c.owner_id = market_listings.seller_id)`,
      )
      .bind(b.buyerId, b.now, b.fee, b.id, b.price, b.buyerId),
    d1
      .prepare(
        `UPDATE owner_funds SET balance = balance - ?, updated_at = ? WHERE profile_id = ? AND ${won}`,
      )
      .bind(b.price, b.now, b.buyerId, ...mark),
    // T-11-660 자금 거래 기록: 영입(산 사람).
    d1
      .prepare(
        `INSERT INTO owner_fund_ledger (profile_id, kind, delta, balance, ref, created_at)
         SELECT buyer_id, 'market_buy', -price, (SELECT balance FROM owner_funds WHERE profile_id = buyer_id), id, ?
           FROM market_listings WHERE id = ? AND buyer_id = ? AND closed_at = ?`,
      )
      .bind(b.now, ...mark),
    d1
      .prepare(
        `INSERT INTO owner_funds (profile_id, balance, updated_at)
         SELECT seller_id, price - fee, ? FROM market_listings WHERE id = ? AND buyer_id = ? AND closed_at = ?
         ON CONFLICT (profile_id) DO UPDATE SET balance = balance + excluded.balance, updated_at = excluded.updated_at`,
      )
      .bind(b.now, ...mark),
    // T-11-660 자금 거래 기록: 판매(판 사람, 수수료를 뺀 금액).
    d1
      .prepare(
        `INSERT INTO owner_fund_ledger (profile_id, kind, delta, balance, ref, created_at)
         SELECT seller_id, 'market_sale', price - fee, (SELECT balance FROM owner_funds WHERE profile_id = seller_id), id, ?
           FROM market_listings WHERE id = ? AND buyer_id = ? AND closed_at = ?`,
      )
      .bind(b.now, ...mark),
    d1
      .prepare(
        `UPDATE cards SET owner_id = ?, transfers = transfers + 1, updated_at = ?, ${FOCUS_CLEAR}
         WHERE career_id = (SELECT career_id FROM market_listings WHERE id = ?)
           AND owner_id = (SELECT seller_id FROM market_listings WHERE id = ?) AND ${won}`,
      )
      .bind(b.buyerId, b.now, b.focusOn ? 1 : 0, b.id, b.id, ...mark),
    // 시세 집계(market_daily): 이 batch가 판 등록일 때만 그날(KST) 묶음에 한 건 더한다.
    d1
      .prepare(
        `INSERT INTO market_daily (season, pos_group, ovr_band, day, trades, volume, ratio_sum, ratio_min, ratio_max)
         SELECT ?, ?, ?, ?, 1, ?, ?, ?, ? WHERE ${won}
         ON CONFLICT (season, pos_group, ovr_band, day) DO UPDATE SET
           trades = trades + 1, volume = volume + excluded.volume, ratio_sum = ratio_sum + excluded.ratio_sum,
           ratio_min = min(ratio_min, excluded.ratio_min), ratio_max = max(ratio_max, excluded.ratio_max)`,
      )
      .bind(
        b.daily.season,
        b.daily.posGroup,
        b.daily.band,
        b.daily.day,
        b.price,
        ...Array(3).fill(b.daily.ratio),
        ...mark,
      ),
    ...eventNotificationStatements(
      d1,
      {
        profileId: b.sellerId,
        sourceKey: `market-sold:${b.id}`,
        topic: 'market',
        now: b.now,
        content: {
          kind: 'market',
          title: '등록한 선수가 이적했어요', // i18n-ignore: 푸시·알림함 문구는 기기 언어를 모른다
          body: '판매가 완료됐어요. 이적시장에서 판매 내역과 구단 자금을 확인해 주세요.', // i18n-ignore: 푸시·알림함 문구는 기기 언어를 모른다
          target: { type: 'screen', screen: 'market' },
        },
      },
      { sql: won, params: [...mark] },
    ),
    d1.prepare(`SELECT balance FROM owner_funds WHERE profile_id = ?`).bind(b.buyerId),
  ]);
  const bal = results.at(-1)!.results[0] as { balance: number } | undefined;
  return { won: results[0]!.meta.changes === 1, balance: bal?.balance ?? 0 };
}

/**
 * 방출: 지금 내가 가진 카드 중 내가 키웠고 숨김 아니고 잠기지 않았고 판매 중이 아닌 것만. 받은 자금(카드 기준가 × 지급률, 천만 단위)을
 * 잔액에 더한다.
 */
export async function releaseCards(
  db: Db,
  r: { profileId: string; careerIds: string[]; rate: number; focusOn: boolean; now: string },
): Promise<{ released: number; amount: number; balance: number }> {
  const d1 = db.$client;
  // 이 batch가 방출한 카드는 released_value = -1로 잠깐 표시한다. D1 batch는 하나의 트랜잭션이고 서로 끼어들지 않으므로
  // -1은 언제나 이 요청의 카드뿐이다(released_at = now 같은 시각 표시는 같은 밀리초의 다른 방출과 겹칠 수 있다).
  // 뒤 문장들도 요청한 카드(기본키)로 좁혀 표 전체를 훑지 않는다. 금액은 contracts releasePayout과 같은 계산.
  // T-11-104 은퇴 가치가 기준가의 수 배라 시장에 파는 것보다 방출이 늘 나았다 — 지급 기준을 기준가로 맞춘다.
  const amountOf = `CAST(round(coalesce(card_value, ${CARD_VALUE_FLOOR}) * ? / 1000.0) AS INTEGER) * 1000`;
  const ids = JSON.stringify(r.careerIds);
  const mine = `career_id IN (SELECT value FROM json_each(?)) AND released_value = -1`;
  const results = await d1.batch([
    d1
      .prepare(
        `UPDATE cards SET owner_id = NULL, released_at = ?, updated_at = ?, released_value = -1, ${FOCUS_CLEAR}
         WHERE career_id IN (SELECT value FROM json_each(?)) AND owner_id = ? AND locked = 0 AND manager = 0
           AND EXISTS (SELECT 1 FROM careers c WHERE c.id = cards.career_id AND c.profile_id = ? AND c.hidden = 0)
           AND NOT EXISTS (SELECT 1 FROM market_listings l WHERE l.career_id = cards.career_id AND l.status = 'open')
           AND NOT ${liveRunSql()}`,
      )
      .bind(
        r.now,
        r.now,
        r.focusOn ? 1 : 0,
        ids,
        r.profileId,
        r.profileId,
        focusGuardAfter(r.focusOn, r.now),
      ),
    d1
      .prepare(
        `INSERT INTO owner_funds (profile_id, balance, updated_at)
         SELECT ?, sum(${amountOf}), ? FROM cards WHERE ${mine} HAVING count(*) > 0
         ON CONFLICT (profile_id) DO UPDATE SET balance = balance + excluded.balance, updated_at = excluded.updated_at`,
      )
      .bind(r.profileId, r.rate, r.now, ids),
    // T-11-660 자금 거래 기록: 방출(여러 장이면 ref 없이 합계 한 줄).
    d1
      .prepare(
        `INSERT INTO owner_fund_ledger (profile_id, kind, delta, balance, ref, created_at)
         SELECT ?, 'release', sum(${amountOf}), (SELECT balance FROM owner_funds WHERE profile_id = ?),
                CASE WHEN count(*) = 1 THEN max(career_id) END, ?
           FROM cards WHERE ${mine} HAVING count(*) > 0`,
      )
      .bind(r.profileId, r.rate, r.profileId, r.now, ids),
    d1
      .prepare(
        `SELECT count(*) AS n, coalesce(sum(${amountOf}), 0) AS amount FROM cards WHERE ${mine}`,
      )
      .bind(r.rate, ids),
    d1.prepare(`UPDATE cards SET released_value = ${amountOf} WHERE ${mine}`).bind(r.rate, ids),
    d1.prepare(`SELECT balance FROM owner_funds WHERE profile_id = ?`).bind(r.profileId),
  ]);
  const sum = results[3]!.results[0] as { n: number; amount: number };
  const bal = results[5]!.results[0] as { balance: number } | undefined;
  return { released: sum.n, amount: sum.amount, balance: bal?.balance ?? 0 };
}

/**
 * T-11-188 선수 잠금·풀기. 지금 내 카드만 바꾼다. 잠글 때는 판매 중이 아니어야 한다(등록 INSERT는 locked = 0을 보므로
 * 어느 쪽이 먼저 와도 판매 중이면서 잠긴 카드는 생기지 않는다). 바꿨으면(이미 그 상태여도) true.
 */
export async function setCardLocked(
  db: Db,
  r: { careerId: string; profileId: string; locked: boolean; now: string },
): Promise<boolean> {
  const res = await db.$client
    .prepare(
      `UPDATE cards SET locked = ?, updated_at = ?
       WHERE career_id = ? AND owner_id = ? AND manager = 0
         AND (? = 0 OR NOT EXISTS (SELECT 1 FROM market_listings l WHERE l.career_id = cards.career_id AND l.status = 'open'))`,
    )
    .bind(r.locked ? 1 : 0, r.now, r.careerId, r.profileId, r.locked ? 1 : 0)
    .run();
  return res.meta.changes === 1;
}

/** 계정 삭제: 내 열린 등록을 내리고 자금 행을 지운다(소프트 삭제라 FK CASCADE가 돌지 않는다). */
export function marketDeleteStatements(db: Db, profileId: string, now: string) {
  return [
    db
      .update(marketListings)
      .set({ status: 'cancelled', closedAt: now })
      .where(and(eq(marketListings.sellerId, profileId), eq(marketListings.status, 'open'))),
    db.delete(ownerFunds).where(eq(ownerFunds.profileId, profileId)),
    // T-11-660 자금 거래 기록도 함께 지운다(소프트 삭제라 FK CASCADE가 돌지 않는다).
    db.delete(ownerFundLedger).where(eq(ownerFundLedger.profileId, profileId)),
  ] as const;
}

/**
 * T-11-080f 시세 차트: since(KST 일자, 없으면 시즌 전체)부터 하루치 시세. group을 주면 그 묶음(기본키 앞부분),
 * 없으면 시장 전체를 일자별로 합친다(market_daily_day_idx). 평균은 천분율 합 ÷ 거래 수.
 */
export async function marketChart(
  db: Db,
  season: number,
  since: string | null,
  group: { pos: PosGroup; band: number } | null,
): Promise<MarketChartPoint[]> {
  const trades = sql<number>`sum(${marketDaily.trades})`;
  const ratioSum = sql<number>`sum(${marketDaily.ratioSum})`;
  const rows = await db
    .select({
      day: marketDaily.day,
      trades,
      volume: sql<number>`sum(${marketDaily.volume})`,
      ratioSum,
      min: sql<number>`min(${marketDaily.ratioMin})`,
      max: sql<number>`max(${marketDaily.ratioMax})`,
    })
    .from(marketDaily)
    .where(
      and(
        eq(marketDaily.season, season),
        group ? eq(marketDaily.posGroup, group.pos) : undefined,
        group ? eq(marketDaily.ovrBand, group.band) : undefined,
        since ? gte(marketDaily.day, since) : undefined,
      ),
    )
    .groupBy(marketDaily.day)
    .orderBy(asc(marketDaily.day));
  return rows.map(({ ratioSum: sum, ...r }) => ({ ...r, avg: Math.round(sum / r.trades) }));
}

/** 이 선수가 팔린 기록(최신순, 최대 20건). market_listings_card_idx가 받친다. */
export async function cardTrades(db: Db, careerId: string) {
  const rows = await db
    .select({
      price: marketListings.price,
      enhance: marketListings.enhance,
      cardValue: cards.cardValue,
      soldAt: sql<string>`${marketListings.closedAt}`,
    })
    .from(marketListings)
    .innerJoin(cards, eq(cards.careerId, marketListings.careerId))
    .where(and(eq(marketListings.careerId, careerId), eq(marketListings.status, 'sold')))
    .orderBy(desc(marketListings.closedAt))
    .limit(20);
  // T-11-373 시세 집계와 같은 기준: 판매 때의 기준가 + 강화 가치로 나눈다.
  return rows.map(({ cardValue, enhance, ...r }) => ({
    ...r,
    ratio: marketRatio(r.price, cardValue === null ? r.price : tradeValue(cardValue, enhance)),
  }));
}
