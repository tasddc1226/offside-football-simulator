// T-11-572 운영 지표 대시보드 상수. zod 없는 서브패스(`@offside/contracts/kpi-rules`) — 대시보드 번들이 zod를 싣지 않게. 모양은 kpi.ts.
export const KPI_SOURCES = [
  'd1',
  'ga4',
  'admob',
  'meta',
  'store',
  'social',
  'search',
  'voice',
  'support',
  'eas',
  'workers',
] as const;
export type KpiSource = (typeof KPI_SOURCES)[number];

/**
 * 외부 원천이 넣을 수 있는 지표 이름(원천마다). 운영 D1 지표는 서버 일일 cron만 쓴다.
 * 한 지표의 나눔(dim)은 서로 겹치지 않아야 한다(대시보드가 나눔을 더해 전체를 만든다). 같은 값을 다른 기준으로 나누면 지표 이름을 따로 둔다.
 * T-11-577: d1 · d7_retention(day = 가입한 날, dim all, 0~1) · *_retained/*_cohort(분자 · 분모), Meta 국가별(*_country, dim = 국가 코드),
 * 스토어 새 리뷰 · 평균 별점(store_review_stars, 그날 새 리뷰 평균) · App Store 전체 평점(store_rating, dim ios).
 * T-11-693: 알림 권유 퍼널(push_optin_users, dim `플랫폼:단계`) · SNS 팔로워(그날 끝 값) · 검색 클릭 · 노출(2~3일 늦게 확정) ·
 * 유저 반응 시트의 열린 주제 수(종류별) · 고객 문의 메일 수 · 운영 채널 OTA 게시 수.
 * T-11-976: 국가 묶음별(*_region, dim `묶음:플랫폼`) · 기기 언어별(*_lang) 활성 · 신규 · 재방문 코호트(분자 · 분모만, 비율은 화면이 낸다) ·
 * 보상형 광고 시청 횟수. 묶음은 `kpiRegion`.
 */
export const KPI_EXTERNAL_METRICS = {
  ga4: [
    'dau',
    'new_users',
    'sessions',
    'd1_retention',
    'd7_retention',
    'retention_cohort',
    'd1_retained',
    'd7_retained',
    'push_optin_users',
    'first_run_0',
    'first_run_1',
    'first_run_2',
    'first_run_3',
    'first_build_0',
    'first_build_1',
    'first_build_2',
    'first_build_3',
    'first_build_4',
    'first_build_5',
    'impact_daily_phase_one',
    'impact_daily_season_one',
    'impact_daily_season_five',
    'impact_daily_submitted',
    'impact_daily_submit_failed',
    'impact_daily_submit_late',
    'impact_create_pos',
    'impact_create_focus',
    'impact_create_trait',
    'impact_create_info',
    'impact_create_candidates',
    'impact_create_start',
    'impact_adslot_press',
    'impact_adslot_earned',
    'impact_adslot_closed',
    'impact_adslot_failed',
    'impact_adslot_long',
    'impact_adslot_short',
    'impact_daily_tile_view',
    'impact_daily_tile_press',
    'impact_daily_intro_view',
    'impact_daily_start',
    'impact_daily_resume',
    'impact_daily_finish',
    'impact_reward_reason_no_fill',
    'impact_reward_reason_network',
    'impact_reward_reason_timeout',
    'impact_reward_reason_show',
    'impact_reward_reason_consent',
    'impact_reward_reason_no_unit',
    'impact_reward_reason_paused',
    'impact_reward_reason_other',
    'impact_reward_open_lt30',
    'impact_reward_open_30_59',
    'impact_reward_open_60_119',
    'impact_reward_open_120plus',
    'impact_goal_enroll_pick',
    'impact_goal_enroll_skip',
    'impact_goal_d1_pick',
    'impact_goal_d1_skip',
    'impact_goal_d7_pick',
    'impact_goal_d7_skip',
    'impact_goal_offer',
    'impact_goal_pick',
    'impact_goal_view',
    'impact_goal_checked',
    'impact_goal_met',
    'impact_academy_offer',
    'impact_academy_pick',
    'impact_reward_ad_earned',
    'impact_reward_ad_press',
    'impact_reward_ad_failed',
    'dau_region',
    'new_users_region',
    'reward_earned_region',
    'retention_cohort_region',
    'd1_retained_region',
    'd7_retained_region',
    'dau_lang',
    'new_users_lang',
    'reward_earned_lang',
    'retention_cohort_lang',
    'd1_retained_lang',
    'd7_retained_lang',
  ],
  admob: [
    'ad_revenue_krw',
    'ad_impressions',
    'ad_requests',
    'ad_matched',
    'ad_revenue_unit_krw',
    'ad_impressions_unit',
    'ad_revenue_format_krw',
  ],
  meta: [
    'ad_spend_krw',
    'ad_impressions_paid',
    'ad_clicks',
    'ad_installs',
    'ad_spend_country_krw',
    'ad_installs_country',
    'ad_clicks_country',
    // T-11-761 유입 퍼널: 세트별 랜딩 조회와 utm 소재별(서버 acq_* 나눔과 같은 이름) 지출 · 노출 · 클릭 · 랜딩 조회.
    'ad_lpv',
    'ad_spend_content_krw',
    'ad_impr_content',
    'ad_clicks_content',
    'ad_lpv_content',
    'ad_spend_platform_krw',
    'ad_lpv_platform',
  ],
  store: [
    'review_theme',
    'store_rating',
    'store_reviews_new',
    'store_review_stars',
    'store_installs',
  ],
  social: ['followers'],
  search: ['search_clicks', 'search_impressions'],
  voice: ['voice_theme', 'voice_open', 'voice_new'],
  support: ['support_mails'],
  workers: ['slow_route'],
  eas: ['ota_published'],
} as const satisfies Record<Exclude<KpiSource, 'd1'>, readonly string[]>;

export const KPI_DAYS = [7, 30, 90] as const;

/**
 * T-11-976 해외 비중을 보는 국가 묶음. 한국 / 대만 · 홍콩(마카오 포함) / 일본 / 영어권 선진 / 동남아 / 그 밖.
 * 에이전트 Worker는 이 패키지를 쓰지 못해(ADR-005) `apps/agents/src/kpiRegion.ts`에 같은 표를 둔다. 고치면 둘 다 고친다.
 */
export const KPI_REGIONS = ['kr', 'twhk', 'jp', 'en_adv', 'sea', 'other'] as const;
export type KpiRegion = (typeof KPI_REGIONS)[number];
export const KPI_REGION_COUNTRIES: Record<Exclude<KpiRegion, 'other'>, readonly string[]> = {
  kr: ['KR'],
  twhk: ['TW', 'HK', 'MO'],
  jp: ['JP'],
  en_adv: ['US', 'GB', 'CA', 'AU', 'NZ', 'IE'],
  sea: ['PH', 'MY', 'ID', 'SG', 'VN', 'TH', 'MM', 'KH', 'LA', 'BN', 'TL'],
};
/** App Store 스토어프런트는 세 글자 코드다. 묶음에 든 나라만 두 글자로 옮긴다(나머지 세 글자는 그 밖). */
const ISO3: Record<string, string> = {
  KOR: 'KR',
  TWN: 'TW',
  HKG: 'HK',
  MAC: 'MO',
  JPN: 'JP',
  USA: 'US',
  GBR: 'GB',
  CAN: 'CA',
  AUS: 'AU',
  NZL: 'NZ',
  IRL: 'IE',
  PHL: 'PH',
  MYS: 'MY',
  IDN: 'ID',
  SGP: 'SG',
  VNM: 'VN',
  THA: 'TH',
  MMR: 'MM',
  KHM: 'KH',
  LAO: 'LA',
  BRN: 'BN',
  TLS: 'TL',
};
/** 국가 코드(두 글자 · 세 글자, 대소문자 무관) → 묶음. 비었거나 코드 모양이 아니면 'unknown'. */
export function kpiRegion(code: string | null | undefined): KpiRegion | 'unknown' {
  const c = (code ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2,3}$/.test(c)) return 'unknown';
  const iso2 = ISO3[c] ?? c;
  // 최상위에서 미리 만든 표를 두지 않는다(웹 번들이 이 모듈을 쓰지 않을 때 통째로 빠지게).
  for (const region of KPI_REGIONS)
    if (region !== 'other' && KPI_REGION_COUNTRIES[region].includes(iso2)) return region;
  return 'other';
}
/** T-11-976 기기 언어 묶음(서비스하는 네 언어와 그 밖). */
export const KPI_LANGS = ['ko', 'en', 'ja', 'zh', 'other'] as const;
