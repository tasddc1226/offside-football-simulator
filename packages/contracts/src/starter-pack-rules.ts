// T-11-770d 스타터팩(기획 T-11-747 R2, T-11-806 전 이름 첫 구매 묶음). 로그인한 구단주가 계정마다 한 번 사는 소모성 묶음으로,
// 세 가지 아이템을 한 번에 준다(T-11-806부터 결제 이력 · 은퇴 선수 · 대조군 조건 없음). 서버(자격 · 지급)와 화면(안내)이 같은 값을 쓰게 한 곳에 둔다. zod 없는 서브패스(`@offside/contracts/starter-pack`).
import type { AttendanceReward } from './attendance-rules.js';

/**
 * App Store Connect · Play Console에 같은 ID로 만드는 소모성 상품. 지급 구성은 서버가 정하므로 구성을 바꾸면 새 판(version)을 만들고
 * 스토어 설명을 고친다. 이미 팔린 판이 있는데 구성이 크게 바뀌면 새 ID를 검토한다.
 */
export const STARTER_PACK_PRODUCT_ID = 'com.offsidelab.app.starter_v1';
/** 구성의 판. 거래 원장에 같이 적어, 나중에 구성이 바뀌어도 그 거래가 받은 것을 안다. */
export const STARTER_PACK_VERSION = 'v2';
/**
 * 판마다의 구성. 시즌 패스 1단계(스카우트 2 · 강화 10 · 리롤 10, 9,900원)보다 원당 스카우트권이 많지 않게 스카우트는 1장으로
 * 둔다. 카드 강화 시도 · 보호 · 구단 자금은 넣지 않는다.
 */
export const STARTER_PACK_ITEMS: Record<string, AttendanceReward> = {
  v1: { scout: 1, boost: 5, reroll: 5 },
  // T-11-808 v1은 상점 기본 묶음 장당 가격(스카우트 1,100 · 강화 220 · 리롤 220)으로 정확히 3,300원이라 할인이 없었다. 장당 스카우트
  // 수는 그대로 두고 강화 · 리롤만 늘려 상점가 약 5,500원어치(약 40% 할인). v1은 한 건도 팔리지 않아 같은 상품 ID로 판만 올린다.
  v2: { scout: 1, boost: 10, reroll: 10 },
};
export const starterPackItems = (version: string = STARTER_PACK_VERSION): AttendanceReward =>
  STARTER_PACK_ITEMS[version] ?? {};
/** 한국 기준가(원). 실제 결제 금액은 스토어가 나라에 맞춰 보인다. */
export const STARTER_PACK_PRICE_KRW = 3300;
/**
 * 화면에 입구를 보이는지. 스토어 상품 승인 · 서버 STARTER_PACK_ENABLED · 실기기 결제 확인이 끝나면 true로 바꿔 연다(false면
 * 개발 빌드에서만 보인다). 판매 자체는 서버가 정한다.
 */
export const STARTER_PACK_LIVE = true;

/**
 * T-11-850 앱 홈 스타터팩 카드 기간(제3기 리그 개막 주말, 2026-12-06 00:00 ~ 12-07 23:59 KST). 밸런스 `starterHomeCard`가
 * 1이면 이 기간만, 2면 시작 뒤 계속, 0이면 끈다. 카드는 서버가 살 수 있다고 한(eligible) 로그인 구단주에게만 보인다.
 */
export const STARTER_HOME_FROM = '2026-12-05T15:00:00.000Z';
export const STARTER_HOME_UNTIL = '2026-12-07T15:00:00.000Z';
/** 지금 홈에 카드를 둘 때인지(mode = 밸런스 starterHomeCard). */
export const starterHomeOpen = (now: string, mode: number): boolean =>
  mode >= 1 && now >= STARTER_HOME_FROM && (mode >= 2 || now < STARTER_HOME_UNTIL);
