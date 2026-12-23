// T-11-068 광고 동의(UMP). EEA·영국·스위스는 AdMob 'OFFSIDE 유럽 동의' 메시지를 처음 광고를 요청할 때 한 번 띄운다.
// 배너(AdSlot)와 보상형 광고(T-11-079 rewardedPeek)가 같이 쓴다. 확인은 성공하면 앱 실행마다 한 번, 대상 지역이 아니면 창 없이 끝난다.
// 확인이 오류로 끝나면 기기에 남은 지난 동의 결과로 요청할 수 있을 때만 잠시 이어 가고(T-11-975), 그것도 안 되면 광고를
// 요청하지 않는다. 두 경우 모두 기억하지 않고 다시 확인한다(T-11-877b).
// T-11-143 운영자 기기는 실제 광고 대신 테스트 광고를 받는다(무효 트래픽 방지). 앱을 지웠다 깔면 ID가 바뀔 수 있다.
// ID는 기기 로그의 "<Google> To get test ads on this device" 줄에서 찾는다(해시값이라 비밀값 아님).
// T-11-478 동의 뒤 SDK를 초기화하고 광고를 요청한다. 미디에이션 어댑터(Meta · Liftoff · Pangle)는 초기화 때 준비되므로,
// 초기화 없이 바로 요청하면 첫 요청에 입찰 신호가 빠진다. 초기화가 늦어도 광고를 막지 않게 INIT_WAIT_MS까지만 기다린다.
// T-11-632 · T-11-687 요청 옵션은 여기서 정한다. 동의 확인 전과 iOS · 동의 메시지 지역은 비개인화이고, Android는 방침 9항의
// 날짜부터 풀린다(adPersonalization.ts).
// T-11-698 iOS는 추적 허용 여부를 읽어 넘긴다. T-11-740부터 ATT 창은 앱이 직접 띄우고(tracking.ts), 광고 요청 전에 그 답을 기다린다.
// T-11-988 iOS에서 '추적 안 함'을 고른 기기에는 동의 메시지(쿠키 안내)를 띄우지 않는다. 동의가 필요한 지역이면 광고를 요청하지
// 않고, 그 밖의 지역은 비개인화 광고만 요청한다(심사 5.1.1(iv), 1.1.13).
import { Platform } from 'react-native';
import mobileAds, { AdsConsent, AdsConsentStatus } from 'react-native-google-mobile-ads';
import { deviceLocales } from '@offside/app-core/i18n/core';
import { allowPersonalizedAds } from './adPersonalization';
import { askTracking } from './tracking';

// T-11-587 운영자 iPhone 재설치로 바뀐 ID(9401…)를 더한다. 옛 ID는 다른 설치본용으로 남긴다.
const TEST_DEVICES = ['cf501bb8e326505e664bd41f504f4164', '9401ba83ecab139866f77381004260bc'];
const INIT_WAIT_MS = 5_000;

let nonPersonalizedOnly = true;
/** askConsent가 끝난 뒤 광고를 만들 때 부른다. */
export const adRequestOptions = () => ({ requestNonPersonalizedAdsOnly: nonPersonalizedOnly });

// T-11-877b 오류로 끝난 확인(네트워크 등)은 기억하지 않는다. 한 번 실패하면 앱을 다시 켤 때까지 모든 보상 광고가 동의 실패로
// 끝났다. 진행 중인 확인은 같이 기다리고, 오류로 끝나면 다음 요청이 다시 확인한다. 답을 받은 결과(요청 가능 · 동의하지 않아
// 요청 불가)는 앱 실행 동안 기억해 동의 창을 다시 띄우지 않는다.
// T-11-975 확인 요청이 오류로 끝나면(네트워크 등) 기기에 남아 있는 지난 실행의 동의 결과를 읽어, 그때 요청할 수 있었으면
// 이어 간다(UMP 안내 방식). Android 보상형 실패의 10%(2주 532건)가 동의 확인 실패였고 89%가 전에 쓰던 사람이었다.
// 남은 결과로도 요청할 수 없으면 실패로 끝내고 기억하지 않는다. 화면 계측이 두 경우를 나눠 보게 errored를 남긴다.
// 지난 결과로 이은 것은 실제 확인이 아니라서 RECHECK_MS만 쓰고 버린다. 그 뒤 첫 요청이 다시 확인한다(네트워크가 돌아오면
// 동의 창 · 개인화 설정이 제대로 잡힌다). 바로 버리지 않는 것은 화면이 뜰 때마다 실패할 확인을 되풀이하지 않기 위해서다.
export const RECHECK_MS = 60_000;
let recheckAt = 0;
let usedLast = false;
let errored = false;
/** 마지막 askConsent가 false였을 때 그 까닭이 확인 오류였는지(동의하지 않음과 나눈다). */
export const consentErrored = () => errored;
let consent: Promise<boolean> | undefined;
export const askConsent = () => {
  if (recheckAt && Date.now() >= recheckAt) {
    recheckAt = 0;
    consent = undefined;
  }
  const asked: Promise<boolean> = (consent ??= gather().then(
    (ok) => {
      errored = false;
      if (usedLast && consent === asked) recheckAt = Date.now() + RECHECK_MS;
      return ok;
    },
    () => {
      if (consent === asked) consent = undefined;
      errored = true;
      return false;
    },
  ));
  return asked;
};

const gather = () => {
  usedLast = false;
  let refused = false;
  return askTracking()
    .then((granted) => {
      refused = Platform.OS === 'ios' && !granted;
      return mobileAds().setRequestConfiguration({ testDeviceIdentifiers: TEST_DEVICES });
    })
    .then(() =>
      (refused ? AdsConsent.requestInfoUpdate() : AdsConsent.gatherConsent()).catch(
        async (error: unknown) => {
          const last = await AdsConsent.getConsentInfo();
          if (!last.canRequestAds) throw error;
          usedLast = true;
          return last;
        },
      ),
    )
    .then(async (info) => {
      if (!info.canRequestAds) return false;
      if (refused && info.status !== AdsConsentStatus.NOT_REQUIRED) return false;
      nonPersonalizedOnly = !allowPersonalizedAds({
        os: Platform.OS,
        locales: deviceLocales(),
        consentRequired: info.status !== AdsConsentStatus.NOT_REQUIRED,
        ...(Platform.OS === 'ios' ? { tracking: await askTracking() } : {}),
      });
      await Promise.race([
        mobileAds()
          .initialize()
          .catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, INIT_WAIT_MS)),
      ]);
      return true;
    });
};
