import { describe, it, expect, vi } from 'vitest';
import {
  inspectInfraHealth,
  checkProduction,
  inspectQueueHealth,
  inspectR2Storage,
  checkResourceHealth,
  inspectDnssec,
  inspectBillingOutbox,
} from './infra-health.mjs';

const NOW = Date.parse('2026-10-08T01:17:00Z');
const healthy = { at: NOW - 17 * 60_000, sizeBytes: 1024 ** 3, issues: [] };
const queues = ['admin-push', 'billing', 'career-push', 'cup-push', 'push'].map((kind) => ({
  name: `offside-${kind}-production-dlq`,
  backlog: 0,
  retention: 1209600,
}));
describe('read-only infrastructure monitoring', () => {
  it('requires parent DS and a validated address before declaring DNSSEC complete', () => {
    const ds = { Status: 0, AD: true, Answer: [{ type: 43 }] };
    expect(inspectDnssec(ds, { Status: 0, AD: true, Answer: [{ type: 1 }] }).warning).toBe(false);
    expect(inspectDnssec({ Status: 0, Answer: [] }, { Status: 0, AD: true }).warning).toBe(true);
    expect(inspectDnssec(ds, { Status: 0, AD: false }).warning).toBe(true);
    expect(inspectDnssec(null, null).warning).toBe(true);
  });
  it('fails on missing DLQ observations, retention drift and any backlog', () => {
    expect(inspectQueueHealth(queues).failed).toBe(false);
    expect(inspectQueueHealth(queues.slice(1)).failed).toBe(true);
    for (const change of [{ backlog: 1 }, { backlog: undefined }, { retention: 86400 }])
      expect(inspectQueueHealth([{ ...queues[0], ...change }, ...queues.slice(1)]).failed).toBe(
        true,
      );
  });
  it('distinguishes current R2 capacity warnings from missing data and monthly billing', () => {
    const row = {
      dimensions: { datetime: new Date(NOW).toISOString() },
      max: { payloadSize: 40e9 },
    };
    expect(inspectR2Storage(row, NOW)).toMatchObject({ failed: false, warning: true });
    expect(inspectR2Storage(row, NOW).summary).toContain('100.0% of the 40 GB review threshold');
    expect(inspectR2Storage(row, NOW).summary).toContain('not GB-month');
    expect(inspectR2Storage(row, NOW).summary).toContain('STORAGE REVIEW DUE');
    // The steady 30-day backup set stays quiet, right up to the threshold.
    for (const payloadSize of [30.6e9, 39.999e9]) {
      const steady = inspectR2Storage({ ...row, max: { payloadSize } }, NOW);
      expect(steady).toMatchObject({ failed: false, warning: false });
      expect(steady.summary).not.toContain('STORAGE REVIEW DUE');
    }
    expect(() => inspectR2Storage(row, NOW + 3 * 3600000)).toThrow();
    expect(() => inspectR2Storage(undefined, NOW)).toThrow();
  });
  it('reads queue metrics and GraphQL only; missing analytics is explicitly unknown', async () => {
    const calls = [];
    const fetcher = async (url, init) => {
      calls.push({ url, init });
      if (url.endsWith('/graphql')) return Response.json({ errors: [{ message: 'private body' }] });
      if (url.endsWith('/metrics'))
        return Response.json({ success: true, result: { backlog_count: 0 } });
      return Response.json({
        success: true,
        result: queues.map((q, i) => ({
          queue_id: String(i),
          queue_name: q.name,
          settings: { message_retention_period: q.retention },
        })),
      });
    };
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await checkResourceHealth(
        { CLOUDFLARE_ACCOUNT_ID: 'test', CLOUDFLARE_API_TOKEN: 'private-token' },
        fetcher,
      );
      expect(calls).toHaveLength(9);
      expect(calls.filter((c) => c.init.method === 'POST')).toHaveLength(1);
      expect(JSON.parse(calls.find((c) => c.init.method === 'POST').init.body).query).not.toContain(
        'mutation',
      );
      expect(
        calls
          .filter((c) => c.url.startsWith('https://cloudflare-dns.com/'))
          .every((c) => !c.init.headers.Authorization),
      ).toBe(true);
      const output = log.mock.calls.flat().join('');
      expect(output).toContain('unknown');
      expect(output).not.toContain('private');
    } finally {
      log.mockRestore();
    }
  });
  it('rejects missing, stale, future and malformed observations instead of reporting healthy', () => {
    for (const value of [
      null,
      { ...healthy, at: undefined },
      { ...healthy, sizeBytes: 0 },
      { ...healthy, at: NOW - 3 * 60 * 60_000 },
      { ...healthy, at: NOW + 120_000 },
      { ...healthy, issues: ['private text'] },
    ])
      expect(() => inspectInfraHealth(value, NOW)).toThrow();
    expect(inspectInfraHealth(healthy, NOW)).toMatchObject({ failed: false });
    expect(inspectInfraHealth({ ...healthy, issues: ['backup-not-completed'] }, NOW).failed).toBe(
      true,
    );
  });
  // Sample and check times from the Dec 1–3 runs. Previous heartbeat times are
  // illustrative fixtures because the historical R2 objects were overwritten.
  it.each([
    ['2026-12-01T06:00:57.284Z', '2026-12-01T06:50:28Z', '2026-11-30T15:21:27.000Z'],
    ['2026-12-02T04:00:45.305Z', '2026-12-02T04:24:16Z', '2026-12-01T06:50:31.000Z'],
    ['2026-12-03T04:00:56.819Z', '2026-12-03T04:57:03Z', '2026-12-02T04:24:19.000Z'],
  ])('distinguishes the stale D1 sample at %s from this run’s healthy queues', (at, now, prior) => {
    const issues = ['resource-workflow-missing-or-stale', 'resource-workflow-completion-stale'];
    const state = {
      ...healthy,
      at: Date.parse(at),
      resourceWorkflow: { source: 'r2-resource-step', completedAt: Date.parse(prior) },
      issues,
    };
    const report = inspectInfraHealth(state, Date.parse(now));
    expect(report.failed).toBe(true);
    expect(report.summary).toContain(`D1 report sampled at: ${at}`);
    expect(report.summary).toContain(`Scheduled R2 heartbeat completedAt in that report: ${prior}`);
    expect(report.summary).toContain(`D1 report issues: ${issues.join(', ')}.`);
    expect(inspectQueueHealth(queues)).toMatchObject({
      failed: false,
      summary: expect.stringContaining('Current run DLQ issues: none.'),
    });
  });
  it('keeps current DLQ failures visible alongside a healthy D1 report', () => {
    expect(inspectInfraHealth(healthy, NOW)).toMatchObject({
      failed: false,
      summary: expect.stringContaining('D1 report issues: none.'),
    });
    expect(inspectQueueHealth([{ ...queues[0], backlog: 1 }, ...queues.slice(1)])).toMatchObject({
      failed: true,
      summary: expect.stringContaining('Current run DLQ issues: dlq-backlog.'),
    });
  });
  it.each([
    undefined,
    null,
    {},
    { completedAt: NOW },
    { source: 'r2-resource-step', completedAt: null },
    { source: 'r2-resource-step', completedAt: Number.MAX_SAFE_INTEGER },
  ])(
    'labels missing or unusable heartbeat times as unknown without changing the D1 result',
    (resourceWorkflow) => {
      const report = inspectInfraHealth({ ...healthy, resourceWorkflow }, NOW);
      expect(report.failed).toBe(false);
      expect(report.summary).toContain(
        'Scheduled R2 heartbeat completedAt in that report: unknown',
      );
    },
  );
  it('keeps notification backlog distinct from purchase fulfillment and rejects unknown/stale outbox state', () => {
    expect(inspectBillingOutbox({ pending: 0, oldest_at: null }, NOW).failed).toBe(false);
    expect(
      inspectBillingOutbox(
        { pending: 2, oldest_at: new Date(NOW - 2 * 3600000).toISOString() },
        NOW,
      ).failed,
    ).toBe(true);
    expect(
      inspectBillingOutbox({ pending: 1, oldest_at: new Date(NOW).toISOString() }, NOW).failed,
    ).toBe(false);
    for (const row of [
      null,
      { pending: -1 },
      { pending: 1, oldest_at: null },
      { pending: 1, oldest_at: 'bad' },
    ])
      expect(() => inspectBillingOutbox(row, NOW)).toThrow();
  });
  it('uses only database lookup and SELECT, and never includes API error bodies in failures', async () => {
    const calls = [];
    const report = { ...healthy, at: Date.now() };
    const fetcher = async (url, init) => {
      calls.push({ url, init });
      return Response.json({
        success: true,
        result:
          calls.length === 3
            ? [{ success: true, results: [{ pending: 0, oldest_at: null }] }]
            : calls.length === 1
              ? [{ name: 'offside-production', uuid: 'test-db' }]
              : [{ success: true, results: [{ value: JSON.stringify(report) }] }],
      });
    };
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await checkProduction(
        { CLOUDFLARE_ACCOUNT_ID: 'test-account', CLOUDFLARE_API_TOKEN: 'never-print-token' },
        fetcher,
      );
      expect(calls).toHaveLength(3);
      expect(JSON.parse(calls[1].init.body).sql).toBe(
        "SELECT value FROM app_meta WHERE key='cron:infra-health:last'",
      );
      expect(log.mock.calls.flat().join('')).not.toContain('never-print-token');
      await expect(
        checkProduction(
          { CLOUDFLARE_ACCOUNT_ID: 'test', CLOUDFLARE_API_TOKEN: 'token' },
          async () => new Response('private-api-body', { status: 403 }),
        ),
      ).rejects.toThrow('HTTP 403');
    } finally {
      log.mockRestore();
    }
  });
});
