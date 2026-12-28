// 보상형 광고(AdMob) 공용 재생. 후보 잠재력(T-11-118, 후보 다시 뽑기 T-11-154도 같은 단위)·잠재력 엿보기·강화가 쓴다.
// T-11-117 두 곳의 실적을 따로 보려고 광고 단위를 나눴다(재생 흐름은 같다).
// 기본은 비개인화 광고이고(T-11-632 시험군 제외), 동의는 배너와 같은 UMP를 쓴다. 개발 빌드는 구글 테스트 광고를 쓴다.
// T-11-558 버튼이 보이면 SDK 미리 불러오기(Ad Preloading)로 단위마다 1개를 준비해 두고, 누르면 바로 띄운다.
// 준비된 광고가 없거나 미리 불러오기를 못 쓰면 예전처럼 누른 뒤에 불러온다.
// T-11-811 실패하면 까닭(광고 없음 · 네트워크 · 시간 초과 등)을 깔때기에 같이 남기고, 연달아 실패하면 잠시 다시 부르지 않는다.
// 한 기기에서 광고가 몇 시간째 안 들어와 한 시간에 수십 번 다시 누른 일이 있었다(11-21, 일본 iOS 유저 의견).
// T-11-975 쉬는 동안에도 SDK가 이미 준비해 둔 광고가 있으면 띄운다. 앱이 광고를 따로 부르지는 않지만, 꺼내 쓴 자리는 SDK가
// 알아서 다시 채운다. 실패의 36%가 쉬는 2분 안에 다시 누른 것이었다(12-04~17). 동의 확인이 오류로 끝나 못 만든 풀은 다음에
// 누를 때 다시 만든다.
import type { RewardFailReason } from '@offside/app-core/analytics-native';
import { Platform } from 'react-native';
import {
  AdEventType,
  AdFormat,
  AdPoolPresets,
  AdPools,
  RewardedAd,
  RewardedAdEventType,
  TestIds,
  type AdPool,
} from 'react-native-google-mobile-ads';
import { adText } from '@offside/app-core/i18n/ko/ad';
import { adRequestOptions, askConsent, consentErrored } from './adConsent';
import { adFree, adsOff } from './adFree';
import { countReward } from './adUsage';
import { rewardFunnel } from './adFunnel';
import {
  addPool,
  beginPause,
  checkReady,
  endPause,
  livePool,
  rewardPaused,
  setReady,
} from './rewardPause';

/** AdMob 보상형 광고 단위. 단위가 없는 플랫폼은 광고 제거 구매자만 보상을 받는다. */
const UNITS = {
  candidates: {
    ios: 'ca-app-pub-3797087216173591/3708867561',
    android: 'ca-app-pub-3797087216173591/3204550669',
  },
  /** ios·android-scout-peek-rewarded */
  peek: {
    ios: 'ca-app-pub-3797087216173591/6888876318',
    android: 'ca-app-pub-3797087216173591/3915228615',
  },
  /** ios·android-potential-boost-rewarded */
  boost: {
    ios: 'ca-app-pub-3797087216173591/9962450572',
    android: 'ca-app-pub-3797087216173591/7873589266',
  },
  /** T-11-702 랭크 다른 상대 찾기. 따로 만든 단위가 생기기 전까지 후보 잠재력 단위를 같이 쓴다. */
  repick: {
    ios: 'ca-app-pub-3797087216173591/3708867561',
    android: 'ca-app-pub-3797087216173591/3204550669',
  },
  /** T-11-720 ios·android-season-bonus-rewarded(시즌 결산 보너스) */
  season: {
    ios: 'ca-app-pub-3797087216173591/8115905453',
    android: 'ca-app-pub-3797087216173591/5489742110',
  },
  /** T-11-720 ios·android-attendance-double-rewarded(출석 한 번 더 받기) */
  attendance: {
    ios: 'ca-app-pub-3797087216173591/9261466164',
    android: 'ca-app-pub-3797087216173591/8363317467',
  },
  /** T-11-733 전성기 연장. 따로 만든 단위가 생기기 전까지 잠재력 강화 단위를 같이 쓴다(실적은 adUsage e · GA4 place로 나눠 본다). */
  prime: {
    ios: 'ca-app-pub-3797087216173591/9962450572',
    android: 'ca-app-pub-3797087216173591/7873589266',
  },
  /** T-11-735 명품 경매 새로 받기. 전성기 연장과 같이 잠재력 강화 단위를 쓴다(adUsage u · GA4 place로 나눠 본다). */
  auction: {
    ios: 'ca-app-pub-3797087216173591/9962450572',
    android: 'ca-app-pub-3797087216173591/7873589266',
  },
  /** T-11-823 랭크 경기 수입 한 번 더 받기. 따로 만든 단위가 생기기 전까지 출석 한 번 더 단위를 같이 쓴다(GA4 place로 나눠 본다). */
  income: {
    ios: 'ca-app-pub-3797087216173591/9261466164',
    android: 'ca-app-pub-3797087216173591/8363317467',
  },
};
export type RewardPlacement = keyof typeof UNITS;
const unitOf = (p: RewardPlacement) => (__DEV__ ? TestIds.REWARDED : Platform.select(UNITS[p]));

/** 이 자리의 광고 단위(같은 단위를 쓰는 자리는 준비된 광고도 같이 쓴다). */
export const rewardUnit = unitOf;

/** 광고를 볼 수 있거나(단위 있음) 광고 없이 받을 수 있으면(광고 제거) 버튼을 보인다. */
export const rewardAvailable = (p: RewardPlacement) => adsOff(adFree) || !!unitOf(p);
/** 보상 버튼 종류 — 광고 제거 구매자는 'free', 광고를 볼 수 있으면 'ad', 둘 다 아니면 null. owned는 화면이 구독한 값. */
export const rewardOffer = (p: RewardPlacement, owned: boolean): 'free' | 'ad' | null =>
  owned ? 'free' : unitOf(p) ? 'ad' : null;

/**
 * 광고를 띄운 결과 — 끝까지 봐서 보상(earned), 보다가 닫음(closed), 불러오기·보여 주기 실패(failed).
 * 불러오지 못한 광고(게재 제한 · 광고 없음 · 네트워크)를 '끝까지 안 봤다'로 안내하지 않으려고 나눈다.
 */
type WatchResult = 'earned' | 'closed' | 'failed';
type Watched = { result: WatchResult; reason?: RewardFailReason; openMs?: number };

/** SDK 오류를 실패 까닭으로. 보여 주는 단계의 오류는 까닭과 상관없이 show다. */
export function failReason(error: unknown): RewardFailReason {
  const e = (error ?? {}) as { reason?: unknown; phase?: unknown };
  if (e.phase === 'show') return 'show';
  switch (e.reason) {
    case 'no-fill':
    case 'mediation-no-fill':
      return 'no_fill';
    case 'network-error':
      return 'network';
    case 'timeout':
      return 'timeout';
    // T-11-975 '그 밖'이 Android 실패의 7%라 SDK가 알려 주는 갈래는 나눠 남긴다.
    case 'internal-error':
    case 'server-error':
      return 'internal';
    case 'invalid-request':
    case 'invalid-argument':
      return 'invalid';
    case 'mediation-adapter-error':
    case 'mediation-data-error':
      return 'adapter';
    default:
      return 'other';
  }
}

/** 보상형 광고 하나를 띄우는 데 필요한 것 — 바로 만든 광고와 미리 불러 둔 광고가 같이 쓴다. */
type Playable = Pick<RewardedAd, 'show' | 'addAdEventListener'>;

/**
 * T-11-877b 광고가 열렸다 닫혔는데 보상 신호가 아직 없으면 이만큼 기다렸다가 판정한다. iOS는 보상 신호와 닫힘 신호가 따로 와서,
 * 닫힘이 먼저 오면 끝까지 본 사람이 '끝까지 보지 않음'으로 끝났다. 건너뛴 사람의 안내는 이만큼 늦어진다.
 */
export const EARN_GRACE_MS = 800;

/** 띄우고 닫힐 때까지 기다린다. loaded가 있으면 LOADED를 기다렸다가 띄우고(바로 만든 광고), 없으면 바로 띄운다. */
function play(ad: Playable, load?: () => void): Promise<Watched> {
  return new Promise((resolve) => {
    let earned = false;
    let openedAt: number | undefined;
    let closedAt: number | undefined;
    let requested = false;
    let settled = false;
    let reason: RewardFailReason = 'other';
    let grace: ReturnType<typeof setTimeout> | undefined;
    const offs = [
      ad.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
        earned = true;
        // 닫힌 뒤 기다리던 중에 온 보상 신호면 바로 끝낸다.
        if (grace) done();
      }),
      ad.addAdEventListener(AdEventType.OPENED, () => {
        openedAt ??= Date.now();
        clearTimeout(timer);
      }),
      ad.addAdEventListener(AdEventType.CLOSED, () => {
        closedAt ??= Date.now();
        if (earned || openedAt === undefined) return done();
        grace ??= setTimeout(done, EARN_GRACE_MS);
      }),
      ad.addAdEventListener(AdEventType.ERROR, (error) => {
        // 닫힘 뒤 보상 신호를 기다리는 중이면 그 판정에 맡긴다.
        if (grace) return;
        reason = failReason(error);
        done();
      }),
    ];
    // 불러오기가 끝나지 않으면(네트워크) 20초에서 끊는다. 보여 주는 중이면 닫힐 때 끝난다.
    let timer: ReturnType<typeof setTimeout> | undefined;
    // 한 번만 판정한다(보상은 claimReward가 이 결과로 한 번 준다). 끝난 뒤에는 리스너가 없어 늦은 신호가 다시 주지 못한다.
    function done() {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(grace);
      offs.forEach((off) => off());
      const timing =
        openedAt !== undefined && closedAt !== undefined
          ? { openMs: Math.max(0, closedAt - openedAt) }
          : {};
      if (earned) resolve({ result: 'earned', ...timing });
      else if (openedAt !== undefined) resolve({ result: 'closed', ...timing });
      else resolve({ result: 'failed', reason });
    }
    const showFailed = () => {
      reason = 'show';
      done();
    };
    function armTimeout() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (openedAt !== undefined) return;
        reason = 'timeout';
        done();
      }, 20_000);
    }
    function showOnce() {
      if (requested || settled) return;
      requested = true;
      armTimeout();
      try {
        ad.show().catch(showFailed);
      } catch {
        showFailed();
      }
    }
    if (load) {
      offs.push(ad.addAdEventListener(RewardedAdEventType.LOADED, showOnce));
      armTimeout();
      try {
        load();
      } catch (error) {
        if (!requested) {
          reason = failReason(error);
          done();
        }
      }
    } else showOnce();
  });
}

function watch(unit: string): Promise<Watched> {
  const ad = RewardedAd.createForAdRequest(unit, adRequestOptions());
  return play(ad, () => ad.load());
}

/**
 * 단위마다 미리 불러오기 풀 하나. 만들지 못하면(미리 불러오기를 못 쓰는 기기 · 동의하지 않음) null로 남겨 이번 실행에서는 다시
 * 만들지 않는다. 동의 확인이 오류로 끝난 것만 표시해 두었다가(retryable) 누를 때 다시 만든다(T-11-975). 화면이 뜰 때마다
 * 다시 만들지는 않는다(실패할 동의 확인이 한도 없이 되풀이된다).
 */
const pools = new Map<string, Promise<AdPool | null>>();
/** 풀 만들기 · 꺼내기가 이 시간 안에 끝나지 않으면 기다리지 않고 바로 불러온다. */
const POOL_WAIT_MS = 3_000;

const within = <T>(p: Promise<T>, ms: number, late?: (v: T) => void) =>
  new Promise<T | null>((resolve) => {
    let over = false;
    const timer = setTimeout(() => {
      over = true;
      resolve(null);
    }, ms);
    void p.then(
      (v) => {
        if (over) return late?.(v);
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });

const retryable = new Set<string>();

function poolOf(unit: string, retry = false) {
  let pool = pools.get(unit);
  if (pool && retry && retryable.delete(unit)) pool = undefined;
  if (!pool) {
    const made: Promise<AdPool | null> = askConsent()
      .then((ok) => {
        if (ok)
          return AdPools.create(
            AdPoolPresets.fullscreen(AdFormat.REWARDED, unit, {
              requestOptions: adRequestOptions(),
            }),
          );
        if (consentErrored() && pools.get(unit) === made) retryable.add(unit);
        return null;
      })
      .catch(() => null);
    void made.then((p) => {
      if (p && pools.get(unit) === made) addPool(unit, p);
    });
    pool = made;
    pools.set(unit, pool);
  }
  return pool;
}

/** 보상 버튼이 보일 때 부른다. 광고 제거 구매자 · 단위 없음은 부르지 않는다. 이미 준비 중이면 아무것도 하지 않는다. */
export function prepareReward(p: RewardPlacement) {
  const unit = unitOf(p);
  if (!unit || adsOff(adFree) || rewardPaused()) return;
  rewardFunnel('view', p);
  void poolOf(unit);
}

/** 풀에서 띄울 수 있는 광고 하나를 꺼낸다. ms 안에 못 꺼내거나 낡았으면 null. */
async function takePooled(pool: AdPool, ms: number) {
  const r = await within(pool.poll(), ms, (late) => {
    if (late.status === 'filled') late.ad.destroy();
  });
  if (r?.status !== 'filled') return null;
  const ad = r.ad;
  if (ad.format !== AdFormat.REWARDED || ad.isStaleByPolicy()) {
    ad.destroy();
    return null;
  }
  return ad;
}

/** 미리 불러 둔 광고를 띄운다. 꺼낼 광고가 없거나 띄우지 못하면 null(바로 불러오기로 넘어간다). */
async function watchPooled(made: Promise<AdPool | null>): Promise<Watched | null> {
  const pool = await within(made, POOL_WAIT_MS);
  const ad = pool && (await takePooled(pool, POOL_WAIT_MS));
  if (!ad) return null;
  const watched = await play(ad);
  ad.destroy();
  return watched.result === 'failed' && watched.reason !== 'timeout' ? null : watched;
}

/** 쉬는 동안 준비된 광고가 있는지 보는 시간. 없으면 바로 쉬는 중 안내를 보인다. */
export const PAUSED_POLL_MS = 500;
/** 쉬는 동안: 다 만들어진 풀에 준비된 광고가 있을 때만 띄운다. 없으면 null. */
async function watchReady(unit: string | undefined): Promise<Watched | null> {
  const pool = unit && livePool(unit);
  const ad = pool && (await takePooled(pool, PAUSED_POLL_MS));
  if (!ad) return null;
  const watched = await play(ad);
  ad.destroy();
  return watched;
}

/** 이만큼 연달아 실패하면(곳 상관없이) 잠시 광고를 부르지 않는다. 보상을 받거나 광고가 열리면 처음부터 센다. */
export const FAIL_STREAK = 3;
let failStreak = 0;

/**
 * 보상을 받으면 onEarned를 부르고 ''를, 못 받으면 보여 줄 안내를 돌려준다(동의·불러오기 실패 = 불러올 수 없음,
 * 끝까지 보지 않음 = skipped, 연달아 실패해 잠시 쉼 = rewardedPaused).
 * 광고 제거 구매자는 광고 없이 바로 받는다.
 */
let pendingAd = false;
export async function claimReward(
  p: RewardPlacement,
  onEarned: () => void,
  skipped: string,
): Promise<string> {
  if (pendingAd) return adText.rewardedUnavailable;
  pendingAd = true;
  try {
    return await claimOnce(p, onEarned, skipped);
  } finally {
    pendingAd = false;
  }
}

async function claimOnce(
  p: RewardPlacement,
  onEarned: () => void,
  skipped: string,
): Promise<string> {
  const free = adsOff(adFree);
  if (!free) {
    const unit = unitOf(p);
    rewardFunnel('press', p);
    let watched: Watched;
    if (rewardPaused()) {
      // 쉬는 동안에는 앱이 광고를 부르지 않는다. 다 만들어진 풀에 준비된 광고가 있을 때만 띄운다.
      const ready = await watchReady(unit);
      if (!ready || ready.result === 'failed') {
        // 준비된 광고가 있었는데 못 띄웠으면 그 까닭을 남긴다. 쉬는 시간과 연속 실패 횟수는 그대로 둔다.
        rewardFunnel('failed', p, ready?.reason ?? 'paused');
        // 꺼내지 못했으면(그사이 낡음 · 응답이 늦음) 버튼을 잠그고 풀에 다시 물어본다. 채워지면 풀 이벤트로도 풀린다.
        if (unit) {
          if (!ready) setReady(unit, false);
          void checkReady(unit);
        }
        return adText.rewardedPaused;
      }
      watched = ready;
    } else if (!unit) watched = { result: 'failed', reason: 'no_unit' };
    else if (!(await askConsent()))
      watched = { result: 'failed', reason: consentErrored() ? 'consent_error' : 'consent' };
    else watched = (await watchPooled(poolOf(unit, true))) ?? (await watch(unit));
    const { result, reason } = watched;
    if (result === 'failed') {
      rewardFunnel(result, p, reason);
      failStreak += 1;
      if (failStreak < FAIL_STREAK) return adText.rewardedUnavailable;
      failStreak = 0;
      beginPause();
      return adText.rewardedPaused;
    }
    rewardFunnel(result, p, undefined, watched.openMs);
    failStreak = 0;
    endPause();
    if (result === 'closed') return skipped;
  }
  // 광고 이용 요약(시즌 업로드)은 커리어 화면의 자리만 센다(구단 화면의 상대 다시 찾기 · 경기 수입은 GA4로 본다).
  if (p !== 'repick' && p !== 'income') countReward(p, free);
  onEarned();
  return '';
}
