import { NOTIFICATION_RETENTION_MS } from '../notificationRetention.js';

/**
 * T-11-896 알림함 정리. 만든 지 보관 기간(60일)이 지났거나 만료(expires_at)가 지난 알림을 지운다. 읽지 않은 알림도 지운다
 * (12-09 오너 결정). 보상은 알림과 따로 지급 · 기록하므로(owner_items · best11_slots · guild_week_members 등) 알림을 지워도
 * 받은 보상은 그대로다. 발송 기록(push_deliveries · push_results · push_interactions · career_reminder_outcomes)은 FK
 * CASCADE로 함께 지워지고 retention_pushes.notification_id는 비워진다.
 *
 * 두 조건 모두 인덱스(notifications_created_idx · notifications_expires_idx)로 찾는다(SQLite OR 최적화가 두 인덱스를 합친다).
 * 한 문장에 CHUNK행, 한 번(5분 cron 한 번)에 PER_STEP 문장 · STEP_MS까지, 하루 PER_DAY행까지만 지운다. 한국 시간 19~24시
 * (피크)에는 쓰지 않고 그날 몫을 넘긴다. 지운 자리는 D1 파일 안의 빈 페이지로 남아 이후 쓰기가 다시 쓴다.
 */
export const NOTIFICATIONS_TRIM_KEY = 'cron:notifications:trim';
export const NOTIFICATIONS_TRIM = {
  /** 한 문장에 지울 알림 수(발송 기록 CASCADE까지 D1 문장 시간 한도 안쪽). */
  chunk: 2_000,
  /** 한 번에 돌릴 최대 문장 수와 시간. */
  perStep: 5,
  stepMs: 8_000,
  /** 하루에 지울 최대 알림 수(밀린 첫 며칠 쓰기 비용을 나눈다). */
  perDay: 60_000,
} as const;

export type TrimLimits = { [K in keyof typeof NOTIFICATIONS_TRIM]: number };

/** 한국 시간 19시부터 24시까지는 사용자 요청이 몰려 정리 쓰기를 하지 않는다. */
export const isKstPeak = (at: number) => new Date(at + 9 * 3_600_000).getUTCHours() >= 19;

export type NotificationsTrimStep = {
  /** 이번 날짜(일일 작업)에 지운 알림 수. */
  today: number;
  /** 이번 호출에서 지운 알림 수. */
  deleted: number;
  doneToday: boolean;
  skipped?: 'peak' | 'disabled';
};
/** app_meta에 남는 값(운영 확인용). */
export type NotificationsTrimMeta = {
  at: string;
  deleted: number;
  today: number;
  total: number;
  skipped: string | null;
};

export async function trimNotifications(
  db: D1Database,
  prior?: NotificationsTrimStep,
  now: () => number = Date.now,
  opts: { disabled?: boolean; limits?: TrimLimits } = {},
): Promise<NotificationsTrimStep> {
  const L = opts.limits ?? NOTIFICATIONS_TRIM;
  const today = prior?.today ?? 0;
  const started = now();
  const skipped = opts.disabled ? 'disabled' : isKstPeak(started) ? 'peak' : undefined;
  if (skipped) {
    await record(db, started, { deleted: 0, today, skipped });
    return { today, deleted: 0, doneToday: true, skipped };
  }
  const stmt = db
    .prepare(
      `DELETE FROM notifications WHERE rowid IN (SELECT rowid FROM notifications
       WHERE created_at < ?1 OR expires_at < ?2 LIMIT ?3) RETURNING 1 AS x`,
    )
    .bind(
      new Date(started - NOTIFICATION_RETENTION_MS).toISOString(),
      new Date(started).toISOString(),
      L.chunk,
    );
  let deleted = 0;
  let drained = false;
  for (let i = 0; i < L.perStep; i++) {
    if (today + deleted >= L.perDay) break;
    if (i > 0 && now() - started > L.stepMs) break;
    // D1의 meta.changes는 CASCADE로 함께 지운 발송 기록까지 세므로 지운 알림 수는 RETURNING 줄 수로 센다.
    const n = (await stmt.all()).results.length;
    deleted += n;
    if (n < L.chunk) {
      drained = true;
      break;
    }
  }
  const total = today + deleted;
  await record(db, started, { deleted, today: total });
  return { today: total, deleted, doneToday: drained || total >= L.perDay };
}

/** 마지막 실행 시각 · 이번 호출 · 오늘 · 누적 삭제 수를 app_meta에 남긴다(운영에서 진행을 읽는 곳). */
async function record(
  db: D1Database,
  at: number,
  r: { deleted: number; today: number; skipped?: string },
) {
  await db
    .prepare(
      `INSERT INTO app_meta(key,value) VALUES (?1, json_object('at', ?2, 'deleted', ?3, 'today', ?4, 'total', ?3,
         'skipped', ?5))
       ON CONFLICT(key) DO UPDATE SET value = json_object('at', ?2, 'deleted', ?3, 'today', ?4,
         'total', coalesce(json_extract(app_meta.value, '$.total'), 0) + ?3, 'skipped', ?5)`,
    )
    .bind(NOTIFICATIONS_TRIM_KEY, new Date(at).toISOString(), r.deleted, r.today, r.skipped ?? null)
    .run();
}
