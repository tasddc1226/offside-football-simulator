// T-10-070 매일 도는 정리(cron). 다시 읽히지 않는 행만 지운다 — 조회 쪽이 이미 만료 행을 걸러 내므로(idempotency·
// sessions의 expiresAt, auth_attempts의 윈도) 지워도 동작은 같고 표만 가벼워진다. 한 번에 많이 지우면 D1 문장
// 시간 한도에 걸리므로 CHUNK씩 나눠 지운다.

import { RATE_LIMIT_WINDOW_MS } from '../db/repos/authAttempts.js';
import { DAY_MS } from '../time.js';
import { DAILY_KEEP_DAYS } from '@offside/contracts/daily-challenge';

const CHUNK = 5000;
/** 한 번의 cron에서 표마다 지울 최대 묶음 수 — 남은 건 다음 날 이어서 지운다. */
const MAX_CHUNKS = 40;

/** 표마다: 이 열이 (지금 - keepMs)보다 이르면 지운다. 열마다 인덱스가 있어 묶음마다 표 전체를 훑지 않는다
 * (auth_attempts는 (kind, subject)당 한 행이라 작다). */
const TARGETS: readonly { table: string; column: string; keepMs: number; ops?: true }[] = [
  { table: 'push_deliveries', column: 'expires_at', keepMs: 30 * DAY_MS },
  // notifications는 T-11-896부터 일일 작업의 notifications 단계(notificationsTrim.ts)가 보관 기간 · 만료로 지운다.
  // 만료 30일 뒤 토큰·접수 번호를 정리한다. day PK가 지워져도 과거 글을 재발송하지 않는다.
  { table: 'push_news_events', column: 'expires_at', keepMs: 30 * DAY_MS },
  { table: 'push_devices', column: 'updated_at', keepMs: 90 * DAY_MS },
  { table: 'idempotency', column: 'expires_at', keepMs: 0 },
  // 윈도(1시간)보다 넉넉히.
  {
    table: 'auth_attempts',
    column: 'window_start',
    keepMs: Math.max(DAY_MS, 2 * RATE_LIMIT_WINDOW_MS),
    ops: true,
  },
  // 만료된 세션도 한 달은 둔다(문의가 오면 언제 로그인했는지 볼 수 있게). 폐기된 세션은 만료 뒤에 지워진다.
  { table: 'sessions', column: 'expires_at', keepMs: 30 * DAY_MS },
  // T-11-003 앱 로그인 티켓은 10분이면 끝난다.
  { table: 'app_auth_tickets', column: 'expires_at', keepMs: DAY_MS },
  // T-11-015 채팅 신고 사본은 90일, 끝난 채팅 정지는 바로.
  { table: 'chat_reports', column: 'created_at', keepMs: 90 * DAY_MS },
  { table: 'chat_mutes', column: 'until', keepMs: 0 },
  // T-11-802 게임 안 의견은 받은 지 180일(개인정보처리방침 5항). 계정을 지우면 그때 바로 지운다.
  { table: 'user_voices', column: 'created_at', keepMs: 180 * DAY_MS },
  // T-11-146 번역 캐시. 다시 누르면 새로 번역한다.
  { table: 'translations', column: 'created_at', keepMs: 30 * DAY_MS },
  // T-11-321 서버 상태 화면(최근 30일만 보여 준다).
  { table: 'api_status_buckets', column: 'bucket', keepMs: 35 * DAY_MS, ops: true },
  { table: 'd1_overloads', column: 'bucket', keepMs: 35 * DAY_MS, ops: true },
  // T-11-331 앱·웹 오류(마지막으로 본 지 35일 지난 것).
  { table: 'client_errors', column: 'last_at', keepMs: 35 * DAY_MS, ops: true },
  // T-11-865 오늘의 커리어 판은 30일(순위표 · 내 결과를 보여 주는 기간). day는 한국 날짜 문자열이라 UTC ISO 시각과 앞자리로
  // 견주면 경계 날이 지워질 수 있어 이틀 넉넉히 둔다(순위표는 30일 전까지 연다).
  { table: 'daily_runs', column: 'day', keepMs: (DAILY_KEEP_DAYS + 2) * DAY_MS },
];

export type CleanupResult = Record<string, number>;

/** 표마다 지운 행 수. T-11-662 운영 기록 표(ops)는 ops DB에서 지운다(없으면 게임 DB). */
export async function cleanupExpired(
  db: D1Database,
  now: number,
  budget: { chunk?: number; maxChunks?: number } = {},
  ops: D1Database = db,
): Promise<CleanupResult> {
  const chunk = Math.min(budget.chunk ?? CHUNK, CHUNK);
  const maxChunks = Math.min(budget.maxChunks ?? MAX_CHUNKS, MAX_CHUNKS);
  const out: CleanupResult = {};
  for (const t of TARGETS) {
    const stmt = (t.ops ? ops : db)
      .prepare(
        `DELETE FROM ${t.table} WHERE rowid IN (SELECT rowid FROM ${t.table} WHERE ${t.column} < ?1 LIMIT ${chunk})`,
      )
      .bind(new Date(now - t.keepMs).toISOString());
    let deleted = 0;
    for (let i = 0; i < maxChunks; i++) {
      const { meta } = await stmt.run();
      deleted += meta.changes;
      if (meta.changes < chunk) break;
    }
    out[t.table] = deleted;
  }
  return out;
}
