import { DAILY_RANKED, dailyDayOf, dailyShift } from '@offside/contracts/daily-challenge';
import type { Bindings } from '../env.js';
import { dailyFinalKey } from '../db/repos/daily.js';
import { dailyPushText as text } from '../i18n/ko/dailyPush.js';
import { prefAllowsProfile } from './prefs.js';

// T-11-865d 오늘의 커리어 아침 결과 푸시. 어제 판이 확정됐으면 아침(KST 9시대, 일반 알림이 나가기 시작하는 시각) 한 번, 어제 순위에 오른 로그인 구단주에게
// "N명 중 M위였어요"를 보낸다. 출석 독려와 같은 주제(attendance) · kind 'return'을 쓴다. 이미 그날 다른 독려를 받았으면 쌓지 않지만, 이 결과 알림은 저녁 출석
// 독려의 하루 하나 셈에는 들어가지 않는다(attendanceReminder). 보낼 때는 안 읽었으면 그대로 나간다(personal.ts daily-result). 알림 원본은
// 하루 · 사람마다 하나(source_key)라 9시대 틱마다 다시 돌아도 한 번만 쌓인다. 순위는 순위표와 같은 순서(점수 → 먼저 끝낸 순 →
// run_id)로 SQL 창 함수가 매긴다. 대상 이동은 홈(오늘의 커리어 칸) — 옛 앱이 모르는 화면 값을 쓰지 않는다.

const DAY = 86400_000;
/** 한 틱에 쌓는 사람 수(9시대 틱 12번이면 6,000명). */
const LIMIT = 500;
const iso = (time: number) => new Date(time).toISOString();

export const dailyPushEnabled = (env: Bindings) =>
  env.ENVIRONMENT === 'production' &&
  env.PERSONAL_PUSH_ENABLED === '1' &&
  env.DAILY_PUSH_ENABLED === '1';
/** KST 9시대만(personal.ts가 일반 알림을 9시부터 보낸다). */
export const dailyPushWindow = (time: number) => new Date(time + 9 * 3600_000).getUTCHours() === 9;

export async function queueDailyResultPush(env: Bindings, time = Date.now()) {
  if (!dailyPushEnabled(env) || !dailyPushWindow(time)) return { created: 0 };
  const now = iso(time);
  const today = dailyDayOf(now);
  const day = dailyShift(today, -1);
  const prefix = `daily-result:${day}:`;
  const active = iso(time - 14 * DAY);
  const ranked = DAILY_RANKED.map((s) => `'${s}'`).join(',');
  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO notifications (id, profile_id, source_key, kind, topic, title, body, target_json, created_at, expires_at)
      SELECT 'ntf_' || lower(hex(randomblob(16))), p.id, ?1 || p.id, 'return', 'attendance', ?2,
        replace(replace(?3, '{total}', printf('%,d', t.n)), '{rank}', printf('%,d', r.rk)), '{"type":"screen","screen":"home"}', ?4, ?5
      FROM (SELECT profile_id, ROW_NUMBER() OVER (ORDER BY score DESC, finished_at, run_id) AS rk
          FROM daily_runs WHERE day = ?6 AND linked = 1 AND status IN (${ranked}) AND score IS NOT NULL) r
      CROSS JOIN (SELECT count(*) AS n FROM daily_runs WHERE day = ?6 AND linked = 1 AND status IN (${ranked}) AND score IS NOT NULL) t
      JOIN profiles p ON p.id = r.profile_id
      WHERE EXISTS (SELECT 1 FROM app_meta WHERE key = ?7)
        AND p.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM push_devices d JOIN sessions s ON s.id = d.session_id
          WHERE d.profile_id = p.id AND s.profile_id = p.id AND d.engagement_enabled IN (0, 1)
            AND d.updated_at >= ?8 AND s.channel = 'app' AND s.revoked_at IS NULL AND s.expires_at > ?4)
        AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.profile_id = p.id AND n.source_key = ?1 || p.id)
        AND ${prefAllowsProfile('return', 'attendance', 'p.id')}
        AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.profile_id = p.id AND n.kind = 'return' AND n.created_at >= ?9)
      LIMIT ${LIMIT}`,
    ).bind(
      prefix,
      text.title,
      text.body,
      now,
      iso(time + 7 * DAY),
      day,
      dailyFinalKey(day),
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
  console.log(JSON.stringify({ job: 'daily-result-push-enqueue', created }));
  return { created };
}
