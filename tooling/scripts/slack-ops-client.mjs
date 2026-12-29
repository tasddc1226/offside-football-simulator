import { createHash } from 'node:crypto';

export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function slackMessage(title, lines, links = []) {
  const plain = (text) => ({ type: 'plain_text', text, emoji: true });
  return {
    text: [title, ...lines, ...links.map((x) => x.url)]
      .join('\n')
      .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]),
    blocks: [
      { type: 'header', text: plain(title.slice(0, 150)) },
      { type: 'section', text: plain(lines.join('\n').slice(0, 2900)) },
      ...(links.length
        ? [
            {
              type: 'context',
              elements: links.map(({ label, url }) => ({
                type: 'mrkdwn',
                text: `<${url}|${label}>`,
              })),
            },
          ]
        : []),
    ],
  };
}
const DISCORD_HOOK = /^\/api\/webhooks\/\d+\/[\w-]+$/;
/** T-11-576 슬랙 메시지(slackMessage) → 디스코드 웹훅 본문. 제목 · 본문 줄 · 링크, 2,000자, 멘션 끔. */
export function discordMessage(message) {
  const blocks = message.blocks ?? [];
  const text = (b) => b.text?.text ?? '';
  const lines = blocks.length
    ? blocks.map((b) =>
        b.type === 'context'
          ? b.elements
              .map((e) => e.text.replace(/<(https?:[^|>]+)\|([^>]+)>/g, '[$2](<$1>)'))
              .join(' · ')
          : text(b),
      )
    : [message.text ?? ''];
  return { content: lines.join('\n').slice(0, 2000), allowed_mentions: { parse: [] }, flags: 4 };
}
/**
 * 디스코드 웹훅으로 보낸다(T-11-576). 다른 주소는 거절한다. 이름(sendSlack · slackMessage)과 비밀값 이름(SLACK_*_WEBHOOK)은
 * 슬랙 시절 그대로 둔다(T-11-578).
 */
export async function sendSlack(
  url,
  message,
  fetcher = fetch,
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
) {
  if (!url) throw new Error('Notify destination unavailable');
  const parsed = new URL(url);
  if (parsed.origin !== 'https://discord.com' || !DISCORD_HOOK.test(parsed.pathname))
    throw new Error('Invalid notify destination');
  const post = () =>
    fetcher(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(discordMessage(message)),
      signal: AbortSignal.timeout(10_000),
    });
  let r = await post();
  // T-11-1003 밀린 댓글을 몰아 보내면 디스코드가 429와 Retry-After(초)를 준다. 짧은 대기만 따르고 3번까지 다시 보낸다.
  for (let retry = 0; retry < 3 && r.status === 429; retry++) {
    const wait = Number(r.headers.get('retry-after'));
    if (!(wait > 0 && wait <= 60)) break;
    await sleep(wait * 1000);
    r = await post();
  }
  if (!r.ok) throw new Error(`Notify delivery failed (HTTP ${r.status})`);
}
/** name: 운영 D1 이름. 기본은 게임 DB(offside-production), 운영 지표 · 앱 오류는 offside-ops-production(T-11-824). */
export async function productionDb(
  env = process.env,
  fetcher = fetch,
  name = 'offside-production',
) {
  if (!env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_API_TOKEN)
    throw new Error('Cloudflare monitoring credentials unavailable');
  const base = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID)}/d1/database`;
  const request = async (url, body) => {
    const r = await fetcher(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
        'content-type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    });
    const v = await r.json().catch(() => null);
    if (!r.ok || !v?.success || !v.result) {
      // T-11-802 표가 아직 없는 경우(머지 뒤 운영 마이그레이션 전)만 알아보게 표시를 붙인다. 응답 본문은 옮기지 않는다.
      const missing = /no such table/i.test(JSON.stringify(v?.errors ?? []));
      const why = r.ok
        ? 'Cloudflare query unsuccessful'
        : `Cloudflare query failed (HTTP ${r.status})`;
      throw new Error(missing ? `${why}: no such table` : why);
    }
    return v.result;
  };
  const db = (await request(`${base}?per_page=100`)).find((x) => x.name === name);
  if (!db?.uuid) throw new Error('Production database unavailable');
  const query = async (sql, params = []) => {
    const rows = await request(`${base}/${encodeURIComponent(db.uuid)}/query`, { sql, params });
    if (rows.length !== 1 || rows[0]?.success !== true)
      throw new Error(
        /no such table/i.test(JSON.stringify(rows[0] ?? {}))
          ? 'Production SQL unsuccessful: no such table'
          : 'Production SQL unsuccessful',
      );
    return rows[0].results;
  };
  return {
    query,
    async get(key) {
      const row = (await query('SELECT value FROM app_meta WHERE key=?', [key]))[0];
      return row ? JSON.parse(row.value) : null;
    },
    async set(key, value) {
      if (!key.startsWith('slack:ops:')) throw new Error('Invalid operations state key');
      await query(
        'INSERT INTO app_meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [key, JSON.stringify(value)],
      );
    },
  };
}
/** extra: 상태에 함께 남길 값. Serialized by workflow concurrency. Mark only after Slack accepts; ambiguous failures may duplicate. */
export async function deliverOnce(db, key, version, webhook, message, fetcher = fetch, extra = {}) {
  const old = await db.get(key);
  if (old?.version === version) return false;
  await sendSlack(webhook, message, fetcher);
  await db.set(key, { ...extra, version, sentAt: new Date().toISOString() });
  return true;
}
