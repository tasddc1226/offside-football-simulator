import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getPlatformProxy, unstable_splitSqlQuery as splitSqlQuery } from 'wrangler';
import type { Bindings } from '../env.js';
import { createTestD1, type TestD1 } from '../test/d1.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');
const WRANGLER_CONFIG_PATH = path.resolve(__dirname, '../../wrangler.jsonc');

function migrationStatements(name: string): string[] {
  return splitSqlQuery(readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8'))
    .map((statement) => statement.replace(/\s+/g, ' ').trim())
    .filter((statement) => statement.length > 0);
}

function firstMigrationStatements(): string[] {
  const [first] = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  if (!first) throw new Error('no migration file found');
  return splitSqlQuery(readFileSync(path.join(MIGRATIONS_DIR, first), 'utf8')).map((statement) =>
    statement.replace(/\s+/g, ' ').trim(),
  );
}

/** T-9-001a: 0000의 첫 문장은 이제 0015에서 DROP된 `careers`라 재적용해도 실패하지 않는다.
 * 최종까지 남는 `profiles` CREATE 문을 대신 고른다. */
function firstProfilesCreateStatement(): string {
  const statement = firstMigrationStatements().find((s) => s.startsWith('CREATE TABLE `profiles`'));
  if (!statement)
    throw new Error('expected a CREATE TABLE `profiles` statement in the first migration');
  return statement;
}

/**
 * T-9-001a: 로그인·프로필만 남기고(0015에서 나머지 테이블을 모두 DROP) 최종 테이블 집합은 이
 * 5개뿐이다. 컬럼 목록은 schema.ts와 같다(snake_case).
 */
const EXPECTED_COLUMNS: Record<string, string[]> = {
  card_physique_edits: ['career_id', 'revision', 'height', 'weight', 'editor', 'edited_at'],
  billing_alerts: [
    'id',
    'store',
    'kind',
    'product_id',
    'test',
    'created_at',
    'sent_at',
    'lease_until',
    'offer',
  ],
  career_activity: [
    'profile_id',
    'career_id',
    'lang',
    'state',
    'last_active_at',
    'retired_at',
    'reminder_stage',
    'last_reminder_at',
    'reminder_batch',
  ],
  career_reminder_outcomes: ['notification_id', 'stage', 'returned_at', 'retired_at'],
  retention_pushes: [
    'id',
    'profile_id',
    'campaign',
    'stage',
    'story',
    'variant',
    'lapse_key',
    'notification_id',
    'created_at',
    'returned_at',
    'progressed_at',
  ],
  profile_avatars: ['profile_id', 'id', 'image'],
  owner_title_awards: [
    'profile_id',
    'title_id',
    'criteria_version',
    'evidence',
    'earned_at',
    'seen_at',
  ],
  owner_title_metrics: ['profile_id', 'criteria_version', 'metrics_json', 'updated_at'],
  cup_entries: [
    'cup_id',
    'team_id',
    'profile_id',
    'name',
    'manager',
    'ovr',
    'grp',
    'status',
    'stage',
    'rewarded_at',
    'created_at',
    'updated_at',
  ],
  cup_matches: [
    'id',
    'cup_id',
    'round',
    'grp',
    'slot',
    'home_team_id',
    'away_team_id',
    'at',
    'played_at',
    'home_goals',
    'away_goals',
    'pens_home',
    'pens_away',
    'winner_team_id',
    'forfeit',
    'detail_json',
    'odds_json',
  ],
  cup_predictions: [
    'cup_id',
    'match_id',
    'profile_id',
    'pick',
    'correct',
    'settled_at',
    'rewarded_at',
    'created_at',
    'updated_at',
  ],
  cup_state: ['cup_id', 'seed', 'groups', 'drawn_at', 'done_at'],
  cups: [
    'id',
    'season',
    'edition',
    'opens_at',
    'closes_at',
    'draw_at',
    'rounds_json',
    'capacity',
    'min_filled',
    'created_at',
    'division',
    'ovr_max',
    'season_cards_only',
  ],
  owner_items: ['profile_id', 'item', 'qty', 'updated_at'],
  item_use_daily: ['day', 'item', 'uses'],
  gift_claims: ['profile_id', 'gift_id', 'claim_id', 'claimed_at'],
  owner_attendance: [
    'profile_id',
    'stamps',
    'streak',
    'best_streak',
    'last_day',
    'grace_week',
    'claim_id',
    'updated_at',
  ],
  owner_attendance_days: ['profile_id', 'day', 'checked_at', 'ad_claim_id'],
  season_passes: [
    'profile_id',
    'season',
    'store',
    'transaction_id',
    'test',
    'claimed',
    'claim_id',
    'purchased_at',
    'created_at',
    'refunded_at',
    'base_claimed',
    'revoked_json',
    'refund_op',
    'refund_event_ms',
  ],
  starter_packs: [
    'store',
    'transaction_id',
    'profile_id',
    'version',
    'test',
    'grant_id',
    'created_at',
    'purchased_at',
    'price_milliunits',
    'currency',
    'storefront',
    'refunded_at',
    'revoked_json',
    'refund_op',
  ],
  memberships: [
    'store',
    'chain_id',
    'profile_id',
    'until',
    'auto_renew',
    'test',
    'verified_at',
    'created_at',
  ],
  member_tenure: ['profile_id', 'since', 'until', 'updated_at'],
  tour_matches: [
    'id',
    'profile_id',
    'week',
    'stage',
    'day',
    'try_no',
    'status',
    'done',
    'state_json',
    'created_at',
    'finished_at',
  ],
  daily_challenges: ['day', 'seed', 'engine_rev', 'bal_v', 'cs_v', 'spec_json', 'created_at'],
  daily_runs: [
    'day',
    'profile_id',
    'run_id',
    'status',
    'rev',
    'score',
    'summary_json',
    'journal_key',
    'journal_json',
    'linked',
    'started_at',
    'finished_at',
    'verified_at',
    'channel',
    'last_season',
    'last_age',
    'progress_at',
    'verify_note',
  ],
  daily_streaks: ['profile_id', 'current', 'best', 'last_day'],
  tour_progress: [
    'profile_id',
    'week',
    'cleared',
    'score',
    'tries',
    'tries_at_score',
    'reached_at',
    'stars_json',
    'updated_at',
  ],
  guilds: [
    'id',
    'name',
    'name_key',
    'code',
    'emblem_json',
    'intro',
    'lang',
    'join_mode',
    'welcome_new',
    'member_count',
    'hidden',
    'created_at',
    'renamed_at',
    'last_active_at',
    'disbanded_at',
    'xp',
  ],
  guild_members: ['profile_id', 'guild_id', 'role', 'joined_at', 'seen_at', 'practice_off'],
  guild_practice: ['id', 'guild_id', 'profile_id', 'opponent', 'created', 'score', 'shared'],
  feature_milestones: ['profile_id', 'day', 'step', 'created'],
  guild_applications: ['guild_id', 'profile_id', 'created_at', 'expires_at'],
  guild_bans: ['profile_id', 'guild_id', 'until'],
  guild_weeks: [
    'guild_id',
    'week',
    'mission',
    'progress',
    'stage',
    'members',
    'closed_at',
    'target',
    'base_members',
    'active',
    'score',
    'rank',
    'xp',
  ],
  guild_week_members: ['week', 'profile_id', 'guild_id', 'contribution', 'claimed_at'],
  guild_tidied: ['profile_id', 'guild_id', 'joined_at', 'at'],
  career_renames: ['id', 'career_id', 'profile_id', 'old_name', 'new_name', 'created_at'],
  owner_item_purchases: ['id', 'profile_id', 'item', 'qty', 'price', 'created_at'],
  scout_pity: ['profile_id', 'used', 'streak', 'elites', 'mode', 'updated_at'],
  completion_stamps: [
    'profile_id',
    'stamps',
    'total',
    'week',
    'week_grants',
    'sure_left',
    'sure_used',
    'held',
    'released_at',
    'updated_at',
  ],
  completion_stamp_log: [
    'id',
    'profile_id',
    'kind',
    'ref',
    'grp',
    'shown',
    'have',
    'qty',
    'created_at',
  ],
  reroll_mileage: ['profile_id', 'used', 'progress', 'rewarded', 'updated_at'],
  referrals: ['invitee_id', 'inviter_id', 'claimed_at', 'done_at', 'career_id', 'inviter_rewarded'],
  acquisition_consents: ['profile_id', 'version', 'granted_at', 'revoked_at', 'revision'],
  creator_attributions: ['profile_id', 'tracking_id', 'attributed_at', 'created_at'],
  acquisition_sessions: [
    'id',
    'profile_id',
    'campaign',
    'received_at',
    'linked_at',
    'started_at',
    'store_clicked_at',
  ],
  iap_refund_markers: ['store', 'transaction_id', 'refunded_at'],
  iap_refund_events: ['store', 'transaction_id', 'event_ms', 'kind', 'updated_at'],
  ad_free_entitlements: [
    'store',
    'transaction_id',
    'profile_id',
    'test',
    'created_at',
    'revoked_at',
  ],
  iap_ad_free_purchases: [
    'store',
    'transaction_id',
    'profile_id',
    'product_id',
    'test',
    'created_at',
    'purchased_at',
    'price_milliunits',
    'currency',
    'storefront',
    'refunded_at',
    'first_touch_id',
    'last_touch_id',
  ],
  iap_purchases: [
    'store',
    'transaction_id',
    'profile_id',
    'product_id',
    'item',
    'qty',
    'test',
    'created_at',
    'refunded_at',
    'revoked_qty',
    'purchased_at',
    'price_milliunits',
    'currency',
    'storefront',
    'first_touch_id',
    'last_touch_id',
  ],
  card_specials: ['career_id', 'season', 'kind', 'rank', 'rule_version', 'created_at'],
  daily_rank_winners: [
    'day',
    'rank',
    'career_id',
    'profile_id',
    'legend_score',
    'reroll',
    'scout',
    'created_at',
  ],
  cards: [
    'career_id',
    'owner_id',
    'service_season',
    'pos',
    'dpos',
    'nation',
    'number',
    'peak',
    'legend_score',
    'peak_profile',
    'card_value',
    'retire_value',
    'transfers',
    'released_at',
    'released_value',
    'bonus_value',
    'locked',
    // T-11-310 감독으로 분류된 카드.
    'manager',
    'created_at',
    'updated_at',
    // T-11-374 카드 과제에 낸 카드(claim id). 소유자는 비고 released_at도 비어 있다.
    'consumed_in',
    // T-11-548 기록이 지워진 카드의 공개 이름.
    'public_name',
    // T-11-373 카드 강화 단계 · 그 단계 실패 수.
    'enhance',
    'enhance_fails',
    'enhance_gauge',
    'ft_focus',
    'ft_zone',
    'ft_miss',
  ],
  // T-11-373 카드 강화 시도 기록(구단 자금 지출 원장 · 멱등 키).
  card_enhance_log: [
    'id',
    'profile_id',
    'career_id',
    'request_key',
    'from_level',
    'to_level',
    'fails',
    'success',
    'rate_bp',
    'down_bp',
    'roll',
    'cost',
    'created_at',
    'run_id',
    'run_try',
    'coach',
    'kind',
    'great_bp',
    'sure',
    'zone',
  ],
  // T-11-374 카드 과제를 낸 기록(주 · 시즌 횟수 상한).
  card_exchange_claims: [
    'id',
    'profile_id',
    'exchange_id',
    'need',
    'cards',
    'reward_json',
    'created_at',
  ],
  // T-11-310 감독 커리어(진행 중 하나 · 끝낸 감독 카드).
  league_entries: [
    'season',
    'profile_id',
    'status',
    'team_id',
    'name',
    'manager',
    'ovr',
    'tier',
    'league_no',
    'forfeits',
    'notified_round',
    'final_rank',
    'outcome',
    'rewarded_at',
    'created_at',
    'updated_at',
  ],
  league_matches: [
    'id',
    'season',
    'tier',
    'league_no',
    'round',
    'slot',
    'home_team_id',
    'away_team_id',
    'at',
    'played_at',
    'home_goals',
    'away_goals',
    'forfeit',
    'detail_json',
    // T-11-965 경기 전 예상.
    'odds_json',
  ],
  league_news_ai: [
    'season',
    'round',
    'kind',
    'ref',
    'text_json',
    'tries',
    'model',
    'created_at',
    'updated_at',
  ],
  league_predictions: ['season', 'match_id', 'profile_id', 'pick', 'created_at', 'updated_at'],
  league_seasons: [
    'season',
    'team_season',
    'starts_at',
    'opens_at',
    'closes_at',
    'draw_at',
    'rounds_json',
    'min_filled',
    'created_at',
    'updated_at',
  ],
  // T-11-965 리그 시즌 공격 계수(배치 때 고정).
  league_state: ['season', 'seed', 'tiers_json', 'drawn_at', 'done_at', 'atk_k'],
  manager_careers: [
    'id',
    'profile_id',
    'career_id',
    'status',
    'seed',
    'engine',
    'origin_json',
    'result_json',
    'service_season',
    'created_at',
    'finished_at',
    'style_edit',
  ],
  market_daily: [
    'season',
    'pos_group',
    'ovr_band',
    'day',
    'trades',
    'volume',
    'ratio_sum',
    'ratio_min',
    'ratio_max',
  ],
  market_listings: [
    'id',
    'career_id',
    'seller_id',
    'buyer_id',
    'season',
    'price',
    'enhance',
    'fee',
    'status',
    'created_at',
    'closed_at',
  ],
  owner_fund_ledger: ['id', 'profile_id', 'kind', 'delta', 'balance', 'ref', 'created_at'],
  owner_funds: ['profile_id', 'balance', 'updated_at'],
  notifications: [
    'id',
    'profile_id',
    'source_key',
    'kind',
    'title',
    'body',
    'target_json',
    'created_at',
    'read_at',
    'push_reserved_at',
    'topic',
    'expires_at',
  ],
  push_preferences: [
    'profile_id',
    'notice',
    'release',
    'team',
    'market',
    'social',
    'nudge',
    'topic_match',
    'topic_cup',
    'topic_league',
    'topic_friend',
    'topic_reward',
    'topic_attendance',
    'topic_comeback',
  ],
  push_results: ['id', 'notification_id', 'state', 'accepted_at', 'confirmed_at', 'updated_at'],
  push_interactions: ['notification_id', 'clicked_at', 'target_opened_at'],
  push_deliveries: [
    'id',
    'notification_id',
    'installation_hash',
    'session_id',
    'profile_id',
    'token',
    'state',
    'attempts',
    'receipt_attempts',
    'due_at',
    'expires_at',
    'lease_id',
    'ticket_id',
    'updated_at',
  ],
  push_news_events: ['id', 'board', 'day', 'post_id', 'title', 'created_at', 'expires_at'],
  push_news_deliveries: [
    'id',
    'event_id',
    'installation_hash',
    'session_id',
    'profile_id',
    'token',
    'state',
    'attempts',
    'receipt_attempts',
    'due_at',
    'lease_id',
    'ticket_id',
    'updated_at',
  ],
  push_devices: [
    'installation_hash',
    'session_id',
    'profile_id',
    'token',
    'platform',
    'app_version',
    'engagement_enabled',
    'updated_at',
    'last_test_ticket_id',
    'last_test_sent_at',
    'permission',
  ],
  portrait_events: ['id', 'created', 'profile_id', 'network', 'kind', 'state', 'mills'],
  portrait_stops: ['scope', 'updated', 'actor'],
  portrait_grants: ['profile_id', 'period', 'qty'],
  portrait_trash: ['profile_id', 'id', 'expires', 'image', 'source', 'reported'],
  portrait_renders: [
    'profile_id',
    'id',
    'created',
    'kind',
    'source',
    'retry_of',
    'image',
    'reported',
  ],
  profiles: [
    'avatar_id',
    // T-11-616 새 이름 점검 기준 시각.
    'nickname_set_at',
    'id',
    'recovery_code_hash',
    'recovery_code_issued_at',
    'google_sub',
    'email',
    'linked_at',
    'toss_anon_key_hash',
    'toss_linked_at',
    'settings_json',
    'created_at',
    'last_seen_at',
    'deleted_at',
    'nickname',
    'apple_sub',
    'apple_linked_at',
    'friend_code',
    'title',
    'title_pinned',
  ],
  sessions: [
    'id',
    'profile_id',
    'channel',
    'token_hash',
    'created_at',
    'expires_at',
    'revoked_at',
    'last_seen_at',
  ],
  app_auth_tickets: [
    'id',
    'session_id',
    'challenge',
    'code_verifier',
    'expires_at',
    'profile_id',
    'google_sub',
    'google_email',
  ],
  audit_log: ['id', 'kind', 'profile_id', 'payload_json', 'created_at'],
  idempotency: [
    'owner_profile_id',
    'key',
    'request_hash',
    'response_status',
    'response_body',
    'created_at',
    'expires_at',
  ],
  // T-11-572 운영 지표 대시보드(하루 한 번 모은 값).
  // T-9-009: 커리어·시즌 요약 저장(익명 포함 전체 사용자).
  careers: [
    'id',
    'profile_id',
    'pos',
    'dpos',
    'foot',
    'type',
    'trait',
    'start_year',
    'status',
    'app_version',
    'created_at',
    'updated_at',
    'retired_at',
    'retire_age',
    'peak',
    'legend_score',
    'apps',
    'goals',
    'assists',
    'trophies',
    'awards',
    'caps',
    'ballon',
    'last_club',
    'public_name',
    'shirt_number',
    'snapshot_json',
    'snapshot_key',
    'wall_of_honor_json',
    'title',
    'last_club_id',
    'look',
    'retired_look_used',
    'peak_profile',
    'card_attrs_json',
    'detail_archive_key',
    'service_season',
    // T-10-096 국적·체격.
    'nation',
    'height',
    'weight',
    'value',
    'name_hidden_at',
    'hidden',
    'pot',
    'pot_real',
    // T-11-467 리그 컬러 · 클럽 동료.
    'main_league',
    'main_club',
    // T-11-735 최고 소장품 등급 · 은퇴 유산 등급.
    'item_top',
    'legacy_tier',
    'firsts_revision',
  ],
  career_seasons: [
    'career_id',
    'year',
    'age',
    'club',
    'league',
    'apps',
    'goals',
    'assists',
    'rating',
    'rank',
    'ovr',
    'honors_json',
    'mil',
    'events_json',
    'created_at',
    'cs',
    'lg_apps',
    'lg_goals',
    'caps',
    'comps_json',
    'ch_json',
    'club_id',
    'signals_json',
    'growth_json',
    'upload_hash',
    'upload_revision',
  ],
  club_customs: ['profile_id', 'clubs_json', 'updated_at', 'img_key'],
  comp_customs: ['profile_id', 'names_json', 'icons_json', 'img_key', 'updated_at'],
  focus_runs: [
    'career_id',
    'run_id',
    'profile_id',
    'coach',
    'start_level',
    'level',
    'stack',
    'tries',
    'over',
    'created_at',
    'updated_at',
  ],
  friend_matches: [
    'id',
    'profile_id',
    'opponent_id',
    'home_team_id',
    'away_team_id',
    'home_goals',
    'away_goals',
    'detail_json',
    'created_at',
  ],
  friends: [
    'profile_id',
    'friend_id',
    'state',
    'wins',
    'draws',
    'losses',
    'created_at',
    'updated_at',
  ],
  // T-10-011: 게시판.
  board_posts: [
    'id',
    'board',
    'title',
    'body',
    'version',
    'pinned',
    'author_profile_id',
    'created_at',
    'updated_at',
    'deleted_at',
    // T-10-058: 조회수·좋아요 수.
    'view_count',
    'like_count',
    // T-11-146: 운영자가 쓴 영어·일본어 제목·본문.
    'i18n_json',
  ],
  board_post_likes: ['post_id', 'profile_id', 'created_at'],
  board_comments: [
    'id',
    'post_id',
    'profile_id',
    'nickname',
    'body',
    'admin',
    'created_at',
    'deleted_at',
  ],
  board_comment_reports: ['comment_id', 'profile_id', 'reason', 'created_at'],
  board_blocks: ['id', 'profile_id', 'blocked_profile_id', 'nickname', 'created_at'],
  name_reports: ['kind', 'target_id', 'profile_id', 'name', 'created_at', 'resolved_at'],
  chat_reports: [
    'message_id',
    'profile_id',
    'reason',
    'author_profile_id',
    'nickname',
    'body',
    'created_at',
    'resolved_at',
    'room',
    'room_ref',
  ],
  chat_mutes: ['profile_id', 'until', 'created_at'],
  // T-11-802 게임 안 의견 보내기.
  user_voices: [
    'id',
    'profile_id',
    'kind',
    'body',
    'body_key',
    'screen',
    'platform',
    'app_version',
    'device',
    'lang',
    'created_at',
    'resolved_at',
  ],
  // T-11-146 사용자 글 번역 캐시.
  translations: ['key', 'text', 'created_at'],
  web_pay_orders: [
    'order_id',
    'profile_id',
    'product_id',
    'xsolla_order_id',
    'status',
    'test',
    'created_at',
    'paid_at',
    'canceled_at',
  ],
  balance_versions: [
    'version',
    'status',
    'note',
    'values_json',
    'created_by',
    'created_at',
    'updated_at',
    'activated_at',
  ],
  // T-11-463 시즌 BEST 11.
  best11_candidates: [
    'career_id',
    'season',
    'profile_id',
    'dpos',
    'retired_at',
    'raw_json',
    'created_at',
  ],
  best11_slots: ['season', 'slot', 'career_id', 'score', 'since', 'rewarded_at'],
  best11_seasons: ['season', 'final_at', 'updated_at', 'gate_json'],
  best11_changes: ['id', 'season', 'slot', 'in_career_id', 'out_career_id', 'at'],
  // T-11-468 지운 버린 커리어의 흔적.
  pruned_careers: ['career_id', 'profile_id', 'service_season', 'pruned_at'],
  // T-11-333 코드 배포 밸런스 패치 공개 이력.
  balance_patches: [
    'id',
    'applied_at',
    'post_id',
    'title_json',
    'items_json',
    'changes_json',
    'created_at',
  ],
  firsts_repairs: ['seq', 'work', 'season', 'kind', 'id', 'cursor'],
  server_firsts: ['season', 'id', 'career_id', 'achieved_at', 'year'],
  app_meta: ['key', 'value'],
  server_records: ['season', 'id', 'career_id', 'value', 'achieved_at', 'year'],
  season_telemetry: [
    'id',
    'career_id',
    'year',
    'age',
    'ovr',
    'events_json',
    'growth_json',
    'created_at',
    'ads_json',
  ],
  retired_numbers: [
    'season',
    'club_id',
    'number',
    'career_id',
    'club',
    'score',
    'seq',
    'granted_at',
  ],
  owner_teams: [
    'id',
    'profile_id',
    'name',
    'formation',
    'slots_json',
    'layout_json',
    'logo_json',
    'filled',
    'ovr',
    'wins',
    'draws',
    'losses',
    'created_at',
    'updated_at',
    // 시즌별 팀 · 감독 · 레이팅 · 히스토리 · 좋아요/조회수.
    'season',
    'manager',
    'rating',
    'division',
    'goals_for',
    'goals_against',
    'streak',
    'best_streak',
    'best_margin',
    'likes',
    'views',
    'friendly_json',
    'presets_json',
    // T-11-310 감독 칸(끝낸 감독 카드).
    'coach_id',
    'lineup_value_open',
    'lineup_value_closed',
    // T-11-570 컵 명단 프리셋 OVR.
    'cup_ovr',
    // T-11-616 구단 · 감독 이름이 새로 생기거나 바뀐 시각.
    'name_changed_at',
  ],
  team_lineup_cards: ['team_id', 'slot', 'career_id'],
  team_likes: ['team_id', 'profile_id', 'created_at'],
  // T-11-290 팀 프로필 스쿼드 댓글(게시판 댓글과 같은 열, 글 대신 팀에 달린다).
  team_comments: [
    'id',
    'team_id',
    'profile_id',
    'nickname',
    'body',
    'admin',
    'created_at',
    'deleted_at',
  ],
  team_comment_reports: ['comment_id', 'profile_id', 'reason', 'created_at'],
  owner_achievements: [
    'profile_id',
    'season',
    'score',
    'done',
    'players',
    'team_kept',
    'reward_boost',
    'reward_scout',
    'reached_at',
    'updated_at',
  ],
  owner_season_records: [
    'profile_id',
    'season',
    'players',
    'retired',
    'best_career_id',
    'best_score',
    'hof_rank',
    'retired_numbers',
    'wall_of_honor',
    'firsts',
    'team_id',
    'team_name',
    'team_rating',
    'team_rank',
    'wins',
    'draws',
    'losses',
    'goals_for',
    'best_streak',
    'ach_score',
    'ach_done',
    'ach_at',
    'ach_rank',
    'ach_checked',
    'stats_json',
    'created_at',
  ],
  owner_honors: ['profile_id', 'season', 'kind', 'band', 'rank', 'value', 'granted_at'],
  team_matches: [
    'id',
    'profile_id',
    'home_team_id',
    'away_team_id',
    'home_goals',
    'away_goals',
    'detail_json',
    'created_at',
  ],
  team_live_matches: [
    'id',
    'profile_id',
    'home_team_id',
    'away_team_id',
    'state_json',
    'rev',
    'created_at',
    'done_at',
    'result_json',
  ],
};

describe('migrations', () => {
  let ctx: TestD1;

  beforeAll(async () => {
    ctx = await createTestD1();
  });

  afterAll(async () => {
    await ctx.dispose();
  });

  it('creates the required tables with the expected columns', async () => {
    for (const [table, expectedColumns] of Object.entries(EXPECTED_COLUMNS)) {
      const result = await ctx.db.$client
        .prepare(`PRAGMA table_info(${table})`)
        .all<{ name: string }>();
      const columns = result.results.map((row) => row.name).sort();
      expect(columns, `table ${table}`).toEqual([...expectedColumns].sort());
    }
  });

  it('T-11-064: 내 선수·구단주 팀 조회는 profile_id 인덱스로 시작한다(은퇴 선수 전체를 훑지 않는다)', async () => {
    const plans = [
      "select id from careers where profile_id = 'p' and status = 'retired' and peak is not null and hidden = 0 and service_season = 1 order by peak desc limit 5",
      "select id from careers where profile_id = 'p' and status = 'retired' and legend_score is not null order by legend_score desc, retired_at limit 5",
    ];
    for (const sql of plans) {
      const result = await ctx.db.$client
        .prepare(`EXPLAIN QUERY PLAN ${sql}`)
        .all<{ detail: string }>();
      expect(result.results.map((r) => r.detail).join('\n'), sql).toMatch(/\(profile_id=\?/);
    }
  });

  it('전체 마이그레이션을 적용한 최종 테이블 집합은 정확히 EXPECTED_COLUMNS의 테이블뿐이다', async () => {
    const result = await ctx.db.$client
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'",
      )
      .all<{ name: string }>();
    const tables = result.results.map((row) => row.name).sort();
    expect(tables).toEqual(Object.keys(EXPECTED_COLUMNS).sort());
  });

  it('is not idempotent: reapplying the migration on the same DB fails', async () => {
    const createProfiles = firstProfilesCreateStatement();
    await expect(ctx.db.$client.exec(createProfiles)).rejects.toThrow();
  });

  it('makes ends_at nullable without losing an existing career and its evidence', async () => {
    const proxy = await getPlatformProxy<Bindings>({
      configPath: WRANGLER_CONFIG_PATH,
      persist: false,
    });
    try {
      const names = readdirSync(MIGRATIONS_DIR)
        .filter((name) => /^000[0-4].*\.sql$/.test(name))
        .sort();
      for (const name of names) {
        for (const statement of migrationStatements(name)) await proxy.env.DB.exec(statement);
      }
      await proxy.env.DB.exec(
        "INSERT INTO profiles (id, settings_json, created_at, last_seen_at) VALUES ('profile', '{}', '2026-09-01T00:00:00Z', '2026-09-01T00:00:00Z')",
      );
      await proxy.env.DB.exec(
        "INSERT INTO service_seasons (id, name, status, starts_at, ends_at, ruleset_version, content_pack_version, challenge_set_id, is_test) VALUES ('season', 'Season', 'ACTIVE', '2026-09-01T00:00:00Z', '2026-12-31T23:59:59Z', '1.0.0', '0.1.0', 'challenge', 0)",
      );
      await proxy.env.DB.exec(
        "INSERT INTO careers (id, owner_profile_id, status, revision, created_service_season_id, ruleset_version, content_pack_version, last_synced_at, created_at, updated_at) VALUES ('career', 'profile', 'RETIRED', 1, 'season', '1.0.0', '0.1.0', '2026-09-01T00:00:00Z', '2026-09-01T00:00:00Z', '2026-09-01T00:00:00Z')",
      );
      await proxy.env.DB.exec(
        "INSERT INTO snapshots (id, career_id, revision, checkpoint, state, state_hash, ruleset_version, content_pack_version, rng_state_json, created_at) VALUES ('snapshot', 'career', 1, 'RETIREMENT', '{}', 'hash', '1.0.0', '0.1.0', '{}', '2026-09-01T00:00:00Z')",
      );
      await proxy.env.DB.exec(
        "INSERT INTO command_log (career_id, revision, command_id, command_type, payload_json, result_hash, created_at) VALUES ('career', 1, 'command', 'RETIRE', '{}', 'hash', '2026-09-01T00:00:00Z')",
      );
      await proxy.env.DB.exec(
        "INSERT INTO career_archives (career_id, retirement_revision, archive_hash, archive_json, legacy_version, legacy_json, created_at) VALUES ('career', 1, 'archive-hash', '{}', '1.0.0', '{}', '2026-09-01T00:00:00Z')",
      );

      await proxy.env.DB.batch(
        migrationStatements('0005_adorable_tombstone.sql').map((statement) =>
          proxy.env.DB.prepare(statement),
        ),
      );

      const season = await proxy.env.DB.prepare(
        "SELECT ends_at FROM service_seasons WHERE id = 'season'",
      ).first<{ ends_at: string | null }>();
      expect(season?.ends_at).toBe('2026-12-31T23:59:59Z');
      expect(
        await proxy.env.DB.prepare(
          "SELECT count(*) AS count FROM careers WHERE id = 'career'",
        ).first(),
      ).toMatchObject({ count: 1 });
      expect(
        await proxy.env.DB.prepare(
          "SELECT count(*) AS count FROM snapshots WHERE career_id = 'career'",
        ).first(),
      ).toMatchObject({ count: 1 });
      expect(
        await proxy.env.DB.prepare(
          "SELECT count(*) AS count FROM command_log WHERE career_id = 'career'",
        ).first(),
      ).toMatchObject({ count: 1 });
      expect(
        await proxy.env.DB.prepare(
          "SELECT count(*) AS count FROM career_archives WHERE career_id = 'career'",
        ).first(),
      ).toMatchObject({ count: 1 });
      expect((await proxy.env.DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
    } finally {
      await proxy.dispose();
    }
  });

  it('0044: 기존 영구결번에 커리어의 service_season(NULL이면 0)을 채우고 seq를 시즌마다 다시 센다', async () => {
    const proxy = await getPlatformProxy<Bindings>({
      configPath: WRANGLER_CONFIG_PATH,
      persist: false,
    });
    try {
      const names = readdirSync(MIGRATIONS_DIR)
        .filter((name) => name.endsWith('.sql') && name < '0044')
        .sort();
      for (const name of names) {
        for (const statement of migrationStatements(name)) await proxy.env.DB.exec(statement);
      }
      await proxy.env.DB.exec(
        "INSERT INTO profiles (id, settings_json, created_at, last_seen_at) VALUES ('profile', '{}', '2026-09-01T00:00:00Z', '2026-09-01T00:00:00Z')",
      );
      // c-null: 시즌 NULL(휴식기), c-pre: 프리시즌, c-s1: 시즌 1.
      for (const [id, season] of [
        ['c-null', 'NULL'],
        ['c-pre', '0'],
        ['c-s1', '1'],
      ] as const) {
        await proxy.env.DB.exec(
          `INSERT INTO careers (id, profile_id, pos, foot, type, trait, start_year, status, app_version, service_season, created_at, updated_at) VALUES ('${id}', 'profile', 'FW', '오른발', 'poacher', 'late', 2026, 'retired', '1.0.0', ${season}, '2026-09-01T00:00:00Z', '2026-09-01T00:00:00Z')`,
        );
      }
      for (const [id, seq] of [
        ['c-pre', 1],
        ['c-s1', 2],
        ['c-null', 3],
      ] as const) {
        await proxy.env.DB.exec(
          `INSERT INTO retired_numbers (club_id, number, career_id, club, score, seq, granted_at) VALUES ('pl-${seq}', 10, '${id}', '구단', 900, ${seq}, '2026-09-01T00:00:00Z')`,
        );
      }

      await proxy.env.DB.batch(
        migrationStatements('0044_season_split.sql').map((statement) =>
          proxy.env.DB.prepare(statement),
        ),
      );

      const rows = await proxy.env.DB.prepare(
        'SELECT career_id, season, seq FROM retired_numbers ORDER BY career_id',
      ).all<{ career_id: string; season: number; seq: number }>();
      expect(rows.results).toEqual([
        { career_id: 'c-null', season: 0, seq: 2 },
        { career_id: 'c-pre', season: 0, seq: 1 },
        { career_id: 'c-s1', season: 1, seq: 1 },
      ]);
      // 시즌이 다르면 같은 구단·번호도 들어간다. 한 커리어는 한 자리(unique)를 유지한다.
      await proxy.env.DB.exec(
        "INSERT INTO retired_numbers (season, club_id, number, career_id, club, score, seq, granted_at) VALUES (1, 'pl-1', 10, 'c-s1', '구단', 900, 9, '2026-09-01T00:00:00Z')",
      ).then(
        () => {
          throw new Error('한 커리어가 두 자리를 가졌다');
        },
        () => undefined,
      );
      expect((await proxy.env.DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
    } finally {
      await proxy.dispose();
    }
  });

  it('0056: 은퇴 요약이 있는 기존 은퇴 선수마다 카드를 한 장 만든다(기준가는 비워 둔다)', async () => {
    const proxy = await getPlatformProxy<Bindings>({
      configPath: WRANGLER_CONFIG_PATH,
      persist: false,
    });
    try {
      const names = readdirSync(MIGRATIONS_DIR)
        .filter((name) => name.endsWith('.sql') && name < '0056')
        .sort();
      for (const name of names) {
        for (const statement of migrationStatements(name)) await proxy.env.DB.exec(statement);
      }
      await proxy.env.DB.exec(
        "INSERT INTO profiles (id, settings_json, created_at, last_seen_at) VALUES ('profile', '{}', '2026-09-01T00:00:00Z', '2026-09-01T00:00:00Z')",
      );
      // c-old: 시즌 NULL·가치 NULL인 옛 은퇴, c-s1: 시즌 1 은퇴, c-live: 현역, c-nosum: 은퇴 요약 없음.
      for (const [id, status, season, peak, value] of [
        ['c-old', 'retired', 'NULL', 80, 'NULL'],
        ['c-s1', 'retired', '1', 88, '500000'],
        ['c-live', 'active', '1', 'NULL', 'NULL'],
        ['c-nosum', 'retired', '1', 'NULL', 'NULL'],
      ] as const) {
        await proxy.env.DB.exec(
          `INSERT INTO careers (id, profile_id, pos, foot, type, trait, start_year, status, app_version, service_season, peak, legend_score, value, retired_at, created_at, updated_at) VALUES ('${id}', 'profile', 'FW', '오른발', 'poacher', 'late', 2026, '${status}', '1.0.0', ${season}, ${peak}, 300, ${value}, '2026-09-02T00:00:00Z', '2026-09-01T00:00:00Z', '2026-09-03T00:00:00Z')`,
        );
      }

      await proxy.env.DB.batch(
        migrationStatements('0056_cards.sql').map((statement) => proxy.env.DB.prepare(statement)),
      );

      const rows = await proxy.env.DB.prepare(
        'SELECT career_id, owner_id, service_season, peak, card_value, retire_value, transfers, created_at FROM cards ORDER BY career_id',
      ).all();
      expect(rows.results).toEqual([
        {
          career_id: 'c-old',
          owner_id: 'profile',
          service_season: 0,
          peak: 80,
          card_value: null,
          retire_value: 0,
          transfers: 0,
          created_at: '2026-09-02T00:00:00Z',
        },
        {
          career_id: 'c-s1',
          owner_id: 'profile',
          service_season: 1,
          peak: 88,
          card_value: null,
          retire_value: 500000,
          transfers: 0,
          created_at: '2026-09-02T00:00:00Z',
        },
      ]);
    } finally {
      await proxy.dispose();
    }
  });
});
