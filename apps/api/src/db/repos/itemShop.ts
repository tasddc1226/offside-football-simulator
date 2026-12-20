import {
  RETIRED_NUMBER_SCOUTS,
  REWARD_KINDS,
  REWARD_UNCAPPED,
  resolveBalance,
  type FundsSpend,
  type OwnerItem,
  type RewardKind,
} from '@offside/contracts';
import { kstDay } from '@offside/contracts/kst';
import type { Db } from '../client.js';
import { getActiveBalance } from './balance.js';
import { eventNotificationStatements } from '../../push/events.js';

// T-11-152 구단 자금으로 사는 선수 후보 리롤권. 쌓이기만 하는 구단 자금을 없애는 곳이라 비싸게 팔고, 같은 날 더 살수록
// 비싸지며 하루 상한이 있다. 수치는 운영 도구 밸런스 설정(이적시장 묶음)의 활성 버전을 요청 때 바로 읽는다.

/**
 * 구단주 아이템을 qty장 더하는 문장(컵 보상 · 상점 · 친구 초대 · 인앱 구매가 함께 쓴다). guard는 같은 batch 안에서 앞 문장이
 * 성공했을 때만 주도록 거는 SQL 조건이다.
 */
export const grantItemStatement = (
  d1: D1Database,
  profileId: string,
  item: OwnerItem | 'physique' | 'portrait',
  qty: number,
  now: string,
  guard: { sql: string; params?: unknown[] },
) =>
  d1
    .prepare(
      `INSERT INTO owner_items (profile_id, item, qty, updated_at)
       SELECT ?, ?, ?, ? WHERE ${guard.sql}
       ON CONFLICT (profile_id, item) DO UPDATE SET qty = qty + excluded.qty, updated_at = excluded.updated_at`,
    )
    .bind(profileId, item, qty, now, ...(guard.params ?? []));

/**
 * T-11-739 아이템 하루 사용 수에 1을 더하는 문장. batch 안에서 차감(UPDATE owner_items ...) 바로 뒤에 둔다. 차감이 한 줄도
 * 바꾸지 못했으면(가진 장이 없으면) changes()가 0이라 세지 않는다. 날짜는 KST.
 */
export const itemUseStatement = (d1: D1Database, item: string, now: string) =>
  d1
    .prepare(
      `INSERT INTO item_use_daily (day, item, uses) SELECT ?, ?, 1 WHERE changes() > 0
       ON CONFLICT (day, item) DO UPDATE SET uses = uses + 1`,
    )
    .bind(kstDay(now), item);

/** 리롤권 상점 수치(활성 버전, 없으면 기본값). T-11-244 프리미엄 스카우트권은 한 주 상한 · 같은 가격. */
export async function rerollShopRules(db: Db) {
  const b = resolveBalance((await getActiveBalance(db))?.values);
  return {
    price: b.rerollPrice,
    growth: b.rerollPriceGrowth,
    cap: b.rerollDailyCap,
    scout: { price: b.scoutPrice, growth: 1, cap: b.scoutWeeklyCap },
  };
}

/**
 * 가진 리롤권 · 구단 자금 · since(오늘 0시, 한국 시각) 뒤에 산 장수를 한 번에 읽는다(행이 없으면 0). T-11-244 가진
 * 스카우트권과 week(이번 주 월요일 0시) 뒤에 산 스카우트권도 같이 읽는다.
 */
export async function shopSnapshot(db: Db, profileId: string, since: string, week: string) {
  const row = await db.$client
    .prepare(
      `SELECT (SELECT qty FROM owner_items WHERE profile_id = ?1 AND item = 'reroll') AS reroll,
              (SELECT qty FROM owner_items WHERE profile_id = ?1 AND item = 'scout') AS scout,
              (SELECT balance FROM owner_funds WHERE profile_id = ?1) AS balance,
              (SELECT coalesce(sum(qty), 0) FROM owner_item_purchases
                WHERE profile_id = ?1 AND item = 'reroll' AND created_at >= ?2) AS bought,
              (SELECT coalesce(sum(qty), 0) FROM owner_item_purchases
                WHERE profile_id = ?1 AND item = 'scout' AND created_at >= ?3) AS scoutBought`,
    )
    .bind(profileId, since, week)
    .first<{
      reroll: number | null;
      scout: number | null;
      balance: number | null;
      bought: number;
      scoutBought: number;
    }>();
  return {
    reroll: row?.reroll ?? 0,
    scout: row?.scout ?? 0,
    balance: row?.balance ?? 0,
    bought: row?.bought ?? 0,
    scoutBought: row?.scoutBought ?? 0,
  };
}

/**
 * 구단 자금으로 하나 사기(item = 원장 이름). 1) 오늘 같은 item을 산 수가 라우트가 본 값(bought) 그대로일 때만 원장에 넣고
 * 2) 그 행이 있으면 자금을 빼고 3) grant가 있으면 그 아이템을 1장 더한다. 동시에 두 번 사면 뒤 요청은 1이 0행이라 아무것도 바꾸지
 * 않는다(won = false). 잔액이 모자라면 CHECK 위반으로 batch 전체가 되돌아간다.
 */
async function buyItem(
  db: Db,
  b: {
    id: string;
    profileId: string;
    item: string;
    /** 원장과 함께 더할 구단주 아이템(리롤권 · T-11-244 스카우트권). 광고 대신 받는 보상은 없다. */
    grant: OwnerItem | null;
    price: number;
    bought: number;
    since: string;
    now: string;
  },
): Promise<{ won: boolean; balance: number; reroll: number; scout: number }> {
  const d1 = db.$client;
  const won = `EXISTS (SELECT 1 FROM owner_item_purchases WHERE id = ?)`;
  const results = await d1.batch([
    d1
      .prepare(
        `INSERT INTO owner_item_purchases (id, profile_id, item, qty, price, created_at)
         SELECT ?, ?, ?, 1, ?, ?
         WHERE (SELECT coalesce(sum(qty), 0) FROM owner_item_purchases
                WHERE profile_id = ? AND item = ? AND created_at >= ?) = ?`,
      )
      .bind(b.id, b.profileId, b.item, b.price, b.now, b.profileId, b.item, b.since, b.bought),
    d1
      .prepare(
        `UPDATE owner_funds SET balance = balance - ?, updated_at = ? WHERE profile_id = ? AND ${won}`,
      )
      .bind(b.price, b.now, b.profileId, b.id),
    // T-11-660 자금 거래 기록(같은 조건, 차감 직후 잔액).
    d1
      .prepare(
        `INSERT INTO owner_fund_ledger (profile_id, kind, delta, balance, ref, created_at)
         SELECT ?, 'item', -?, (SELECT balance FROM owner_funds WHERE profile_id = ?), ?, ? WHERE ${won}`,
      )
      .bind(b.profileId, b.price, b.profileId, b.id, b.now, b.id),
    ...(b.grant
      ? [grantItemStatement(d1, b.profileId, b.grant, 1, b.now, { sql: won, params: [b.id] })]
      : []),
    d1
      .prepare(
        `SELECT (SELECT balance FROM owner_funds WHERE profile_id = ?1) AS balance,
                (SELECT qty FROM owner_items WHERE profile_id = ?1 AND item = 'reroll') AS reroll,
                (SELECT qty FROM owner_items WHERE profile_id = ?1 AND item = 'scout') AS scout`,
      )
      .bind(b.profileId),
  ]);
  const row = results.at(-1)!.results[0] as {
    balance: number | null;
    reroll: number | null;
    scout: number | null;
  };
  return {
    won: results[0]!.meta.changes === 1,
    balance: row.balance ?? 0,
    reroll: row.reroll ?? 0,
    scout: row.scout ?? 0,
  };
}

/** 리롤권 한 장 사기(buyItem). */
export const buyReroll = (
  db: Db,
  b: { id: string; profileId: string; price: number; bought: number; since: string; now: string },
) => buyItem(db, { ...b, item: 'reroll', grant: 'reroll' });

/** T-11-244 프리미엄 스카우트권 한 장 사기(buyItem, since = 이번 주 월요일 0시). */
export const buyScout = (
  db: Db,
  b: { id: string; profileId: string; price: number; bought: number; since: string; now: string },
) => buyItem(db, { ...b, item: 'scout', grant: 'scout' });

// ───────── T-11-153 광고 대신 구단 자금으로 받는 보상 ─────────
// 앱의 보상형 광고 자리(후보 잠재력 · 시즌 평가 보기 · 자금이 모자란 시즌의 강화)를 구단 자금으로도 받게 한다. 서버는 자금만
// 받고 원장(item = reward:<kind>)에 남긴다. 보상 자체는 기기의 게임이 준다(커리어는 기기에 있다).

const rewardItem = (kind: RewardKind) => `reward:${kind}`;
const byKind = <T>(f: (k: RewardKind) => T) =>
  Object.fromEntries(REWARD_KINDS.map((k) => [k, f(k)])) as Record<RewardKind, T>;
// 보상 종류는 코드 상수라 SQL에 바로 넣는다. IN 목록이라 (profile_id, item, created_at) 인덱스를 탄다.
const REWARD_ITEMS = REWARD_KINDS.map((k) => `'${rewardItem(k)}'`).join(', ');
const REWARD_SUMS = REWARD_KINDS.map(
  (k) => `coalesce(sum(CASE WHEN item = '${rewardItem(k)}' THEN qty END), 0) AS ${k}`,
).join(', ');

/** 보상별 수치(활성 버전, 없으면 기본값). 가격 상승 배율 · 하루 횟수는 셋이 같이 쓴다. T-11-173 강화는 하루 횟수 없음. */
export async function rewardShopRules(db: Db) {
  const b = resolveBalance((await getActiveBalance(db))?.values);
  const price: Record<RewardKind, number> = {
    candidates: b.rewardPriceCandidates,
    peek: b.rewardPricePeek,
    boost: b.rewardPriceBoost,
  };
  return byKind((k) => ({
    price: price[k],
    growth: b.rewardPriceGrowth,
    cap: k === 'boost' && b.rewardDailyCap > 0 ? REWARD_UNCAPPED : b.rewardDailyCap,
  }));
}

/** 구단 자금과 since(오늘 0시, 한국 시각) 뒤에 보상마다 받은 횟수를 한 번에 읽는다(행이 없으면 0). */
export async function rewardSnapshot(db: Db, profileId: string, since: string) {
  const row = await db.$client
    .prepare(
      `SELECT (SELECT balance FROM owner_funds WHERE profile_id = ?1) AS balance, ${REWARD_SUMS}
         FROM owner_item_purchases
        WHERE profile_id = ?1 AND item IN (${REWARD_ITEMS}) AND created_at >= ?2`,
    )
    .bind(profileId, since)
    .first<{ balance: number | null } & Record<RewardKind, number>>();
  return {
    balance: row?.balance ?? 0,
    bought: byKind((k) => row?.[k] ?? 0),
  };
}

/** 보상 한 번을 구단 자금으로 받기(buyItem). */
export const buyRewardWithFunds = (
  db: Db,
  b: {
    id: string;
    profileId: string;
    kind: RewardKind;
    price: number;
    bought: number;
    since: string;
    now: string;
  },
) => buyItem(db, { ...b, item: rewardItem(b.kind), grant: null });

// ───────── T-11-513 확정 강화 ─────────
// 구단 자금으로 확률 없이 잠재력 강화 한 단계를 받는다. 서버는 자금만 받고 원장(item = sure)에 남긴다. 강화는 기기의 게임이 준다
// (커리어마다 시즌 한 번은 기기가 지킨다). 보상 값 응답(offers)과 따로 둬 옛 앱이 모르는 칸을 받지 않게 한다.

/** 확정 강화 수치(활성 버전, 없으면 기본값). 같은 날 값 상승은 보상과 같은 배율을 쓴다. */
export async function sureShopRules(db: Db) {
  const b = resolveBalance((await getActiveBalance(db))?.values);
  return { price: b.surePrice, growth: b.rewardPriceGrowth, cap: b.sureDailyCap };
}

/** 구단 자금과 since(오늘 0시, 한국 시각) 뒤에 받은 확정 강화 수. */
export async function sureSnapshot(db: Db, profileId: string, since: string) {
  const row = await db.$client
    .prepare(
      `SELECT (SELECT balance FROM owner_funds WHERE profile_id = ?1) AS balance,
              coalesce(sum(qty), 0) AS bought
         FROM owner_item_purchases WHERE profile_id = ?1 AND item = 'sure' AND created_at >= ?2`,
    )
    .bind(profileId, since)
    .first<{ balance: number | null; bought: number }>();
  return { balance: row?.balance ?? 0, bought: row?.bought ?? 0 };
}

/** 확정 강화 한 번을 구단 자금으로 받기(buyItem). */
export const buySureWithFunds = (
  db: Db,
  b: { id: string; profileId: string; price: number; bought: number; since: string; now: string },
) => buyItem(db, { ...b, item: 'sure', grant: null });

/** 구단 자금으로 산 것(리롤권 · 광고 대신 받은 보상) 최근 limit개. 이적시장 '자금 내역'에 거래와 함께 보인다. */
export async function myFundsSpends(
  db: Db,
  profileId: string,
  limit: number,
): Promise<FundsSpend[]> {
  const { results } = await db.$client
    .prepare(
      `SELECT id, item, price AS amount, created_at AS at FROM owner_item_purchases
        WHERE profile_id = ? ORDER BY created_at DESC LIMIT ?`,
    )
    .bind(profileId, limit)
    .all<FundsSpend>();
  return results;
}

/**
 * T-11-244 영구결번을 처음 받은 커리어의 구단주에게 프리미엄 스카우트권을 준다. 이번 심사(now)가 막 넣은 결번 줄이 있을
 * 때만 줘서, 같은 커리어를 다시 심사하거나 동시에 두 번 불려도 한 번만 받는다. 알림함에만 남긴다(은퇴 화면을 보고 있다).
 */
export function retiredNumberRewardStatements(
  d1: D1Database,
  profileId: string,
  careerId: string,
  now: string,
) {
  const guard = {
    sql: 'EXISTS (SELECT 1 FROM retired_numbers WHERE career_id = ? AND granted_at = ?)',
    params: [careerId, now],
  };
  return [
    grantItemStatement(d1, profileId, 'scout', RETIRED_NUMBER_SCOUTS, now, guard),
    ...eventNotificationStatements(
      d1,
      {
        profileId,
        sourceKey: `retired-number:${careerId}`,
        topic: 'reward',
        now,
        content: {
          kind: 'team',
          title: '영구결번 보상을 받았어요', // i18n-ignore: 푸시·알림함 문구는 기기 언어를 모른다
          body: `영구결번 보상으로 프리미엄 스카우트권 ${RETIRED_NUMBER_SCOUTS}장을 받았어요.`, // i18n-ignore: 푸시·알림함 문구는 기기 언어를 모른다
          target: { type: 'screen', screen: 'home' },
        },
      },
      guard,
      { push: false },
    ),
  ];
}
