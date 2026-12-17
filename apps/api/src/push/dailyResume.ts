import { dailyDayOf } from '@offside/contracts/daily-challenge';
import { ENGINE_REV } from '@offside/game/engine-rev';
import type { Bindings } from '../env.js';
import { dailyPushText as text } from '../i18n/ko/dailyPush.js';
import { prefAllowsProfile } from './prefs.js';

// T-11-970 오늘의 커리어 '이어 하기' 푸시. 오늘(KST) 앱에서 판을 시작하고 끝내지 못한 사람에게 저녁 20시대에 한 번 보낸다. 익명 프로필도
// 도전할 수 있으므로 로그인은 보지 않는다.
// - 저널은 시작한 기기에만 있다. 웹에서 시작한 판은 앱에서 이어 할 수 없으므로 앱에서 시작한 판(channel = 'app')만 고른다.
//   그날 서버 엔진 판이 바뀌었으면(rev) 업데이트한 앱이 이어 하지 못하므로 뺀다.
// - 지금 뛰는 중일 수 있으니 시작 · 마지막 시즌 뒤 QUIET_MS가 지난 판만 고른다. 보낼 때(personal.ts) 그 사이 나아갔거나 끝냈으면 취소한다.
// - 하루 독려 하나: 오늘 이미 쌓인 독려(kind 'return' — 아침 결과 · 리텐션 · 출석. 같은 날 푸시가 겹치지 않게 결과 알림도 센다)가 있으면 보내지 않는다. 출석 독려(19시대)는 이 푸시를
//   받을 사람을 비켜 가고, 그 뒤 이 푸시를 못 받게 된 사람에게는 20시대에 대신 보낸다(attendanceReminder.ts).
// - 일반 알림은 20시에 멈추지만 이 푸시만 20시대에 보낸다(personal.ts). 21시가 지나면 만료다.

const DAY = 86400_000;
const QUIET_MS = 3600_000;
const LIMIT = 200;
const iso = (time: number) => new Date(time).toISOString();

export const dailyResumeEnabled = (env: Bindings) =>
  env.ENVIRONMENT === 'production' &&
  env.PERSONAL_PUSH_ENABLED === '1' &&
  env.DAILY_RESUME_PUSH_ENABLED === '1';
/** KST 20시대만. */
export const dailyResumeWindow = (time: number) =>
  new Date(time + 9 * 3600_000).getUTCHours() === 20;

/** 앱에서 이어 할 수 있는 못 끝낸 판(r은 daily_runs). */
const OPEN_RUN = `r.status = 'started' AND r.channel = 'app' AND r.rev = ${ENGINE_REV}`;

/**
 * 출석 독려가 비켜 갈 사람: 오늘 못 끝낸 판이 있고 오늘 받은 독려가 없어 20시대에 이 푸시를 받는다. `profileId`는 바깥 쿼리의 프로필 id
 * 식이고, 자리 세 개(resumeBinds)를 차례로 묶는다. 지금 뛰는 중인 사람은 20시에 조건이 안 될 수 있으니 비켜 가지 않는다.
 */
export const resumeWaiting = (profileId: string) =>
  `(EXISTS (SELECT 1 FROM daily_runs r WHERE r.day = ? AND r.profile_id = ${profileId} AND ${OPEN_RUN}
      AND COALESCE(r.progress_at, r.started_at) <= ?)
    AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.profile_id = ${profileId} AND n.kind = 'return' AND n.created_at >= ?))`;

export const resumeBinds = (today: string, dayStart: string, time: number) => [
  today,
  iso(time - QUIET_MS),
  dayStart,
];

/** 알림 원본과 기기 전달을 한 batch로 쌓는다. 하루 · 사람마다 하나(source_key)라 틱마다 다시 돌아도 한 번만 쌓인다. */
export async function queueDailyResume(env: Bindings, time = Date.now()) {
  if (!dailyResumeEnabled(env) || !dailyResumeWindow(time)) return { created: 0 };
  const now = iso(time);
  const today = dailyDayOf(now);
  const prefix = `daily-resume:${today}:`;
  const active = iso(time - 14 * DAY);
  const results = await env.DB.batch([
    // 후보는 daily_runs 기본키(day, profile_id)로 오늘 판만 훑는다(하루 수십 줄).
    env.DB.prepare(
      `INSERT OR IGNORE INTO notifications (id, profile_id, source_key, kind, topic, title, body, target_json, created_at, expires_at)
      SELECT 'ntf_' || lower(hex(randomblob(16))), p.id, ?1 || p.id, 'return', 'attendance', ?2, ?3,
        '{"type":"screen","screen":"home"}', ?4, ?5
      FROM daily_runs r JOIN profiles p ON p.id = r.profile_id
      WHERE r.day = ?6 AND ${OPEN_RUN} AND COALESCE(r.progress_at, r.started_at) <= ?7
        AND p.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM push_devices d JOIN sessions s ON s.id = d.session_id
          WHERE d.profile_id = p.id AND s.profile_id = p.id AND d.engagement_enabled IN (0, 1)
            AND d.updated_at >= ?8 AND s.channel = 'app' AND s.revoked_at IS NULL AND s.expires_at > ?4)
        AND ${prefAllowsProfile('return', 'attendance', 'p.id')}
        AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.profile_id = p.id AND n.kind = 'return' AND n.created_at >= ?9)
      LIMIT ${LIMIT}`,
    ).bind(
      prefix,
      text.resumeTitle,
      text.resumeBody,
      now,
      iso(time + 7 * DAY),
      today,
      iso(time - QUIET_MS),
      active,
      iso(Date.parse(`${today}T00:00:00+09:00`)),
    ),
    // 사람마다 가장 최근 앱 기기 하나로만 보낸다. 21시(KST)가 지나면 보내지 않는다.
    env.DB.prepare(
      `INSERT OR IGNORE INTO push_deliveries
      (id, notification_id, installation_hash, session_id, profile_id, token, due_at, expires_at, updated_at)
      SELECT n.id || ':' || d.installation_hash, n.id, d.installation_hash, d.session_id, d.profile_id, d.token, ?, ?, ?
      FROM notifications n JOIN push_devices d ON d.installation_hash = (SELECT device.installation_hash
        FROM push_devices device JOIN sessions s ON s.id = device.session_id
        WHERE device.profile_id = n.profile_id AND s.profile_id = n.profile_id AND s.channel = 'app'
          AND s.revoked_at IS NULL AND s.expires_at > ? AND device.updated_at >= ?
        ORDER BY device.updated_at DESC, device.installation_hash LIMIT 1)
      WHERE n.kind = 'return' AND n.created_at = ? AND substr(n.source_key, 1, ${prefix.length}) = ?`,
    ).bind(now, iso(Date.parse(`${today}T21:00:00+09:00`)), now, now, active, now, prefix),
  ]);
  const created = results[0]!.meta.changes;
  console.log(JSON.stringify({ job: 'daily-resume-enqueue', created }));
  return { created };
}
