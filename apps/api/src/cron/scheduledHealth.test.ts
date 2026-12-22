import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { DAILY_META_KEY } from './daily.js';
import { recordOverload } from '../status/pressure.js';
import { INFRA_HEALTH_META_KEY, runInfraHealth } from './infraHealth.js';

vi.mock('./workflowHealth.js', () => ({
  readWorkflowHealth: vi.fn(async (at: number) => ({
    observation: { at, completedAt: at, conclusion: 'success' },
    issues: [],
  })),
}));

vi.mock('../seasonSchedule.js', async (original) => ({
  ...(await original<typeof import('../seasonSchedule.js')>()),
  loadSeasonSchedule: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./dailyRunner.js', async (original) => ({
  ...(await original<typeof import('./dailyRunner.js')>()),
  runDailyTick: vi.fn().mockResolvedValue({ status: 'complete' }),
}));
import { loadSeasonSchedule } from '../seasonSchedule.js';
import { runDailyTick } from './dailyRunner.js';
import worker from '../index.js';

const NOW = Date.parse('2026-10-17T19:01:30.000Z');
let ctx: TestD1;
beforeAll(async () => {
  ctx = await createTestD1();
});
afterAll(async () => {
  vi.useRealTimers();
  await ctx.dispose();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  await ctx.env.OPS_DB!.prepare('DELETE FROM d1_overloads').run();
  await ctx.env.DB.prepare('DELETE FROM app_meta WHERE key IN (?,?)')
    .bind(DAILY_META_KEY, INFRA_HEALTH_META_KEY)
    .run();
});

it('a delayed scheduled tick does not classify an already completed daily job as a future/stale job', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  await ctx.env.DB.prepare('INSERT INTO app_meta(key,value) VALUES (?,?)')
    .bind(DAILY_META_KEY, JSON.stringify({ level: 'info', ts: new Date(NOW).toISOString() }))
    .run();
  await worker.scheduled(
    { cron: '0 19 * * *', scheduledTime: NOW - 90_000, noRetry: () => {} },
    { ...ctx.env, ENVIRONMENT: 'production' },
  );
  const row = await ctx.env.DB.prepare('SELECT value FROM app_meta WHERE key=?')
    .bind(INFRA_HEALTH_META_KEY)
    .first<{ value: string }>();
  const report = JSON.parse(row!.value) as { at: number; issues: string[] };
  expect(report.issues).not.toContain('daily-job-missing-or-stale');
  expect(report.at).toBe(NOW);
});

it('the daily trigger refreshes a same-hour stale report after actual completion', async () => {
  await ctx.env.DB.prepare('INSERT INTO app_meta(key,value) VALUES (?,?)')
    .bind(DAILY_META_KEY, JSON.stringify({ level: 'info', ts: new Date(NOW).toISOString() }))
    .run();
  await ctx.env.DB.prepare('INSERT INTO app_meta(key,value) VALUES (?,?)')
    .bind(
      INFRA_HEALTH_META_KEY,
      JSON.stringify({ at: NOW - 30_000, samples: [], issues: ['daily-job-missing-or-stale'] }),
    )
    .run();
  await worker.scheduled(
    { cron: '0 19 * * *', scheduledTime: NOW - 90_000, noRetry: () => {} },
    { ...ctx.env, ENVIRONMENT: 'production' },
  );
  const row = await ctx.env.DB.prepare('SELECT value FROM app_meta WHERE key=?')
    .bind(INFRA_HEALTH_META_KEY)
    .first<{ value: string }>();
  const report = JSON.parse(row!.value) as { at: number; issues: string[] };
  expect(report.issues).not.toContain('daily-job-missing-or-stale');
  expect(report.at).toBe(NOW);
});

it('defers the five-minute tick after a wrapped D1 overload and resumes on the next tick', async () => {
  const cron = { cron: '*/5 * * * *', scheduledTime: NOW, noRetry: () => {} };
  vi.mocked(runDailyTick).mockClear();
  vi.mocked(loadSeasonSchedule).mockRejectedValueOnce(
    new Error('Failed query', {
      cause: new Error('D1 DB is overloaded. Requests queued for too long.'),
    }),
  );
  await worker.scheduled(cron, ctx.env);
  expect(runDailyTick).not.toHaveBeenCalled();
  expect(
    await ctx.env
      .OPS_DB!.prepare(
        "SELECT failures FROM d1_overloads WHERE scope='cron' AND operation='season-schedule' AND cause='queue'",
      )
      .first('failures'),
  ).toBe(1);
  await worker.scheduled({ ...cron, scheduledTime: NOW + 300_000 }, ctx.env);
  expect(runDailyTick).toHaveBeenCalledOnce();
});

it('defers the daily trigger when the season schedule hits D1 overload', async () => {
  vi.mocked(runDailyTick).mockClear();
  vi.mocked(loadSeasonSchedule).mockRejectedValueOnce(new Error('D1 DB is overloaded'));
  await worker.scheduled({ cron: '0 19 * * *', scheduledTime: NOW, noRetry: () => {} }, ctx.env);
  expect(runDailyTick).not.toHaveBeenCalled();
});

it('surfaces overloads until the next clean hour', async () => {
  const env = { ...ctx.env, ENVIRONMENT: 'production' };
  await recordOverload(ctx.env.OPS_DB, 'api', '/v1/owner-team', 'resources', NOW - 1000);
  expect((await runInfraHealth(env, NOW))?.issues).toContain('d1-overload-detected');
  expect((await runInfraHealth(env, NOW + 3700000))?.issues).not.toContain('d1-overload-detected');
});
