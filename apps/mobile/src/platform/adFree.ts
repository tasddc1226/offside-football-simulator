import { adFreeAccount, recordAdFree, flushAdFreeRecords } from './adFreeRecording';
import { REMOVE_ADS_PRODUCT_ID } from '@offside/contracts/cup';
// T-11-069 광고 제거(한 번 사면 평생인 비소모성 인앱 상품, ₩3,300). 서버 없이 스토어 구매 기록으로만 판단한다.
// 같은 스토어 계정이면 기기를 바꿔도 '구매 복원'으로 되살아난다. 구매 여부는 이 기기에도 남겨 시작하자마자 광고 칸을 끈다.
// 환불로 스토어 기록이 사라져도 자동으로 되돌리지 않는다(오프라인·로그아웃 상태를 환불로 잘못 읽지 않게).
// T-11-849 스토어 기록은 그 스토어 안에서만 복원돼 iPhone ↔ Android로 이어지지 않는다. 로그인한 구단주면 산 · 복원한 거래를
// 계정에 묶고(POST /v1/iap/ad-free, 거래 · 구단주마다 한 번), 계정 응답(GET /v1/profile adFree)으로 다른 기기에서도 광고를 끈다.
import { proxy, subscribe } from 'valtio';
import { claimAdFreeIap } from '@offside/app-core/api/adFree';
import { accountCache } from '../store';
import { onSessionChanged } from './session';
import {
  ErrorCode,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  requestPurchase,
  restorePurchases,
  type Purchase,
} from 'expo-iap';
import { Platform } from 'react-native';
import { kv } from './setup';
import { purchaseEvent } from './purchaseEvent';
import { connectStore, onStoreError, onStorePurchase, STORE_SUPPORTED } from './store';
import { adText as L } from '@offside/app-core/i18n/ko/ad';

/** 지금 광고를 끄나: 평생 광고 제거를 샀거나(이 스토어 · 구단주 계정) 멤버십 구독 중. */
export const adsOff = (s: { owned: boolean; member: boolean; account?: boolean }) =>
  s.owned || s.member || !!s.account;

/** App Store Connect·Play Console에 같은 ID로 만든 비소모성 상품. */
export const REMOVE_ADS = REMOVE_ADS_PRODUCT_ID;
const OWNED = 'offside_ad_free';
/** T-11-849 구단주 계정에 묶인 광고 제거(계정 응답 adFree). 로그아웃하면 지운다. */
const ACCOUNT = 'offside_ad_free_account';
/** T-11-849 이 기기 스토어의 광고 제거를 묶은(또는 다른 구단주 것으로 확인한) 구단주 · 거래(다시 보내지 않는다). */
const BOUND = 'offside_ad_free_bound';
export const SUPPORTED = STORE_SUPPORTED;

export const adFree = proxy({
  owned: kv.getBoolean(OWNED) ?? false,
  /** T-11-849 구단주 계정에 묶인 광고 제거가 있음(다른 기기 · 다른 스토어에서 산 것 포함). */
  account: kv.getBoolean(ACCOUNT) ?? false,
  /** T-11-512 클럽 멤버십 구독 중(구독 기간에만 광고를 끈다, platform/membership.ts가 정한다). */
  member: false,
  /** 스토어가 알려 준 현지 가격('₩3,300'). 못 받으면 빈 문자열. */
  price: '',
  busy: false,
  message: '',
});

function grant() {
  kv.set(OWNED, true);
  adFree.owned = true;
}

const owns = (purchases: Purchase[]) =>
  purchases.some((p) => p.productId === REMOVE_ADS && p.purchaseState === 'purchased');

function setAccount(on: boolean) {
  if (on) kv.set(ACCOUNT, true);
  else kv.remove(ACCOUNT);
  adFree.account = on;
}

/** 로그인한 구단주 id(계정 응답이 구글 · 애플 연결일 때만). */
function ownerId() {
  const p = accountCache.value;
  return p && p !== 'error' && (p.linked.google || p.linked.apple) ? p.id : null;
}

/** 이 기기 스토어에서 확인한 광고 제거 거래(계정에 묶을 거래). */
let storePurchase: Purchase | null = null;
let binding: Promise<boolean> | null = null;
/** 서버에서 바로 받은 권한(묶기 응답)을 남긴 시각. 그보다 먼저 계산된 계정 응답이 늦게 와도 덮지 않는다. */
let accountAt = 0;

/**
 * T-11-849 이 기기 스토어의 광고 제거를 로그인한 구단주 계정에 묶는다. 구단주가 아니거나 이 구단주에게 이미 묶었으면 부르지 않는다.
 * 묶었으면 true. 다른 구단주에게 묶인 거래 · 서버 오류면 false(스토어 기록으로 이 기기 광고는 그대로 꺼져 있다).
 */
function bindToAccount(force = false): Promise<boolean> {
  const id = ownerId();
  const p = storePurchase;
  if (!id || !p?.purchaseToken) return Promise.resolve(false);
  const key = `${id}:${p.transactionId ?? p.purchaseToken}`;
  if (!force && kv.getString(BOUND) === key) return Promise.resolve(false);
  binding ??= (async () => {
    const r = await claimAdFreeIap({
      store: Platform.OS === 'ios' ? 'apple' : 'google',
      token: p.purchaseToken!,
    }).catch(() => null);
    if (!r || ownerId() !== id) return false;
    // 다른 구단주에게 묶인 거래면 이 구단주 · 거래로는 다시 보내지 않는다. 그 밖의 거절(스토어 확인 실패 등)은 다음 시작 · 복원 때 다시 보낸다.
    if (!r.ok) {
      if (r.error.reason === 'IAP_OTHER_ACCOUNT') kv.set(BOUND, key);
      return false;
    }
    kv.set(BOUND, key);
    accountAt = Date.now();
    setAccount(r.data.adFree);
    return true;
  })().finally(() => (binding = null));
  return binding;
}

function noteStorePurchase(purchases: Purchase[]) {
  storePurchase =
    purchases.find((p) => p.productId === REMOVE_ADS && p.purchaseState === 'purchased') ??
    storePurchase;
}

/** 계정 응답의 광고 제거 권한을 따른다. 옛 서버라 값이 없으면 그대로 둔다. 구단주가 되면 스토어 거래를 묶는다. */
export function followAccount(value: (typeof accountCache)['value']) {
  if (!value || value === 'error') return;
  // 로그인을 풀어 게스트가 되면(세션은 그대로) 계정 권한도 끈다. 이 기기 스토어 구매(owned)는 그대로다.
  if (!value.linked.google && !value.linked.apple) {
    if (adFree.account) setAccount(false);
    kv.remove(BOUND);
    return;
  }
  const stale = !value.adFree && adFree.account && Date.now() - accountAt < 2 * 60_000;
  if (value.adFree !== undefined && value.adFree !== adFree.account && !stale)
    setAccount(value.adFree);
  void bindToAccount();
}
subscribe(accountCache, () => followAccount(accountCache.value));
onSessionChanged(() => {
  setAccount(false);
  kv.remove(BOUND);
});

async function finishOwnedPurchase(p: Purchase) {
  // Starts the independent durable analytics queue; network/API failure never delays acknowledgement.
  void recordAdFree(p).catch(() => {});
  await finishTransaction({ purchase: p, isConsumable: false }).catch(() => {});
}
async function onPurchase(p: Purchase) {
  if (p.productId !== REMOVE_ADS) return;
  if (p.purchaseState === 'pending') {
    adFree.message = L.pending;
    adFree.busy = false;
    return;
  }
  if (p.purchaseState !== 'purchased') return;
  // T-11-966 광고 제거는 게스트도 사서 서버 확인을 기다리지 않는다. 지금 누른 결제의 새 거래면 스토어가 결제를 알린 이때 보낸다.
  if (adFree.busy) purchaseEvent.confirmed(purchaseEvent.take(p));
  // 마무리를 못 해도 구매는 끝났으니 먼저 광고를 끈다. 마무리는 다음 시작 때 스토어가 다시 알려 준다.
  grant();
  adFree.busy = false;
  adFree.message = L.done;
  noteStorePurchase([p]);
  // 스토어 마무리(Google 승인)를 네트워크 묶기보다 먼저 한다(3일 안에 승인하지 않으면 Google이 환불한다).
  await finishOwnedPurchase(p);
  if (await bindToAccount()) adFree.message = L.linked;
}

onStorePurchase((p) => void onPurchase(p));
// 다른 상품(소모성)을 사다 난 오류는 그쪽이 처리한다 — 광고 제거 구매 중일 때만 본다.
onStoreError((e) => {
  if (!adFree.busy) return;
  adFree.busy = false;
  purchaseEvent.end();
  adFree.message = e.code === ErrorCode.UserCancelled ? '' : L.payFail;
});

/** 앱 시작 때: 가격을 받아 두고, 이 스토어 계정에 구매 기록이 있으면 광고를 끈다. 창은 띄우지 않는다. */
export async function syncAdFree() {
  void flushAdFreeRecords();
  if (!SUPPORTED || !(await connectStore())) return;
  try {
    // Price availability is optional; it must not gate acknowledgement retries.
    void fetchProducts({ skus: [REMOVE_ADS], type: 'in-app' })
      .then((products) => {
        adFree.price = products?.find((p) => p.id === REMOVE_ADS)?.displayPrice ?? '';
      })
      .catch(() => {});
    const purchases = await getAvailablePurchases();
    if (owns(purchases)) {
      grant();
      noteStorePurchase(purchases);
      void bindToAccount();
    }
    for (const p of purchases)
      if (p.productId === REMOVE_ADS && p.purchaseState === 'purchased')
        await finishOwnedPurchase(p);
  } catch {
    // 스토어에 닿지 못하면 이번 실행은 그대로 둔다.
  }
}

/** '광고 제거' 버튼. 결과는 구매 이벤트로 온다. */
export async function buyAdFree() {
  if (!SUPPORTED || adFree.busy || adFree.owned || adFree.account) return;
  adFree.busy = true;
  adFree.message = '';
  purchaseEvent.begin(REMOVE_ADS);
  if (!(await connectStore())) {
    adFree.busy = false;
    purchaseEvent.end();
    adFree.message = L.storeFail;
    return;
  }
  const account = await adFreeAccount();
  await requestPurchase({
    request: {
      apple: { sku: REMOVE_ADS, ...(account ? { appAccountToken: account } : {}) },
      google: { skus: [REMOVE_ADS], ...(account ? { obfuscatedAccountId: account } : {}) },
    },
    type: 'in-app',
  }).catch(() => {
    adFree.busy = false;
    purchaseEvent.end();
    adFree.message = L.payStartFail;
  });
}

/** '구매 복원' 버튼(비소모성 상품은 스토어 심사에서 복원 버튼을 요구한다). */
export async function restoreAdFree() {
  if (!SUPPORTED || adFree.busy) return;
  adFree.busy = true;
  adFree.message = '';
  try {
    if (!(await connectStore())) throw new Error('connect');
    // 기기에 남은 구매 기록부터 본다. 없을 때만 스토어와 다시 맞추는데, 로그인 창을 닫거나
    // 계정이 없으면 끝나지 않을 수 있어 30초에서 끊는다.
    let restored = await getAvailablePurchases();
    let found = owns(restored);
    if (!found) {
      await Promise.race([
        restorePurchases(),
        new Promise((resolve) => setTimeout(resolve, 30_000)),
      ]);
      restored = await getAvailablePurchases();
      found = owns(restored);
    }
    if (found) {
      grant();
      noteStorePurchase(restored);
      for (const p of restored)
        if (p.productId === REMOVE_ADS && p.purchaseState === 'purchased')
          await finishOwnedPurchase(p);
      adFree.message = (await bindToAccount(true)) ? L.linked : L.restored;
    } else {
      adFree.message = adFree.account ? L.ownedAccount : L.noPurchase;
    }
  } catch {
    adFree.message = L.restoreFail;
  } finally {
    adFree.busy = false;
  }
}
