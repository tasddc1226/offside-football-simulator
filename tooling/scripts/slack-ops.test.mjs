import { describe, it, expect, vi } from 'vitest';
import { deliverOnce, discordMessage, sendSlack, slackMessage } from './slack-ops-client.mjs';
import { previousKstDay, monitor, daily } from './slack-ops.mjs';
import { collectFeedback, failureSummary, isFeedback, issueUpdate } from './slack-feedback.mjs';
import { storeMail } from './slack-store-mail.mjs';
const now = Date.parse('2026-10-12T00:00:00Z');
function dbFake(values = {}) {
  const state = new Map(Object.entries(values));
  return {
    get: vi.fn(async (k) => state.get(k) ?? null),
    set: vi.fn(async (k, v) => state.set(k, v)),
    query: vi.fn(async () => [{ n: 3 }]),
    state,
  };
}
const hooks = {
  SLACK_ALERTS_WEBHOOK: 'https://discord.com/api/webhooks/1/test',
  SLACK_DAILY_WEBHOOK: 'https://discord.com/api/webhooks/1/daily',
  SLACK_PURCHASES_WEBHOOK: 'https://discord.com/api/webhooks/1/billing',
};
const ok = () => new Response('ok');
describe('operations delivery and time boundaries', () => {
  it('waits for a short Retry-After and resends, but gives up on a long one', async () => {
    const limited = (seconds) =>
      new Response('slow down', { status: 429, headers: { 'retry-after': seconds } });
    const sleep = vi.fn(async () => {});
    const send = (f) => sendSlack(hooks.SLACK_ALERTS_WEBHOOK, slackMessage('t', ['b']), f, sleep);
    const once = vi.fn().mockResolvedValueOnce(limited('2')).mockResolvedValue(ok());
    await send(once);
    expect(sleep).toHaveBeenCalledWith(2000);
    expect(once).toHaveBeenCalledTimes(2);
    const long = vi.fn(async () => limited('600'));
    await expect(send(long)).rejects.toThrow('HTTP 429');
    expect(long).toHaveBeenCalledTimes(1);
    const always = vi.fn(async () => limited('1'));
    await expect(send(always)).rejects.toThrow('HTTP 429');
    expect(always).toHaveBeenCalledTimes(4);
  });
  it('uses complete previous KST day, including year and UTC boundaries', () => {
    expect(previousKstDay(now)).toEqual({
      day: '2026-10-11',
      start: '2026-10-10T15:00:00.000Z',
      end: '2026-10-11T15:00:00.000Z',
    });
    expect(previousKstDay(Date.parse('2027-01-01T00:00:00Z')).day).toBe('2026-12-31');
  });
  it('does not commit failure; deduplicates only after Slack accepts', async () => {
    const db = dbFake();
    const f = vi.fn(async () => new Response('no', { status: 429 }));
    await expect(
      deliverOnce(
        db,
        'slack:ops:test',
        'v',
        hooks.SLACK_ALERTS_WEBHOOK,
        slackMessage('test', ['body']),
        f,
      ),
    ).rejects.toThrow();
    expect(db.set).not.toHaveBeenCalled();
    f.mockImplementation(ok);
    await deliverOnce(db, 'slack:ops:test', 'v', hooks.SLACK_ALERTS_WEBHOOK, {}, f);
    expect(await deliverOnce(db, 'slack:ops:test', 'v', hooks.SLACK_ALERTS_WEBHOOK, {}, f)).toBe(
      false,
    );
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('neutralizes mentions in fallback while keeping block text literal', () => {
    const m = slackMessage('feedback', ['<!channel>']);
    expect(m.text).not.toContain('<!channel>');
    expect(m.blocks[1].text.type).toBe('plain_text');
  });
  it('suppresses repeat health issues for six hours, then sends one recovery', async () => {
    const health = { at: now, sizeBytes: 2e9, issues: ['backup-not-completed'], daysToLimit: 50 };
    const db = dbFake({ 'cron:infra-health:last': health });
    const fetcher = vi.fn(async (url) =>
      String(url).includes('discord.com/api/webhooks')
        ? ok()
        : String(url).endsWith('/v1/health')
          ? Response.json({ data: { ok: true } })
          : new Response('web'),
    );
    await monitor(db, hooks, now, fetcher);
    await monitor(db, hooks, now + 1000, fetcher);
    expect(fetcher.mock.calls.filter(([u]) => u.includes('discord.com/api/webhooks'))).toHaveLength(
      1,
    );
    db.state.set('cron:infra-health:last', { ...health, issues: [] });
    await monitor(db, hooks, now + 2000, fetcher);
    expect(fetcher.mock.calls.filter(([u]) => u.includes('discord.com/api/webhooks'))).toHaveLength(
      2,
    );
  });
  it('skips repeated daily queries and never reports test events as live', async () => {
    const db = dbFake();
    db.query.mockImplementation(async (sql) =>
      sql.includes('billing_alerts')
        ? [{ store: 'google', kind: 'purchase', product_id: 'reroll', n: 2 }]
        : sql.includes('user_voices')
          ? []
          : [{ n: 3 }],
    );
    const f = vi.fn(async () => ok());
    await daily(db, hooks, now, f);
    const calls = db.query.mock.calls.length;
    await daily(db, hooks, now, f);
    expect(db.query.mock.calls).toHaveLength(calls);
    expect(f).toHaveBeenCalledTimes(2);
    expect(db.query.mock.calls[0][0]).toContain('test=0');
  });
});
describe('T-11-802 in-game voice digest', () => {
  const env = { ...hooks, SLACK_FEEDBACK_WEBHOOK: 'https://discord.com/api/webhooks/1/feedback' };
  const voiceRows = [
    { kind: 'bug', lang: 'ko', n: 2 },
    { kind: 'idea', lang: 'en', n: 1 },
    { kind: 'other', lang: 'ja', n: 1 },
  ];
  const fakeDb = (voices) => {
    const db = dbFake();
    db.query.mockImplementation(async (sql) => {
      if (!sql.includes('user_voices')) return sql.includes('billing_alerts') ? [] : [{ n: 3 }];
      if (voices instanceof Error) throw voices;
      return sql.includes('resolved_at IS NULL') ? [{ n: 5 }] : voices;
    });
    return db;
  };
  const sentTo = (f, hook) =>
    f.mock.calls.filter(([url]) => url === hook).map(([, init]) => JSON.parse(init.body).content);

  it('sends yesterday counts by kind and language with the open total, once a day, without bodies or ids', async () => {
    const db = fakeDb(voiceRows);
    const f = vi.fn(async () => ok());
    await daily(db, env, now, f);
    const [content, ...rest] = sentTo(f, env.SLACK_FEEDBACK_WEBHOOK);
    expect(rest).toEqual([]);
    expect(content).toContain('게임 안 의견 · 2026-10-11 · 4건');
    expect(content).toContain('버그 · 불편 2 · 건의 1 · 기타 1');
    expect(content).toContain('한국어 2 · 영어 1 · 일본어 1 · 중국어 0');
    expect(content).toContain('아직 처리하지 않은 의견 5건');
    expect(content).toContain('https://offside-lab.com/settings');
    const voiceSql = db.query.mock.calls
      .map(([sql]) => sql)
      .filter((s) => s.includes('user_voices'));
    expect(voiceSql).toHaveLength(2);
    for (const sql of voiceSql) expect(sql).not.toMatch(/body|profile_id|nickname/);
    expect(db.query.mock.calls.find(([sql]) => sql.includes('GROUP BY kind'))[1]).toEqual([
      '2026-10-10T15:00:00.000Z',
      '2026-10-11T15:00:00.000Z',
    ]);
    // 같은 날 다시 돌아도 다시 묻거나 보내지 않는다.
    const calls = db.query.mock.calls.length;
    await daily(db, env, now, f);
    expect(db.query.mock.calls).toHaveLength(calls);
    expect(sentTo(f, env.SLACK_FEEDBACK_WEBHOOK)).toHaveLength(1);
  });

  it('sends nothing when no voice arrived yesterday', async () => {
    const db = fakeDb([]);
    const f = vi.fn(async () => ok());
    await daily(db, env, now, f);
    expect(sentTo(f, env.SLACK_FEEDBACK_WEBHOOK)).toEqual([]);
    expect(db.query.mock.calls.some(([sql]) => sql.includes('resolved_at IS NULL'))).toBe(false);
    expect(f).toHaveBeenCalledTimes(2);
    // 끝난 날의 0건은 다시 묻지 않는다.
    const calls = db.query.mock.calls.length;
    await daily(db, env, now, f);
    expect(db.query.mock.calls).toHaveLength(calls);
  });

  it('skips quietly before the production migration, while other morning reports still go out', async () => {
    const db = fakeDb(new Error('Cloudflare query failed (HTTP 400): no such table'));
    const f = vi.fn(async () => ok());
    await expect(daily(db, env, now, f)).resolves.toBeUndefined();
    expect(sentTo(f, env.SLACK_FEEDBACK_WEBHOOK)).toEqual([]);
    expect(f).toHaveBeenCalledTimes(2);
    expect(db.state.has('slack:ops:voices-daily')).toBe(false);
  });

  it('reports other query failures instead of claiming zero', async () => {
    const db = fakeDb(new Error('Cloudflare query failed (HTTP 500)'));
    await expect(
      daily(
        db,
        env,
        now,
        vi.fn(async () => ok()),
      ),
    ).rejects.toThrow('HTTP 500');
  });

  it('keeps only a missing-table marker from D1 errors, never the response body', async () => {
    const { productionDb } = await import('./slack-ops-client.mjs');
    const fetcher = vi.fn(async (url) =>
      String(url).includes('per_page')
        ? Response.json({ success: true, result: [{ name: 'offside-production', uuid: 'u1' }] })
        : Response.json(
            {
              success: false,
              result: [],
              errors: [{ code: 7500, message: 'no such table: user_voices: SQLITE_ERROR' }],
            },
            { status: 400 },
          ),
    );
    const db = await productionDb(
      { CLOUDFLARE_ACCOUNT_ID: 'acct', CLOUDFLARE_API_TOKEN: 'token' },
      fetcher,
    );
    const err = await db.query('SELECT 1 FROM user_voices').catch((e) => e);
    expect(err.message).toBe('Cloudflare query failed (HTTP 400): no such table');
  });
});

describe('feedback source boundaries', () => {
  it('picks feedback comments by keyword', () => {
    expect(isFeedback('오류 문의')).toBe(true);
    expect(isFeedback('내 선수 자랑')).toBe(false);
  });
  it('does not equate an issue closing with production deployment', async () => {
    const db = dbFake();
    const f = vi.fn(async () => ok());
    await issueUpdate(
      db,
      { SLACK_FEEDBACK_WEBHOOK: hooks.SLACK_ALERTS_WEBHOOK },
      {
        action: 'closed',
        issue: {
          number: 1,
          title: 'test',
          html_url: 'https://github.com/tasddc1226/offside-football-simulator/issues/1',
          state: 'closed',
          updated_at: 'today',
          labels: [{ name: 'feedback' }],
        },
      },
      f,
    );
    expect(JSON.parse(f.mock.calls[0][1].body).content).toContain('운영 반영 여부 확인 필요');
  });
});
describe('store mail boundaries', () => {
  const row = {
    id: '1a1234567890abcd',
    store: 'google',
    from: `review-fixture${'@'}google.com`,
    authenticated: true,
    subject: '오프사이드 app approved',
    appEvidence: 'com.offsidelab.app',
    receivedAt: '2026-10-12T00:00:00Z',
  };
  it('rejects unrelated/spoofed mail and ignores historical purchase receipts', () => {
    expect(storeMail(row, '2026-10-11T00:00:00Z').text).toContain('심사·출시 메일');
    expect(
      storeMail({ ...row, subject: 'Test: Order Receipt' }, '2026-10-11T00:00:00Z'),
    ).toBeNull();
    expect(storeMail(row, '2026-10-13T00:00:00Z')).toBeNull();
    expect(() => storeMail({ ...row, from: 'fake@evil.test' }, '2026-10-11T00:00:00Z')).toThrow();
    expect(() => storeMail({ ...row, authenticated: false }, '2026-10-11T00:00:00Z')).toThrow();
  });
});

describe('feedback comment collection', () => {
  const key = 'slack:ops:feedback-comments';
  const env = { SLACK_FEEDBACK_WEBHOOK: hooks.SLACK_ALERTS_WEBHOOK };
  const at = (n) => new Date(now - 86_400_000 + n * 1000).toISOString();
  const comment = (n, body = '버그 있어요') => ({
    id: `c${String(n).padStart(3, '0')}`,
    created_at: at(n),
    body,
    post_id: 'p1',
    title: '업데이트',
    board: 'news',
  });
  // 조회의 커서 조건(시각 → id 순, 100개 상한)을 흉내 낸다.
  const commentDb = (rows, cursor) => {
    const db = dbFake({ [key]: cursor });
    db.query.mockImplementation(async (_sql, [from, , id]) =>
      rows.filter((x) => x.created_at > from || (x.created_at === from && x.id > id)).slice(0, 100),
    );
    return db;
  };

  it('continues from the stored cursor and drains a backlog without the community gallery', async () => {
    const rows = Array.from({ length: 150 }, (_, i) =>
      comment(i + 1, i % 50 === 0 ? '버그 있어요' : '자랑'),
    );
    const db = commentDb(rows, { at: at(0), id: '' });
    const f = vi.fn(async () => ok());
    await collectFeedback(db, env, f, now);
    expect(db.state.get(key)).toEqual({ at: at(100), id: 'c100' });
    await collectFeedback(db, env, f, now);
    expect(db.state.get(key)).toEqual({ at: at(150), id: 'c150' });
    expect(f).toHaveBeenCalledTimes(3);
    for (const [url] of f.mock.calls) expect(url).toBe(hooks.SLACK_ALERTS_WEBHOOK);
    expect(db.get.mock.calls.flat()).not.toContain('slack:ops:feedback-community');
  });

  it('retries a failed notice from the last accepted comment', async () => {
    const db = commentDb([comment(1, '자랑'), comment(2)], { at: at(0), id: '' });
    const down = vi.fn(async () => new Response('no', { status: 500 }));
    const error = await collectFeedback(db, env, down, now).catch((e) => e);
    expect(failureSummary(error)).toBe('step=send-notice error=Error http=500');
    expect(db.state.get(key)).toEqual({ at: at(1), id: 'c001' });
    await collectFeedback(db, env, async () => ok(), now);
    expect(db.state.get(key)).toEqual({ at: at(2), id: 'c002' });
  });

  it('keeps comment text, state values and URLs out of the failure summary', async () => {
    const db = dbFake();
    db.get.mockRejectedValue(new SyntaxError('Unexpected token in "댓글 본문 https://x.test/s"'));
    const error = await collectFeedback(db, env, async () => ok(), now).catch((e) => e);
    expect(failureSummary(error)).toBe('step=read-cursor error=SyntaxError');
    const network = new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });
    expect(failureSummary(network)).toBe('step=unknown error=TypeError code=ECONNRESET');
  });
});

describe('release reporting', () => {
  it('keeps web/API success separate from OTA failure and ignores preflight', async () => {
    const { releaseUpdate } = await import('./slack-release.mjs');
    const db = dbFake();
    const event = {
      workflow_run: {
        id: 123,
        name: 'Production Release',
        head_branch: 'main',
        status: 'completed',
        head_sha: 'abcd1234',
        run_attempt: 1,
        conclusion: 'failure',
      },
    };
    const f = vi.fn(async (url) =>
      url.includes('api.github.com')
        ? Response.json({
            total_count: 2,
            jobs: [
              { name: 'Deploy production', conclusion: 'success' },
              { name: 'OTA 1.1.2 / iOS', conclusion: 'failure' },
            ],
          })
        : ok(),
    );
    await releaseUpdate(
      db,
      { SLACK_RELEASES_WEBHOOK: hooks.SLACK_ALERTS_WEBHOOK, GITHUB_TOKEN: 'fake' },
      event,
      f,
    );
    const payload = JSON.parse(f.mock.calls[1][1].body);
    expect(payload.content).toContain('웹·API 배포: 성공');
    expect(payload.content).toContain('OTA 1.1.2 / iOS: 실패');
    f.mockImplementation(async () =>
      Response.json({
        total_count: 1,
        jobs: [{ name: 'Preflight production', conclusion: 'success' }],
      }),
    );
    await releaseUpdate(db, {}, event, f);
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('reports a mode=rollback run under its own title (T-11-824)', async () => {
    const { releaseUpdate } = await import('./slack-release.mjs');
    const event = {
      workflow_run: {
        id: 124,
        name: 'Production Release',
        head_branch: 'main',
        status: 'completed',
        head_sha: 'abcd1234',
        run_attempt: 1,
        conclusion: 'success',
      },
    };
    const f = vi.fn(async (url) =>
      url.includes('api.github.com')
        ? Response.json({
            total_count: 1,
            jobs: [{ name: 'Roll back production workers', conclusion: 'success' }],
          })
        : ok(),
    );
    await releaseUpdate(
      dbFake(),
      { SLACK_RELEASES_WEBHOOK: hooks.SLACK_ALERTS_WEBHOOK, GITHUB_TOKEN: 'fake' },
      event,
      f,
    );
    const payload = JSON.parse(f.mock.calls[1][1].body);
    expect(payload.content).toContain('운영 되돌리기');
    expect(payload.content).toContain('DB와 앱 OTA는 그대로');
  });
});

describe('discord webhook delivery (T-11-576)', () => {
  const hook = 'https://discord.com/api/webhooks/123/abc-DEF_9';
  it('sends title, lines and links as one plain content with mentions off', async () => {
    const m = slackMessage(
      '🚨 점검 필요',
      ['D1 <@here>', '두 번째'],
      [{ label: 'Actions', url: 'https://github.com/x' }],
    );
    expect(discordMessage(m)).toEqual({
      content: '🚨 점검 필요\nD1 <@here>\n두 번째\n[Actions](<https://github.com/x>)',
      allowed_mentions: { parse: [] },
      flags: 4,
    });
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
    await sendSlack(hook, m, fetcher);
    expect(JSON.parse(fetcher.mock.calls[0][1].body).content).toMatch(/^🚨 점검 필요/);
  });
  it('rejects other discord paths and fails on non-2xx', async () => {
    await expect(
      sendSlack('https://discord.com/api/channels/1/messages', slackMessage('a', [])),
    ).rejects.toThrow('Invalid notify destination');
    const fetcher = vi.fn(async () => new Response('{}', { status: 404 }));
    await expect(sendSlack(hook, slackMessage('a', []), fetcher)).rejects.toThrow('HTTP 404');
  });
});
