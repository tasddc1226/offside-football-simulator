import type { OpsPushBody, OpsPushResult } from '@offside/contracts';
import { OPS_PUSH_CHUNK } from '@offside/contracts';
import { resolveBalance } from '@offside/contracts/balance';
import { xmasPhase } from '@offside/contracts/xmas-dates';
import { createDb } from '../db/client.js';
import { activeBalanceQuery, balanceVersionOf } from '../db/repos/balance.js';
import type { Bindings } from '../env.js';
import { opsPushText, type OpsPushKey } from '../i18n/ko/opsPush.js';
import { prefAllowsProfile } from './prefs.js';

// T-11-851 운영자가 날을 정해 한 번 보내는 푸시(docs/operations/push-campaign-2026-12.md, POST /v1/admin/ops-push).
// 알림 원본은 사람마다 하나(source_key `ops:<key>:<프로필>`)라 다시 불러도 두 번 쌓이지 않는다. 사람마다 가장 최근 앱 기기 하나로
// 보내고, 실제 발송은 5분 cron의 개인 푸시(personal.ts)가 알림 설정 · 하루 두 번 상한을 다시 보고 한다. 한 번에 OPS_PUSH_CHUNK명씩
// 쌓아 D1 한 요청이 오래 붙잡지 않게 한다(11-26 공지 fan-out 503 교훈).

const DAY = 86400_000;
const HOUR = 3600_000;
const iso = (time: number) => new Date(time).toISOString();
/** ?1(지금)에서 날 수를 뺀 ISO 시각(저장 형식과 같게 밀리초 · Z까지). */
const ago = (days: number) => `strftime('%Y-%m-%dT%H:%M:%fZ', ?1, '-${days} days')`;

type Campaign = {
  kind: 'team' | 'return';
  /** null이면 종류(kind) 설정만 본다. */
  topic: 'league' | 'comeback' | null;
  /** 이 날 수 안에 갱신된 앱 기기가 있는 사람 중에서 고른다(기기 표에서 출발해 전체 프로필을 훑지 않는다). */
  days: number;
  /** 받을 사람(p = profiles). ?1 = 지금, ?2 = 오늘 00:00 KST. */
  audience: string;
  /** 알림 유효 시간. */
  ttl: number;
  /** 알림함 · 푸시 모두 이 KST 날짜 끝(다음 00:00)을 넘기지 않는다(신청 마감 뒤 '오늘까지' 안내 방지). */
  endOfDay?: true;
  /** 리텐션 비교군(RETENTION_HOLDOUT_UNTIL 전까지)을 뺀다. */
  holdout?: true;
  /** 알림을 누르면 열 화면(기본 홈). */
  screen?: 'home' | 'owner';
  /** 거짓이면 쌓지 않는다(받을 사람 수는 센다). 기간이 있는 안내가 기간 밖에 나가지 않게 한다. */
  open?: (env: Bindings, time: number) => Promise<boolean>;
};

/** 방문(기기 등록 갱신 · 커리어 활동 중 늦은 쪽, retention.ts와 같다). */
const VISIT = `max(COALESCE((SELECT MAX(d.updated_at) FROM push_devices d WHERE d.profile_id = p.id), ''),
  COALESCE((SELECT a.last_active_at FROM career_activity a WHERE a.profile_id = p.id), ''))`;

const CAMPAIGNS: Record<OpsPushKey, Campaign> = {
  // 12-04 09:00 KST: 시즌 2 팀이 자격(선발 8명)을 갖췄는데 아직 제3기 리그를 신청하지 않은 로그인 구단주.
  league3Entry: {
    kind: 'team',
    topic: 'league',
    days: 30,
    audience: `(p.google_sub IS NOT NULL OR p.apple_sub IS NOT NULL)
      AND EXISTS (SELECT 1 FROM owner_teams t WHERE t.profile_id = p.id AND t.season = 2 AND t.filled >= 8)
      AND NOT EXISTS (SELECT 1 FROM league_entries e WHERE e.profile_id = p.id AND e.season = 3
        AND e.status NOT IN ('withdrawn', 'dropped'))
      AND ${prefAllowsProfile('team', 'league', 'p.id')}`,
    ttl: 15 * HOUR,
    endOfDay: true,
  },
  // 12-06: 마지막 방문이 7~28일 전인 사람. 리텐션 비교군 기간(RETENTION_HOLDOUT_UNTIL 전)이면 비교군(프로필 끝 두 글자 < 0x1a)을
  // 빼고, 오늘 다른 독려를 받았으면 뺀다.
  league3Comeback: {
    kind: 'return',
    topic: 'comeback',
    days: 28,
    audience: `${VISIT} < ${ago(7)} AND ${VISIT} >= ${ago(28)}
      AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.profile_id = p.id AND n.kind = 'return' AND n.created_at >= ?2)
      AND ${prefAllowsProfile('return', 'comeback', 'p.id')}`,
    ttl: DAY,
    holdout: true,
  },
  // 12-08 길드 오픈(T-11-890): 아직 어느 길드에도 안 든 로그인 구단주(탈퇴 뒤 24시간 쿨다운인 사람은 뺀다). 새 기능 안내라 독려(return)가
  // 아니고 길드 주간 미션 알림처럼 kind team · 내 구단 화면(길드 입구)으로 연다. 알림 설정은 공지(notice)를 따른다 — 게시판 공지와 같은
  // 성격의 운영 안내이고, 알림 행에는 주제를 적지 않으니 보낼 때 팀 알림 설정도 함께 본다(personal.ts가 공지 · 길드 가입을 다시 본다).
  guildOpen: {
    kind: 'team',
    topic: null,
    days: 14,
    audience: `(p.google_sub IS NOT NULL OR p.apple_sub IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM guild_members g WHERE g.profile_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM guild_bans b WHERE b.profile_id = p.id AND b.guild_id = '*' AND b.until > ?1)
      AND COALESCE((SELECT tp.notice FROM push_preferences tp WHERE tp.profile_id = p.id), 1) = 1
      AND ${prefAllowsProfile('team', null, 'p.id')}`,
    ttl: 15 * HOUR,
    endOfDay: true,
    screen: 'owner',
  },
  // 12-19 크리스마스 이벤트 오픈(T-11-975): 마지막 방문이 7~30일 전인 사람에게 이벤트를 알린다. league3Comeback처럼 독려(return) ·
  // 복귀 주제라 오늘 다른 독려를 받았으면 빼고, 보내기 전에 돌아왔으면 건너뛴다(personal.ts). 같은 날 이벤트 공지 글의 푸시와 두 번
  // 가지 않게 오늘 공지 푸시 대상에 이미 든 사람은 빼고, 공지 쪽(enqueue.ts)은 이 알림을 오늘 받은 사람을 뺀다(먼저 쌓인 쪽 하나만 간다).
  // 알림 행은 3일 둔다 — 만료된 행은 매일 정리가 발송 기록째 지워서, 하루 뒤 복귀를 세려면 남아 있어야 한다. 푸시는 그날 20시까지만 나간다.
  xmasComeback: {
    kind: 'return',
    topic: 'comeback',
    days: 30,
    audience: `${VISIT} < ${ago(7)} AND ${VISIT} >= ${ago(30)}
      AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.profile_id = p.id AND n.kind = 'return' AND n.created_at >= ?2)
      AND NOT EXISTS (SELECT 1 FROM push_news_deliveries nd WHERE nd.profile_id = p.id
        AND nd.event_id = 'notice:' || strftime('%Y-%m-%d', ?2, '+9 hours'))
      AND ${prefAllowsProfile('return', 'comeback', 'p.id')}`,
    ttl: 3 * DAY,
    holdout: true,
    open: async (env, time) => {
      if (xmasPhase(time) !== 'open') return false;
      const [row] = await activeBalanceQuery(createDb(env.DB));
      return resolveBalance(row && balanceVersionOf(row).values).xmasEvent >= 1;
    },
  },
};

const prefix = (key: OpsPushKey) => `ops:${key}:`;

export async function runOpsPush(
  env: Bindings,
  { key, dryRun }: OpsPushBody,
  time = Date.now(),
): Promise<OpsPushResult> {
  const c = CAMPAIGNS[key];
  const text = opsPushText[key];
  const now = iso(time);
  const today = iso(
    Date.parse(`${new Date(time + 9 * HOUR).toISOString().slice(0, 10)}T00:00:00+09:00`),
  );
  // 앱 세션이 살아 있고 최근 c.days일 안에 갱신된 앱 기기가 있는 사람(기기 표의 갱신 시각 인덱스로 고른다).
  const pending = `FROM (SELECT DISTINCT d.profile_id AS id FROM push_devices d JOIN sessions s ON s.id = d.session_id
      WHERE d.updated_at >= ${ago(c.days)} AND s.profile_id = d.profile_id AND s.channel = 'app'
        AND s.revoked_at IS NULL AND s.expires_at > ?1) dv
    JOIN profiles p ON p.id = dv.id WHERE p.deleted_at IS NULL AND ${c.audience}
    ${c.holdout && time < Date.parse(env.RETENTION_HOLDOUT_UNTIL ?? '') ? `AND substr(p.id, -2) >= '1a'` : ''}
    AND NOT EXISTS (SELECT 1 FROM notifications o WHERE o.profile_id = p.id AND o.source_key = ?3 || p.id)`;
  const count = async () =>
    (
      await env.DB.prepare(`SELECT COUNT(*) AS n ${pending}`)
        .bind(now, today, prefix(key))
        .first<{ n: number }>()
    )?.n ?? 0;
  if (dryRun) return { key, dryRun, created: 0, remaining: await count() };
  // 개인 푸시는 09~20시(KST)에만 나가므로, 밤에 쌓은 알림이 다음 날 아침에 나가지 않게 전달은 오늘 20:00에 끝낸다.
  const kstDate = new Date(time + 9 * HOUR).toISOString().slice(0, 10);
  const dayEnd = Date.parse(`${kstDate}T00:00:00+09:00`) + DAY;
  const expires = iso(c.endOfDay ? Math.min(time + c.ttl, dayEnd) : time + c.ttl);
  const sendBy = iso(Math.min(Date.parse(expires), Date.parse(`${kstDate}T20:00:00+09:00`)));
  // 오늘 보낼 수 있는 시간이 지났으면 쌓지 않는다(쌓으면 source_key가 남아 다음 날 다시 불러도 안 나간다).
  if (Date.parse(sendBy) <= time || (c.open && !(await c.open(env, time))))
    return { key, dryRun, created: 0, remaining: await count() };
  const target = JSON.stringify({ type: 'screen', screen: c.screen ?? 'home' });
  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO notifications (id, profile_id, source_key, kind, topic, title, body, target_json, created_at, expires_at)
      SELECT 'ntf_' || lower(hex(randomblob(16))), p.id, ?3 || p.id, ?4, ?5, ?6, ?7, ?8, ?1, ?9 ${pending}
      LIMIT ${OPS_PUSH_CHUNK}`,
    ).bind(now, today, prefix(key), c.kind, c.topic, text.title, text.body, target, expires),
    // 사람마다 가장 최근 앱 기기 하나로만 보낸다.
    env.DB.prepare(
      `INSERT OR IGNORE INTO push_deliveries
      (id, notification_id, installation_hash, session_id, profile_id, token, due_at, expires_at, updated_at)
      SELECT n.id || ':' || d.installation_hash, n.id, d.installation_hash, d.session_id, d.profile_id, d.token, ?1, ?2, ?1
      FROM notifications n JOIN push_devices d ON d.installation_hash = (SELECT device.installation_hash
        FROM push_devices device JOIN sessions s ON s.id = device.session_id
        WHERE device.profile_id = n.profile_id AND s.profile_id = n.profile_id AND s.channel = 'app'
          AND s.revoked_at IS NULL AND s.expires_at > ?1
        ORDER BY device.updated_at DESC, device.installation_hash LIMIT 1)
      WHERE n.created_at = ?1 AND substr(n.source_key, 1, ${prefix(key).length}) = ?3`,
    ).bind(now, sendBy, prefix(key)),
  ]);
  const created = results[0]!.meta.changes;
  console.log(JSON.stringify({ job: 'ops-push', key, created }));
  return { key, dryRun, created, remaining: await count() };
}
