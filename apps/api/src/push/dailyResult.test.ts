import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dailyRuns, appMeta } from '../db/schema.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { issueCookie, issueGoogleCookie } from '../test/http.js';
import { addAppPushDevice } from '../test/push.js';
import { dailyFinalKey } from '../db/repos/daily.js';
import { queueDailyResultPush } from './dailyResult.js';
import { queueAttendanceReminders } from './attendanceReminder.js';
import { runPersonalPush } from './personal.js';
import { pushText } from './text.js';
import { dailyPushText } from '../i18n/ko/dailyPush.js';

// T-11-865d 오늘의 커리어 아침 결과 푸시.
const NOW = Date.parse('2026-12-02T00:05:00.000Z'); // KST 12월 2일 9:05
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
const transport = () =>
  vi.fn(async (_url: string | URL | Request, init?: RequestInit) =>
    Response.json({
      data: JSON.parse(String(init?.body)).map((_: unknown, i: number) => ({
        status: 'ok',
        id: `ticket_${i}`,
      })),
    }),
  );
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
    expect(pushText(dailyPushText.title, 'ja')).toBe('昨日の「今日のキャリア」の結果が出ました');
    // 천 단위 쉼표가 붙은 숫자도 옮긴다.
    expect(pushText('1,234명 중 37위였어요. 오늘 새 선수가 나왔어요.', 'en')).toBe(
      'You placed 37 of 1,234. A new player is ready today.',
    );
  });

  it('9시대가 아니거나 꺼져 있으면 쌓지 않는다', async () => {
    const a = await issueGoogleCookie(ctx);
    await addAppPushDevice(ctx, a.profileId);
    await run(a.profileId, 900);
    await finalize();
    expect(await queueDailyResultPush(ctx.env, NOW + 3600_000)).toEqual({ created: 0 });
    Object.assign(ctx.env, { DAILY_PUSH_ENABLED: undefined });
    expect(await queueDailyResultPush(ctx.env, NOW)).toEqual({ created: 0 });
    expect(await rows()).toEqual([]);
  });

  it('커리어를 하던 사람에게도 실제로 보내고, 저녁 출석 독려를 막지 않는다', async () => {
    const a = await issueGoogleCookie(ctx);
    await addAppPushDevice(ctx, a.profileId);
    await ctx.env.DB.prepare(
      "INSERT INTO career_activity (profile_id, state, last_active_at, lang) VALUES (?, 'active', ?, 'ko')",
    )
      .bind(a.profileId, '2026-12-01T12:00:00.000Z')
      .run();
    await run(a.profileId, 900);
    await finalize();
    expect(await queueDailyResultPush(ctx.env, NOW)).toEqual({ created: 1 });
    const send = transport();
    await runPersonalPush(ctx.env, NOW, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(send.mock.calls[0]![1]!.body))[0]).toMatchObject({
      title: dailyPushText.title,
      body: '1명 중 1위였어요. 오늘 새 선수가 나왔어요.',
    });
    // 같은 날 19시대 출석 독려는 그대로 쌓인다(결과 알림은 하루 하나 셈에 들지 않는다).
    const evening = Date.parse('2026-12-02T10:05:00.000Z');
    vi.setSystemTime(evening);
    Object.assign(ctx.env, { ATTENDANCE_REMINDER_ENABLED: '1' });
    expect(await queueAttendanceReminders(ctx.env, evening)).toEqual({ created: 1 });
  });
});
