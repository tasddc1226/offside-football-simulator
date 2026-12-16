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
