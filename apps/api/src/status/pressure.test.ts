import { afterEach, expect, it, vi } from 'vitest';
import { noteSlowWork, recordOverload, SLOW_WORK_MS, startWork } from './pressure.js';

const NOW = Date.parse('2027-01-01T01:00:00.000Z');
afterEach(() => vi.restoreAllMocks());

it('T-11-1012 과부하 로그에 직전 1분 안에 끝난 느린 작업과 지금 도는 작업을 함께 남긴다', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const last = () => JSON.parse(String(warn.mock.calls.at(-1)![0])) as Record<string, unknown>;

  noteSlowWork('cron', 'runCup', NOW - 120_000, NOW - 90_000); // 1분보다 먼저 끝남
  noteSlowWork('cron', 'runDailyTick', NOW - 9_000, NOW - 2_000);
  noteSlowWork('api', '/v1/teams', NOW - 1_000, NOW - 1_000 + SLOW_WORK_MS - 1); // 느리지 않음
  const end = startWork('queue', 'offside-push-production', NOW - 3_000);
  await recordOverload(undefined, 'api', '/v1/owner-team', 'queue', NOW);
  expect(last()).toEqual({
    job: 'd1-overload',
    scope: 'api',
    operation: '/v1/owner-team',
    cause: 'queue',
    recent: [{ scope: 'cron', name: 'runDailyTick', ms: 7_000, ago: 2_000 }],
    running: [{ scope: 'queue', name: 'offside-push-production', ms: 3_000 }],
  });

  expect(end(NOW + 1_000)).toBe(4_000);
  await recordOverload(undefined, 'api', '/v1/owner-team', 'queue', NOW + 1_000);
  expect(last()).toMatchObject({
    recent: [
      { name: 'runDailyTick', ago: 3_000 },
      { scope: 'queue', name: 'offside-push-production', ms: 4_000, ago: 0 },
    ],
    running: [],
  });
});

it('느린 작업이 많아도 최근 10개만 남긴다', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const at = NOW + 600_000;
  for (let i = 0; i < 15; i++) noteSlowWork('api', `/r${i}`, at - 5_000, at - 1_000);
  await recordOverload(undefined, 'cron', 'backup', 'queue', at);
  const { recent } = JSON.parse(String(warn.mock.calls.at(-1)![0])) as {
    recent: { name: string }[];
  };
  expect(recent.map((w) => w.name)).toEqual(Array.from({ length: 10 }, (_, i) => `/r${i + 5}`));
});
