import { sha256Hex } from '../hash.js';
import type { Bindings } from '../../env.js';

export const monthStart = (now: string) => now.slice(0, 7) + '-01T00:00:00.000Z';
const cost = 56; // USD mills, conservative estimate including screening
export const limit = 50000;
const spent = 'coalesce((SELECT sum(mills) FROM portrait_events WHERE created>=?1),0)';
/**
 * T-11-994 OpenAI 지원 국가 목록(developers.openai.com/api/docs/supported-countries, 2026-12-27)에 없는 곳. 여기서 온 요청은
 * 안전 검사가 403으로 거절돼 한 번도 만들 수 없었다(12-21~27 홍콩 · 마카오 · 중국 94건 모두 실패). 지원하지 않는 곳에 제공하면
 * 계정이 정지될 수 있으므로 다른 나라를 거쳐 보내지 않고, 생성과 판매를 닫는다. 이미 만든 초상화는 그대로 본다.
 */
const BLOCKED = new Set(['CN', 'HK', 'MO', 'RU', 'BY', 'IR', 'KP', 'SY', 'CU', 'VE']);
export const portraitBlockedIn = (country: string | null) => !!country && BLOCKED.has(country);
export async function switches(env: Bindings, id: string, now: string, country: string | null) {
  if (portraitBlockedIn(country)) return { enabled: false, sales: false };
  const r = await env.DB.prepare(
    `SELECT ${spent} spent,
 EXISTS(SELECT 1 FROM portrait_stops WHERE scope IN ('generation',?2)) stopped,
 EXISTS(SELECT 1 FROM portrait_stops WHERE scope='sales') sales`,
  )
    .bind(monthStart(now), id)
    .first<{ spent: number; stopped: number; sales: number }>();
  const enabled =
    !!r &&
    !r.stopped &&
    r.spent + cost <= limit &&
    !!env.PORTRAIT_API_KEY &&
    env.PORTRAITS_ENABLED === '1';
  return { enabled, sales: enabled && !r?.sales && env.PORTRAIT_SALES === '1' };
}
export async function beginScreen(
  env: Bindings,
  id: string,
  kind: string,
  ip: string,
  now: string,
) {
  const db = env.DB;
  const network =
    ip === 'unknown'
      ? null
      : await sha256Hex(env.PORTRAIT_API_KEY + '|' + now.slice(0, 10) + '|' + ip);
  const event = crypto.randomUUID();
  const hour = new Date(Date.parse(now) - 3600000).toISOString();
  // Two failed safety checks in one minute: stop re-sending the photo until the window clears.
  // mills=2 is screening only; generation failures use 56. Never block a paid retry for a render error.
  // Reserve before external I/O. Shared networks only cap free grants, never paid retries.
  const r = await db
    .prepare(
      `INSERT INTO portrait_events(id,created,profile_id,network,kind,state,mills)
 SELECT ?2,?3,?4,?5,?6,'screen',?7 WHERE ${spent}+?7<=?8
 AND NOT EXISTS(SELECT 1 FROM portrait_stops WHERE scope IN ('generation',?4))
 AND (?5 IS NULL OR ?6!='gift' OR (SELECT count(*) FROM portrait_events WHERE network=?5 AND created>=?9 AND kind='gift')<30)
 AND (SELECT count(*) FROM portrait_events WHERE profile_id=?4 AND created>=?10 AND state='error' AND mills=2)<2
 AND (SELECT count(*) FROM portrait_events WHERE profile_id=?4 AND created>=?9 AND state IN ('unsafe','private','face','invalid'))<6`,
    )
    .bind(
      monthStart(now),
      event,
      now,
      id,
      network,
      kind,
      cost,
      limit,
      hour,
      new Date(Date.parse(now) - 60000).toISOString(),
    )
    .run();
  return r.meta.changes ? event : null;
}
export async function finishScreen(db: D1Database, event: string, state: string, mills: number) {
  await db
    .prepare('UPDATE portrait_events SET state=?,mills=? WHERE id=?')
    .bind(state, mills, event)
    .run();
}
export async function budgetNotice(env: Bindings, now: string) {
  const db = env.DB;
  const total = Number(await db.prepare(`SELECT ${spent}`).bind(monthStart(now)).first<number>());
  const percent = total + cost > limit ? 100 : total >= 40000 ? 80 : total >= 25000 ? 50 : 0;
  if (!percent) return;
  const name = 'portrait-limit:' + now.slice(0, 7) + ':' + percent;
  const r = await db
    .prepare('INSERT OR IGNORE INTO app_meta(key,value) VALUES (?,?)')
    .bind(name, now)
    .run();
  if (r.meta.changes)
    console.warn(JSON.stringify({ job: 'portrait-budget', percent, estimatedUSD: total / 1000 }));
}
