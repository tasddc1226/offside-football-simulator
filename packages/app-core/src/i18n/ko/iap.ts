// T-11-174 인앱 상품(리롤권 · 잠재력 강화권 묶음) — 앱 platform/iapItems.ts · IapPacks.tsx · 선수 탭 강화 카드.
import { ns } from '../core';

const ko = {
  ownedTickets: ({ n }: { n: number }) => `보유 ${n}장`,
  renameHint: '선수 이름을 바꿔요',
  physiqueHint: '카드의 키와 몸무게를 바꿔요',
  portraitPack: (p: { n: number }) => `AI 초상화 생성권 ${p.n}장`,
  portraitDone: '초상화 생성권을 받았어요. 보관함에서 다시 확인해 주세요.',
  physiqueTitle: '은퇴 카드 체격 변경권',
  physiqueNote: '보유 선수 관리에서 카드에 표시할 키와 몸무게를 바꿔요. 경기력은 그대로예요.',
  physiqueHave: '보유 변경권',
  physiqueApply: '변경권 1장으로 적용',
  physiqueHeight: '키 (cm)',
  physiqueWeight: '몸무게 (kg)',
  physiqueListed: '판매를 내린 뒤 바꿀 수 있어요.',
  physiqueDone: '체격 변경권을 받았어요.',
  packsTitle: '스토어에서 사기',
  rerollPack: (p: { n: number }) => `리롤권 ${p.n}장`,
  boostPack: (p: { n: number }) => `잠재력 강화권 ${p.n}장`,
  renamePack: (p: { n: number }) => `선수 이름 변경권 ${p.n}장`,
  busy: '결제 중…',
  loading: '스토어 확인 중…',
  storeFail: '스토어에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  payStartFail: '결제를 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  payFail: '결제하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  pending: '결제 승인을 기다리고 있어요. 승인되면 자동으로 받아요.',
  rerollDone: (p: { n: number }) => `리롤권을 받았어요. 이제 ${p.n}장이에요.`,
  boostDone: (p: { n: number }) => `잠재력 강화권을 받았어요. 이제 ${p.n}장이에요.`,
  renameDone: (p: { n: number }) => `선수 이름 변경권을 받았어요. 이제 ${p.n}장이에요.`,
  claimFail:
    "결제는 끝났어요. 받는 중에 문제가 생겼어요. '지급 다시 확인'을 누르거나 다음에 앱을 열면 다시 받아요.",
  // T-11-434 상품을 못 불러왔을 때 · 로그인 전 · 받지 못한 결제가 남았을 때
  loadFail: '상품을 불러오지 못했어요.',
  retry: '다시 확인',
  loginHint: '로그인하면 스토어에서 살 수 있어요.',
  claimLeft: '결제했지만 아직 받지 못한 상품이 있어요.',
  claimRetry: '지급 다시 확인',
  claimNone: '받지 못한 결제가 없어요.',
  rerollNote:
    '리롤권은 새 선수를 만들 때 후보 3명을 다시 뽑는 데 써요. 결제는 스토어 계정으로 하고, 이 구단주 계정에 들어와요.',
  boostBuyLead: '강화권으로 광고 없이 바로, 횟수 상한 없이 더 시도할 수 있어요.',
  boostNote: (p: { chance: number }) =>
    `강화권은 이번 시즌 시도를 했거나 자금이 모자랄 때 한 장에 한 번 시도해요. 광고 · 구단 자금 추가 시도와 달리 횟수 상한이 없어요. 지금 성공 확률은 ${p.chance}%예요(실패하면 다음 확률이 올라요).`,
  // T-11-178 구단주 화면 리롤권 상점 아래 잠재력 강화권 상점.
  shopTitle: '잠재력 강화권 상점',
  shopSub: '선수 탭 잠재력 강화에서 써요',
  shopSubHave: (p: { n: number }) => `가진 강화권 ${p.n}장 · 선수 탭 잠재력 강화에서 써요`,
  shopNote:
    '강화권은 이번 시즌 시도를 했거나 자금이 모자랄 때 한 장에 한 번 시도해요. 광고 · 구단 자금 추가 시도와 달리 횟수 상한이 없고, 성공 확률은 같아요. 결제는 스토어 계정으로 하고, 이 구단주 계정에 들어와요.',
  shopWeb: '강화권은 앱에서 살 수 있어요.',
};

export type IapMsgs = typeof ko;
export const iapText = ns('iap', ko);
