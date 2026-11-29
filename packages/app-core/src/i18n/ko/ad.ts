// 광고 제거 구매·복원과 보상형 광고 안내 — 앱 screens/settings/AdFreeSettings.tsx · platform/adFree.ts · platform/rewardedPeek.ts.
import { ns } from '../core';

const ko = {
  title: '광고 제거',
  // T-11-355 광고 제거가 무엇을 바꾸고 무엇은 그대로인지(공개 FAQ '광고 제거를 사면 무엇이 달라지나요?'와 같은 내용).
  body: '은퇴할 때 나오는 전면 광고를 영구히 꺼요. 후보 다시 뽑기·잠재력 보기·시즌 평가·잠재력 강화·시즌 결산 보너스·출석 한 번 더 받기의 보상형 광고도 광고 없이 바로 받아요. 확률과 횟수 상한은 그대로이고, 리롤권·스카우트권·강화권은 들어 있지 않아요. 구단주로 로그인한 채로 사거나 복원하면 계정에 묶여 같은 계정으로 로그인한 아이폰 · 안드로이드 어디서든 이어지고, 같은 스토어 계정의 다른 기기에서도 구매를 복원할 수 있어요.',
  owned: '광고 제거를 구매했어요. 고마워요.',
  checking: '스토어 확인 중…',
  buyPrice: (p: { price: string }) => `광고 제거 ${p.price}`,
  restore: '구매 복원',
  pending: '결제 승인을 기다리고 있어요. 승인되면 광고가 꺼져요.',
  done: '광고를 껐어요. 고마워요.',
  payFail: '결제하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  storeFail: '스토어에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  payStartFail: '결제를 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  restored: '구매를 복원해 광고를 껐어요.',
  noPurchase:
    '이 스토어 계정에는 광고 제거 구매 기록이 없어요. 다른 스토어(아이폰 · 안드로이드)에서 샀다면 산 기기에서 같은 구단주 계정으로 로그인한 채 앱을 한 번 열어 주세요. 그 뒤로는 이 기기에서도 광고가 꺼져요.',
  restoreFail: '복원하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  /** T-11-849 계정에 묶인 광고 제거(다른 기기 · 다른 스토어에서 산 것)로 광고를 껐을 때. */
  ownedAccount: '구단주 계정에 묶인 광고 제거로 광고를 껐어요.',
  /** T-11-849 로그인하지 않은 채 보는 광고 제거 카드의 안내. */
  guestNote:
    '로그인하지 않고 사면 이 스토어 계정에서만 복원돼요. 구단주로 로그인하면 계정에 묶여 다른 기기(아이폰 · 안드로이드)에서도 이어져요.',
  linked:
    '광고 제거를 구단주 계정에 묶었어요. 같은 계정으로 로그인한 다른 기기에서도 광고가 꺼져요.',
  rewardedUnavailable: '지금은 광고를 불러올 수 없어요. 잠시 뒤 다시 시도해 주세요.',
  // T-11-811 연달아 실패하면 2분 동안 광고를 부르지 않는다(rewarded.ts PAUSE_MS와 맞춤).
  rewardedPaused:
    '광고를 여러 번 불러오지 못했어요. 2분 뒤에 다시 눌러 주세요. 광고 차단 앱이나 VPN을 쓰고 있다면 끄면 나아질 수 있어요.',
  rewardedWatch: '광고를 끝까지 보면 평가를 볼 수 있어요.',
  // T-11-154 광고 보고 후보 다시 뽑기(리롤권 없이, 하루 2번).
  adRerollBtn: (p: { n: number }) => `광고 보고 다시 뽑기 (오늘 ${p.n}번 남음)`,
  adRerollFreeBtn: (p: { n: number }) => `후보 다시 뽑기 (오늘 ${p.n}번 남음)`,
  /** T-11-221 후보 화면 반폭 톤 버튼 글자와 오른쪽 배지(광고 · 남은 횟수). 전체 문구는 접근성 이름(adRerollBtn). */
  adRerollShort: '다시 뽑기',
  adRerollBadge: (p: { n: number; ad: boolean }) => (p.ad ? `광고 · ${p.n}번` : `${p.n}번`),
  /** T-11-224 무료 · 광고 다시 뽑기도 리롤권처럼 먼저 묻는다(모두 열기와 헷갈려 잘못 눌렀다는 제보). */
  adRerollConfirm: (p: { n: number }) =>
    `후보 3명을 다시 뽑을까요? 지금 후보와 확인한 잠재력 범위는 사라지고, 오늘 ${p.n}번 남아요.`,
  adRerollWatch: '광고를 끝까지 봐야 후보를 다시 뽑을 수 있어요.',
  adRerollDone: (p: { n: number }) => `후보를 다시 뽑았어요. 오늘 ${p.n}번 더 뽑을 수 있어요.`,
  // T-11-720 시즌 결산 보너스(선수 자금, 시즌마다 한 번)와 출석 한 번 더 받기(하루 한 번).
  seasonBonusAd: (p: { money: string }) => `광고 보고 결산 보너스 ${p.money}`,
  seasonBonusFree: (p: { money: string }) => `결산 보너스 ${p.money} 받기`,
  seasonBonusWatch: '광고를 끝까지 봐야 결산 보너스를 받을 수 있어요.',
  seasonBonusDone: (p: { money: string }) => `결산 보너스 ${p.money}을 받았어요.`,
  attendAd: '광고 보고 한 번 더 받기',
  attendFree: '한 번 더 받기',
  attendWatch: '광고를 끝까지 봐야 한 번 더 받을 수 있어요.',
  attendFail: '받지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  // T-11-823 랭크 경기 수입 한 번 더 받기(경기마다 한 번).
  incomeAd: '광고 보고 한 번 더 받기',
  incomeFree: '한 번 더 받기',
  incomeWatch: '광고를 끝까지 봐야 한 번 더 받을 수 있어요.',
  incomeFail: '받지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  incomeGot: (p: { amount: string }) => `경기 수입을 한 번 더 받았어요 +${p.amount}`,
};

export type AdMsgs = typeof ko;
export const adText = ns('ad', ko);
