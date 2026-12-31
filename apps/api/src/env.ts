import type { Context } from 'hono';
import { createDb, linkOps, type Db } from './db/client.js';
import type { SessionChannel } from './db/repos/sessions.js';
import type { profiles } from './db/schema.js';
import type { ChatRoom } from './chat/room.js';
import type { LiveHub } from './live/hub.js';

export type Bindings = {
  PORTRAITS_ENABLED?: string;
  PORTRAIT_API_KEY?: string;
  PORTRAIT_SALES?: string;
  WEB_PAY_PORTRAIT_ENABLED?: string;
  SCHEDULE_DASHBOARD?: { snapshot(): Promise<unknown>; shares(days: number): Promise<unknown> };
  CLIENT_ERROR_LIMITER: RateLimit;
  /** 프로필당 분당 시즌 업로드 한도(D1을 쓰지 않는다). 로컬·테스트엔 없을 수 있다 — 없으면 시간당 한도만 본다. */
  SEASON_UPLOAD_LIMITER?: RateLimit;
  ACQUISITION_ENABLED?: string;
  /** T-11-769 메타 전환 API: 픽셀 ID(공개 값)와 이벤트 보내기 토큰(비밀). 둘 다 있어야 보낸다. */
  META_PIXEL_ID?: string;
  META_CAPI_TOKEN?: string;
  /** 이벤트 관리자 '테스트 이벤트' 코드. 있으면 실제 집계 대신 테스트 탭으로 간다. */
  META_CAPI_TEST_CODE?: string;
  /** All app push sends and receipt checks execute in Queue consumers. */
  PUSH_QUEUE?: Queue<import('./push/queuePublish.js').PushWork>;
  CLUB_STRENGTH_ENABLED?: string;
  /** Reviewed provider league/team-id mappings. No secrets in this JSON. */
  CLUB_STRENGTH_SOURCES?: string;
  CLUB_STRENGTH_OWNER_EMAIL?: string;
  FOOTBALL_DATA_TOKEN?: string;
  API_FOOTBALL_KEY?: string;
  /** Emergency pause for automatic moderation; manual restore remains available. */
  AUTOMATION_HIDE_DISABLED?: string;
  /** T-11-896 '1'이면 알림함 정리(일일 작업 notifications 단계)를 건너뛴다. */
  NOTIFICATIONS_TRIM_DISABLED?: string;
  /** T-11-802 '1'이면 게임 안 의견 보내기(POST /v1/voices)를 세션 · DB를 읽기 전에 503으로 막는다. 운영 목록은 그대로다. */
  VOICE_DISABLED?: string;
  /** 공지·릴리즈 노트 하루 첫 게시 자동 푸시. 운영에만 켠다. */
  NEWS_PUSH_ENABLED?: string;
  /** 현재 앱 세션의 등록 기기만 테스트. 기본 off. 자동 발송과 별개다. */
  PUSH_TEST_ENABLED?: string;
  /** 개인 이벤트 푸시와 미접속 안내는 검증 후 별도로 활성화한다. */
  PERSONAL_PUSH_ENABLED?: string;
  /** Optional single verified admin recipient; defaults only when ADMIN_EMAILS has one entry. */
  ADMIN_COMMUNITY_PUSH_EMAIL?: string;
  /** Enable only after the app understands community notifications. */
  ADMIN_COMMUNITY_PUSH_ENABLED?: string;
  /** Queue pilot: only admin comment/lounge events. Cron remains the recovery path. */
  ADMIN_COMMUNITY_QUEUE_ENABLED?: string;
  ADMIN_PUSH_QUEUE?: Queue<{ version: 1; sourceKey: string }>;
  REENGAGEMENT_PUSH_ENABLED?: string;
  CAREER_REMINDER_ENABLED?: string;
  /** T-11-378 출석 독려 푸시. */
  ATTENDANCE_REMINDER_ENABLED?: string;
  /** T-11-865d 오늘의 커리어 아침 결과 푸시(기본 꺼짐). */
  DAILY_PUSH_ENABLED?: string;
  /** T-11-970 오늘의 커리어 저녁 '이어 하기' 푸시(기본 꺼짐). */
  DAILY_RESUME_PUSH_ENABLED?: string;
  /** T-11-501 리텐션 푸시(쉬는 사람 사다리 · 첫 주 안내). 켜면 옛 커리어 독려 · 재방문 안내는 쌓지 않는다. */
  RETENTION_PUSH_ENABLED?: string;
  /** T-11-501 이 시각(ISO) 전까지 프로필 약 10%를 비교군으로 두고 알림 없이 원장만 남긴다. */
  RETENTION_HOLDOUT_UNTIL?: string;
  CUP_PUSH_QUEUE?: Queue<{ version: 1; cupId: string }>;
  CAREER_PUSH_QUEUE?: Queue<{ version: 1; batchId: string }>;
  /** Expo enhanced push security용 secret. 클라이언트에는 넣지 않는다. */
  EXPO_PUSH_ACCESS_TOKEN?: string;
  /** Emergency stop for dormant career archival (restores remain enabled). */
  CAREER_RETENTION_DISABLED?: string;
  /** T-11-683 '1'이면 엠블럼 이미지를 R2로 빼지 않고 옛 형식(D1 안)으로 쓴다. 이미 옮긴 값 읽기는 계속 된다. */
  CLUB_LOGO_R2_DISABLED?: string;
  /** T-11-311 `'1'`이면 은퇴 상세를 R2에 쓰지 않고 D1(snapshot_json)에 둔다. 이미 R2에 있는 상세는 계속 읽는다. */
  SNAPSHOT_R2_DISABLED?: string;
  /** Emergency stops for telemetry offload and public HOF read sessions. */
  SEASON_EVENTS_ARCHIVE_DISABLED?: string;
  SEASON_TELEMETRY_ARCHIVE_DISABLED?: string;
  D1_READ_SESSIONS_DISABLED?: string;
  DB: D1Database;
  /** T-11-662 운영 기록 DB. 로컬 · 스테이징 · 운영 모두 있다(없으면 DB로 대신한다). */
  OPS_DB?: D1Database;
  /** local|staging|production. */
  ENVIRONMENT: string;
  /** 쉼표 구분 origin 목록. */
  ALLOWED_ORIGINS: string;
  PUBLIC_API_ORIGIN?: string;
  /** D-21. U-003 전에는 비어 있을 수 있다 — 그러면 /auth/google/start가 503을 낸다. */
  GOOGLE_CLIENT_ID?: string;
  /** secret. wrangler vars에 두지 않는다. */
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI: string;
  WEB_APP_URL: string;
  /** 로컬 전용. `'1'`이면 ENVIRONMENT === 'local'과 함께 가짜 OIDC를 쓴다. */
  GOOGLE_FAKE?: string;
  /** T-11-600 로컬 가짜 구글 로그인의 계정(sub). 비우면 기본 가짜 계정. */
  GOOGLE_FAKE_SUB?: string;
  /** T-11-003 로컬 전용. `'1'`이면 ENVIRONMENT === 'local'과 함께 'fake:<sub>' Apple 신원 토큰을 받는다. */
  APPLE_FAKE?: string;
  /** T-11-003 Apple 신원 토큰의 aud(앱 번들 id). 없으면 com.offsidelab.app. */
  APPLE_BUNDLE_ID?: string;
  /** T-11-204 웹 Sign in with Apple의 Services ID(웹 신원 토큰의 aud). 없으면 웹 애플 로그인을 쓰지 않는다. */
  APPLE_WEB_CLIENT_ID?: string;
  /** T-11-167 secret. 계정 삭제 때 Sign in with Apple 토큰을 해지한다(가이드라인 5.1.1(v)). 셋 중 하나라도 없으면 해지를 건너뛴다. */
  APPLE_TEAM_ID?: string;
  APPLE_SIGNIN_KEY_ID?: string;
  /** Sign in with Apple 키(.p8) PEM 원문. */
  APPLE_SIGNIN_PRIVATE_KEY?: string;
  /**
   * T-11-174 secret. Google Play 구매 확인용 서비스 계정 JSON 키 원문(Play Console에서 이 앱의 재무 데이터 보기 · 주문 관리
   * 권한). 없으면 Android 인앱 상품을 보이지 않는다.
   */
  GOOGLE_PLAY_SA_JSON?: string;
  BILLING_SLACK_WEBHOOK?: string;
  BILLING_ALERTS_ENABLED?: string;
  BILLING_QUEUE?: Queue<{ version: 1; id: string }>;
  GOOGLE_RTDN_AUDIENCE?: string;
  GOOGLE_RTDN_SERVICE_ACCOUNT?: string;
  /** T-11-174 secret. 쉼표 구분 프로필 id. 있으면 이 구단주에게만 인앱 상품을 보인다(출시 전 실기기 구매 확인용). 지우면 모두에게 열린다. */
  IAP_TESTERS?: string;
  /** T-11-511 '1'이면 시즌 패스를 새로 판다(산 패스의 보상은 꺼도 받는다). */
  SEASON_PASS_ENABLED?: string;
  /** T-11-770d '1'이면 첫 구매 묶음을 새로 판다. 꺼도 이미 승인된 거래는 받는다. */
  STARTER_PACK_ENABLED?: string;
  /** T-11-512 클럽 멤버십 새 가입을 받는다('1'). 꺼도 이미 가입한 구독의 확인 · 혜택은 그대로다. */
  MEMBERSHIP_ENABLED?: string;
  /** T-11-770e '1'이면 대조군이 아닌 구단주에게 멤버십 첫 달 할인을 보여도 된다고 알린다. */
  MEMBERSHIP_INTRO_ENABLED?: string;
  /**
   * T-11-454 웹 결제(엑솔라 Pay Station). `1`이고 프로젝트 id · API 키 · 웹훅 비밀 키가 있어야 웹 상점에 결제가 열린다.
   * 프로젝트 id는 var, 두 키는 secret. XSOLLA_SANDBOX=`1`이면 샌드박스 결제창(테스트 카드)을 쓴다.
   */
  WEB_PAY_ENABLED?: string;
  /** Xsolla 100장 SKU 등록 · 가격 검증 후에만 1로 켠다. 기존 상품 판매와 별개다. */
  WEB_PAY_BOOST_100_ENABLED?: string;
  /** T-11-809 Xsolla 스카우트권 20장 SKU 등록 · 가격 검증 후에만 1로 켠다. */
  WEB_PAY_SCOUT_20_ENABLED?: string;
  XSOLLA_PROJECT_ID?: string;
  XSOLLA_API_KEY?: string;
  XSOLLA_WEBHOOK_SECRET?: string;
  XSOLLA_SANDBOX?: string;
  /** secret. 쉼표 구분 프로필 id. 있으면 이 구단주에게만 웹 결제를 연다(실결제 확인용). */
  WEB_PAY_TESTERS?: string;
  /** T-10-011. secret. 쉼표 구분 관리자 구글 이메일(게시판 글쓰기). 비어 있으면 관리자가 없다. */
  ADMIN_EMAILS?: string;
  /** T-11-146 Workers AI(공지 번역 초안·댓글·채팅 번역 보기). staging·운영에만 있다 — 없으면 번역 경로가 503을 낸다. */
  AI?: Ai;
  /** T-10-070 D1 매일 백업을 두는 R2 버킷. 운영에만 있다 — 없으면 백업을 건너뛴다. */
  BACKUP?: R2Bucket;
  /** T-10-072 홈 라이브 실시간 허브. 테스트(getPlatformProxy)엔 없다 — 없으면 소켓은 503, 소식은 보내지 않는다. */
  LIVE?: DurableObjectNamespace<LiveHub>;
  /** T-11-015 채팅방(src/chat/room.ts). 테스트엔 없다 — 없으면 채팅 소켓은 503, 입장권은 SERVICE_UNAVAILABLE. */
  CHAT?: DurableObjectNamespace<ChatRoom>;
  /** T-11-277 슬랙 에이전트가 라운지 채팅을 읽을 때 쓰는 비밀 토큰(`/v1/internal/agents/chat`). */
  AGENTS_READ_TOKEN?: string;
  /** T-11-572 에이전트 Worker가 외부 지표(GA4 · 광고 · 스토어)를 kpi_daily에 넣을 때 쓰는 비밀 토큰(`/v1/internal/kpi`). */
  KPI_INGEST_TOKEN?: string;
};

export type SessionContext = {
  id: string;
  profileId: string;
  channel: SessionChannel;
};

export type Variables = {
  requestId: string;
  /** `getDb(c)`로만 채운다. health 같은 DB 없는 라우트가 `env.DB` 없이도 동작하도록 지연 생성한다. */
  db?: Db;
  publicReadDb?: Db;
  session?: SessionContext;
  /** middleware/session.ts `resolveSession`의 요청당 메모. */
  sessionLookup?: Promise<SessionContext | undefined>;
  /** 세션을 찾을 때 함께 읽은 프로필 행(middleware/requireOwner.ts만 쓴다). */
  sessionProfile?: typeof profiles.$inferSelect;
  startedAt: number;
  /** bodyGuard가 읽은 상태 변경 요청의 본문. 라우트가 다시 읽지 않도록 전달한다. */
  rawBody?: string;
  /** 응답은 이미 성공했지만 부가 저장(예: idempotency 기록)이 실패했을 때 logger가 한 줄에 함께 남긴다. */
  storeFailure?: { code: string; message: string };
};

export type AppEnv = { Bindings: Bindings; Variables: Variables };

export function parseAllowedOrigins(
  env: Partial<Pick<Bindings, 'ALLOWED_ORIGINS'>> | undefined,
): string[] {
  return (env?.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

/** DB를 실제로 쓰는 미들웨어·라우트에서만 부른다. 처음 호출될 때 만들어 `c.set('db', ...)`로 캐시한다. */
export function getDb(c: Context<AppEnv>): Db {
  const existing = c.get('db');
  if (existing) {
    return existing;
  }
  const db = createDb(c.env.DB);
  // T-11-662 운영 기록 DB를 짝지어 둔다(opsOf).
  if (c.env.OPS_DB) linkOps(db, createDb(c.env.OPS_DB));
  c.set('db', db);
  return db;
}

/** T-11-662 운영 기록 DB(요청 횟수 제한 · 서버 상태 · 클라이언트 오류 · 운영 지표). 없으면 게임 DB. */
export const opsD1 = (env: Pick<Bindings, 'DB' | 'OPS_DB'>): D1Database => env.OPS_DB ?? env.DB;

/** Only for explicitly public, read-only multi-query loaders. Auth/writes use getDb.
 * Anchor the first query on primary; subsequent reads can use a caught-up replica.
 * No cross-request bookmark or account/session state is stored. */
export function getPublicReadDb(c: Context<AppEnv>): Db {
  if (c.env.D1_READ_SESSIONS_DISABLED === '1') return getDb(c);
  const existing = c.get('publicReadDb');
  if (existing) return existing;
  const db = createDb(c.env.DB.withSession('first-primary'));
  c.set('publicReadDb', db);
  return db;
}
