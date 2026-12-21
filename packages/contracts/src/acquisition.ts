export const CAMPAIGNS: Record<string, readonly string[]> = {
  utm_source: [
    'threads',
    'instagram',
    'geeknews',
    'dcinside',
    'humoruniv',
    'fmkorea',
    'naver',
    'okky',
    'disquiet',
    'dreamboat',
    // T-11-195 해외 유입 메타 광고(페이스북·인스타그램).
    'meta',
    'facebook',
    // T-11-423 아마축구(아마추어 축구팀 운영 서비스) 상호 홈 팝업 협업.
    'amachuggu',
    // T-11-515 크리에이터 협업 숏폼(틱톡 · 유튜브 쇼츠).
    'tiktok',
    'youtube',
    // T-11-584 앱 · 웹 랜딩(/app/)에서 캠페인 없이 들어온 방문.
    'landing',
    // T-11-676 이용자가 은퇴 커리어 공유 버튼으로 만든 링크. 어디서 공유했는지(앱 · 웹)만 남긴다.
    'offside_app',
    'offside_web',
    // T-11-726 일본 대상 X 공식 계정(@offside_lab_jp)의 글 · 프로필 링크.
    'x',
  ],
  utm_medium: ['social', 'community', 'paid', 'partner', 'web', 'share'],
  utm_campaign: [
    'launch',
    'retirement_share',
    'season1_launch',
    'global_test',
    'amachuggu_collab',
    // T-11-515 크리에이터 협업 시험(유료 숏폼 1건).
    'creator_test',
    'app_landing',
    // T-11-676 이용자 공유 링크(운영자가 직접 올린 retirement_share와 나눈다).
    'career_share',
    'player_share',
    'team_share',
    'recap_share',
    'daily_share',
    'numbers_share',
    'friend_share',
    // T-11-726 일본 대상 X 계정 운영.
    'x_jp',
  ],
  utm_content: [
    'career',
    'retirement',
    'feedback',
    'update',
    'day5',
    's1_story_01',
    's1_story_02',
    's1_choice_01',
    's1_choice_02',
    's1_update_01',
    's1_update_02',
    's1_bio',
    's1_ig_story_01',
    // T-11-195 메타 광고 소재: 국가(jp·uk·us) + 소재 글자.
    'jp_a',
    'jp_b',
    'jp_c',
    'uk_a',
    'uk_b',
    'uk_c',
    'us_a',
    'us_b',
    'us_c',
    // T-11-423 아마축구 바텀시트 팝업 소재 A(선수 뽑기)·B(평행세계).
    'bs_a',
    'bs_b',
    // 10-23 아마축구에 보낸 소재별 Play 링크의 utm_content.
    'home_popup_a',
    'home_popup_b',
    // T-11-469 메타 릴스 세로 영상 광고(국가별 한 편, 일본은 일본어판 · 영국 · 미국은 영어판).
    'jp_reels',
    'uk_reels',
    'us_reels',
    // T-11-483 한국어판 릴스 영상 광고(한국 대상).
    'kr_reels',
    // T-11-560 번체 중국어판 릴스 영상 광고(대만 · 홍콩 대상).
    'zh_reels',
    // T-11-515 크리에이터 ethio_eafc 숏폼: 틱톡 영상 · 같은 영상의 유튜브 쇼츠.
    'ethio_tiktok',
    'ethio_short',
    // T-11-584 랜딩 버튼 자리: 첫 화면 · 아래 고정 · 마지막 · QR · 위 메뉴.
    'lp_hero',
    'lp_dock',
    'lp_end',
    'lp_qr',
    'lp_nav',
    // T-11-726 X 글(x_post) · 프로필 링크(x_bio).
    'x_post',
    'x_bio',
    // T-11-769 메타 광고마다 다른 값(같은 utm을 여러 광고가 나눠 쓰면 소재별 커리어 시작을 가를 수 없다).
    // 국가 + 소재 + 판. 새 광고를 만들 때 여기에 먼저 더해 배포한 뒤 광고 링크에 붙인다(append-only: 앱 스토어 캠페인 토큰이 순서를 쓴다).
    'jp_reels_v2',
    'jp_story_v3',
    'jp_gameplay_v1',
    'hk_reels_v1',
  ],
};
/**
 * T-11-769 메타 동적 값 `utm_term={{site_source_name}}-{{placement}}`(예: ig-instagram_reels, an-an).
 * 값이 광고 플랫폼이 정하는 것이라 목록 대신 모양만 본다. 소문자로 맞추고, 치환되지 않은 `{{…}}`는 버린다.
 */
const TERM = /^[a-z0-9_.-]{1,64}$/;
/** utm_term의 앞부분(플랫폼: ig · fb · an · msg · th …). 없으면 ''. */
export const termPlatform = (term: string | null | undefined) =>
  TERM.test(term ?? '') ? term!.split('-')[0]! : '';
export function campaignQuery(href: string): string {
  const safe = new URLSearchParams();
  try {
    const raw = new URL(href).searchParams;
    for (const [key, values] of Object.entries(CAMPAIGNS)) {
      const v = raw.get(key);
      if (v && values.includes(v)) safe.set(key, v);
    }
    const term = raw.get('utm_term')?.toLowerCase();
    if (term && TERM.test(term) && safe.has('utm_source')) safe.set('utm_term', term);
  } catch {
    /* Invalid locations are never forwarded. */
  }
  const q = safe.toString();
  return q ? `?${q}` : '';
}

/** First-party policy, independent of Apple's campaign attribution. */
export const ACQUISITION_WINDOW_MS = 30 * 86400_000;
export const ACQUISITION_CONSENT_VERSION = 'account-acquisition-v1';
export const ACQUISITION_SESSION_MS = 30 * 60_000;

/** Aggregate metrics only; never exposes profile IDs or transaction identifiers. */
export type AcquisitionPurchases = {
  campaign: string;
  currency: string | null;
  transactions: number;
  unknown_account_transactions: number;
  unique_purchasers: number;
  unique_payers: number;
  new_payers: number;
  repeat_transactions: number;
  gross_milliunits: number | null;
  priced_transactions: number;
  unknown_price_transactions: number;
  zero_price_transactions: number;
  missing_purchase_time: number;
};
export type AcquisitionRefunds = {
  campaign: string;
  currency: string | null;
  refunds: number;
  purchase_value_of_refunded_transactions_milliunits: number | null;
  priced_refunds: number;
};
export type AcquisitionCoverage = { sandbox_transactions: number };
export type AcquisitionUnattributedReason = {
  reason:
    'unknown_account' | 'no_consent' | 'no_session' | 'outside_window' | 'not_linked' | 'other';
  transactions: number;
  purchasers: number;
  purchasers_with_campaign_session: number;
};
/**
 * Additive `byStore` view of GET /v1/admin/acquisition. apple/google are app IAP,
 * xsolla is web payment. Preserve unrecognized store values rather than classifying them as app.
 * Existing top-level arrays are ALL-store totals; never add them to these subtotals.
 * Distinct purchasers/payers are non-additive across stores/currencies/campaigns. new_payers
 * and repeat_transactions retain global lifetime ordering across both ledgers and all stores.
 * No FX conversion: keep currencies (including NULL) separate and unknown amounts NULL.
 */
export type AcquisitionStoreBreakdown = {
  purchases: (AcquisitionPurchases & { store: string })[];
  refunds: (AcquisitionRefunds & { store: string })[];
  coverage: (AcquisitionCoverage & { store: string })[];
  unattributedReasons: (AcquisitionUnattributedReason & { store: string })[];
};
