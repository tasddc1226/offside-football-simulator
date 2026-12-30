import { sql } from 'drizzle-orm';
import { COMMENT_REPORT_REASONS, NAME_REPORT_KINDS } from '@offside/contracts/board-limits';
import { CARD_SPECIAL_KINDS } from '@offside/contracts/card-special';
import { CHAT_REPORT_ROOMS } from '@offside/contracts/chat';
import { GUILD_JOIN_MODES, GUILD_LANGS, GUILD_ROLES } from '@offside/contracts/guild';
import { LOCALES } from '@offside/contracts/i18n';
import { VOICE_KINDS, VOICE_PLATFORMS } from '@offside/contracts/voice';
import {
  check,
  index,
  primaryKey,
  sqliteView,
  sqliteTable,
  text,
  uniqueIndex,
  integer,
  real,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

/** T-11-070 게시판별 KST 하루 첫 글. 삭제·수정·재배포로 발송 이력을 다시 만들지 않는다. */
export const pushNewsEvents = sqliteTable(
  'push_news_events',
  {
    id: text('id').primaryKey(),
    board: text('board', { enum: ['notice', 'release'] }).notNull(),
    day: text('day').notNull(),
    postId: text('post_id').notNull(),
    title: text('title').notNull(),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
  },
  (t) => [
    uniqueIndex('push_news_events_day_unique').on(t.board, t.day),
    index('push_news_events_expires_idx').on(t.expiresAt),
  ],
);

/** 기기별 outbox. 접수 결과가 불명확하면 재발송하지 않아 중복 알림을 피한다. */
export const pushNewsDeliveries = sqliteTable(
  'push_news_deliveries',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id')
      .notNull()
      .references(() => pushNewsEvents.id, { onDelete: 'cascade' }),
    installationHash: text('installation_hash').notNull(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    state: text('state', {
      enum: [
        'pending',
        'sending',
        'accepted',
        'checking',
        'confirmed',
        'failed',
        'unknown',
        'cancelled',
      ],
    })
      .notNull()
      .default('pending'),
    attempts: integer('attempts').notNull().default(0),
    receiptAttempts: integer('receipt_attempts').notNull().default(0),
    dueAt: text('due_at').notNull(),
    leaseId: text('lease_id'),
    ticketId: text('ticket_id'),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('push_news_deliveries_device_unique').on(t.eventId, t.installationHash),
    index('push_news_deliveries_due_idx').on(t.state, t.dueAt),
    index('push_news_deliveries_session_idx').on(t.sessionId),
    index('push_news_deliveries_profile_idx').on(t.profileId),
    index('push_news_deliveries_installation_idx').on(t.installationHash),
  ],
);

/** 프로필별 알림함. OS 전달 상태와 읽음 상태는 별개이며 기기·세션 교체에도 기록을 유지한다. */
export const pushPreferences = sqliteTable('push_preferences', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  notice: integer('notice', { mode: 'boolean' }).notNull().default(true),
  release: integer('release', { mode: 'boolean' }).notNull().default(true),
  team: integer('team', { mode: 'boolean' }).notNull().default(true),
  market: integer('market', { mode: 'boolean' }).notNull().default(true),
  social: integer('social', { mode: 'boolean' }).notNull().default(true),
  /** T-11-501 독려 알림(출석 · 복귀 · 첫 주 안내). 끄면 kind 'return' 푸시를 보내지 않는다(알림함에는 남는다). */
  nudge: integer('nudge', { mode: 'boolean' }).notNull().default(true),
  /**
   * 주제별 받기. null이면 그 알림 종류(kind)의 위 설정을 따른다 — 기존 계정을 옮겨 적지 않아도 지금 선택이 유지된다.
   * 공지 · 업데이트 · 이적시장은 주제가 하나뿐이라 위 열을 그대로 쓴다.
   */
  topicMatch: integer('topic_match', { mode: 'boolean' }),
  topicCup: integer('topic_cup', { mode: 'boolean' }),
  topicLeague: integer('topic_league', { mode: 'boolean' }),
  topicFriend: integer('topic_friend', { mode: 'boolean' }),
  topicReward: integer('topic_reward', { mode: 'boolean' }),
  topicAttendance: integer('topic_attendance', { mode: 'boolean' }),
  topicComeback: integer('topic_comeback', { mode: 'boolean' }),
});

export const notifications = sqliteTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    sourceKey: text('source_key').notNull(),
    kind: text('kind').notNull(),
    /** 알림 주제(NotificationTopic). null은 주제를 적기 전 행 · 주제가 없는 알림(시험 · 운영자 전용)이다. */
    topic: text('topic'),
    title: text('title').notNull(),
    body: text('body').notNull(),
    targetJson: text('target_json').notNull(),
    createdAt: text('created_at').notNull(),
    readAt: text('read_at'),
    pushReservedAt: text('push_reserved_at'),
    expiresAt: text('expires_at').notNull(),
  },
  (t) => [
    uniqueIndex('notifications_source_unique').on(t.profileId, t.sourceKey),
    index('notifications_source_key_idx').on(t.sourceKey),
    index('notifications_profile_created_idx').on(t.profileId, t.createdAt, t.id),
    index('notifications_profile_read_created_idx').on(t.profileId, t.readAt, t.createdAt, t.id),
    index('notifications_expires_idx').on(t.expiresAt),
    index('notifications_created_idx').on(t.createdAt),
    index('notifications_profile_push_reserved_idx').on(t.profileId, t.pushReservedAt),
  ],
);

/** 개인 이벤트 발송 outbox. 공지 발송 큐를 바꾸지 않고 동일한 동의·세션 경계를 적용한다. */
export const pushDeliveries = sqliteTable(
  'push_deliveries',
  {
    id: text('id').primaryKey(),
    notificationId: text('notification_id')
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    installationHash: text('installation_hash').notNull(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    state: text('state').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    receiptAttempts: integer('receipt_attempts').notNull().default(0),
    dueAt: text('due_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    leaseId: text('lease_id'),
    ticketId: text('ticket_id'),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('push_deliveries_device_unique').on(t.notificationId, t.installationHash),
    index('push_deliveries_due_idx').on(t.state, t.dueAt),
    index('push_deliveries_installation_idx').on(t.installationHash),
    index('push_deliveries_profile_idx').on(t.profileId),
    index('push_deliveries_session_idx').on(t.sessionId),
    index('push_deliveries_expires_idx').on(t.expiresAt),
  ],
);

/** 토큰·기기·세션을 복사하지 않는 발송 결과. 알림함과 함께 60일 보관한다(알림을 지우면 CASCADE). */
export const pushResults = sqliteTable(
  'push_results',
  {
    id: text('id').primaryKey(),
    notificationId: text('notification_id')
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    state: text('state').notNull(),
    acceptedAt: text('accepted_at'),
    confirmedAt: text('confirmed_at'),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('push_results_notification_idx').on(t.notificationId)],
);

export const pushInteractions = sqliteTable('push_interactions', {
  notificationId: text('notification_id')
    .primaryKey()
    .references(() => notifications.id, { onDelete: 'cascade' }),
  clickedAt: text('clicked_at').notNull(),
  targetOpenedAt: text('target_opened_at'),
});

/** 02 DATA-PRO-001. 시각은 ISO 8601 UTC TEXT다(설계 결정 7). */
export const profiles = sqliteTable(
  'profiles',
  {
    id: text('id').primaryKey(),
    recoveryCodeHash: text('recovery_code_hash'),
    recoveryCodeIssuedAt: text('recovery_code_issued_at'),
    googleSub: text('google_sub'),
    email: text('email'),
    linkedAt: text('linked_at'),
    tossAnonKeyHash: text('toss_anon_key_hash'),
    tossLinkedAt: text('toss_linked_at'),
    settingsJson: text('settings_json').notNull(),
    createdAt: text('created_at').notNull(),
    lastSeenAt: text('last_seen_at').notNull(),
    /** T-1-004 API-PRO-005. NULL이 아니면 삭제된 프로필이다(09 문서: 사용자 요청 삭제는 즉시). */
    deletedAt: text('deleted_at'),
    /** T-10-028 댓글에 쓰는 닉네임(구글 로그인한 프로필만 정한다). 대소문자만 다른 닉네임도 겹치지 못한다. */
    nickname: text('nickname'),
    /** T-11-003 Sign in with Apple 사용자 id(앱). 구글과 따로 연결된다. */
    appleSub: text('apple_sub'),
    appleLinkedAt: text('apple_linked_at'),
    /** T-11-098 친구 코드(초대 링크·코드 입력). 처음 친구 화면을 열 때 만든다. */
    friendCode: text('friend_code'),
    /**
     * T-11-150 대표 칭호(owner-title.ts id). 굳힌 값이라 랭킹·댓글·채팅이 그대로 읽는다. title_pinned가 0이면 컵 보상 때
     * 더 좋은 칭호로 자동으로 바뀌고, 1이면 구단주가 고른 그대로(null = 달지 않기)다.
     */
    title: text('title'),
    titlePinned: integer('title_pinned').notNull().default(0),
    avatarId: text('avatar_id'),
    /** T-11-616 닉네임을 정한(바꾼) 시각. 새 이름 점검(apps/agents)이 마지막 점검 뒤에 생긴 닉네임만 읽는 기준이다. 옛 닉네임은 null. */
    nicknameSetAt: text('nickname_set_at'),
  },
  (table) => [
    index('profiles_created_idx').on(table.createdAt),
    index('profiles_nickname_set_idx')
      .on(table.nicknameSetAt)
      .where(sql`${table.nicknameSetAt} is not null`),
    index('profiles_last_seen_idx').on(table.lastSeenAt),
    uniqueIndex('profiles_google_sub_unique').on(table.googleSub),
    uniqueIndex('profiles_friend_code_unique').on(table.friendCode),
    uniqueIndex('profiles_apple_sub_unique').on(table.appleSub),
    uniqueIndex('profiles_nickname_unique').on(sql`lower(${table.nickname})`),
    uniqueIndex('profiles_toss_anon_key_hash_unique').on(table.tossAnonKeyHash),
  ],
);

/** ADR-002 세션. web은 쿠키, toss·app(T-11-003 네이티브 앱)은 Bearer 토큰이지만 세션 테이블은 같다. */
export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    channel: text('channel', { enum: ['web', 'toss', 'app'] }).notNull(),
    tokenHash: text('token_hash').notNull(),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    revokedAt: text('revoked_at'),
    lastSeenAt: text('last_seen_at').notNull(),
  },
  (table) => [
    uniqueIndex('sessions_token_hash_unique').on(table.tokenHash),
    index('sessions_profile_id_idx').on(table.profileId),
    index('sessions_expires_at_idx').on(table.expiresAt),
    index('sessions_last_seen_at_idx').on(table.lastSeenAt),
  ],
);

/** 서버 idempotency는 HTTP Idempotency-Key 단위다(설계 결정 3). */
export const idempotency = sqliteTable(
  'idempotency',
  {
    ownerProfileId: text('owner_profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    requestHash: text('request_hash').notNull(),
    responseStatus: integer('response_status').notNull(),
    responseBody: text('response_body').notNull(),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.ownerProfileId, table.key] }),
    index('idempotency_expires_at_idx').on(table.expiresAt),
  ],
);

/** T-11-059 동의한 앱 기기만 등록한다. 세션 폐기·탈퇴·계정 전환 시 이전 계정으로 보내지 않는다. */
export const pushDevices = sqliteTable(
  'push_devices',
  {
    installationHash: text('installation_hash').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    platform: text('platform', { enum: ['ios', 'android'] }).notNull(),
    appVersion: text('app_version').notNull(),
    engagementEnabled: integer('engagement_enabled', { mode: 'boolean' }).notNull().default(false),
    updatedAt: text('updated_at').notNull(),
    /** 마지막 본인 테스트 접수 번호. 토큰·세션이 바뀌면 지우고 전달 결과 조회에만 쓴다. */
    lastTestTicketId: text('last_test_ticket_id'),
    lastTestSentAt: text('last_test_sent_at'),
    /** OS 권한 상태('authorized' · 'provisional'). 이 값을 보내지 않는 옛 앱은 null이다. */
    permission: text('permission'),
  },
  (t) => [
    uniqueIndex('push_devices_token_unique').on(t.token),
    index('push_devices_session_idx').on(t.sessionId),
    index('push_devices_profile_updated_idx').on(t.profileId, t.updatedAt, t.installationHash),
    index('push_devices_updated_idx').on(t.updatedAt),
    index('push_devices_engagement_updated_idx').on(t.engagementEnabled, t.updatedAt),
  ],
);

/**
 * T-11-003 앱 구글 로그인 표. 앱은 쿠키가 없어 시스템 브라우저로 구글 로그인을 거친다 — 앱이 PKCE 챌린지를 내면 서버가
 * 이 표(id = 구글 OAuth state)를 앱 세션에 묶어 만들고 구글 인증 주소를 돌려준다. 콜백은 state로 표를 찾아 로그인할
 * 구글 계정을 적고 id를 새 값으로 바꿔 offside://auth로 보낸다. 앱이 새 id와 verifier를 내면 표를 지우고 그때 로그인 규칙을
 * 적용해 새 앱 세션 토큰을 준다(T-11-635). 10분 뒤 만료.
 */
export const appAuthTickets = sqliteTable(
  'app_auth_tickets',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    /** 앱의 PKCE 챌린지: base64url(SHA-256(verifier)). */
    challenge: text('challenge').notNull(),
    /** 구글 OAuth PKCE verifier(웹은 oauth 쿠키에 둔다). */
    codeVerifier: text('code_verifier').notNull(),
    expiresAt: text('expires_at').notNull(),
    /** T-11-635 이전 콜백이 쓰던 열. 이제 쓰지 않는다(배포 중 옛 코드가 읽을 수 있어 바로 지우지 않았다). */
    profileId: text('profile_id'),
    /** T-11-635 콜백이 확인한 구글 계정. NULL이면 아직 콜백 전. 연결 · 전환은 교환할 때 적용한다. */
    googleSub: text('google_sub'),
    googleEmail: text('google_email'),
  },
  (table) => [
    index('app_auth_tickets_expires_at_idx').on(table.expiresAt),
    index('app_auth_tickets_session_id_idx').on(table.sessionId),
  ],
);

/**
 * T-9-009. 익명 포함 전체 사용자의 플레이 데이터. 세이브 전체가 아니라 커리어 메타 + 은퇴 요약만
 * 담는다(선수 이름 제외 — 실명일 수 있다). 시즌별 상세는 `careerSeasons`.
 */
/** 명예의 전당 공격포인트(골 + 도움). 식 인덱스는 쿼리 식과 똑같아야 쓰이므로 인덱스·쿼리가 이 함수를 함께 쓴다. */
export const goalsPlusAssists = (t: { goals: AnySQLiteColumn; assists: AnySQLiteColumn }) =>
  sql`coalesce(${t.goals}, 0) + coalesce(${t.assists}, 0)`;

export const careers = sqliteTable(
  'careers',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    pos: text('pos', { enum: ['FW', 'MF', 'DF', 'GK'] }).notNull(),
    // T-10-091 세부 포지션(DETAIL_POSITIONS). 시즌 1 전에 만든 선수·옛 클라이언트는 NULL.
    dpos: text('dpos'),
    // T-10-096 국적(nations.ts 코드)·키(cm)·몸무게(kg). 기능 이전 커리어·대한민국 선수(국적)는 NULL.
    nation: text('nation'),
    height: integer('height'),
    weight: integer('weight'),
    foot: text('foot', { enum: ['오른발', '왼발', '양발'] }).notNull(),
    type: text('type').notNull(),
    trait: text('trait').notNull(),
    startYear: integer('start_year').notNull(),
    status: text('status', { enum: ['active', 'retired'] }).notNull(),
    appVersion: text('app_version').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    /** R2 details archive; header and season summaries stay in D1. */
    detailArchiveKey: text('detail_archive_key'),
    retiredAt: text('retired_at'),
    // 은퇴 요약(NULL until retired).
    retireAge: integer('retire_age'),
    peak: integer('peak'),
    legendScore: integer('legend_score'),
    apps: integer('apps'),
    goals: integer('goals'),
    assists: integer('assists'),
    trophies: integer('trophies'),
    awards: integer('awards'),
    caps: integer('caps'),
    ballon: integer('ballon'),
    lastClub: text('last_club'),
    // T-10-066 마지막 소속 클럽 id(web CLUBS[].id). 구단명이 바뀌어도 엠블럼이 제 클럽을 찾는다. 옛 기록은 NULL.
    lastClubId: text('last_club_id'),
    // T-11-467 시너지(리그 컬러 · 클럽 동료)용 가장 오래 뛴 프로 리그 id · 클럽 id(career_seasons에서 은퇴 때 센다, mainClubSql).
    // 아직 세지 않았으면 NULL, 셌는데 프로 시즌이 없으면 ''.
    mainLeague: text('main_league'),
    mainClub: text('main_club'),
    // T-11-191 은퇴 선수 도트 꾸미기 코드(외형 전용 PUT으로 갱신 가능)(game look.ts lookCode). 꾸미지 않았거나 옛 기록은 NULL.
    look: text('look'),
    /** Server-owned, separate from active-career cosmetics. The art round a change was spent in (0 = none);
     * a new character art round (RETIRED_LOOK_ROUND in repos/careers.ts) gives every retiree one more change. */
    retiredLookUsed: integer('retired_look_used').notNull().default(0),
    // T-10-005 공개 명예의 전당. publicName은 유저가 이름 공개를 켠 경우에만 채운다(NULL = 익명). T-10-065부터
    // 시즌 업로드도 채워 진행 중 커리어가 홈 라이브에 이름으로 보인다.
    // snapshotJson은 은퇴 상세(시즌별 기록·수상·여정) — 선수 이름은 들어 있지 않다.
    publicName: text('public_name'),
    shirtNumber: integer('shirt_number'),
    snapshotJson: text('snapshot_json'),
    // T-11-311 은퇴 상세를 둔 R2 객체 키(BACKUP 버킷 career-snapshots/…). 채워지면 snapshot_json은 비운다(D1 용량).
    // 둘 다 NULL이면 상세가 없는 옛 기록이다. R2가 없거나 쓰기에 실패하면 예전처럼 snapshot_json에 둔다.
    snapshotKey: text('snapshot_key'),
    // Server-owned award evidence (slot + grantedAt), independent of client snapshots.
    wallOfHonorJson: text('wall_of_honor_json'),
    // T-11-735 은퇴 스냅샷의 최고 소장품 등급(1~4)과 은퇴 유산 등급(1~4). 구단주 업적 판정용, 없으면 NULL.
    itemTop: integer('item_top'),
    legacyTier: integer('legacy_tier'),
    // T-10-026 은퇴 때의 대표 칭호 id(web game/titles.ts). 옛 은퇴 기록은 NULL.
    title: text('title'),
    // T-10-092 최고 시점 능력치(contracts PeakProfile JSON — 대표 능력치 6개 + 세부 포지션 8자리 실력). 구단주 팀이
    // 자리마다 실력을 센다. 이 기능 전에 은퇴한 기록·옛 클라이언트는 NULL.
    peakProfile: text('peak_profile'),
    // 원본이 없는 옛 은퇴 선수의 카드 표시용 추정 능력치. 경기용 peakProfile·roles와 분리한다.
    cardAttrsJson: text('card_attrs_json'),
    // 서비스 시즌 번호(contracts service-seasons). 서버에 처음 올라온(첫 시즌 업로드) 시각에 진행 중인 시즌으로 한 번
    // 정해져 바뀌지 않는다 — 나중에 시즌 기간을 고쳐도 이미 뛴 선수의 시즌이 소급해 바뀌지 않는다. 0 = 프리시즌, NULL = 시즌 사이 휴식기.
    serviceSeason: integer('service_season'),
    // T-10-100 은퇴 가치(만 원, contracts market-value retireValue). 은퇴 PUT의 스냅샷으로 매기고, 이 기능 전 은퇴는
    // 명예의 전당 조회 때 스냅샷으로 소급한다(db/repos/careerValues.ts). 스냅샷이 없으면 0.
    value: integer('value'),
    // 운영자가 이름 신고를 받고 가린 시각. 있으면 시즌·은퇴 업로드가 공개 이름을 다시 채우지 않는다.
    nameHiddenAt: text('name_hidden_at'),
    // 1이면 공개 순위(명예의 전당·서버 기록·결번·홈 소식)에서 뺀다. 은퇴 때 시즌 신호가 자동 플레이로 판정되면 서버가 켠다.
    hidden: integer('hidden').notNull().default(0),
    firstsRevision: integer('firsts_revision').notNull().default(0),
    // T-11-030 잠재력 관찰. pot은 비공개 최초 스카우트 평가, potReal은 은퇴 리포트·기록실에 공개하는 은퇴 시점 값.
    pot: integer('pot'),
    potReal: integer('pot_real'),
  },
  (table) => [
    index('careers_firsts_season_idx')
      .on(sql`coalesce(${table.serviceSeason}, 0)`)
      .where(sql`${table.hidden} = 0`),
    index('careers_detail_archive_idx').on(table.detailArchiveKey),
    // T-11-659 profile_id 단일 인덱스는 지웠다. 아래 (profile_id, …) 복합 인덱스들이 같은 조회 · 외래키 삭제를 맡는다.
    index('careers_owner_title_updated_idx').on(table.profileId, table.status, table.updatedAt),
    index('careers_automation_updated_idx').on(table.updatedAt, table.id),
    // T-11-064 내 선수·구단주 팀 조회: profile_id로 시작해 status 전체 스캔과 정렬을 피한다.
    index('careers_profile_status_season_idx').on(
      table.profileId,
      table.status,
      table.serviceSeason,
      table.peak,
    ),
    index('careers_profile_status_legend_idx').on(table.profileId, table.status, table.legendScore),
    index('careers_status_legend_idx').on(table.status, table.legendScore),
    // Cover name filtering and search ranks without loading every retired career's detail columns.
    index('careers_hof_score_order_idx')
      .on(
        table.status,
        table.hidden,
        sql`${table.legendScore} desc`,
        table.retiredAt,
        table.id,
        table.retireAge,
        table.serviceSeason,
        table.pos,
        table.dpos,
        table.publicName,
      )
      .where(sql`${table.status} = 'retired'`),
    index('careers_hof_season_score_order_idx')
      .on(
        table.status,
        table.hidden,
        table.serviceSeason,
        sql`${table.legendScore} desc`,
        table.retiredAt,
        table.id,
        table.retireAge,
        table.pos,
        table.dpos,
        table.publicName,
      )
      .where(sql`${table.status} = 'retired'`),
    index('careers_hof_dpos_idx')
      .on(
        table.status,
        table.hidden,
        table.dpos,
        table.serviceSeason,
        table.legendScore,
        table.retiredAt,
        table.retireAge,
        table.pos,
      )
      .where(sql`${table.status} = 'retired'`),
    // Count HOF filters without reading the large snapshot/profile table payloads.
    index('careers_hof_count_idx')
      .on(
        table.status,
        table.hidden,
        table.serviceSeason,
        table.pos,
        table.retireAge,
        table.legendScore,
        table.retiredAt,
        table.goals,
        table.assists,
        table.apps,
        table.trophies,
        table.awards,
        table.ballon,
        table.caps,
        table.peak,
        table.value,
      )
      .where(sql`${table.status} = 'retired'`),
    // 명예의 전당 순위 유형(GET /v1/hof?sort=): status로 은퇴만 좁히고 기록 내림차순 → 레전드 점수로 동점을 가린다.
    // T-11-663 명예의 전당 인덱스 14개는 은퇴 커리어만 담는다(진행 중 커리어를 만들거나 고칠 때 이 인덱스들을 쓰지 않는다).
    index('careers_hof_goals_idx')
      .on(table.status, table.goals, table.legendScore)
      .where(sql`${table.status} = 'retired'`),
    index('careers_hof_assists_idx')
      .on(table.status, table.assists, table.legendScore)
      .where(sql`${table.status} = 'retired'`),
    index('careers_hof_ga_idx')
      .on(table.status, goalsPlusAssists(table), table.legendScore)
      .where(sql`${table.status} = 'retired'`),
    index('careers_hof_apps_idx')
      .on(table.status, table.apps, table.legendScore)
      .where(sql`${table.status} = 'retired'`),
    index('careers_hof_trophies_idx')
      .on(table.status, table.trophies, table.legendScore)
      .where(sql`${table.status} = 'retired'`),
    index('careers_hof_awards_idx')
      .on(table.status, table.awards, table.legendScore)
      .where(sql`${table.status} = 'retired'`),
    index('careers_hof_ballon_idx')
      .on(table.status, table.ballon, table.legendScore)
      .where(sql`${table.status} = 'retired'`),
    index('careers_hof_caps_idx')
      .on(table.status, table.caps, table.legendScore)
      .where(sql`${table.status} = 'retired'`),
    index('careers_hof_peak_idx')
      .on(table.status, table.peak, table.legendScore)
      .where(sql`${table.status} = 'retired'`),
    index('careers_hof_value_idx')
      .on(table.status, table.value, table.legendScore)
      .where(sql`${table.status} = 'retired'`),
    // T-10-030 홈 라이브 현황: 지금 뛰는 중·오늘 새 선수·오늘 은퇴와 최근 은퇴 소식을 시각 범위로 찾는다.
    index('careers_status_updated_idx').on(table.status, table.updatedAt),
    index('careers_created_idx').on(table.createdAt),
    index('careers_status_retired_idx').on(table.status, table.retiredAt),
    // T-11-121 영구결번 요약의 시즌별 명예의 벽 — 칭호를 받은 몇 행만 든다(나머지 커리어는 인덱스에서 빠진다).
    // 요약이 쓰는 coalesce 식 그대로 건다. drizzle-kit이 식 인덱스 SQL을 깨뜨려 0069는 손으로 고쳤다(스냅샷은 생성된 그대로).
    index('careers_wall_of_honor_idx')
      .on(sql`coalesce(${table.serviceSeason}, 0)`)
      .where(sql`${table.wallOfHonorJson} is not null`),
    // T-11-491 운영 도구 이상 기록의 숨긴 커리어 목록 — 숨긴 몇백 행만 든다.
    index('careers_hidden_legend_idx')
      .on(table.legendScore)
      .where(sql`${table.hidden} = 1`),
  ],
);

/**
 * T-11-080 은퇴 선수 카드(자산). 기록(careers)은 키운 사람의 것이라 계정을 지우면 같이 지워지지만, 카드는 방출·
 * 이적으로 주인이 바뀌므로 따로 둔다. 은퇴 뒤 바뀌지 않는 경기용 값만 복사하고, 공개 이름·숨김·키운 사람은
 * careers를 PK로 붙여 읽는다(기록이 지워졌으면 익명·키운 사람 없음). 다른 구단주가 산 카드가 남아야 해서 FK는 없다.
 * 설계: docs/tracking/owner-funds-card-market-plan.md 5절.
 */
export const cards = sqliteTable(
  'cards',
  {
    careerId: text('career_id').primaryKey(),
    // 지금 가진 구단주. 방출하면 NULL.
    ownerId: text('owner_id'),
    // 출신 서비스 시즌(0 = 프리시즌). careers.service_season이 NULL(휴식기)이면 0.
    serviceSeason: integer('service_season').notNull(),
    pos: text('pos', { enum: ['FW', 'MF', 'DF', 'GK'] }).notNull(),
    dpos: text('dpos'),
    nation: text('nation'),
    number: integer('number'),
    peak: integer('peak').notNull(),
    legendScore: integer('legend_score').notNull(),
    // 최고 시점 능력치(PeakProfile JSON). NULL이면 옛 기록.
    peakProfile: text('peak_profile'),
    // 기준가(만 원, contracts market-value cardValue). NULL이면 스냅샷이 없는 옛 기록이라 거래하지 않는다.
    cardValue: integer('card_value'),
    // 은퇴 가치(만 원, careers.value). 방출 지급 기준.
    retireValue: integer('retire_value').notNull(),
    // 팔린 횟수.
    transfers: integer('transfers').notNull().default(0),
    releasedAt: text('released_at'),
    releasedValue: integer('released_value'),
    // T-11-163 은퇴 장려금(만 원). 은퇴해 카드가 생길 때 키운 사람에게 기준가 × 장려금 비율을 준 값. 없으면 NULL.
    bonusValue: integer('bonus_value'),
    // T-11-188 구단주가 잠근 선수(1). 잠기면 내놓거나 방출할 수 없고, 판매 중인 선수는 잠글 수 없다(판매 중 카드는 늘 0).
    locked: integer('locked', { mode: 'boolean' }).notNull().default(false),
    // T-11-310 감독으로 분류된 카드(1). 감독 커리어를 시작하면 켜지고 포기하면 꺼진다. 켜진 카드는 선발 · 판매 · 방출 · 잠금에서
    // 빠진다(manager_careers가 진행 · 완료 상태를 가진다).
    manager: integer('manager', { mode: 'boolean' }).notNull().default(false),
    // T-11-374 카드 과제에 내서 사라진 카드면 그 기록 id(card_exchange_claims.id). 주인은 NULL, 방출 칸(released_*)은 비어 있다.
    consumedIn: text('consumed_in'),
    // T-11-548 키운 사람이 계정을 지워 careers 행이 없는 카드의 공개 이름(지금 주인이 이름 변경권으로 붙인다). careers 행이
    // 있으면 그쪽 public_name을 쓰고 이 칸은 비워 둔다.
    publicName: text('public_name'),
    // T-11-373 카드 강화 단계(0~5)와 그 단계에서 실패한 수(화면이 본 상태 확인용, 천장 없음). 거래 · 시즌이 바뀌어도 카드에 남는다.
    enhance: integer('enhance').notNull().default(0),
    enhanceFails: integer('enhance_fails').notNull().default(0),
    // T-11-939 강화 게이지(실패 누적 → 확정 성공). 밸런스 enhanceGauge*가 켜졌을 때만 쌓이고, 성공하면 0. 거래해도 카드에 남는다.
    enhanceGauge: integer('enhance_gauge').notNull().default(0),
    // T-11-1001 집중 훈련(contracts focus-training.ts): 집중력 · 남은 집중 상태 시도 수 · 연속으로 못 오른 횟수. 주인이 바뀌면 0.
    ftFocus: integer('ft_focus').notNull().default(0),
    ftZone: integer('ft_zone').notNull().default(0),
    ftMiss: integer('ft_miss').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('cards_owner_season_idx').on(table.ownerId, table.serviceSeason, table.peak),
    // T-11-493 운영 도구 자금 대조 — 방출 · 은퇴 장려금이 있는 카드만 든다(덮는 인덱스).
    index('cards_payout_idx')
      .on(table.careerId, table.releasedAt, table.releasedValue, table.bonusValue)
      .where(sql`${table.releasedAt} is not null or ${table.bonusValue} is not null`),
  ],
);

/**
 * T-11-373 카드 강화 시도 기록. 한 줄이 곧 구단 자금 지출(cost)이라 자금 내역 · 운영 도구 대조의 출처가 된다. request_key는 화면이
 * 같은 시도를 다시 보낼 때 쓰는 멱등 키로, 판정 · 차감과 같은 batch에서 들어가 재시도가 두 번 판정되지 않는다. roll은 서버가 뽑은
 * 난수(만분율), rate_bp는 그때 확률(만분율)이다.
 */
export const cardEnhanceLog = sqliteTable(
  'card_enhance_log',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id').notNull(),
    careerId: text('career_id').notNull(),
    requestKey: text('request_key').notNull(),
    fromLevel: integer('from_level').notNull(),
    toLevel: integer('to_level').notNull(),
    fails: integer('fails').notNull(),
    success: integer('success', { mode: 'boolean' }).notNull(),
    rateBp: integer('rate_bp').notNull(),
    downBp: integer('down_bp').notNull(),
    roll: integer('roll').notNull(),
    cost: integer('cost').notNull(),
    createdAt: text('created_at').notNull(),
    // T-11-1001 집중 훈련 시도에만 채운다(지금 방식의 시도는 NULL). rate_bp는 성공 + 대성공 확률이고 great_bp는 그중 대성공이다.
    runId: text('run_id'),
    runTry: integer('run_try'),
    coach: text('coach', { enum: ['steady', 'comeback', 'burst'] }),
    kind: text('kind', { enum: ['great', 'up', 'keep', 'down'] }),
    greatBp: integer('great_bp'),
    sure: integer('sure', { mode: 'boolean' }),
    zone: integer('zone', { mode: 'boolean' }),
  },
  (table) => [
    uniqueIndex('card_enhance_log_request_unique').on(table.profileId, table.requestKey),
    // 자금 내역 · 대조.
    index('card_enhance_log_profile_idx').on(table.profileId, table.createdAt),
    // 카드 하나의 강화 이력(소유자가 바뀌어도 이어진다).
    index('card_enhance_log_career_idx').on(table.careerId, table.createdAt),
  ],
);

/**
 * T-11-1001 집중 훈련. 카드마다 마지막 훈련 한 줄만 두고 새 훈련이 덮어쓴다(지난 훈련의 시도는 card_enhance_log.run_id에 남는다).
 * 단계는 칠 때마다 cards.enhance에 바로 적으므로 이 행은 이어 치는 데 필요한 값만 가진다. over = 0이고 updated_at이 24시간 안이며
 * 주인 · 단계가 카드와 같아야 진행 중이다. 24시간이 지난 행은 고치지 않아도 끝난 훈련으로 읽는다.
 */
export const focusRuns = sqliteTable('focus_runs', {
  careerId: text('career_id').primaryKey(),
  runId: text('run_id').notNull(),
  profileId: text('profile_id').notNull(),
  coach: text('coach', { enum: ['steady', 'comeback', 'burst'] }).notNull(),
  startLevel: integer('start_level').notNull(),
  level: integer('level').notNull(),
  stack: integer('stack').notNull(),
  tries: integer('tries').notNull(),
  over: integer('over', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/**
 * T-11-080 이적시장 판매 등록. 팔린 등록이 곧 이적 이력이자 판매·영입 자금 내역이라 원장 테이블을 따로 두지 않는다.
 * 포지션·OVR·기준가는 복사하지 않고 cards를 PK로 붙여 읽는다.
 */
export const marketListings = sqliteTable(
  'market_listings',
  {
    id: text('id').primaryKey(),
    careerId: text('career_id').notNull(),
    sellerId: text('seller_id').notNull(),
    buyerId: text('buyer_id'),
    // 카드 출신 시즌(cards.service_season). 목록 필터용.
    season: integer('season').notNull(),
    price: integer('price').notNull(),
    // T-11-373 등록할 때의 강화 단계. 판매 중에는 강화할 수 없어 판매 때 단계와 같다(거래 기록의 % 기준).
    enhance: integer('enhance').notNull().default(0),
    // 팔렸을 때 뗀 수수료(만 원). 열려 있거나 내린 등록은 0.
    fee: integer('fee').notNull().default(0),
    status: text('status', { enum: ['open', 'sold', 'cancelled'] }).notNull(),
    createdAt: text('created_at').notNull(),
    closedAt: text('closed_at'),
  },
  (table) => [
    // 카드 한 장에 열린 등록은 하나.
    uniqueIndex('market_listings_open_card_unique')
      .on(table.careerId)
      .where(sql`${table.status} = 'open'`),
    index('market_listings_career_idx').on(table.careerId),
    // T-11-425 모든 시즌 카드를 한 시장에서 거래해 목록 · 최근 거래 인덱스에서 시즌을 뺐다.
    index('market_listings_new_idx').on(table.status, table.createdAt),
    index('market_listings_price_idx').on(table.status, table.price, table.createdAt),
    index('market_listings_buyer_status_idx').on(table.buyerId, table.status),
    index('market_listings_seller_idx').on(table.sellerId, table.status, table.closedAt),
    index('market_listings_buyer_idx').on(table.buyerId, table.closedAt),
    index('market_listings_sold_idx').on(table.status, table.closedAt),
    // 선수별 판매 기록(시세 차트의 점). 팔린 행만 담아 등록 · 취소 때는 쓰지 않는다.
    index('market_listings_card_idx')
      .on(table.careerId, table.closedAt)
      .where(sql`${table.status} = 'sold'`),
  ],
);

/** T-11-080 구단 자금(만 원). 처음 자금을 받을 때(방출·판매) 행을 만든다. 잔액이 모자라면 CHECK로 batch 전체가 되돌아간다. */
export const ownerFunds = sqliteTable(
  'owner_funds',
  {
    profileId: text('profile_id')
      .primaryKey()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    balance: integer('balance').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [check('owner_funds_balance_check', sql`${table.balance} >= 0`)],
);

/**
 * T-11-660 구단 자금 거래 기록. 잔액(owner_funds)을 바꾸는 batch마다 같은 조건으로 한 줄을 더한다(바뀌지 않으면 기록도 없다).
 * delta는 증감(만 원), balance는 그 직후 잔액. kind: opening(기록을 시작할 때 잔액) · retire_bonus · release · manager_release ·
 * market_sale · market_buy · enhance · item. ref는 카드(career id) · 판매 등록 · 구매 id. 배포 뒤 모든 구단주는
 * sum(delta) = balance여야 한다.
 */
export const ownerFundLedger = sqliteTable(
  'owner_fund_ledger',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    delta: integer('delta').notNull(),
    balance: integer('balance').notNull(),
    ref: text('ref'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('owner_fund_ledger_profile_idx').on(t.profileId, t.id)],
);

/**
 * T-11-080e 이적시장 시세 집계. 같은 시즌 · 포지션군 · OVR대(최고 OVR 5 단위) 선수가 그날(KST) 기준가의 몇 %에
 * 팔렸는지 모은다. 영입 batch가 한 문장으로 갱신하고, 시세 차트는 이 표만 읽는다(거래 기록을 다시 훑지 않음).
 * 비율은 기준가 대비 천분율(1000 = 기준가 그대로), 거래 대금은 만 원.
 */
export const marketDaily = sqliteTable(
  'market_daily',
  {
    season: integer('season').notNull(),
    posGroup: text('pos_group', { enum: ['FW', 'MF', 'DF', 'GK'] }).notNull(),
    ovrBand: integer('ovr_band').notNull(),
    day: text('day').notNull(),
    trades: integer('trades').notNull(),
    volume: integer('volume').notNull(),
    ratioSum: integer('ratio_sum').notNull(),
    ratioMin: integer('ratio_min').notNull(),
    ratioMax: integer('ratio_max').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.season, table.posGroup, table.ovrBand, table.day] }),
    // 시장 전체 지수(일자별 합). 키 열은 갱신 때 바뀌지 않아 거래마다 인덱스를 다시 쓰지 않는다.
    index('market_daily_day_idx').on(table.season, table.day),
  ],
);

/**
 * T-9-009. 시즌 한 줄 요약 + 그 시즌에 버퍼링된 선택 로그(`eventsJson`). D1 free plan은 행 단위로
 * 쓰기를 과금하므로 이벤트별 행을 만들지 않고 시즌당 한 행에 JSON TEXT로 합친다.
 */
export const careerSeasons = sqliteTable(
  'career_seasons',
  {
    careerId: text('career_id')
      .notNull()
      .references(() => careers.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    age: integer('age').notNull(),
    club: text('club').notNull(),
    // T-10-066 클럽 id. 이 컬럼 이전 행·옛 클라이언트 업로드는 NULL(이름으로 찾는다).
    clubId: text('club_id'),
    league: text('league').notNull(),
    apps: integer('apps').notNull(),
    goals: integer('goals').notNull(),
    assists: integer('assists').notNull(),
    rating: real('rating').notNull(),
    // game/types.ts `CareerRecord.rank`가 number|string이라 텍스트로 저장한다.
    rank: text('rank').notNull(),
    ovr: integer('ovr').notNull(),
    honorsJson: text('honors_json').notNull(),
    mil: integer('mil').notNull(),
    eventsJson: text('events_json').notNull(),
    // T-10-006 시즌 상세. 이 컬럼 이전에 쌓인 행·옛 클라이언트 업로드는 NULL(= 기록 없음).
    cs: integer('cs'),
    lgApps: integer('lg_apps'),
    lgGoals: integer('lg_goals'),
    caps: integer('caps'),
    compsJson: text('comps_json'),
    chJson: text('ch_json'),
    /** 자동 플레이 탐지(관찰 전용): 기기가 보낸 조작 요약(PlaySignals) + 서버가 본 headless 여부. 옛 기록은 null. */
    signalsJson: text('signals_json'),
    /** T-11-048 시즌 성장 기록(SeasonGrowth JSON: 시즌 시작·종료 능력치·세부 능력치, 구간별 OVR, 잠재력). 관찰 전용. */
    growthJson: text('growth_json'),
    /** Last accepted upload, committed with the season and telemetry. Old saves need no migration. */
    uploadHash: text('upload_hash'),
    uploadRevision: integer('upload_revision').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.careerId, table.year] }),
    // T-10-030 홈 라이브 현황: 최근 올라온 시즌(피드·오늘 시즌 수)을 시각 순으로 찾는다.
    index('career_seasons_created_idx').on(table.createdAt),
    index('career_seasons_signals_career_idx')
      .on(table.careerId, table.createdAt)
      .where(sql`${table.signalsJson} is not null`),
    // T-11-100 매일 성장 기록 보관이 아직 D1에 남은 오래된 성장 기록만 시각 순으로 찾는다(비운 행은 인덱스에서 빠진다).
    index('career_seasons_growth_created_idx')
      .on(table.createdAt)
      .where(sql`${table.growthJson} is not null`),
    index('career_seasons_events_created_idx')
      .on(table.createdAt)
      .where(sql`${table.eventsJson} <> '[]'`),
  ],
);

/**
 * T-11-207 시즌 업로드의 측정 기록(선택 로그·성장 기록). 게임·기록·부정 판정에서 읽지 않는다.
 * career_seasons 행 안에서 열만 비우면 빈 자리가 페이지에 남아 D1 파일이 계속 커진다. 여기에 업로드마다 한 행씩
 * 덧붙이고(id = 올라온 순서), 5분 cron이 7일 지난 행을 R2로 올린 뒤 오래된 순서대로 통째로 지운다 — 빈 페이지는 새 행이
 * 다시 쓴다. 보조 인덱스를 두지 않아 업로드마다 쓰기는 한 행이다. 커리어가 지워져도 7일 안에 R2로 옮겨진다.
 */
export const seasonTelemetry = sqliteTable('season_telemetry', {
  id: integer('id').primaryKey(),
  careerId: text('career_id').notNull(),
  year: integer('year').notNull(),
  age: integer('age').notNull(),
  ovr: integer('ovr').notNull(),
  /** 비어 있으면(`[]`) NULL. */
  eventsJson: text('events_json'),
  /** SeasonGrowth JSON(T-11-048). 없으면 NULL. */
  growthJson: text('growth_json'),
  createdAt: text('created_at').notNull(),
  /** T-11-486a 앱 광고 이용 요약(AdUsage JSON). 웹 · 옛 앱은 NULL. 열 순서는 putCareerSeason의 select와 같다. */
  adsJson: text('ads_json'),
});

/** T-1-004, ADR-008. `PROFILE_DELETED`·`RECOVERY_CODE_ISSUED`·`GOOGLE_LINKED`·`GOOGLE_UNLINKED`(T-1-013)·`CAREERS_MERGED`(T-10-013)·`BALANCE_ACTIVATED`·`COMMENTS_PURGED`(T-10-016). */
export const auditLog = sqliteTable(
  'audit_log',
  {
    id: text('id').primaryKey(),
    kind: text('kind', {
      enum: [
        'PROFILE_DELETED',
        'RECOVERY_CODE_ISSUED',
        'GOOGLE_LINKED',
        'GOOGLE_UNLINKED',
        'APPLE_LINKED',
        'CAREERS_MERGED',
        'BALANCE_ACTIVATED',
        'COMMENTS_PURGED',
        'NAME_REPORT_RESOLVED',
        'CUP_PREDICTIONS_RECOVERED',
        'ITEM_GRANTED',
      ],
    }).notNull(),
    profileId: text('profile_id').notNull(),
    payloadJson: text('payload_json').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('audit_log_profile_id_idx').on(table.profileId)],
);

/** T-10-010. 프로필별 클럽 이름·엠블럼 커스텀(JSON 통째 저장, 최신 쓰기 우선). updated_at은 클라이언트가
 * 마지막으로 바꾼 시각이다(서버 수신 시각이 아니다 — 기기 간 비교 기준). */
export const clubCustoms = sqliteTable('club_customs', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  clubsJson: text('clubs_json').notNull(),
  updatedAt: text('updated_at').notNull(),
  /** T-11-683 올린 엠블럼 이미지를 둔 R2 객체. null = 옛 형식(이미지가 clubs_json 안), '' = 이미지 없음. */
  imgKey: text('img_key'),
});

/** T-11-684. 프로필별 대회 · 수상 이름과 리그 · 대회 로고(JSON 통째 저장, 최신 쓰기 우선). updated_at은 club_customs와
 * 같이 클라이언트가 마지막으로 바꾼 시각이다. 로고 이미지는 R2(img_key)에 두고, 버킷이 없으면 icons_json에 그대로 둔다. */
export const compCustoms = sqliteTable('comp_customs', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  namesJson: text('names_json').notNull(),
  /** 로고(이름 → data URL). img_key가 있으면 '{}'다. */
  iconsJson: text('icons_json').notNull(),
  /** 로고를 둔 R2 객체. null = icons_json 안, '' = 로고 없음. */
  imgKey: text('img_key'),
  updatedAt: text('updated_at').notNull(),
});

/** T-10-011. 게시판 글(공지·릴리즈 노트 …). 관리자만 쓴다. 지우면 deleted_at만 채운다(댓글과 함께 숨김). */
export const boardPosts = sqliteTable(
  'board_posts',
  {
    id: text('id').primaryKey(),
    board: text('board').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    version: text('version'),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    authorProfileId: text('author_profile_id').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
    /** T-10-058 조회수. 기기마다 글 하나에 한 번만 센다(웹이 기억). */
    viewCount: integer('view_count').notNull().default(0),
    /** T-10-058 좋아요 수. board_post_likes를 바꿀 때 같은 batch에서 다시 센다(목록이 COUNT 없이 읽는다). */
    likeCount: integer('like_count').notNull().default(0),
    /** T-11-146 운영자가 쓴 영어·일본어 제목·본문 `{"en":{"title","body"},"ja":{...}}`. 없으면 한국어를 보여 준다. */
    i18nJson: text('i18n_json'),
  },
  (table) => [index('board_posts_board_created_idx').on(table.board, table.createdAt)],
);

/** T-10-058. 글 좋아요 — 프로필당 글 하나에 한 번. */
export const boardPostLikes = sqliteTable(
  'board_post_likes',
  {
    postId: text('post_id')
      .notNull()
      .references(() => boardPosts.id, { onDelete: 'cascade' }),
    profileId: text('profile_id').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.profileId] }),
    index('board_post_likes_profile_idx').on(table.profileId),
  ],
);

/** T-10-011. 글마다 달리는 댓글. 프로필이 있는 누구나 쓰고, 본인·관리자가 지운다(deleted_at). */
export const boardComments = sqliteTable(
  'board_comments',
  {
    id: text('id').primaryKey(),
    postId: text('post_id')
      .notNull()
      .references(() => boardPosts.id, { onDelete: 'cascade' }),
    profileId: text('profile_id').notNull(),
    nickname: text('nickname').notNull(),
    body: text('body').notNull(),
    admin: integer('admin', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('board_comments_post_created_idx').on(table.postId, table.createdAt),
    index('board_comments_profile_idx').on(table.profileId),
    // T-10-016 운영 도구: 전체 게시판의 최근 댓글.
    index('board_comments_created_idx').on(table.createdAt),
  ],
);

/** 댓글 신고(앱스토어 UGC 정책). 프로필 하나가 댓글 하나에 한 번. 신고한 사람 화면에서는 그 댓글이 숨겨지고,
 *  운영자는 관리 화면에서 신고 수로 본다. 댓글을 지워도(deleted_at) 기록은 남는다. */
export const boardCommentReports = sqliteTable(
  'board_comment_reports',
  {
    commentId: text('comment_id')
      .notNull()
      .references(() => boardComments.id, { onDelete: 'cascade' }),
    profileId: text('profile_id').notNull(),
    reason: text('reason', { enum: COMMENT_REPORT_REASONS }).notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.commentId, table.profileId] }),
    index('board_comment_reports_profile_idx').on(table.profileId),
    // T-11-616 신고 알림이 마지막 알림 뒤에 들어온 신고만 읽는다.
    index('board_comment_reports_created_idx').on(table.createdAt),
  ],
);

/** 공개 이름 신고(앱스토어 UGC 정책) — 명예의 전당 선수 이름(career)과 구단 이름·감독 이름(team). 프로필 하나가
 *  대상 하나에 한 줄. name은 신고할 때 보인 이름이다. 운영자가 처리(가리기·기각)하면 resolved_at을 채우고,
 *  그 뒤 같은 사람이 다시 신고하면 다시 열린다. */
export const nameReports = sqliteTable(
  'name_reports',
  {
    kind: text('kind', { enum: NAME_REPORT_KINDS }).notNull(),
    targetId: text('target_id').notNull(),
    profileId: text('profile_id').notNull(),
    name: text('name').notNull(),
    createdAt: text('created_at').notNull(),
    resolvedAt: text('resolved_at'),
  },
  (table) => [
    primaryKey({ columns: [table.kind, table.targetId, table.profileId] }),
    index('name_reports_resolved_idx').on(table.resolvedAt, table.createdAt),
    index('name_reports_profile_idx').on(table.profileId),
  ],
);

/** 댓글 작성자 차단. 차단한 사람(profile_id)에게는 그 작성자의 댓글을 보내지 않는다. nickname은 차단할 때의
 *  이름(차단 목록에 보여 준다). */
export const boardBlocks = sqliteTable(
  'board_blocks',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id').notNull(),
    blockedProfileId: text('blocked_profile_id').notNull(),
    nickname: text('nickname').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('board_blocks_pair_unique').on(table.profileId, table.blockedProfileId),
    index('board_blocks_blocked_idx').on(table.blockedProfileId),
  ],
);

/** T-11-290 팀 프로필의 스쿼드 댓글. 게시판 댓글(board_comments)과 같은 열이지만 글이 아니라 팀(owner_teams)에 달린다 —
 *  board_comments.post_id가 글 FK라 팀 id를 넣을 수 없어 표를 따로 둔다. 닉네임·관리자·삭제(deleted_at) 규칙은 같다.
 *  팀이 지워지면 함께 지워진다. */
export const teamComments = sqliteTable(
  'team_comments',
  {
    id: text('id').primaryKey(),
    teamId: text('team_id')
      .notNull()
      .references(() => ownerTeams.id, { onDelete: 'cascade' }),
    profileId: text('profile_id').notNull(),
    nickname: text('nickname').notNull(),
    body: text('body').notNull(),
    admin: integer('admin', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('team_comments_team_created_idx').on(table.teamId, table.createdAt),
    index('team_comments_profile_idx').on(table.profileId),
    // 운영 도구: 전체 최근 댓글(게시판 댓글과 합쳐 보인다).
    index('team_comments_created_idx').on(table.createdAt),
  ],
);

/** 팀 댓글 신고 — board_comment_reports와 같은 규칙(프로필 하나가 댓글 하나에 한 번, 신고한 사람 화면에서 숨김). */
export const teamCommentReports = sqliteTable(
  'team_comment_reports',
  {
    commentId: text('comment_id')
      .notNull()
      .references(() => teamComments.id, { onDelete: 'cascade' }),
    profileId: text('profile_id').notNull(),
    reason: text('reason', { enum: COMMENT_REPORT_REASONS }).notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.commentId, table.profileId] }),
    index('team_comment_reports_profile_idx').on(table.profileId),
    index('team_comment_reports_created_idx').on(table.createdAt),
  ],
);

/** T-10-016. 서버에서 조정하는 게임 밸런스 설정. version이 곧 버전 번호다. 초안(draft)만 고칠 수 있고,
 * 활성(active)은 늘 하나다 — 다른 버전을 활성화하면 이전 활성은 archived가 된다(되돌리기 = 옛 버전 재활성화).
 * values_json은 기본값과 다른 값만 담는다(@offside/contracts/balance). */
export const balanceVersions = sqliteTable(
  'balance_versions',
  {
    version: integer('version').primaryKey({ autoIncrement: true }),
    status: text('status', { enum: ['draft', 'active', 'archived'] }).notNull(),
    note: text('note').notNull().default(''),
    valuesJson: text('values_json').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    activatedAt: text('activated_at'),
  },
  (table) => [
    index('balance_versions_status_idx').on(table.status),
    // T-11-141 공개 이력(적용 순 정렬).
    index('balance_versions_activated_idx').on(table.activatedAt),
  ],
);

/** T-11-333. 코드 배포로 적용된 밸런스 패치(서버 밸런스 버전이 아닌 산식·규칙 변경). 공개 이력
 * `GET /v1/balance/history`가 버전과 함께 적용 순으로 보여 준다. id는 릴리즈 노트 항목 id와 같고, 운영 배포가
 * `balance`를 단 릴리즈 노트를 게시할 때 같은 batch로 쌓는다(repos/releaseNotes.ts). title_json·items_json은
 * `{ko, en?, ja?}`, changes_json은 밸런스 키 기본값 변경 `[{key, from, to}]`(없으면 NULL). */
export const balancePatches = sqliteTable(
  'balance_patches',
  {
    id: text('id').primaryKey(),
    appliedAt: text('applied_at').notNull(),
    /** 이 패치를 알린 릴리즈 노트 글(board_posts.id). 글이 없으면 NULL. */
    postId: text('post_id'),
    titleJson: text('title_json').notNull(),
    itemsJson: text('items_json').notNull(),
    changesJson: text('changes_json'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('balance_patches_applied_idx').on(table.appliedAt)],
);

// A replacement job gets a new sequence so stale workers cannot acknowledge it.
export const firstsRepairs = sqliteTable(
  'firsts_repairs',
  {
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    // Indexed retirement query, single-career evaluation, or season page.
    work: integer('work').notNull().default(0),
    season: integer('season').notNull(),
    kind: text('kind', { enum: ['first', 'record', 'career', 'legacy'] }).notNull(),
    id: text('id').notNull(),
    cursor: integer('cursor').notNull().default(0),
  },
  (t) => [
    uniqueIndex('firsts_repairs_slot_idx').on(t.season, t.kind, t.id),
    index('firsts_repairs_order_idx').on(t.work, t.seq),
    index('firsts_repairs_page_idx').on(t.season, t.cursor, t.work, t.seq),
  ],
);

/** T-10-027 서버 최초 기록. 기록 id(src/firsts.ts firstsCatalog)마다 가장 먼저 달성한 커리어 한 줄. 커리어가 지워지면
 * 함께 지워지고, 해당 시즌·기록의 수리 작업이 다음 달성자를 찾는다.
 * T-11-029 시즌마다 따로 겨룬다 — season은 커리어의 service_season(NULL이면 0, 0 = 프리시즌), 키는 (season, id). */
export const serverFirsts = sqliteTable(
  'server_firsts',
  {
    season: integer('season').notNull().default(0),
    id: text('id').notNull(),
    careerId: text('career_id')
      .notNull()
      .references(() => careers.id, { onDelete: 'cascade' }),
    achievedAt: text('achieved_at').notNull(),
    year: integer('year'),
  },
  (table) => [
    primaryKey({ columns: [table.season, table.id] }),
    index('server_firsts_career_idx').on(table.careerId),
    index('server_firsts_achieved_idx').on(table.achievedAt),
  ],
);

/** T-10-056 서버 기록(깨질 수 있는 최고 기록) 한 줄씩. 보유 커리어가 지워지면 함께 지워지고, 다음 재계산이
 * 그다음 보유자를 채운다. T-11-029 서버 최초 기록처럼 시즌마다 따로다 — 키는 (season, id). */
export const serverRecords = sqliteTable(
  'server_records',
  {
    season: integer('season').notNull().default(0),
    id: text('id').notNull(),
    careerId: text('career_id')
      .notNull()
      .references(() => careers.id, { onDelete: 'cascade' }),
    value: integer('value').notNull(),
    achievedAt: text('achieved_at').notNull(),
    year: integer('year'),
  },
  (table) => [
    primaryKey({ columns: [table.season, table.id] }),
    index('server_records_career_idx').on(table.careerId),
  ],
);

/**
 * T-10-076 영구결번. 구단(club_id)·등번호마다 한 명 — 먼저 자격을 채운 커리어가 가져가고 취소되지 않는다(보유
 * 커리어가 지워지면 함께 지워져 자리가 빈다). 한 커리어는 한 자리만 가진다. seq는 서버에서 몇 번째 결번인지.
 * T-11-029 시즌마다 따로 센다 — season은 커리어의 service_season(NULL이면 0, 0 = 프리시즌)이라 시즌 1 선수도
 * 프리시즌 선수와 같은 구단·번호를 받고, seq도 시즌 안에서 센다.
 */
export const retiredNumbers = sqliteTable(
  'retired_numbers',
  {
    season: integer('season').notNull().default(0),
    clubId: text('club_id').notNull(),
    number: integer('number').notNull(),
    careerId: text('career_id')
      .notNull()
      .references(() => careers.id, { onDelete: 'cascade' }),
    /** 결번을 받을 때의 구단 이름(표시용). */
    club: text('club').notNull(),
    score: integer('score').notNull(),
    seq: integer('seq').notNull(),
    grantedAt: text('granted_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.season, table.clubId, table.number] }),
    uniqueIndex('retired_numbers_career_idx').on(table.careerId),
  ],
);

/**
 * 서버 내부 상태 한 줄씩. T-10-027 서버 최초 기록 재계산 버전, T-10-055 한국 시각 날짜별 은퇴 수
 * (`retired:YYYY-MM-DD`, 하루 한 줄씩 늘고 지우지 않는다 — retiredCountKey).
 */
/**
 * T-11-146 사용자가 쓴 글의 번역 캐시. 키는 sha256(목표 언어 + 원문) — 같은 댓글·채팅을 여러 사람이 눌러도 Workers AI는
 * 한 번만 부른다. 원문은 두지 않는다(번역문만). 30일 지나면 매일 정리(cron/cleanup.ts)에서 지운다.
 */
export const translations = sqliteTable(
  'translations',
  {
    key: text('key').primaryKey(),
    text: text('text').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('translations_created_idx').on(table.createdAt)],
);

export const appMeta = sqliteTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/**
 * T-10-092 구단주 팀. 구글 로그인한 프로필만 만들고, 시즌마다 한 팀이다(season: 서비스 시즌 id, 0 = 프리시즌 —
 * 그 시즌에 처음 올라온 은퇴 선수만 넣는다). slots_json은 포메이션 순서 11자리의
 * 커리어 id(빈 자리는 null — 유스 선수가 채운다). filled·ovr는 저장·경기 때 다시 계산해 두는 값이다(상대 목록이
 * 커리어를 읽지 않고 고른다). 전적은 경기마다 두 팀 행을 한 번씩 고친다(행 쓰기를 적게).
 */
export const ownerTeams = sqliteTable(
  'owner_teams',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    season: integer('season').notNull().default(0),
    name: text('name').notNull(),
    /** 감독 이름(팀마다, 공개). */
    manager: text('manager').notNull().default(''),
    formation: text('formation').notNull(),
    slotsJson: text('slots_json').notNull(),
    layoutJson: text('layout_json'),
    logoJson: text('logo_json'),
    filled: integer('filled').notNull(),
    ovr: integer('ovr').notNull(),
    lineupValueOpen: integer('lineup_value_open').notNull().default(0),
    lineupValueClosed: integer('lineup_value_closed').notNull().default(0),
    /** 팀 레이팅(경기 결과로 오르내린다, TEAM_RATING_START에서 시작). */
    rating: integer('rating').notNull().default(1000),
    /** T-11-375 디비전 index(0 아마추어 ~ 7 마스터). 레이팅 구간 + 강등 보호라 레이팅만으로 못 정해 따로 둔다. */
    division: integer('division').notNull().default(0),
    wins: integer('wins').notNull().default(0),
    draws: integer('draws').notNull().default(0),
    losses: integer('losses').notNull().default(0),
    goalsFor: integer('goals_for').notNull().default(0),
    goalsAgainst: integer('goals_against').notNull().default(0),
    /** 지금 연승 · 최다 연승 · 가장 큰 승리 골 차(팀 히스토리 배지). */
    streak: integer('streak').notNull().default(0),
    bestStreak: integer('best_streak').notNull().default(0),
    bestMargin: integer('best_margin').notNull().default(0),
    likes: integer('likes').notNull().default(0),
    views: integer('views').notNull().default(0),
    /**
     * T-11-113 끝난 시즌 팀을 친선전용으로 고친 편성(이름·감독·포메이션·선발·배치·로고·filled·ovr JSON). 최종 기록 칸은
     * 그대로 두고 친선전·내 팀 화면만 이 값을 쓴다(friendlyTeamOf).
     */
    friendlyJson: text('friendly_json'),
    /** T-11-217 팀 프리셋(포메이션 · 선발 · 배치, 최대 5개) JSON 배열. 없으면 null. */
    presetsJson: text('presets_json'),
    /** T-11-570 컵 명단으로 고른 프리셋의 팀 OVR(저장할 때 계산). 컵 명단이 없으면 null — 컵은 팀 OVR을 쓴다. */
    cupOvr: integer('cup_ovr'),
    /** T-11-310 감독 칸(끝낸 감독 카드의 career_id). 비었으면 null — 지금과 같은 결과. */
    coachId: text('coach_id'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    /** T-11-616 구단 이름 · 감독 이름이 새로 생기거나 바뀐 시각(새 이름 점검 기준). 옛 팀은 null. */
    nameChangedAt: text('name_changed_at'),
  },
  (table) => [
    uniqueIndex('owner_teams_profile_season_unique').on(table.profileId, table.season),
    index('owner_teams_name_changed_idx')
      .on(table.nameChangedAt)
      .where(sql`${table.nameChangedAt} is not null`),
    // 상대 목록: 같은 시즌에서 내 팀 OVR 위아래로 가까운 팀을 찾는다.
    index('owner_teams_season_ovr_idx').on(table.season, table.ovr),
    // 라이브 랭킹(팀 랭킹).
    index('owner_teams_season_rating_idx').on(table.season, table.rating),
    index('owner_teams_season_value_open_idx').on(
      table.season,
      table.lineupValueOpen,
      table.rating,
      table.createdAt,
    ),
    index('owner_teams_season_value_closed_idx').on(
      table.season,
      table.lineupValueClosed,
      table.rating,
      table.createdAt,
    ),
  ],
);

/** Reverse lookup for maintaining cached lineup values. */
export const teamLineupCards = sqliteTable(
  'team_lineup_cards',
  {
    teamId: text('team_id')
      .notNull()
      .references(() => ownerTeams.id, { onDelete: 'cascade' }),
    slot: integer('slot').notNull(),
    careerId: text('career_id').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.teamId, table.slot] }),
    index('team_lineup_cards_career_idx').on(table.careerId, table.teamId),
  ],
);

/** T-10-092 팀 좋아요(구단주 한 명이 팀 하나에 한 번). 수는 owner_teams.likes에 함께 센다. */
export const teamLikes = sqliteTable(
  'team_likes',
  {
    teamId: text('team_id')
      .notNull()
      .references(() => ownerTeams.id, { onDelete: 'cascade' }),
    profileId: text('profile_id').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.teamId, table.profileId] }),
    index('team_likes_profile_idx').on(table.profileId),
  ],
);

/**
 * T-10-092 팀 경기. home은 경기를 건 팀, profile_id는 그 구단주(하루 경기 수 제한을 센다). detail_json은 두 팀의
 * 경기 당시 모습(이름·구단주·포메이션·OVR)과 골 이벤트 — 선수는 커리어 id와 익명 표기로만 담고 공개 이름은 읽을
 * 때 붙인다(나중에 이름 공개를 끄면 경기 기록에서도 사라진다).
 */
export const teamMatches = sqliteTable(
  'team_matches',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id').notNull(),
    homeTeamId: text('home_team_id')
      .notNull()
      .references(() => ownerTeams.id, { onDelete: 'cascade' }),
    awayTeamId: text('away_team_id')
      .notNull()
      .references(() => ownerTeams.id, { onDelete: 'cascade' }),
    homeGoals: integer('home_goals').notNull(),
    awayGoals: integer('away_goals').notNull(),
    detailJson: text('detail_json').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('team_matches_profile_created_idx').on(table.profileId, table.createdAt),
    index('team_matches_home_recent_idx').on(table.homeTeamId, table.createdAt, table.id),
    index('team_matches_away_recent_idx').on(table.awayTeamId, table.createdAt, table.id),
  ],
);

/**
 * T-11-387 장면 경기(문자중계 중 선택지)가 끝나기 전 상태. 경기를 시작하면 한 줄을 넣고, 장면을 고를 때마다 state_json을 고치며
 * (rev로 동시 수정을 막는다), 마지막 장면을 판정하면 team_matches에 같은 id로 경기를 남기고 done_at을 적는다. 고르지 않고 떠난
 * 경기는 5분 cron이 자동 선택으로 마감한다. 마감한 줄은 하루 뒤 지운다.
 */
export const teamLiveMatches = sqliteTable(
  'team_live_matches',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id').notNull(),
    homeTeamId: text('home_team_id')
      .notNull()
      .references(() => ownerTeams.id, { onDelete: 'cascade' }),
    awayTeamId: text('away_team_id')
      .notNull()
      .references(() => ownerTeams.id, { onDelete: 'cascade' }),
    stateJson: text('state_json').notNull(),
    rev: integer('rev').notNull().default(0),
    createdAt: text('created_at').notNull(),
    doneAt: text('done_at'),
    /** 마감 응답(내 팀 기록 · 레이팅 · 남은 경기). 같은 마감 요청을 다시 받으면 그대로 돌려준다. */
    resultJson: text('result_json'),
  },
  (table) => [
    index('team_live_matches_profile_idx').on(table.profileId, table.createdAt),
    // T-11-659 팀이 지워질 때 cascade가 표 전체를 훑지 않게.
    index('team_live_matches_home_team_idx').on(table.homeTeamId),
    index('team_live_matches_away_team_idx').on(table.awayTeamId),
    index('team_live_matches_open_idx').on(table.doneAt, table.createdAt),
  ],
);

/**
 * T-11-098 친구. 한 쌍을 두 줄(내 쪽·상대 쪽)로 적어 내 친구 목록을 profile_id 하나로 읽는다. state는 그 줄 주인 기준 —
 * 신청하면 보낸 쪽 'sent'·받은 쪽 'received', 수락하면 둘 다 'accepted'. 거절·취소·친구 끊기는 두 줄을 지운다.
 * wins·draws·losses는 그 줄 주인 쪽에서 본 친선전 상대 전적이다(친구를 끊으면 함께 사라진다).
 */
export const friends = sqliteTable(
  'friends',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    friendId: text('friend_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    state: text('state', { enum: ['sent', 'received', 'accepted'] }).notNull(),
    wins: integer('wins').notNull().default(0),
    draws: integer('draws').notNull().default(0),
    losses: integer('losses').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.profileId, table.friendId] }),
    index('friends_friend_idx').on(table.friendId),
  ],
);

/**
 * T-11-098 친선전. 랭크 경기(team_matches)와 따로 둔다 — 하루 경기 수·전적·레이팅·업적·랭킹 최근 전적이 이 표를 보지 않는다.
 * profile_id는 경기를 건 구단주(홈), opponent_id는 받은 구단주(원정). detail_json 모양은 team_matches와 같다(레이팅 변화 없음).
 */
export const friendMatches = sqliteTable(
  'friend_matches',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id').notNull(),
    opponentId: text('opponent_id').notNull(),
    homeTeamId: text('home_team_id')
      .notNull()
      .references(() => ownerTeams.id, { onDelete: 'cascade' }),
    awayTeamId: text('away_team_id')
      .notNull()
      .references(() => ownerTeams.id, { onDelete: 'cascade' }),
    homeGoals: integer('home_goals').notNull(),
    awayGoals: integer('away_goals').notNull(),
    detailJson: text('detail_json').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('friend_matches_profile_created_idx').on(table.profileId, table.createdAt),
    index('friend_matches_opponent_created_idx').on(table.opponentId, table.createdAt),
    // 팀을 지울 때(CASCADE) 친선전을 찾는다.
    index('friend_matches_home_team_idx').on(table.homeTeamId),
    index('friend_matches_away_team_idx').on(table.awayTeamId),
  ],
);

/**
 * T-11-028 구단주 시즌 업적 점수(업적 랭킹). 업적은 은퇴 기록·팀에서 그때그때 계산하고, 랭킹을 세려고 점수만 여기에
 * 적어 둔다 — 업적 화면을 열 때·은퇴·팀 저장·팀 경기 뒤와 매일 cron이 다시 센다. 점수가 0이면 행을 두지 않는다.
 * reached_at은 점수가 바뀐 시각이라 같은 점수면 먼저 닿은 구단주가 앞선다.
 */
export const ownerAchievements = sqliteTable(
  'owner_achievements',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    season: integer('season').notNull(),
    score: integer('score').notNull(),
    done: integer('done').notNull(),
    players: integer('players').notNull(),
    // T-11-103 그 시즌에 닿은 팀 업적(JSON {id: 값}). 선발이 바뀌어도 팀 업적을 남긴다. NULL이면 아직 없다.
    teamKept: text('team_kept'),
    // T-11-386 그 시즌 업적으로 받을 시즌 업적 보상 장수(ACH_SEASON_GIFT). 처음 셀 때 적는다. NULL이면 아직 안 셌다.
    rewardBoost: integer('reward_boost'),
    rewardScout: integer('reward_scout'),
    reachedAt: text('reached_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.profileId, table.season] }),
    index('owner_achievements_season_score_idx').on(table.season, table.score, table.reachedAt),
  ],
);

/** T-11-015 채팅 신고. 프로필 하나가 메시지 하나에 한 번. 메시지는 채팅방(Durable Object)에 7일만 남으므로 신고할
 *  때 작성자·닉네임·본문 사본을 함께 적어 둔다(운영자 확인용, 90일 뒤 cron이 지운다). 운영자가 처리하면
 *  resolved_at을 채운다. */
export const chatReports = sqliteTable(
  'chat_reports',
  {
    messageId: text('message_id').notNull(),
    profileId: text('profile_id').notNull(),
    reason: text('reason', { enum: COMMENT_REPORT_REASONS }).notNull(),
    authorProfileId: text('author_profile_id').notNull(),
    nickname: text('nickname').notNull(),
    body: text('body').notNull(),
    createdAt: text('created_at').notNull(),
    /** 운영자가 처리(가리기·기각·정지)한 시각. 처리 전엔 null. */
    resolvedAt: text('resolved_at'),
    /** T-11-583 메시지가 있는 언어 방. 운영자가 신고를 처리할 때 그 방에서 가린다. T-11-860 길드 방이면 'guild'. */
    room: text('room', { enum: CHAT_REPORT_ROOMS }).notNull().default('ko'),
    /** T-11-860 길드 방이면 길드 id(그 방에서 가린다). 라운지는 null. */
    roomRef: text('room_ref'),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.profileId] }),
    index('chat_reports_created_idx').on(table.createdAt),
    index('chat_reports_open_idx').on(table.resolvedAt, table.createdAt),
    index('chat_reports_profile_idx').on(table.profileId),
    index('chat_reports_author_idx').on(table.authorProfileId),
  ],
);

/**
 * T-11-802 게임 안 '의견 보내기'. 운영자만 읽는다(운영 도구 → 유저 의견). body는 메일 · 전화번호 · 복구 코드와 다른 사이트 주소의
 * 쿼리를 가린 뒤 저장한 본문이다(voice/clean.ts). 같은 프로필의 같은 글(body_key)은 한 번만 남긴다. 받은 지 180일이 지나면 cron이
 * 지우고, 계정을 삭제하면 바로 지운다. IP는 남기지 않는다. 운영자가 처리하면 resolved_at을 채운다.
 */
export const userVoices = sqliteTable(
  'user_voices',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id').notNull(),
    kind: text('kind', { enum: VOICE_KINDS }).notNull(),
    body: text('body').notNull(),
    /** 소문자 · 공백 하나로 맞춘 본문의 SHA-256 앞 16자. */
    bodyKey: text('body_key').notNull(),
    /** 의견 창을 연 곳(settings · home). 모르는 값이면 null. */
    screen: text('screen'),
    platform: text('platform', { enum: VOICE_PLATFORMS }).notNull(),
    appVersion: text('app_version').notNull(),
    /** 기기 대략값(예: 'ios 18.1', 'android instagram'). 없으면 null. */
    device: text('device'),
    lang: text('lang', { enum: LOCALES }).notNull(),
    createdAt: text('created_at').notNull(),
    resolvedAt: text('resolved_at'),
  },
  (table) => [
    // 같은 글 막기 · 프로필 필터 · 계정 삭제.
    uniqueIndex('user_voices_profile_body_unique').on(table.profileId, table.bodyKey),
    // 열린 목록 · 열린 건수.
    index('user_voices_open_idx').on(table.resolvedAt, table.createdAt),
    // 전체 목록 · 보관 정리 · 아침 건수.
    index('user_voices_created_idx').on(table.createdAt),
  ],
);

/** T-11-015 채팅 정지. 프로필당 한 줄, until까지 입장권(쓰기)을 주지 않는다. 지난 줄은 cron이 지운다. */
export const chatMutes = sqliteTable(
  'chat_mutes',
  {
    profileId: text('profile_id').primaryKey(),
    until: text('until').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('chat_mutes_until_idx').on(table.until)],
);

/**
 * T-11-128 구단주 시즌 결산. 시즌이 끝나면(프리시즌은 첫 시즌 개막) cron이 그 시각(cutoff)까지의 기록으로 한 번 적고 다시
 * 세지 않는다 — 계산식이 바뀌어도 유저가 본 결산은 그대로다(team/seasonClose.ts). 선수 기록은 cutoff 전에 은퇴한 선수만 센다.
 */
export const ownerSeasonRecords = sqliteTable(
  'owner_season_records',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    season: integer('season').notNull(),
    players: integer('players').notNull(),
    retired: integer('retired').notNull(),
    bestCareerId: text('best_career_id'),
    bestScore: integer('best_score'),
    hofRank: integer('hof_rank'),
    retiredNumbers: integer('retired_numbers').notNull(),
    wallOfHonor: integer('wall_of_honor').notNull(),
    firsts: integer('firsts').notNull(),
    // 팀 성적도 마감 때 값을 옮겨 둔다(지난 시즌 팀은 친선전용으로 다시 고칠 수 있다).
    teamId: text('team_id'),
    teamName: text('team_name'),
    teamRating: integer('team_rating'),
    teamRank: integer('team_rank'),
    wins: integer('wins').notNull().default(0),
    draws: integer('draws').notNull().default(0),
    losses: integer('losses').notNull().default(0),
    goalsFor: integer('goals_for').notNull().default(0),
    bestStreak: integer('best_streak').notNull().default(0),
    // 업적 점수는 cutoff 뒤에 바뀐 구단주만 cutoff 기준으로 다시 센다. ach_at은 점수에 닿은 시각(같은 점수면 먼저 닿은 순).
    achScore: integer('ach_score'),
    achDone: integer('ach_done'),
    achAt: text('ach_at'),
    achRank: integer('ach_rank'),
    achChecked: integer('ach_checked').notNull().default(0),
    /** 결산 화면 · 공유 카드용 시즌 기록 묶음(SeasonRecapStats를 JSON으로). 굳히기 전이면 null. */
    statsJson: text('stats_json'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.profileId, table.season] }),
    index('owner_season_records_best_career_idx').on(table.bestCareerId),
  ],
);

/** T-11-128 구단주 휘장. 시즌 결산이 한 번 주고 지우지 않는다 — (구단주, 시즌, 종류)에 하나. */
export const ownerHonors = sqliteTable(
  'owner_honors',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    season: integer('season').notNull(),
    kind: text('kind').notNull(),
    band: integer('band'),
    rank: integer('rank'),
    value: integer('value'),
    grantedAt: text('granted_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.profileId, table.season, table.kind] })],
);

/**
 * T-11-145 오프사이드 컵 대회 일정. 관리자 API(POST /v1/admin/cups)로 연다 — 코드 배포 없이 다음 회차를 만든다. 모양은
 * contracts planCup, rounds_json은 CUP_ROUNDS 순서의 경기 시각(UTC ISO) 배열. edition(제 n회)은 시즌을 넘어 이어진다.
 */
export const cups = sqliteTable(
  'cups',
  {
    id: text('id').primaryKey(),
    season: integer('season').notNull(),
    edition: integer('edition').notNull(),
    opensAt: text('opens_at').notNull(),
    closesAt: text('closes_at').notNull(),
    drawAt: text('draw_at').notNull(),
    roundsJson: text('rounds_json').notNull(),
    capacity: integer('capacity').notNull(),
    minFilled: integer('min_filled').notNull(),
    createdAt: text('created_at').notNull(),
    /** T-11-410 OVR 구간(junior · senior · master). NULL = 통합 대회(제1 · 2회). */
    division: text('division'),
    /** T-11-410 팀 OVR 상한. 마스터 · 통합 대회는 NULL, 아랫 구간은 접수가 열릴 때 채운다. */
    ovrMax: integer('ovr_max'),
    /** T-11-656 1이면 그 시즌 카드만 컵 명단에 넣는다(제5회부터). */
    seasonCardsOnly: integer('season_cards_only').notNull().default(0),
  },
  // 한 회차에 구간마다 한 대회(통합 대회는 회차에 하나).
  (table) => [
    uniqueIndex('cups_edition_division_unique').on(
      table.edition,
      sql`coalesce(${table.division}, '')`,
    ),
  ],
);

/**
 * T-11-145 오프사이드 컵 참가. 대회 일정은 cups 테이블이다. 팀 이름·감독·OVR은 신청·추첨 때 적어 둔다(팀이
 * 지워져도 대진표가 남는다). status: active(참가 중) · out(탈락) · champion · withdrawn(접수 중 취소·추첨 때 자격 미달).
 * stage는 끝난 단계(contracts CUP_STAGES), rewarded_at은 그 단계 보상을 준 시각(한 번만 준다).
 */
export const cupEntries = sqliteTable(
  'cup_entries',
  {
    cupId: text('cup_id').notNull(),
    teamId: text('team_id').notNull(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    manager: text('manager').notNull(),
    ovr: integer('ovr').notNull(),
    grp: integer('grp'),
    status: text('status').notNull().default('active'),
    stage: text('stage'),
    rewardedAt: text('rewarded_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.cupId, table.teamId] }),
    uniqueIndex('cup_entries_cup_profile_unique').on(table.cupId, table.profileId),
    index('cup_entries_profile_idx').on(table.profileId),
  ],
);

/**
 * 리그 회차별 일정. 종전 서비스 시즌 2는 운영 지연 일정만 저장한다. 제3기부터 배치 때 전체 일정과 팀 시즌을 고정한다.
 * rounds_json은 1라운드부터의 경기 시각(UTC ISO) 배열.
 */
export const leagueSeasons = sqliteTable('league_seasons', {
  season: integer('season').primaryKey(),
  /** T-11-708: null preserves old service-bound leagues; new editions pin their card season. */
  teamSeason: integer('team_season'),
  startsAt: text('starts_at').notNull(),
  opensAt: text('opens_at').notNull(),
  closesAt: text('closes_at').notNull(),
  drawAt: text('draw_at').notNull(),
  roundsJson: text('rounds_json').notNull(),
  minFilled: integer('min_filled').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/**
 * T-11-418 오프사이드 리그 신청. 시즌마다 구단주당 한 행. 신청은 참가 의사만 남긴다 — 개막 전 사전 신청은 그 시즌 팀이
 * 아직 없다. 팀 · 이름 · 감독 · OVR은 배치 때 그 시즌 팀으로 채운다(2차). status: active(신청 · 배치됨) · withdrawn(접수 중 취소) ·
 * dropped(배치 때 자격이 모자람) · forfeited(기권이 쌓여 남은 경기 기권패). T-11-418b 배치 뒤 tier(부) · league_no(부 안 리그
 * 번호), 기권 수, 라운드 결과 알림을 보낸 마지막 라운드.
 */
export const leagueEntries = sqliteTable(
  'league_entries',
  {
    season: integer('season').notNull(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('active'),
    teamId: text('team_id'),
    name: text('name'),
    manager: text('manager'),
    ovr: integer('ovr'),
    tier: integer('tier'),
    leagueNo: integer('league_no'),
    forfeits: integer('forfeits').notNull().default(0),
    notifiedRound: integer('notified_round').notNull().default(0),
    // T-11-418e 결산: 최종 순위 · 결과(LeagueOutcome) · 보상을 준 시각(한 번만 준다). 다음 시즌 배치가 읽는다.
    finalRank: integer('final_rank'),
    outcome: text('outcome'),
    rewardedAt: text('rewarded_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.season, table.profileId] }),
    index('league_entries_profile_idx').on(table.profileId),
    index('league_entries_season_status_idx').on(table.season, table.status),
    // 리그 하나(순위표) · 라운드 알림.
    index('league_entries_season_league_idx').on(table.season, table.tier, table.leagueNo),
  ],
);

/** T-11-418b 리그 시즌 진행 상태. 행이 있으면 배치가 끝났다. done_at: 마지막 라운드까지 치렀다. */
export const leagueState = sqliteTable('league_state', {
  season: integer('season').primaryKey(),
  seed: text('seed').notNull(),
  /** 부별 리그 수 · 팀 수 JSON([{ tier, leagues, teams }]). */
  tiersJson: text('tiers_json').notNull(),
  drawnAt: text('drawn_at').notNull(),
  doneAt: text('done_at'),
  /**
   * T-11-965 이 리그 시즌 경기의 공격 계수(밸런스 leagueAtkK). 배치 때 활성 값을 적어 두고 시즌 내내 그대로 쓴다 — 바꾼 값은
   * 다음 리그 시즌부터. 이 열 전에 배치한 시즌은 null(= SIM.atkK 0.3).
   */
  atkK: real('atk_k'),
});

/**
 * T-11-418b 리그 경기. 배치 때 리그마다 14라운드를 한 번에 만든다. played_at이 차면 끝난 경기. forfeit: 0 없음 · 1 홈 기권 ·
 * 2 원정 기권 · 3 둘 다. detail_json은 팀 경기와 같은 MatchDetail(기권 경기는 없음).
 */
export const leagueMatches = sqliteTable(
  'league_matches',
  {
    id: text('id').primaryKey(),
    season: integer('season').notNull(),
    tier: integer('tier').notNull(),
    leagueNo: integer('league_no').notNull(),
    round: integer('round').notNull(),
    slot: integer('slot').notNull(),
    homeTeamId: text('home_team_id').notNull(),
    awayTeamId: text('away_team_id').notNull(),
    at: text('at').notNull(),
    playedAt: text('played_at'),
    homeGoals: integer('home_goals'),
    awayGoals: integer('away_goals'),
    forfeit: integer('forfeit').notNull().default(0),
    detailJson: text('detail_json'),
    /**
     * T-11-965 경기 전 예상(홈 기준 승 · 무 · 패 정수 %와 기대 득점, 컵 odds_json과 같은 모양). 명단이 잠긴 경기 1시간 전부터
     * cron이 경기 한 판과 같은 계산으로 한 번 채우고, 그때까지 못 채운 경기는 경기를 치를 때 같이 채운다. 몰수 경기는 null.
     */
    oddsJson: text('odds_json'),
  },
  (table) => [
    uniqueIndex('league_matches_slot_unique').on(
      table.season,
      table.tier,
      table.leagueNo,
      table.round,
      table.slot,
    ),
    // 시각이 된 경기(cron).
    index('league_matches_season_at_idx').on(table.season, table.at),
    // T-11-716 리그 진행도: 마지막 라운드(MAX)와 아직 안 치른 첫 라운드를 행 하나로 찾는다(넓은 경기 행을 다 읽지 않게).
    index('league_matches_season_round_idx').on(table.season, table.round),
    index('league_matches_open_round_idx')
      .on(table.season, table.round)
      .where(sql`${table.playedAt} is null`),
    // 명단 잠금 · 팀 통계.
    index('league_matches_home_team_idx').on(table.homeTeamId),
    index('league_matches_away_team_idx').on(table.awayTeamId),
  ],
);

/**
 * T-11-145 컵 경기. 조별은 grp(1부터)·slot(그 라운드 조 안 순서), 토너먼트는 grp 0·slot(대진 순서). 추첨 때 조별 경기를,
 * 앞 라운드가 끝나면 다음 라운드를 만든다(INSERT OR IGNORE — 같은 자리는 한 번만). played_at이 차면 끝난 경기다.
 * 상대가 없거나(조 2팀) 한 팀이 못 나오면 forfeit. detail_json은 팀 경기와 같은 MatchDetail.
 */
export const cupMatches = sqliteTable(
  'cup_matches',
  {
    id: text('id').primaryKey(),
    cupId: text('cup_id').notNull(),
    round: text('round').notNull(),
    grp: integer('grp').notNull().default(0),
    slot: integer('slot').notNull(),
    homeTeamId: text('home_team_id'),
    awayTeamId: text('away_team_id'),
    at: text('at').notNull(),
    playedAt: text('played_at'),
    homeGoals: integer('home_goals'),
    awayGoals: integer('away_goals'),
    pensHome: integer('pens_home'),
    pensAway: integer('pens_away'),
    winnerTeamId: text('winner_team_id'),
    forfeit: integer('forfeit').notNull().default(0),
    detailJson: text('detail_json'),
    /** T-11-407 경기 전 예상(홈 기준 승 · 무 · 패 정수 % · 기대 득점). 명단이 잠긴 뒤 한 번 계산한다(team/cupOdds.ts). */
    oddsJson: text('odds_json'),
  },
  (table) => [
    uniqueIndex('cup_matches_cup_round_slot_unique').on(
      table.cupId,
      table.round,
      table.grp,
      table.slot,
    ),
    // T-11-358 팀 통계의 컵 전적(팀 id로 합계를 센다).
    index('cup_matches_home_team_idx').on(table.homeTeamId),
    index('cup_matches_away_team_idx').on(table.awayTeamId),
  ],
);

/** T-11-145 대회 진행 상태(추첨 시드·조 수·취소). 행이 있으면 추첨이 끝났다. */
export const cupState = sqliteTable('cup_state', {
  cupId: text('cup_id').primaryKey(),
  seed: text('seed').notNull(),
  groups: integer('groups').notNull(),
  drawnAt: text('drawn_at').notNull(),
  doneAt: text('done_at'),
});

/** T-11-145 구단주 소모성 아이템(item: 'reroll' = 선수 후보 리롤권). */
export const ownerItems = sqliteTable(
  'owner_items',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    item: text('item').notNull(),
    qty: integer('qty').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.profileId, table.item] }),
    check('owner_items_qty_check', sql`${table.qty} >= 0`),
  ],
);

/**
 * T-11-739 아이템 하루 사용 수(KST 날짜 × 아이템). 아이템 한 장을 쓰는 batch가 차감에 성공했을 때만 1을 더한다(spendItem ·
 * 구단명 변경). 운영 대시보드 일일 수집(kpi `items_used`)이 하루치를 읽는다. 하루 네 줄뿐이라 작다.
 */
export const itemUseDaily = sqliteTable(
  'item_use_daily',
  {
    day: text('day').notNull(),
    item: text('item').notNull(),
    uses: integer('uses').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.day, table.item] })],
);

/**
 * T-11-244 프리미엄 스카우트 천장 카운트. used = 누적 사용, streak = 마지막 S 뒤 S 없이 쓴 장수, elites = 받은 특급 S 수,
 * mode = 마지막 한 장의 모드(normal · sure · elite, T-11-1004 완주 도장 확정이면 stamp). 스카우트권을 쓰는 batch가 장수 차감과 함께 고친다(spendScout).
 */
export const scoutPity = sqliteTable('scout_pity', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  used: integer('used').notNull().default(0),
  streak: integer('streak').notNull().default(0),
  elites: integer('elites').notNull().default(0),
  mode: text('mode').notNull().default('normal'),
  updatedAt: text('updated_at').notNull(),
});

/**
 * T-11-1004 완주 도장(프로필마다 한 줄, contracts completion-stamp.ts). 밸런스 completionStampNeed가 0이면 아무것도 쓰지 않는다.
 * stamps = 지금 모은 수, total = 센 완주 누적, week = 마지막으로 확정권을 받은 주의 시작(월요일 0시 KST의 UTC ISO)과 그 주에 받은
 * 장수, sure_left = 아직 쓰지 않은 S 확정, sure_used = 쓴 확정, held = 아직 열지 않은 절반이 채워 둔 확정권 수(released_at에 한 번만 준다).
 */
export const completionStamps = sqliteTable('completion_stamps', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  stamps: integer('stamps').notNull().default(0),
  total: integer('total').notNull().default(0),
  week: text('week'),
  weekGrants: integer('week_grants').notNull().default(0),
  sureLeft: integer('sure_left').notNull().default(0),
  sureUsed: integer('sure_used').notNull().default(0),
  held: integer('held').notNull().default(0),
  releasedAt: text('released_at'),
  updatedAt: text('updated_at').notNull(),
});

/**
 * T-11-1004 완주 도장 기록(측정 · 중복 방지). kind: stamp(도장 1개) · grant(다 모아 확정권) · capped(그 주에 이미 받아 세지 않음) ·
 * release(밀린 확정권) · use(확정 사용). ref는 완주면 커리어 id, release면 'release:<프로필>'이라 UNIQUE가 두 번 세는 것을 막는다(use는
 * NULL). grp는 고정 절반(treatment · control), shown은 그때 화면과 보상이 열려 있었는지, have는 이 줄 뒤의 도장 수, qty는 준 장수.
 */
export const completionStampLog = sqliteTable(
  'completion_stamp_log',
  {
    id: integer('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    ref: text('ref'),
    grp: text('grp').notNull(),
    shown: integer('shown').notNull(),
    have: integer('have').notNull().default(0),
    qty: integer('qty').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('completion_stamp_log_ref_idx').on(t.ref),
    index('completion_stamp_log_created_idx').on(t.createdAt),
    index('completion_stamp_log_profile_idx').on(t.profileId),
  ],
);

/**
 * T-11-248 리롤권 마일리지. used = 누적 사용, progress = 마지막 스카우트권 지급 뒤 쓴 장수, rewarded = 받은 스카우트권 수.
 * 리롤권을 쓰는 batch가 장수 차감과 함께 고치고, progress가 REROLL_MILEAGE에 닿으면 0으로 되돌리며 스카우트권을 준다.
 */
export const rerollMileage = sqliteTable('reroll_mileage', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  used: integer('used').notNull().default(0),
  progress: integer('progress').notNull().default(0),
  rewarded: integer('rewarded').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
});

/**
 * T-11-275 홈 선물을 받은 기록. 구단주 · 선물 id마다 한 줄이라 두 번 받지 못한다. claim_id는 받는 batch가 아이템을
 * 이 줄을 새로 넣었을 때만 주도록 거는 조건이다(같은 시각에 두 번 눌러도 한 번).
 */
export const giftClaims = sqliteTable(
  'gift_claims',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    giftId: text('gift_id').notNull(),
    claimId: text('claim_id').notNull(),
    claimedAt: text('claimed_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.profileId, table.giftId] })],
);

/**
 * T-11-360 출석 체크 요약(구단주마다 한 줄). stamps = 지금까지 찍은 도장 수, streak = 마지막 출석까지의 연속 기록,
 * grace_week = 연속 유예(한 주에 하루)를 마지막으로 쓴 주의 월요일. claim_id는 출석 batch가 이 줄을 바꿨을 때만
 * 하루 기록 · 아이템을 넣도록 거는 조건이다(같은 날 두 번 눌러도 한 번).
 */
export const ownerAttendance = sqliteTable('owner_attendance', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  stamps: integer('stamps').notNull().default(0),
  streak: integer('streak').notNull().default(0),
  bestStreak: integer('best_streak').notNull().default(0),
  lastDay: text('last_day'),
  graceWeek: text('grace_week'),
  claimId: text('claim_id').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/**
 * T-11-377 선수 이름 변경권으로 바꾼 이름 기록(운영 검토 · 신고 대응). 서버에 아직 올라가지 않은 진행 중 커리어도 남기므로
 * career_id는 careers를 참조하지 않는다. old_name은 바꾸기 전 공개 이름(없으면 null).
 */
export const careerRenames = sqliteTable(
  'career_renames',
  {
    id: text('id').primaryKey(),
    careerId: text('career_id').notNull(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    oldName: text('old_name'),
    newName: text('new_name').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('career_renames_career_idx').on(table.careerId, table.createdAt),
    index('career_renames_profile_idx').on(table.profileId, table.createdAt),
  ],
);

/** T-11-360 출석한 날(KST 날짜). 구단주 · 날짜마다 한 줄 — 출석 뒤 플레이 전환 같은 측정과 2단계 일일 미션이 쓴다. */
export const ownerAttendanceDays = sqliteTable(
  'owner_attendance_days',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    day: text('day').notNull(),
    checkedAt: text('checked_at').notNull(),
    /** T-11-720 그날 광고를 보고 보상을 한 번 더 받은 요청(같은 batch의 아이템 지급 조건). 받지 않았으면 NULL. */
    adClaimId: text('ad_claim_id'),
  },
  (table) => [
    primaryKey({ columns: [table.profileId, table.day] }),
    // T-11-746 운영 지표: 그날 출석한 사람 수를 날짜 범위로만 센다.
    index('owner_attendance_days_day_idx').on(table.day),
  ],
);

/**
 * T-11-511 시즌 패스. 구단주 · 시즌마다 한 줄이고, 스토어 거래(store, transaction_id)마다 한 줄이다. claimed = 받은 단계까지,
 * claim_id는 마지막으로 받은 요청(같은 batch의 아이템 지급 조건). 환불되면 refunded_at을 적고 패스를 닫는다.
 * T-11-855 base_claimed = 환불로 닫힌 줄을 새 거래로 다시 열 때의 claimed(이 거래 전에 받은 단계, 환불 회수에서 뺀다),
 * revoked_json = 마지막 환불 때 실제로 회수한 장수(Apple 환불 취소 때 그만큼 돌려준다), refund_op = 마지막 환불 · 환불 취소
 * 요청(같은 batch의 아이템 회수 · 반환 조건), refund_event_ms = 마지막으로 적용한 Apple 환불 · 환불 취소 알림의 서명 시각(늦게
 * 다시 온 옛 알림을 건너뛴다).
 */
export const seasonPasses = sqliteTable(
  'season_passes',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    season: integer('season').notNull(),
    store: text('store').notNull(),
    transactionId: text('transaction_id').notNull(),
    test: integer('test', { mode: 'boolean' }).notNull().default(false),
    claimed: integer('claimed').notNull().default(0),
    claimId: text('claim_id'),
    purchasedAt: text('purchased_at'),
    createdAt: text('created_at').notNull(),
    refundedAt: text('refunded_at'),
    baseClaimed: integer('base_claimed').notNull().default(0),
    revokedJson: text('revoked_json'),
    refundOp: text('refund_op'),
    refundEventMs: integer('refund_event_ms'),
  },
  (table) => [
    primaryKey({ columns: [table.profileId, table.season] }),
    uniqueIndex('season_passes_tx_unique').on(table.store, table.transactionId),
    index('season_passes_created_idx').on(table.createdAt),
  ],
);

/**
 * T-11-770d 첫 구매 묶음 원장. 스토어 거래마다 한 줄이라 같은 거래를 다시 보내도 한 번만 준다. 구단주마다 한 번만 팔지만, 스토어가
 * 서로 다른 유료 거래를 둘 승인한 드문 경우에는 두 줄이 되고 둘 다 지급한다(돈만 받고 끝내지 않는다). version은 그 거래가 받은
 * 구성의 판, grant_id는 이 줄을 넣은 요청(그 요청만 아이템을 준다), revoked_json은 환불 때 실제로 회수한 장수.
 */
export const starterPacks = sqliteTable(
  'starter_packs',
  {
    store: text('store').notNull(),
    transactionId: text('transaction_id').notNull(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    version: text('version').notNull(),
    test: integer('test', { mode: 'boolean' }).notNull().default(false),
    grantId: text('grant_id').notNull(),
    createdAt: text('created_at').notNull(),
    purchasedAt: text('purchased_at'),
    priceMilliunits: integer('price_milliunits'),
    currency: text('currency'),
    storefront: text('storefront'),
    refundedAt: text('refunded_at'),
    revokedJson: text('revoked_json'),
    /** T-11-862 환불 · 환불 취소 batch가 남긴 표시. 이 표시가 있을 때만 같은 batch의 회수 · 반환이 돈다(한 번만). */
    refundOp: text('refund_op'),
  },
  (table) => [
    primaryKey({ columns: [table.store, table.transactionId] }),
    index('starter_packs_profile_idx').on(table.profileId, table.createdAt),
  ],
);

/**
 * T-11-152 구단 자금으로 산 아이템 원장(자금이 없어진 내역). 하루 상한을 세고, 운영에서 자금 대조
 * (방출 + 판매 − 영입 − 아이템 구매)에 쓴다.
 */
export const ownerItemPurchases = sqliteTable(
  'owner_item_purchases',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    item: text('item').notNull(),
    qty: integer('qty').notNull(),
    price: integer('price').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('owner_item_purchases_profile_idx').on(table.profileId, table.item, table.createdAt),
  ],
);

/**
 * T-11-174 인앱 상품(소모성) 구매 원장. 스토어 거래 하나(store, transaction_id)에 행 하나라 같은 거래를 두 번 보내도 아이템은
 * 한 번만 는다. transaction_id: Apple transactionId, Google purchaseToken. 매출 대조·환불 확인에도 쓴다.
 */
export const iapPurchases = sqliteTable(
  'iap_purchases',
  {
    store: text('store').notNull(),
    transactionId: text('transaction_id').notNull(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    productId: text('product_id').notNull(),
    item: text('item').notNull(),
    qty: integer('qty').notNull(),
    /** Apple Sandbox · Google 테스트 구매면 1(매출에서 뺀다). */
    test: integer('test', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    /** T-11-215 스토어가 환불(Google은 무효화)한 시각. 한 번만 적는다. */
    refundedAt: text('refunded_at'),
    /** T-11-215 환불로 회수한 장수. 이미 쓴 만큼은 회수하지 못해 qty보다 작을 수 있다. */
    revokedQty: integer('revoked_qty').notNull().default(0),
    purchasedAt: text('purchased_at'),
    priceMilliunits: integer('price_milliunits'),
    currency: text('currency'),
    storefront: text('storefront'),
    firstTouchId: text('first_touch_id').references(() => acquisitionSessions.id, {
      onDelete: 'set null',
    }),
    lastTouchId: text('last_touch_id').references(() => acquisitionSessions.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    primaryKey({ columns: [table.store, table.transactionId] }),
    index('iap_purchases_profile_idx').on(table.profileId, table.createdAt),
    // T-11-263 운영 도구 매출(기간 합 · 최근 결제).
    index('iap_purchases_created_idx').on(table.createdAt),
    index('iap_purchases_effective_time_idx').on(
      sql`coalesce(${table.purchasedAt}, ${table.createdAt})`,
    ),
    index('iap_purchases_refunded_idx').on(table.refundedAt),
    index('iap_purchases_first_touch_idx').on(table.firstTouchId),
    index('iap_purchases_last_touch_idx').on(table.lastTouchId),
  ],
);

/**
 * T-11-171 친구 초대. 아직 은퇴 선수가 없는 구단주(invitee)가 친구 코드로 친구 신청을 하면 그 코드 주인(inviter)의 초대로
 * 한 번만 적는다. invitee가 처음 은퇴시킨 커리어가 done_at · career_id로 남고, 그때 두 사람에게 리롤권을 준다.
 * inviter_rewarded: 초대한 쪽이 보상을 받았는가(INVITE_REWARD_MAX명까지).
 */
export const referrals = sqliteTable(
  'referrals',
  {
    inviteeId: text('invitee_id')
      .primaryKey()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    inviterId: text('inviter_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    claimedAt: text('claimed_at').notNull(),
    doneAt: text('done_at'),
    careerId: text('career_id'),
    inviterRewarded: integer('inviter_rewarded', { mode: 'boolean' }).notNull().default(false),
  },
  // 초대한 사람별 집계(진행 · 완료 · 보상 수)와 보상 상한 검사를 인덱스만으로 센다.
  (table) => [
    index('referrals_inviter_idx').on(table.inviterId, table.inviterRewarded, table.doneAt),
  ],
);

/** Permanent owner awards are never recomputed away when a card is sold or a season ends. */
export const ownerTitleAwards = sqliteTable(
  'owner_title_awards',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    titleId: text('title_id').notNull(),
    criteriaVersion: integer('criteria_version').notNull(),
    evidence: integer('evidence').notNull(),
    earnedAt: text('earned_at').notNull(),
    seenAt: text('seen_at'),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.titleId] })],
);
/**
 * T-11-661 구단주 칭호 진행도(조건별 값). 늘 통째로 다시 세고 통째로 읽는 캐시라 조건마다 칼럼을 두지 않고 metrics_json
 * 하나에 담는다(칭호 조건을 늘려도 DB 구조를 바꾸지 않는다). 예전 owner_title_progress(조건마다 칼럼)를 바꿨다.
 */
export const ownerTitleProgress = sqliteTable('owner_title_metrics', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  criteriaVersion: integer('criteria_version').notNull().default(0),
  metricsJson: text('metrics_json').notNull(),
  updatedAt: text('updated_at').notNull(),
});
/** One editable prediction per account and cup match; settlement and grant are atomic. */
export const cupPredictions = sqliteTable(
  'cup_predictions',
  {
    cupId: text('cup_id').notNull(),
    matchId: text('match_id')
      .notNull()
      .references(() => cupMatches.id, { onDelete: 'cascade' }),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    pick: text('pick', { enum: ['home', 'draw', 'away'] }).notNull(),
    correct: integer('correct', { mode: 'boolean' }),
    settledAt: text('settled_at'),
    rewardedAt: text('rewarded_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.profileId] }),
    index('cup_predictions_cup_match_pick_idx').on(t.cupId, t.matchId, t.pick),
    index('cup_predictions_profile_cup_idx').on(t.profileId, t.cupId),
    check('cup_predictions_pick_check', sql`${t.pick} IN ('home', 'draw', 'away')`),
  ],
);

/**
 * T-11-652 오프사이드 데일리 빅매치 예측. 보상 없이 적중 기록만 남긴다(결과는 league_matches를 이어 읽는다). 경기 시각 전까지
 * 바꿀 수 있다.
 */
export const leaguePredictions = sqliteTable(
  'league_predictions',
  {
    season: integer('season').notNull(),
    matchId: text('match_id')
      .notNull()
      .references(() => leagueMatches.id, { onDelete: 'cascade' }),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    pick: text('pick', { enum: ['home', 'draw', 'away'] }).notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.profileId] }),
    index('league_predictions_match_pick_idx').on(t.matchId, t.pick),
    index('league_predictions_profile_season_idx').on(t.profileId, t.season),
    check('league_predictions_pick_check', sql`${t.pick} IN ('home', 'draw', 'away')`),
  ],
);

/**
 * T-11-658 AI 기자가 쓴 오프사이드 데일리 1면(라운드마다 한 줄). text_json은 언어별 { head, body }이고 검증에 걸린 언어는
 * 빠진다(화면은 그 언어만 템플릿 문장을 쓴다). tries는 AI를 부른 횟수(LEAGUE_AI_TRIES에서 멈춘다).
 */
export const leagueNewsAi = sqliteTable(
  'league_news_ai',
  {
    season: integer('season').notNull(),
    round: integer('round').notNull(),
    kind: text('kind').notNull(),
    ref: text('ref').notNull(),
    textJson: text('text_json').notNull(),
    tries: integer('tries').notNull(),
    model: text('model').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.season, t.round] })],
);

/** Kept outside profiles so session/account reads never load image bytes. */
export const profileAvatars = sqliteTable('profile_avatars', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  id: text('id').notNull().unique(),
  image: text('image').notNull(),
});

/** Minimal activity and lifetime fatigue budget; no player names or save contents. */
export const careerActivity = sqliteTable(
  'career_activity',
  {
    profileId: text('profile_id')
      .primaryKey()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    careerId: text('career_id'),
    lang: text('lang').notNull().default('ko'),
    state: text('state', { enum: ['active', 'retired', 'none'] }).notNull(),
    lastActiveAt: text('last_active_at').notNull(),
    retiredAt: text('retired_at'),
    reminderStage: integer('reminder_stage').notNull().default(0),
    lastReminderAt: text('last_reminder_at'),
    reminderBatch: text('reminder_batch'),
  },
  (t) => [
    index('career_activity_candidate_idx').on(t.state, t.retiredAt, t.lastActiveAt),
    index('career_activity_batch_idx').on(t.reminderBatch),
  ],
);

/** Immutable stage cohort; conversion signals are deleted with the notification (60 days, T-11-896). */
export const careerReminderOutcomes = sqliteTable('career_reminder_outcomes', {
  notificationId: text('notification_id')
    .primaryKey()
    .references(() => notifications.id, { onDelete: 'cascade' }),
  stage: integer('stage').notNull(),
  returnedAt: text('returned_at'),
  retiredAt: text('retired_at'),
});

/**
 * T-11-501 리텐션 푸시 원장. 쉬는 사람 단계(lapsed: stage = 쉰 날 3 · 7 · 14 · 30)와 첫 주 다음 할 일(onboarding: stage =
 * 단계 1~5)을 사람마다 한 줄씩 남긴다. 비교군(holdout)은 알림 없이 줄만 남겨 같은 기준으로 복귀를 잰다. lapse_key는 그 쉬기가
 * 시작된 마지막 방문 시각(lapsed)이나 'signup'(onboarding)이라, 다시 왔다 쉬면 새 사다리가 된다.
 */
export const retentionPushes = sqliteTable(
  'retention_pushes',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    /** season_open은 시즌 개막 복귀 푸시(opsPush.ts, stage = 시즌). */
    campaign: text('campaign', { enum: ['lapsed', 'onboarding', 'season_open'] }).notNull(),
    stage: integer('stage').notNull(),
    /** 고른 문구(events · sold · matches · career · season · news · farewell · create · retire · club · rank · login). */
    story: text('story').notNull(),
    variant: text('variant', { enum: ['send', 'holdout'] }).notNull(),
    lapseKey: text('lapse_key').notNull(),
    notificationId: text('notification_id').references(() => notifications.id, {
      onDelete: 'set null',
    }),
    createdAt: text('created_at').notNull(),
    /** 줄을 만든 뒤 7일 안에 처음 본 방문(기기 등록 갱신). */
    returnedAt: text('returned_at'),
    /** onboarding만: 7일 안에 그 단계를 넘어간 시각. */
    progressedAt: text('progressed_at'),
  },
  (t) => [
    uniqueIndex('retention_pushes_step_unique').on(t.profileId, t.campaign, t.stage, t.lapseKey),
    index('retention_pushes_created_idx').on(t.createdAt),
    index('retention_pushes_notification_idx').on(t.notificationId),
  ],
);

/** Verified store events; no receipts, purchase tokens, email addresses or names. */
export const billingAlerts = sqliteTable(
  'billing_alerts',
  {
    id: text('id').primaryKey(),
    store: text('store').notNull(),
    kind: text('kind').notNull(),
    productId: text('product_id').notNull(),
    test: integer('test', { mode: 'boolean' }).notNull(),
    createdAt: text('created_at').notNull(),
    sentAt: text('sent_at'),
    leaseUntil: integer('lease_until').notNull().default(0),
    /** T-11-780 멤버십 첫 결제의 할인 종류('intro' 신규 첫 달 · 'winback'). 없으면 정상가로 센다. */
    offer: text('offer'),
  },
  (t) => [
    index('billing_alerts_pending_idx').on(t.sentAt, t.leaseUntil, t.createdAt),
    index('billing_alerts_daily_idx').on(t.test, t.createdAt),
  ],
);

/**
 * T-11-310 감독 커리어. 은퇴 카드 한 장으로 시작해 기기에서 8~10시즌을 돈다. 서버는 시작값(origin · 시드)과 끝낸 결과
 * (감독 카드)만 가진다. active는 구단주마다 하나, 끝낸(done) 커리어는 카드마다 하나다. 포기하면 행을 지운다.
 */
export const managerCareers = sqliteTable(
  'manager_careers',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    careerId: text('career_id').notNull(),
    status: text('status', { enum: ['active', 'done'] }).notNull(),
    seed: integer('seed').notNull(),
    // T-11-648 감독 커리어 엔진(2 옛 방식 · 3 감독 키우기).
    engine: integer('engine').notNull().default(2),
    originJson: text('origin_json').notNull(),
    resultJson: text('result_json'),
    // 끝낸 시각의 서비스 시즌(감독 업적). 진행 중이면 NULL.
    serviceSeason: integer('service_season'),
    // T-11-886 구단 자금으로 바꾼 성향(감독 카드 · 감독 칸이 쓴다). 결과(result_json)의 원래 성향은 그대로 둔다. 안 바꿨으면 NULL.
    styleEdit: text('style_edit'),
    createdAt: text('created_at').notNull(),
    finishedAt: text('finished_at'),
  },
  (t) => [
    uniqueIndex('manager_careers_active_unique')
      .on(t.profileId)
      .where(sql`${t.status} = 'active'`),
    uniqueIndex('manager_careers_card_unique').on(t.careerId),
    index('manager_careers_profile_idx').on(t.profileId, t.status, t.finishedAt),
  ],
);

/**
 * T-11-372 시즌 특별 카드 표식. 시즌 결산(team/seasonClose.ts specials 단계)이 마감 시각 기준으로 한 번 매긴다 — 카드(career_id)를
 * 따라가서 팔려도 남고, 기준이 바뀌어도 지난 시즌 표식은 다시 매기지 않는다(rule_version). 능력치는 더하지 않는다.
 * 카드 응답은 career_id 앞자리(PK)로 붙이고, 결산 화면의 그 시즌 목록은 season 인덱스로 읽는다.
 */
export const cardSpecials = sqliteTable(
  'card_specials',
  {
    careerId: text('career_id').notNull(),
    season: integer('season').notNull(),
    kind: text('kind', { enum: CARD_SPECIAL_KINDS }).notNull(),
    rank: integer('rank').notNull(),
    ruleVersion: integer('rule_version').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.careerId, table.season, table.kind] }),
    index('card_specials_season_idx').on(table.season, table.kind, table.rank),
  ],
);
/**
 * T-11-723 오늘의 랭킹 확정 결과. 자정(한국 시각)이 지나면 5분 cron이 전날 1 · 2 · 3위를 한 번 굳힌다(team/dailyRank.ts) —
 * 아이템 · 알림과 같은 batch로 들어간다. 이 줄이 곧 카드 표식이다: 카드 응답이 career_id로 순위를 읽어 `daily`로 싣는다
 * (시즌 표식 card_specials와 따로 둔다 — 시즌 결산 목록에 섞이지 않고, 표식을 모르는 옛 앱 응답 모양도 그대로다).
 * reroll · scout는 실제로 준 장수라, 같은 주에 이미 받은 구단주는 0이다. 하루 세 줄뿐이라 작다.
 */
export const dailyRankWinners = sqliteTable(
  'daily_rank_winners',
  {
    /** 한국 날짜(YYYY-MM-DD). */
    day: text('day').notNull(),
    rank: integer('rank').notNull(),
    careerId: text('career_id').notNull(),
    profileId: text('profile_id').notNull(),
    legendScore: integer('legend_score').notNull(),
    reroll: integer('reroll').notNull().default(0),
    scout: integer('scout').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.day, table.rank] }),
    index('daily_rank_winners_profile_idx').on(table.profileId, table.day),
    index('daily_rank_winners_career_idx').on(table.careerId),
  ],
);
/** Optional account acquisition consent. Never exported to advertising SDKs. */
export const acquisitionConsents = sqliteTable('acquisition_consents', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  version: text('version').notNull(),
  grantedAt: text('granted_at'),
  revokedAt: text('revoked_at'),
  revision: text('revision').notNull(),
});
export const acquisitionSessions = sqliteTable(
  'acquisition_sessions',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    campaign: text('campaign').notNull(),
    receivedAt: text('received_at').notNull(),
    linkedAt: text('linked_at'),
    startedAt: text('started_at'),
    storeClickedAt: text('store_clicked_at'),
  },
  (t) => [
    index('acquisition_sessions_profile_time_idx').on(t.profileId, t.receivedAt),
    index('acquisition_sessions_time_idx').on(t.receivedAt),
  ],
);

export const iapAdFreePurchases = sqliteTable(
  'iap_ad_free_purchases',
  {
    store: text('store').notNull(),
    transactionId: text('transaction_id').notNull(),
    profileId: text('profile_id').references(() => profiles.id, { onDelete: 'cascade' }),
    productId: text('product_id').notNull(),
    test: integer('test', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    purchasedAt: text('purchased_at'),
    priceMilliunits: integer('price_milliunits'),
    currency: text('currency'),
    storefront: text('storefront'),
    refundedAt: text('refunded_at'),
    firstTouchId: text('first_touch_id').references(() => acquisitionSessions.id, {
      onDelete: 'set null',
    }),
    lastTouchId: text('last_touch_id').references(() => acquisitionSessions.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [
    primaryKey({ columns: [t.store, t.transactionId] }),
    index('iap_ad_free_profile_idx').on(t.profileId, t.createdAt),
    index('iap_ad_free_created_idx').on(t.createdAt),
    index('iap_ad_free_refunded_idx').on(t.refundedAt),
    index('iap_ad_free_first_idx').on(t.firstTouchId),
    index('iap_ad_free_last_idx').on(t.lastTouchId),
  ],
);

/**
 * T-11-849 광고 제거(비소모성) 계정 권한. 스토어 기록은 그 스토어 안에서만 복원돼 iPhone ↔ Android로 이어지지 않으므로, 로그인한
 * 구단주가 앱에서 산 · 복원한 거래를 프로필에 묶는다(거래마다 구단주 하나, 먼저 묶은 쪽). 계정 응답(GET /v1/profile adFree)으로
 * 다른 기기 · 다른 스토어에서도 광고를 끈다. 환불되면 revoked_at(markPurchaseRefund). iap_ad_free_purchases(동의한 사람만 쌓는
 * 분석 원장)와 따로 둔다.
 */
export const adFreeEntitlements = sqliteTable(
  'ad_free_entitlements',
  {
    store: text('store').notNull(),
    transactionId: text('transaction_id').notNull(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    test: integer('test', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    revokedAt: text('revoked_at'),
  },
  (t) => [
    primaryKey({ columns: [t.store, t.transactionId] }),
    index('ad_free_entitlements_profile_idx').on(t.profileId),
  ],
);

/** Verified refund arriving before the optional ad-free record. No fabricated purchase row. */
export const iapRefundMarkers = sqliteTable(
  'iap_refund_markers',
  {
    store: text('store').notNull(),
    transactionId: text('transaction_id').notNull(),
    refundedAt: text('refunded_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.store, t.transactionId] })],
);

/**
 * T-11-862 Apple 환불(REFUND) · 환불 취소(REFUND_REVERSED) 알림의 순서 표시. 거래마다 마지막으로 받아들인 알림의 서명 시각(event_ms)과
 * 종류다. 그보다 옛 알림(응답을 잃어 늦게 다시 온 환불 등)은 건너뛰고, 상품별 회수 · 반환 문장은 이 줄이 자기 알림을 가리킬 때만 돈다.
 * 광고 제거는 원래 거래 id, 다른 상품은 거래 id로 적는다(iap_refund_markers와 같은 키).
 */
export const iapRefundEvents = sqliteTable(
  'iap_refund_events',
  {
    store: text('store').notNull(),
    transactionId: text('transaction_id').notNull(),
    eventMs: integer('event_ms').notNull(),
    kind: text('kind').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.store, t.transactionId] })],
);

/**
 * T-11-454 웹 결제(엑솔라 Pay Station) 주문. 주문을 만들 때 엑솔라 결제 토큰을 받고 그 주문 번호(xsolla_order_id)를 둔다.
 * 엑솔라 웹훅(order_paid)이 오면 iap_purchases(store 'xsolla', transaction_id = 엑솔라 주문 번호)에 아이템 지급을 남긴다.
 * status: READY(주문만) · PAID(결제 · 지급) · CANCELED(환불 · 차지백 회수).
 */
/**
 * T-11-704 크리에이터(엑솔라 파트너 네트워크) 링크로 들어온 프로필. tracking_id는 링크 식별자이고, attributed_at부터
 * CREATOR_ATTRIBUTION_DAYS 동안 웹 결제 토큰에 실린다. 새 링크로 다시 오면 덮어쓴다. created_at은 처음 묶인 때.
 */
export const creatorAttributions = sqliteTable('creator_attributions', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  trackingId: text('tracking_id').notNull(),
  attributedAt: text('attributed_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const webPayOrders = sqliteTable(
  'web_pay_orders',
  {
    orderId: text('order_id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    productId: text('product_id').notNull(),
    xsollaOrderId: text('xsolla_order_id').notNull(),
    status: text('status', { enum: ['READY', 'PAID', 'CANCELED'] }).notNull(),
    test: integer('test', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    paidAt: text('paid_at'),
    canceledAt: text('canceled_at'),
  },
  (t) => [
    index('web_pay_orders_profile_idx').on(t.profileId, t.createdAt),
    uniqueIndex('web_pay_orders_xsolla_order_unique').on(t.xsollaOrderId),
  ],
);

/**
 * T-11-463 시즌 BEST 11 후보. 은퇴(자격을 갖춘 공개 이름 선수)마다 세 기둥 원점수를 한 줄 담는다. 자리마다 지수 상위
 * BEST11_POOL명과 정규화 기준이 되는 후보만 남기고 나머지는 다시 계산할 때 지운다(시즌당 수백 줄).
 */
export const best11Candidates = sqliteTable(
  'best11_candidates',
  {
    careerId: text('career_id')
      .primaryKey()
      .references(() => careers.id, { onDelete: 'cascade' }),
    season: integer('season').notNull(),
    profileId: text('profile_id').notNull(),
    dpos: text('dpos').notNull(),
    retiredAt: text('retired_at').notNull(),
    /** best11Raw 결과(JSON). */
    rawJson: text('raw_json').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('best11_candidates_season_idx').on(t.season)],
);

/** T-11-463 시즌마다 지금 BEST 11(자리마다 한 줄)과 그 자리에 오른 시각. */
export const best11Slots = sqliteTable(
  'best11_slots',
  {
    season: integer('season').notNull(),
    slot: text('slot').notNull(),
    careerId: text('career_id')
      .notNull()
      .references(() => careers.id, { onDelete: 'cascade' }),
    score: real('score').notNull(),
    since: text('since').notNull(),
    /** T-11-463b 시즌 확정 뒤 자리 주인 구단주에게 보상을 준 시각(한 번만 준다). */
    rewardedAt: text('rewarded_at'),
  },
  (t) => [
    primaryKey({ columns: [t.season, t.slot] }),
    // T-11-659 커리어가 지워질 때 cascade가 표 전체를 훑지 않게.
    index('best11_slots_career_idx').on(t.careerId),
  ],
);

/** T-11-463 시즌 BEST 11의 상태: 확정 시각, 마지막 갱신, 은퇴 때 후보를 거르는 자리별 기준(정규화 최댓값 · 커트라인). */
export const best11Seasons = sqliteTable('best11_seasons', {
  season: integer('season').primaryKey(),
  finalAt: text('final_at'),
  updatedAt: text('updated_at').notNull(),
  gateJson: text('gate_json'),
});

/** T-11-463 자리 주인이 바뀐 기록(홈 소식 · "BEST 11에 올랐던" 이력). */
export const best11Changes = sqliteTable(
  'best11_changes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    season: integer('season').notNull(),
    slot: text('slot').notNull(),
    inCareerId: text('in_career_id').references(() => careers.id, { onDelete: 'set null' }),
    outCareerId: text('out_career_id').references(() => careers.id, { onDelete: 'set null' }),
    at: text('at').notNull(),
  },
  (t) => [
    index('best11_changes_season_idx').on(t.season, t.at),
    // T-11-659 커리어가 지워질 때 set null이 표 전체를 훑지 않게.
    index('best11_changes_in_career_idx').on(t.inCareerId),
    index('best11_changes_out_career_idx').on(t.outCareerId),
  ],
);

/**
 * T-11-468 매일 단계가 지운 버린 커리어(생성 뒤 한 시간 안에 멈추고 일주일 넘게 갱신 없음)의 흔적. 기기에서 다시 이어 하면
 * 다음 시즌 업로드가 커리어를 새로 만드는데, 그때 원래 서비스 시즌을 되살리고 다른 프로필이 같은 id를 가져가지 못하게 한다.
 */
export const prunedCareers = sqliteTable(
  'pruned_careers',
  {
    careerId: text('career_id').primaryKey(),
    profileId: text('profile_id').notNull(),
    serviceSeason: integer('service_season'),
    prunedAt: text('pruned_at').notNull(),
  },
  (t) => [
    // T-11-634 잠재력 조작 판정이 구단주의 최근 삭제 수를 센다.
    index('pruned_careers_profile_idx').on(t.profileId, t.prunedAt),
  ],
);

/**
 * T-11-374 카드 바치기 과제에 낸 기록(한 번에 한 줄). 과제 정의는 코드(contracts card-exchange-rules)에 있고 exchange_id는
 * '2026-10-19-easy' · 's1-season' 같은 이번 주 · 이번 시즌 과제 id다. need는 낼 장수, cards는 batch가 실제로 비운 카드 수로
 * 마지막에 채운다 — 둘이 다르면 CHECK 위반으로 batch 전체가 되돌아간다.
 */
export const cardExchangeClaims = sqliteTable(
  'card_exchange_claims',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    exchangeId: text('exchange_id').notNull(),
    need: integer('need').notNull(),
    cards: integer('cards'),
    rewardJson: text('reward_json').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('card_exchange_claims_profile_idx').on(table.profileId, table.exchangeId),
    check(
      'card_exchange_claims_cards_check',
      sql`${table.cards} IS NULL OR ${table.cards} = ${table.need}`,
    ),
  ],
);

/**
 * T-11-512 클럽 멤버십 구독. 스토어 구독 한 줄(Apple originalTransactionId, Google purchaseToken의 SHA-256)마다 한 줄이고
 * 한 구독은 처음 묶인 구단주를 떠나지 않는다. until은 스토어가 알려 준 혜택 끝(다음 결제일 · 결제 유예 끝)이고, 환불 · 취소는
 * until을 그 시각으로 당긴다. 구매 · 앱 시작 때 다시 보낸 거래 · 스토어 서버 알림이 같은 줄을 고친다(verified_at이 늦은 쪽만).
 */
export const memberships = sqliteTable(
  'memberships',
  {
    store: text('store').notNull(),
    chainId: text('chain_id').notNull(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    until: text('until').notNull(),
    autoRenew: integer('auto_renew', { mode: 'boolean' }),
    test: integer('test', { mode: 'boolean' }).notNull().default(false),
    verifiedAt: text('verified_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.store, table.chainId] }),
    index('memberships_until_idx').on(table.until, table.profileId),
    index('memberships_profile_idx').on(table.profileId, table.until),
  ],
);

/**
 * T-11-818 멤버십 연속 구독(구단주마다 한 줄). since = 끊기지 않은 구독이 시작된 시각, until = 그 구단주의 모든 구독 중 가장 늦은
 * 혜택 끝(memberships의 max(until)과 같다). 구독 줄이 바뀔 때마다(구매 · 스토어 알림 · 웹 결제 · 환불) 같이 고친다
 * (repos/memberTenure.ts). 혜택이 끝난 뒤 며칠(TENURE_GAP) 안에 다시 이어지지 않으면 since를 새로 시작한다. 연속 개월 수와
 * 서포터 뱃지 단계 · 개월 선물은 since · until로 센다.
 */
export const memberTenure = sqliteTable('member_tenure', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  since: text('since').notNull(),
  until: text('until').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/**
 * T-11-661 신고 한 줄 보기. 이름 · 채팅 · 게시판 댓글 · 팀 댓글 신고는 대상마다 표가 다르지만(댓글 신고는 댓글이 지워지면
 * 함께 지워지는 외래키가 있다) 읽을 때는 같은 모양이다. 새 신고 알림 · 운영 도구는 이 보기 하나를 읽는다. 쓰기는 각 표로 한다.
 * source: name · chat · board_comment · team_comment. 댓글 신고는 처리 시각이 없다(resolved_at NULL).
 */
export const reportFeed = sqliteView('report_feed', {
  source: text('source').notNull(),
  targetKind: text('target_kind').notNull(),
  targetId: text('target_id').notNull(),
  reporterId: text('reporter_id').notNull(),
  reason: text('reason'),
  label: text('label'),
  room: text('room'),
  createdAt: text('created_at').notNull(),
  resolvedAt: text('resolved_at'),
})
  .as(sql`SELECT 'name' AS source, kind AS target_kind, target_id, profile_id AS reporter_id, NULL AS reason,
    name AS label, NULL AS room, created_at, resolved_at FROM name_reports
  UNION ALL SELECT 'chat', 'message', message_id, profile_id, reason, nickname, room, created_at, resolved_at
    FROM chat_reports
  UNION ALL SELECT 'board_comment', 'comment', comment_id, profile_id, reason, NULL, NULL, created_at, NULL
    FROM board_comment_reports
  UNION ALL SELECT 'team_comment', 'comment', comment_id, profile_id, reason, NULL, NULL, created_at, NULL
    FROM team_comment_reports`);

/**
 * T-11-661 스토어 구매 장부 한 줄 보기. 아이템 · 웹 결제(iap_purchases)와 광고 제거(iap_ad_free_purchases)는 칼럼이 거의 같은
 * 두 장부다. 유입 · 매출처럼 둘을 함께 읽는 쪽은 이 보기를 읽는다(새 상품 장부를 더하면 여기에 한 줄을 더한다). 쓰기 · 환불은 각
 * 표로 한다. 구독(memberships)은 갱신 때 덮어쓰는 상태 행이라 장부가 아니다.
 */
export const storePurchaseLedger = sqliteView('store_purchase_ledger', {
  ledger: text('ledger').notNull(),
  store: text('store').notNull(),
  transactionId: text('transaction_id').notNull(),
  profileId: text('profile_id'),
  productId: text('product_id').notNull(),
  test: integer('test').notNull(),
  createdAt: text('created_at').notNull(),
  purchasedAt: text('purchased_at'),
  priceMilliunits: integer('price_milliunits'),
  currency: text('currency'),
  storefront: text('storefront'),
  refundedAt: text('refunded_at'),
  firstTouchId: text('first_touch_id'),
  lastTouchId: text('last_touch_id'),
})
  .as(sql`SELECT 'item' AS ledger, store, transaction_id, profile_id, product_id, test, created_at, purchased_at,
    price_milliunits, currency, storefront, refunded_at, first_touch_id, last_touch_id FROM iap_purchases
  UNION ALL SELECT 'ad_free', store, transaction_id, profile_id, product_id, test, created_at, purchased_at,
    price_milliunits, currency, storefront, refunded_at, first_touch_id, last_touch_id FROM iap_ad_free_purchases`);

/**
 * T-11-825 원정 투어 주간 진행(구단주 · 주마다 한 줄). week는 한국 시각 월요일 날짜. cleared는 이긴 경기 수(경기는 차례로만 간다),
 * score는 이긴 경기 점수의 합, tries는 그 주에 쓴 도전 수다. tries_at_score · reached_at은 마지막으로 이긴 순간의 값이라 그 뒤에
 * 진 경기로는 순위가 내려가지 않는다(주간 순위: 점수 → tries_at_score → reached_at). stars_json은 경기 번호 → 별(1~3).
 */
export const tourProgress = sqliteTable(
  'tour_progress',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    week: text('week').notNull(),
    cleared: integer('cleared').notNull().default(0),
    score: integer('score').notNull().default(0),
    tries: integer('tries').notNull().default(0),
    triesAtScore: integer('tries_at_score').notNull().default(0),
    reachedAt: text('reached_at'),
    starsJson: text('stars_json').notNull().default('{}'),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.profileId, t.week] }),
    index('tour_progress_rank_idx').on(t.week, t.score, t.triesAtScore, t.reachedAt),
  ],
);

/**
 * T-11-825 원정 투어 작전 경기(도전 한 번 = 한 줄). 만들 때 도전권을 쓴다(day는 한국 날짜, 하루 TOUR_TRIES_PER_DAY판). state_json은
 * 작전 경기 상태와 그때의 카드 값(경기 도중 카드가 팔리거나 강화돼도 결과가 흔들리지 않게 굳힌다). done은 끝난 구간 수로, 작전 타임
 * 지시를 한 번만 받게 하는 조건에 쓴다. status: live(진행 중, 구단주마다 하나) · won · lost.
 */
export const tourMatches = sqliteTable(
  'tour_matches',
  {
    id: text('id').primaryKey(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    week: text('week').notNull(),
    stage: integer('stage').notNull(),
    day: text('day').notNull(),
    tryNo: integer('try_no').notNull(),
    status: text('status').notNull(),
    done: integer('done').notNull().default(0),
    stateJson: text('state_json').notNull(),
    createdAt: text('created_at').notNull(),
    finishedAt: text('finished_at'),
  },
  (t) => [
    index('tour_matches_profile_day_idx').on(t.profileId, t.day),
    uniqueIndex('tour_matches_live_idx')
      .on(t.profileId)
      .where(sql`${t.status} = 'live'`),
  ],
);

// Only edited retired cards have rows. The latest revision is a backward primary-key seek.
export const cardPhysiqueEdits = sqliteTable(
  'card_physique_edits',
  {
    careerId: text('career_id').notNull(),
    revision: integer('revision').notNull(),
    height: integer('height').notNull(),
    weight: integer('weight').notNull(),
    editor: text('editor').notNull(),
    editedAt: text('edited_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.careerId, t.revision] })],
);

/**
 * T-11-865 데일리 시드 챌린지(오늘의 커리어). 하루(한국 날짜) 한 줄. 그날 처음 필요할 때(5분 cron 또는 첫 조회) 그때의 활성 밸런스 ·
 * 구단 전력표를 굳혀 만들고 바꾸지 않는다(spec_json = { bal, cs }). 선수는 엔진이 seed에서 만든다(@offside/game/daily-player).
 * engine_rev는 발행 때의 엔진 판 — 그날 서버 판이 바뀌면 확정 때 재현하지 않는다.
 */
export const dailyChallenges = sqliteTable('daily_challenges', {
  day: text('day').primaryKey(),
  seed: integer('seed').notNull(),
  engineRev: integer('engine_rev').notNull(),
  balV: integer('bal_v').notNull(),
  csV: integer('cs_v').notNull(),
  specJson: text('spec_json').notNull(),
  createdAt: text('created_at').notNull(),
});

/**
 * T-11-865 데일리 도전 한 번(프로필 · 날짜마다 한 줄). run_id가 도전권이다. status: started → finished(결과 받음) → 확정 때
 * verified · rejected · unverifiable. score는 기기가 보낸 레전드 점수(검증 뒤 서버 값). 저널은 R2(journal_key)에 두고, R2가 없는
 * 곳(staging)에서만 journal_json에 둔다. linked는 시작할 때 로그인 구단주였는가(순위표는 linked만).
 */
export const dailyRuns = sqliteTable(
  'daily_runs',
  {
    day: text('day').notNull(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    runId: text('run_id').notNull(),
    status: text('status').notNull(),
    rev: integer('rev').notNull(),
    score: integer('score'),
    summaryJson: text('summary_json'),
    journalKey: text('journal_key'),
    journalJson: text('journal_json'),
    linked: integer('linked').notNull().default(0),
    startedAt: text('started_at').notNull(),
    finishedAt: text('finished_at'),
    verifiedAt: text('verified_at'),
    // T-11-970 시작한 곳(세션 channel: app · web). 저널은 기기에만 있어 앱에서 시작한 판만 '이어 하기' 푸시를 보낸다.
    channel: text('channel'),
    // T-11-970 마지막으로 끝낸 시즌 수 · 그때 나이 · 받은 시각. 못 끝낸 판이 멈춘 곳(비어 있으면 첫 시즌 도중).
    lastSeason: integer('last_season'),
    lastAge: integer('last_age'),
    progressAt: text('progress_at'),
    // T-11-970 확정 때 verified가 아니게 된 까닭(daily/final.ts). 읽기 실패로 다시 시도하는 동안에도 남는다.
    verifyNote: text('verify_note'),
  },
  (t) => [
    primaryKey({ columns: [t.day, t.profileId] }),
    uniqueIndex('daily_runs_run_idx').on(t.runId),
    index('daily_runs_board_idx').on(t.day, t.linked, t.status, t.score, t.finishedAt),
  ],
);

/**
 * T-11-865 오늘의 커리어 연속 참여(프로필마다 한 줄, 프로필 표를 넓히지 않는다). 0시 확정 때 그날 결과를 낸 프로필만 갱신한다:
 * last_day가 전날이면 current + 1, 아니면 1. 보이는 값은 last_day가 어제 · 오늘일 때만 current(끊겼으면 0).
 */
export const dailyStreaks = sqliteTable('daily_streaks', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  current: integer('current').notNull(),
  best: integer('best').notNull(),
  lastDay: text('last_day').notNull(),
});

/**
 * T-11-860 길드(구단주 모임). 로그인 구단주만 만들고 든다(한 사람 한 길드). name_key는 이름 중복 검사용(공백 지우고 소문자),
 * code는 초대 코드. member_count는 목록 정렬 · 표시용 사본이다 — 가입 상한 검사는 guild_members 수로 한다. hidden은 이름 신고가
 * 쌓여 가려진 길드(목록에서 빼고 이름을 '검토 중'으로 그린다, 길드장이 이름을 바꾸면 풀린다). 해산한 길드는 disbanded_at을 채우고
 * 이름을 GUILD_NAME_HOLD_MS 동안 묶어 둔다. last_active_at은 길드원이 길드 화면을 연 마지막 시각(하루 한 번만 갱신).
 */
export const guilds = sqliteTable(
  'guilds',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    nameKey: text('name_key').notNull(),
    code: text('code').notNull(),
    emblemJson: text('emblem_json').notNull(),
    intro: text('intro').notNull().default(''),
    lang: text('lang', { enum: GUILD_LANGS }).notNull(),
    joinMode: text('join_mode', { enum: GUILD_JOIN_MODES }).notNull(),
    welcomeNew: integer('welcome_new', { mode: 'boolean' }).notNull().default(false),
    memberCount: integer('member_count').notNull().default(1),
    hidden: integer('hidden', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    renamedAt: text('renamed_at'),
    lastActiveAt: text('last_active_at').notNull(),
    disbandedAt: text('disbanded_at'),
    /** T-11-928 누적 길드 경험치(주간 정산이 더하기만 한다, 레벨은 코드에서 계산). */
    xp: integer('xp').notNull().default(0),
  },
  (t) => [
    uniqueIndex('guilds_name_key_unique').on(t.nameKey),
    uniqueIndex('guilds_code_unique').on(t.code),
    index('guilds_list_idx').on(t.lang, t.lastActiveAt),
    index('guilds_active_idx').on(t.lastActiveAt),
  ],
);

/** T-11-860 길드원. profile_id가 기본 키라 한 사람은 한 길드에만 든다. seen_at은 길드 화면을 연 마지막 시각(하루 한 번만 갱신). */
export const guildMembers = sqliteTable(
  'guild_members',
  {
    profileId: text('profile_id')
      .primaryKey()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    guildId: text('guild_id')
      .notNull()
      .references(() => guilds.id, { onDelete: 'cascade' }),
    practiceOff: integer('practice_off').notNull().default(0),
    role: text('role', { enum: GUILD_ROLES }).notNull(),
    joinedAt: text('joined_at').notNull(),
    seenAt: text('seen_at').notNull(),
  },
  (t) => [index('guild_members_guild_idx').on(t.guildId, t.role)],
);

/** T-11-860 가입 신청(가입 방식 apply). 한 사람이 동시에 GUILD_MAX_APPLICATIONS곳까지, expires_at이 지나면 없는 것으로 본다. */
export const guildApplications = sqliteTable(
  'guild_applications',
  {
    guildId: text('guild_id')
      .notNull()
      .references(() => guilds.id, { onDelete: 'cascade' }),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.guildId, t.profileId] }),
    index('guild_applications_profile_idx').on(t.profileId),
  ],
);

/**
 * T-11-860 가입 제한. guild_id가 '*'이면 탈퇴 뒤 모든 길드 가입 쿨다운(24시간), 길드 id면 그 길드에서 추방된 사람의 재가입
 * 금지(7일). until이 지나면 없는 것으로 본다.
 */
export const guildBans = sqliteTable(
  'guild_bans',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    guildId: text('guild_id').notNull(),
    until: text('until').notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.guildId] })],
);

/**
 * T-11-927 자리 정리로 나간 사람의 가입일. 30일(GUILD_TIDY_KEEP_MS) 안에 같은 길드로 돌아오면 joined_at을 되살린다. 가입에
 * 성공하면 지운다. 프로필당 한 줄이라 작다.
 */
export const guildTidied = sqliteTable('guild_tidied', {
  profileId: text('profile_id')
    .primaryKey()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  guildId: text('guild_id').notNull(),
  joinedAt: text('joined_at').notNull(),
  at: text('at').notNull(),
});

/**
 * T-11-860e 길드 주간 미션 마감 결과(주 1회, 월요일 04:00 KST 뒤 5분 cron이 길드마다 한 줄). 진행 중인 주의 집계는 길드 방
 * Durable Object에만 있고 D1에는 마감값만 남긴다(업로드마다 D1에 쓰지 않는다). week는 그 주 월요일 KST 날짜.
 */
export const guildWeeks = sqliteTable(
  'guild_weeks',
  {
    guildId: text('guild_id').notNull(),
    week: text('week').notNull(),
    mission: text('mission').notNull(),
    progress: integer('progress').notNull(),
    stage: integer('stage').notNull(),
    members: integer('members').notNull(),
    closedAt: text('closed_at').notNull(),
    // T-11-928 주간 정산. target = 3단계 목표, base_members = 목표를 굳힐 때의 인원, active = 그 주에 시즌을 올리거나 은퇴한
    // 길드원 수. 마감이 채우고(옛 줄은 NULL → 정산이 길드 방에서 다시 받는다), score · rank · xp는 정산이 채운다. rank IS NULL이
    // 미정산, 0은 순위 없음(해산 · 숨김 · 0점).
    target: integer('target'),
    baseMembers: integer('base_members'),
    active: integer('active'),
    score: integer('score'),
    rank: integer('rank'),
    xp: integer('xp'),
  },
  (t) => [
    primaryKey({ columns: [t.guildId, t.week] }),
    index('guild_weeks_week_rank_idx').on(t.week, t.rank),
  ],
);

/** T-11-860e 길드원 주간 기여와 보상 받기(기여 1 이상인 사람만 남긴다). 같은 주 · 같은 사람은 한 줄이라 두 번 받지 못한다. */
export const guildWeekMembers = sqliteTable(
  'guild_week_members',
  {
    week: text('week').notNull(),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    guildId: text('guild_id').notNull(),
    contribution: integer('contribution').notNull(),
    claimedAt: text('claimed_at'),
  },
  (t) => [primaryKey({ columns: [t.week, t.profileId] })],
);

// Source photographs never enter D1. A successful render is both an ownership record and a debit.
export const portraitGrants = sqliteTable(
  'portrait_grants',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    period: text('period').notNull(),
    qty: integer('qty').notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.period] })],
);

export const portraitRenders = sqliteTable(
  'portrait_renders',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    id: text('id').notNull(),
    created: text('created').notNull(),
    kind: text('kind', { enum: ['paid', 'gift', 'retry'] }).notNull(),
    source: text('source').notNull(),
    retryOf: text('retry_of'),
    reported: text('reported'),
    image: text('image'),
  },
  (t) => [
    primaryKey({ columns: [t.profileId, t.id] }),
    uniqueIndex('portrait_retry').on(t.profileId, t.retryOf),
    index('portrait_reported')
      .on(t.reported)
      .where(sql`reported IS NOT NULL`),
    index('portrait_library').on(t.profileId, t.created, t.id),
    // 운영 도구: 전체 생성 결과 최근순.
    index('portrait_recent').on(t.created),
    index('portrait_debits').on(t.profileId, t.kind),
    index('portrait_pending')
      .on(t.profileId, t.created)
      .where(sql`image IS NULL`),
  ],
);

export const portraitEvents = sqliteTable(
  'portrait_events',
  {
    id: text('id').primaryKey(),
    created: text('created').notNull(),
    profileId: text('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    network: text('network'),
    kind: text('kind').notNull(),
    state: text('state').notNull(),
    mills: integer('mills').notNull(),
  },
  (t) => [
    index('portrait_time').on(t.created, t.mills),
    index('portrait_network').on(t.network, t.created),
    index('portrait_actor').on(t.profileId, t.created),
  ],
);
export const portraitStops = sqliteTable(
  'portrait_stops',
  {
    scope: text('scope').primaryKey(),
    updated: text('updated').notNull(),
    actor: text('actor').notNull(),
  },
  (t) => [index('portrait_stop_time').on(t.updated)],
);

export const featureMilestones = sqliteTable(
  'feature_milestones',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    day: text('day').notNull(),
    step: text('step').notNull(),
    created: text('created').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.profileId, t.day, t.step] }),
    index('feature_milestones_time').on(t.created, t.step, t.profileId),
  ],
);

export const guildPractice = sqliteTable(
  'guild_practice',
  {
    id: text('id').primaryKey(),
    guildId: text('guild_id')
      .notNull()
      .references(() => guilds.id, { onDelete: 'cascade' }),
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    opponent: text('opponent')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    created: text('created').notNull(),
    score: text('score').notNull(),
    shared: text('shared'),
  },
  (t) => [
    index('practice_profile').on(t.profileId, t.created),
    index('practice_shared').on(t.profileId, t.shared),
    index('practice_time').on(t.created),
    index('practice_opponent').on(t.opponent),
    index('practice_guild').on(t.guildId),
  ],
);

// Active renders stay in the original ledger. Trash is never visible to legacy readers.
export const portraitTrash = sqliteTable(
  'portrait_trash',
  {
    profileId: text('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    id: text('id').notNull(),
    expires: text('expires').notNull(),
    image: text('image').notNull(),
    source: text('source').notNull(),
    reported: text('reported'),
  },
  (t) => [
    primaryKey({ columns: [t.profileId, t.id] }),
    index('portrait_trash_owner').on(t.profileId, t.expires, t.id),
    index('portrait_trash_expiry').on(t.expires),
  ],
);
