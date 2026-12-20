// T-11-145 오프사이드 컵 · 구단주 아이템(선수 후보 리롤권 · 잠재력 강화권) API. 타입은 type-only import라 번들에 zod가 들어가지 않는다.
import type {
  CupMatchResponse,
  CupMeResponse,
  CupResponse,
  CupHomeResponse,
  IapClaimBody,
  OwnerItemsResponse,
  RerollShopResponse,
  RewardKind,
  RewardShopResponse,
  SureShopResponse,
} from '@offside/contracts';
import { IDEMPOTENCY_KEY_HEADER } from '@offside/contracts/headers';
import { apiFetch, cachedGet, ownerCachedGet } from './client.js';

export type {
  CupChampion,
  CupMatch,
  CupMatchResponse,
  CupMeResponse,
  CupPhase,
  CupResponse,
  CupHomeResponse,
  CupStanding,
  CupTeam,
  CupHonor,
  IapClaimBody,
  OwnerItemsResponse,
  RerollShopResponse,
} from '@offside/contracts';

/** 대회 한눈에(누구나). cupId 'current' = 지금 보여 줄 대회. 서버 캐시 30초. */
export const fetchCup = (cupId = 'current') => cachedGet<CupResponse>(`/v1/cups/${cupId}`, 30_000);
// T-11-503 홈 컵 배너 · 우승 팝업. 홈에 돌아올 때마다 다시 받지 않게 2분(컵 화면은 fetchCup이 30초로 따로 본다).
export const fetchCupHome = () => cachedGet<CupHomeResponse>('/v1/cups/home', 120_000);
/** 내 참가·자격·다음 경기·명단 잠금·리롤권. */
export const fetchCupMe = (cupId = 'current') => apiFetch<CupMeResponse>(`/v1/cups/${cupId}/me`);
export const fetchCupMatch = (cupId: string, matchId: string) =>
  cachedGet<CupMatchResponse>(`/v1/cups/${cupId}/matches/${matchId}`, 60_000);

// 쓰기 성공이면 apiFetch가 조회 캐시를 비운다.
export const enterCup = (cupId: string) =>
  apiFetch<undefined>(`/v1/cups/${cupId}/entries`, { method: 'POST' });
export const withdrawCup = (cupId: string) =>
  apiFetch<undefined>(`/v1/cups/${cupId}/entries/me`, { method: 'DELETE' });

// T-11-725 가진 아이템 · 구단 자금 보상 값 · 확정 강화 값의 메모 시간. 선수 탭을 열 때마다 셋을 같이 묻는데 30초 메모로는 플레이
// 내내 다시 받았다(셋 합쳐 하루 약 3만 7천 건). 내가 쓰거나 사면(쓰기 성공) apiFetch가 메모를 비우고, 낡은 값으로 사려 하면
// 서버가 거절해 새로 받으므로 5분으로 늘려도 잘못 쓰이지 않는다. 받은 선물 · 자정에 바뀌는 상한은 최대 5분 늦게 보인다.
const ITEMS_MEMO_MS = 5 * 60_000;
// 후보 화면에 들어올 때마다 묻지 않게 메모한다. 리롤권을 쓰면(쓰기 성공) apiFetch가 메모를 비운다.
export const fetchItems = () => ownerCachedGet<OwnerItemsResponse>('/v1/items', ITEMS_MEMO_MS);
export const fetchShopItems = () =>
  ownerCachedGet<OwnerItemsResponse>('/v1/items?physique=1&portraitCount=1', ITEMS_MEMO_MS);
export const fetchPhysiqueItems = () =>
  ownerCachedGet<OwnerItemsResponse>('/v1/items?physique=1&portrait=1', ITEMS_MEMO_MS);
export const readPhysiqueAvailability = () =>
  apiFetch<OwnerItemsResponse>('/v1/items?physique=1&portrait=1');
/**
 * 리롤권 1장 쓰기. 성공하면 남은 장수 — 그다음 gameActions.rerollCandidates()로 후보를 다시 뽑는다.
 * key는 한 번의 '다시 뽑기' 시도마다 하나: 응답을 못 받아 다시 누르면 같은 key로 보내 서버가 두 번 차감하지 않는다.
 */
export const spendReroll = (key: string) =>
  apiFetch<OwnerItemsResponse>('/v1/items/reroll/use', {
    method: 'POST',
    headers: { [IDEMPOTENCY_KEY_HEADER]: key },
  });

/** T-11-174 잠재력 강화권 1장 쓰기. 성공하면 남은 장수 — 그다음 기기가 doBoost(s, 'ticket')로 강화한다. key는 spendReroll과 같다. */
export const spendBoost = (key: string) =>
  apiFetch<OwnerItemsResponse>('/v1/items/boost/use', {
    method: 'POST',
    headers: { [IDEMPOTENCY_KEY_HEADER]: key },
  });

/**
 * T-11-196 프리미엄 스카우트권 1장 쓰기. 성공하면 남은 장수와 천장 카운트 — 그다음 gameActions.premiumScoutCandidates()로
 * 후보를 뽑는다. T-11-244 hit = planPremiumScout가 본 일반 후보의 S 여부. 응답의 scoutMode가 이번 장의 모드다.
 */
export const spendScout = (key: string, hit: boolean) =>
  apiFetch<OwnerItemsResponse>('/v1/items/scout/use', {
    method: 'POST',
    headers: { [IDEMPOTENCY_KEY_HEADER]: key },
    body: JSON.stringify({ hit }),
  });

/** T-11-174 스토어에서 산 소모성 상품을 서버에 알린다. 같은 거래를 다시 보내도 한 번만 받는다. */
export const claimIap = (body: IapClaimBody) =>
  apiFetch<OwnerItemsResponse>('/v1/items/iap', { method: 'POST', body: JSON.stringify(body) });

/** T-11-152 리롤권 상점(가진 장수 · 자금 · 다음 가격 · 오늘 산 장수). 상점을 펼칠 때만. 사면(쓰기 성공) 메모가 비워진다. */
export const fetchRerollShop = () => ownerCachedGet<RerollShopResponse>('/v1/items/shop', 30_000);
/**
 * 리롤권 1장 사기. price는 화면에서 본 가격(그 사이 바뀌었으면 409 PRICE_CHANGED). key는 한 번의 '사기' 시도마다 하나 —
 * 응답을 못 받아 다시 누르면 같은 key로 보내 두 장을 사지 않는다.
 */
export const buyReroll = (price: number, key: string) =>
  apiFetch<RerollShopResponse>('/v1/items/reroll/buy', {
    method: 'POST',
    body: JSON.stringify({ price }),
    headers: { [IDEMPOTENCY_KEY_HEADER]: key },
  });

/**
 * T-11-153 광고 대신 구단 자금으로 받는 보상들의 값(구단 자금 · 보상마다 다음 가격). 로그인한 구단주에게 그 버튼을 보일
 * 때만 부른다. 받으면(쓰기 성공) 메모가 비워진다.
 */
export const fetchRewardShop = () =>
  ownerCachedGet<RewardShopResponse>('/v1/items/rewards', ITEMS_MEMO_MS);
/** 보상 한 번을 구단 자금으로 받는다. price는 화면에서 본 가격, key는 한 번의 시도마다 하나(재시도해도 두 번 쓰지 않는다). */
export const buyRewardWithFunds = (kind: RewardKind, price: number, key: string) =>
  apiFetch<RewardShopResponse>('/v1/items/rewards/buy', {
    method: 'POST',
    body: JSON.stringify({ kind, price }),
    headers: { [IDEMPOTENCY_KEY_HEADER]: key },
  });

/** T-11-513 구단 자금 확정 강화의 지금 값. 로그인한 구단주가 강화 자리를 볼 때만 부른다. 받으면(쓰기 성공) 메모가 비워진다. */
export const fetchSureShop = () =>
  ownerCachedGet<SureShopResponse>('/v1/items/sure', ITEMS_MEMO_MS);
/** 확정 강화 한 번을 구단 자금으로 받는다. price는 화면에서 본 가격, key는 한 번의 시도마다 하나. */
export const buySureWithFunds = (price: number, key: string) =>
  apiFetch<SureShopResponse>('/v1/items/sure/buy', {
    method: 'POST',
    body: JSON.stringify({ price }),
    headers: { [IDEMPOTENCY_KEY_HEADER]: key },
  });

export type {
  CupPredictionPick,
  CupPredictionCounts,
  CupPredictionsResponse,
  CupPredictionMeResponse,
} from '@offside/contracts';
import type {
  CupPredictionPick,
  CupPredictionCounts,
  CupPredictionsResponse,
  CupPredictionMeResponse,
} from '@offside/contracts';
export const fetchCupPredictions = (cupId: string) =>
  cachedGet<CupPredictionsResponse>(`/v1/cups/${cupId}/predictions`, 30_000);
export const fetchCupPredictionsMe = (cupId: string) =>
  cachedGet<CupPredictionMeResponse>(`/v1/cups/${cupId}/predictions/me`, 30_000);
export const putCupPrediction = (cupId: string, matchId: string, pick: CupPredictionPick) =>
  apiFetch<CupPredictionCounts>(`/v1/cups/${cupId}/matches/${matchId}/prediction`, {
    method: 'PUT',
    body: JSON.stringify({ pick }),
  });

/** T-11-244 프리미엄 스카우트권 1장을 구단 자금으로 사기(한 주 상한). price · key는 buyReroll과 같다. */
export const buyScoutWithFunds = (price: number, key: string) =>
  apiFetch<RerollShopResponse>('/v1/items/scout/buy', {
    method: 'POST',
    headers: { [IDEMPOTENCY_KEY_HEADER]: key },
    body: JSON.stringify({ price }),
  });
