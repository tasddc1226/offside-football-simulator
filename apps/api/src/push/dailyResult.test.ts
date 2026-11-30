import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dailyRuns, appMeta } from '../db/schema.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { issueCookie, issueGoogleCookie } from '../test/http.js';
import { addAppPushDevice } from '../test/push.js';
import { dailyFinalKey } from '../db/repos/daily.js';
import { queueDailyResultPush } from './dailyResult.js';
import { pushText } from './text.js';
import { dailyPushText } from '../i18n/ko/dailyPush.js';

// T-11-865d 오늘의 커리어 아침 결과 푸시.
const NOW = Date.parse('2026-12-01T23:05:00.000Z'); // KST 12월 2일 8:05
const DAY = '2026-12-01';
let ctx: TestD1;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  ctx = await createTestD1();
  Object.assign(ctx.env, {
    ENVIRONMENT: 'production',
    PERSONAL_PUSH_ENABLED: '1',
    DAILY_PUSH_ENABLED: '1',
  });
});
afterEach(async () => {
  vi.useRealTimers();
  await ctx.dispose();
});

const rows = async () =>
  (
    await ctx.env.DB.prepare('SELECT profile_id, title, body, source_key FROM notifications').all<{
      profile_id: string;
      title: string;
      body: string;
      source_key: string;
    }>()
  ).results;
let n = 0;
const run = (profileId: string, score: number, linked = 1, status = 'verified') =>
  ctx.db.insert(dailyRuns).values({
    day: DAY,
    profileId,
    runId: `dly_${++n}`,
    status,
    rev: 2,
    score,
    linked,
    startedAt: '2026-12-01T01:00:00.000Z',
    finishedAt: `2026-12-01T0${n}:00:00.000Z`,
  });
const finalize = () =>
  ctx.db.insert(appMeta).values({ key: dailyFinalKey(DAY), value: '2026-12-01T16:00:00.000Z' });

describe('T-11-865d 오늘의 커리어 아침 결과 푸시', () => {
  it('어제 확정된 판의 로그인 구단주에게 순위표 순서로 "N명 중 M위"를 하루 한 번 쌓는다', async () => {
    const a = await issueGoogleCookie(ctx);
    const b = await issueGoogleCookie(ctx);
    const quiet = await issueGoogleCookie(ctx); // 앱 기기 없음
    const anon = await issueCookie(ctx);
    for (const p of [a, b, anon]) await addAppPushDevice(ctx, p.profileId);
    await run(a.profileId, 900);
    await run(b.profileId, 1500);
    await run(quiet.profileId, 1200);
    await run(anon.profileId, 9000, 0);
    // 확정 전에는 쌓지 않는다.
    expect(await queueDailyResultPush(ctx.env, NOW)).toEqual({ created: 0 });
    await finalize();
    expect(await queueDailyResultPush(ctx.env, NOW)).toEqual({ created: 2 });
    expect(await queueDailyResultPush(ctx.env, NOW + 300_000)).toEqual({ created: 0 });
    const got = Object.fromEntries((await rows()).map((r) => [r.profile_id, r]));
    expect(Object.keys(got).sort()).toEqual([a.profileId, b.profileId].sort());
    expect(got[b.profileId]).toMatchObject({
      title: dailyPushText.title,
      body: '3명 중 1위였어요. 오늘 새 선수가 나왔어요.',
      source_key: `daily-result:${DAY}:${b.profileId}`,
    });
    expect(got[a.profileId]!.body).toBe('3명 중 3위였어요. 오늘 새 선수가 나왔어요.');
    // 언어별로 숫자 자리를 옮긴다.
    expect(pushText(got[a.profileId]!.body, 'en')).toBe(
      'You placed 3 of 3. A new player is ready today.',
    );
    expect(pushText(dailyPushText.title, 'ja')).toBe('昨日の今日のキャリアの結果が出ました');
  });

  it('8시대가 아니거나 꺼져 있으면 쌓지 않는다', async () => {
    const a = await issueGoogleCookie(ctx);
    await addAppPushDevice(ctx, a.profileId);
    await run(a.profileId, 900);
    await finalize();
    expect(await queueDailyResultPush(ctx.env, NOW + 3600_000)).toEqual({ created: 0 });
    Object.assign(ctx.env, { DAILY_PUSH_ENABLED: undefined });
    expect(await queueDailyResultPush(ctx.env, NOW)).toEqual({ created: 0 });
    expect(await rows()).toEqual([]);
  });
});
