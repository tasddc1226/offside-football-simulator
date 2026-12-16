// T-11-512 클럽 멤버십(자동 갱신 구독). 스토어 결제가 끝나면 거래를 서버에 보내고(POST /v1/membership/iap), 서버가 구독을 묶은
// 뒤에만 스토어 거래를 마무리한다. 앱 시작 때는 스토어에 살아 있는 구독이 있을 때만 서버에 다시 보낸다(구독하지 않은 사람은
// 서버를 부르지 않는다). 혜택 끝 시각은 기기에도 남겨 오프라인이어도 그때까지 광고를 끈다.
// T-11-847 혜택은 서버가 정한다: 다른 스토어(iOS↔Android) · 웹 결제로 산 멤버십은 이 기기 스토어에 없으므로, 스토어에 구독이
// 없다고 지우지 않고 계정 응답(GET /v1/profile의 memberUntil, 앱 시작 때 이미 부른다)의 혜택 끝을 따른다.
import { Platform } from 'react-native';
import { proxy, subscribe } from 'valtio';
import {
  ErrorCode,
  fetchProducts,
  isEligibleForIntroOfferIOS,
  finishTransaction,
  getAvailablePurchases,
  requestPurchase,
  type Purchase,
} from 'expo-iap';
import type { MembershipResponse } from '@offside/contracts';
import {
  memberActive,
  MEMBERSHIP_INTRO_LIVE,
  MEMBERSHIP_INTRO_OFFER_ID,
  MEMBERSHIP_PRODUCT_ID,
} from '@offside/contracts/membership';
import { pickAndroidOffer, pickIosIntro, type MemberIntro } from '@offside/app-core/memberOffer';
import { claimMembershipIap } from '@offside/app-core/api/membership';
import type { PurchaseTicket } from '@offside/app-core/purchaseEvent';
import { iapText as IL } from '@offside/app-core/i18n/ko/iap';
import { membershipText as L } from '@offside/app-core/i18n/ko/membership';
import { toast } from '../game/host';
import { adFree } from './adFree';
import { onSessionChanged } from './session';
import { kv } from './setup';
import { accountCache } from '../store';
import { purchaseEvent } from './purchaseEvent';
import { connectStore, onStoreError, onStorePurchase, STORE_SUPPORTED } from './store';

const STORE = Platform.OS === 'ios' ? 'apple' : 'google';
const UNTIL = 'offside_member_until';
const isMember = (p: Purchase) => p.productId === MEMBERSHIP_PRODUCT_ID;

export const membership = proxy({
  /** 스토어가 알려 준 현지 월 가격. 없으면 가입 버튼을 보이지 않는다. */
  price: null as string | null,
  /** T-11-770e 이 계정이 받는 신규 구독자 첫 달 할인(없으면 null). 화면에 보인 값과 결제에 쓰는 요금제가 같다. */
  intro: null as MemberIntro | null,
  busy: false,
  restoring: false,
  /** 서버가 마지막으로 돌려준 상태(가입 뒤 화면이 바로 고친다). */
  state: null as MembershipResponse | null,
});

let account: string | null = null;
let offerToken: string | null = null;

/** 서버가 알려 준 혜택 끝을 기기에 남기고 광고 제거에 반영한다. */
function remember(until: string | null) {
  if (until) kv.set(UNTIL, until);
  else kv.remove(UNTIL);
  adFree.member = memberActive(until, new Date().toISOString());
}
remember(kv.getString(UNTIL) ?? null);

/** 서버에서 바로 받은 혜택 끝(거래 확인 · 멤버십 화면)을 남긴 시각. 그보다 먼저 계산된 계정 응답이 늦게 와도 덮지 않게 쓴다. */
let freshAt = 0;
const FRESH_MS = 2 * 60_000;

/**
 * T-11-847 계정 응답의 혜택 끝(서버 기준)을 따른다. 옛 서버라 값이 없으면(undefined) 그대로 둔다. 구단주가 아니면(로그인 해제 ·
 * 게스트) 혜택이 없다. 같은 값이어도 지금 시각으로 다시 판정해 앱을 켜 둔 채 끝난 혜택을 끈다.
 */
export function followAccount(value: (typeof accountCache)['value']) {
  if (!value || value === 'error') return;
  if (!value.linked.google && !value.linked.apple) {
    if (kv.getString(UNTIL)) remember(null);
    return;
  }
  if (value.memberUntil === undefined) return;
  const local = kv.getString(UNTIL) ?? null;
  if (value.memberUntil === local) {
    adFree.member = memberActive(local, new Date().toISOString());
    return;
  }
  // 방금 거래 확인으로 받은 새 기간보다 먼저 계산된 계정 응답이 늦게 오면 옛 끝으로 되돌리지 않는다(다음 계정 응답이 맞춘다).
  const older = value.memberUntil === null || (!!local && value.memberUntil < local);
  if (older && Date.now() - freshAt < FRESH_MS) return;
  remember(value.memberUntil);
}
subscribe(accountCache, () => followAccount(accountCache.value));

async function claim(p: Purchase, quiet: boolean, sale: PurchaseTicket | null = null) {
  if (!p.purchaseToken) return false;
  const r = await claimMembershipIap({ store: STORE, token: p.purchaseToken });
  if (!r.ok) {
    if (!quiet) toast(r.error.retryable ? IL.claimFail : r.error.message || IL.claimFail);
    return false;
  }
  membership.state = r.data;
  purchaseEvent.confirmed(sale);
  freshAt = Date.now();
  remember(r.data.until);
  await finishTransaction({ purchase: p, isConsumable: false }).catch(() => {});
  return true;
}

onStorePurchase((p) => {
  if (!isMember(p)) return;
  const mine = membership.busy;
  membership.busy = false;
  if (p.purchaseState === 'pending') {
    if (mine) toast(IL.pending);
    return;
  }
  if (p.purchaseState === 'purchased')
    void claim(p, false, mine ? purchaseEvent.take(p) : null).then((ok) => {
      if (ok && mine) toast(L.joined);
    });
});
onStoreError((e) => {
  if (!membership.busy) return;
  membership.busy = false;
  purchaseEvent.end();
  if (e.code !== ErrorCode.UserCancelled) toast(IL.payFail);
});

onSessionChanged(() => {
  account = null;
  offerToken = null;
  membership.price = null;
  membership.intro = null;
  membership.state = null;
  remember(null);
});

/** 멤버십 화면이 서버 상태를 받은 뒤 부른다. 서버가 이 스토어에서 가입을 받을 때만 스토어 가격을 묻는다. */
export async function syncMembershipStore(state: MembershipResponse) {
  membership.state = state;
  freshAt = Date.now();
  remember(state.until);
  account = state.account ?? null;
  if (!STORE_SUPPORTED || !account || !state.stores.includes(STORE)) {
    membership.price = null;
    membership.intro = null;
    return;
  }
  // 첫 달 할인은 화면 스위치가 켜져 있고 서버가 이 구단주에게 보여도 된다고 했을 때만 본다(대조군은 정상가).
  const introOn = (MEMBERSHIP_INTRO_LIVE || __DEV__) && state.introOffer === true;
  if (!(await connectStore())) return;
  try {
    const products = await fetchProducts({ skus: [MEMBERSHIP_PRODUCT_ID], type: 'subs' });
    const product = products?.find((p) => p.id === MEMBERSHIP_PRODUCT_ID);
    if (Platform.OS === 'android') {
      // 목록의 첫 요금제를 그냥 쓰지 않는다: 월 정상가 요금제와 (켜져 있으면) 정해 둔 ID의 신규 할인만 고른다.
      const picked = pickAndroidOffer(
        (product && 'subscriptionOffers' in product ? product.subscriptionOffers : null) ?? [],
        introOn ? MEMBERSHIP_INTRO_OFFER_ID : null,
      );
      offerToken = picked?.token ?? null;
      membership.price = picked?.price ?? null;
      membership.intro = picked?.intro ?? null;
    } else {
      offerToken = null;
      membership.price = product?.displayPrice ?? null;
      const group =
        product && 'subscriptionGroupIdIOS' in product ? product.subscriptionGroupIdIOS : null;
      // 자격을 확인하지 못하면 할인을 약속하지 않고 정상가만 보인다.
      const eligible =
        introOn && !!group && (await isEligibleForIntroOfferIOS(group).catch(() => false));
      membership.intro =
        product && 'introductoryPricePaymentModeIOS' in product
          ? pickIosIntro(product, eligible)
          : null;
    }
  } catch {
    membership.price = null;
    membership.intro = null;
  }
}

/** 멤버십 가입. 결과는 구매 이벤트로 온다. */
export async function joinMembership() {
  if (!STORE_SUPPORTED || membership.busy || !account) return;
  if (Platform.OS === 'android' && !offerToken) return toast(IL.storeFail);
  membership.busy = true;
  // 화면에 첫 달 할인을 보였으면 그 요금제로 결제한다(pickAndroidOffer · pickIosIntro).
  purchaseEvent.begin(MEMBERSHIP_PRODUCT_ID, membership.intro ? 'intro' : undefined);
  if (!(await connectStore())) {
    membership.busy = false;
    purchaseEvent.end();
    return toast(IL.storeFail);
  }
  await requestPurchase({
    request: {
      apple: { sku: MEMBERSHIP_PRODUCT_ID, appAccountToken: account },
      google: {
        skus: [MEMBERSHIP_PRODUCT_ID],
        obfuscatedAccountId: account,
        subscriptionOffers: [{ sku: MEMBERSHIP_PRODUCT_ID, offerToken: offerToken ?? '' }],
      },
    },
    type: 'subs',
  }).catch(() => {
    membership.busy = false;
    purchaseEvent.end();
    toast(IL.payStartFail);
  });
}

/** 스토어에 살아 있는 멤버십 구독(없으면 null, 스토어에 닿지 못하면 undefined). */
async function liveSubscription() {
  if (!STORE_SUPPORTED || !(await connectStore())) return undefined;
  const left = await getAvailablePurchases().catch(() => undefined);
  if (!left) return undefined;
  return left.find((p) => isMember(p) && p.purchaseState === 'purchased') ?? null;
}

/** '구매 복원': 스토어의 구독을 다시 보내 이 구단주에게 묶는다. */
export async function restoreMembership() {
  if (membership.restoring) return;
  membership.restoring = true;
  try {
    const p = await liveSubscription();
    if (p === undefined) return toast(IL.storeFail);
    if (!p) return toast(L.restoreNone);
    if (await claim(p, false)) toast(L.joined);
  } finally {
    membership.restoring = false;
  }
}

/**
 * 앱 시작 때: 스토어에 구독이 살아 있고 아는 혜택 끝이 가까우면 서버에 다시 보내 다음 기간을 받는다. 스토어에 구독이 없으면 아무것도
 * 지우지 않는다(T-11-847): 다른 스토어 · 웹 결제 멤버십일 수 있고, 만료는 혜택 끝 시각이, 환불은 서버 알림 → 계정 응답이 정한다.
 */
export async function recoverMembership() {
  const p = await liveSubscription();
  if (!p) return;
  // 아는 혜택 끝이 하루 넘게 남았으면 서버를 부르지 않는다(갱신 무렵에만 다음 기간을 받는다).
  const until = kv.getString(UNTIL);
  if (until && Date.parse(until) - Date.now() > 86_400_000) return;
  await claim(p, true);
}
