import { ENGINE_REV } from '@offside/game/engine-rev';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dailyChallenges } from '../db/schema.js';
import { dailyPushText as en } from '../i18n/en/dailyPush.js';
import { dailyPushText as ko } from '../i18n/ko/dailyPush.js';
import { createTestD1, type TestD1 } from '../test/d1.js';
import { issueCookie, issueGoogleCookie } from '../test/http.js';
import { addAppPushDevice } from '../test/push.js';
import { queueAttendanceReminders } from './attendanceReminder.js';
import { queueDailyResume } from './dailyResume.js';
import { runPersonalPush } from './personal.js';

// T-11-970 오늘의 커리어 '이어 하기' 푸시.
const DAY = '2026-12-17';
const NOW = Date.parse('2026-12-17T11:00:00.000Z'); // KST 20:00
const at = (kst: string) => new Date(`${DAY}T${kst}:00+09:00`).toISOString();
let ctx: TestD1;
let me: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  ctx = await createTestD1();
  Object.assign(ctx.env, {
    ENVIRONMENT: 'production',
    PERSONAL_PUSH_ENABLED: '1',
    ATTENDANCE_REMINDER_ENABLED: '1',
    DAILY_RESUME_PUSH_ENABLED: '1',
  });
  await ctx.db.insert(dailyChallenges).values({
    day: DAY,
    seed: 1,
    engineRev: ENGINE_REV,
    balV: 0,
    csV: 0,
    specJson: '{}',
    createdAt: at('00:00'),
  });
  // 익명 프로필도 받는다(로그인하지 않아도 도전할 수 있다).
  me = (await issueCookie(ctx)).profileId;
  await addAppPushDevice(ctx, me);
});
afterEach(async () => {
  vi.useRealTimers();
  await ctx.dispose();
});

const run = (profileId: string, o: Record<string, unknown> = {}) => {
  const r = {
    day: DAY,
    profile_id: profileId,
    run_id: `dly_${profileId}`,
    status: 'started',
    rev: ENGINE_REV,
    linked: 0,
    started_at: at('12:00'),
    channel: 'app',
    ...o,
  };
  return ctx.env.DB.prepare(
    `INSERT OR REPLACE INTO daily_runs (${Object.keys(r).join(', ')}) VALUES (${Object.keys(r)
      .map(() => '?')
      .join(', ')})`,
  )
    .bind(...Object.values(r))
    .run();
};
const rows = async (table: string) =>
  (await ctx.env.DB.prepare(`SELECT * FROM ${table}`).all<Record<string, unknown>>()).results;
const transport = () =>
  vi.fn(async (_url: string | URL | Request, init?: RequestInit) =>
    Response.json({
      data: JSON.parse(String(init?.body)).map((_: unknown, i: number) => ({
        status: 'ok',
        id: `ticket_${i}`,
      })),
    }),
  );
const sent = (t: ReturnType<typeof transport>) => JSON.parse(String(t.mock.calls[0]![1]!.body))[0];
const nudge = (profileId: string, createdAt: string) =>
  ctx.env.DB.prepare(
    `INSERT INTO notifications (id, profile_id, source_key, kind, topic, title, body, target_json, created_at, expires_at)
     VALUES ('ntf_x', ?, 'daily-result:x', 'return', 'attendance', 't', 'b', '{}', ?, ?)`,
  )
    .bind(profileId, createdAt, at('23:59'))
    .run();

describe('T-11-970 이어 하기 푸시', () => {
  it('20시대에 못 끝낸 사람에게 한 번 쌓아 그 시간에 보내고, 하루에 다시 쌓지 않는다', async () => {
    await run(me);
    expect(await queueDailyResume(ctx.env, NOW)).toEqual({ created: 1 });
    expect(await queueDailyResume(ctx.env, NOW + 300_000)).toEqual({ created: 0 });
    expect((await rows('notifications'))[0]).toMatchObject({
      source_key: `daily-resume:${DAY}:${me}`,
      kind: 'return',
      topic: 'attendance',
      title: ko.resumeTitle,
      body: ko.resumeBody,
    });
    expect((await rows('push_deliveries'))[0]).toMatchObject({ expires_at: at('21:00') });
    const t = transport();
    await runPersonalPush(ctx.env, NOW, t);
    expect(t).toHaveBeenCalledTimes(1);
    expect(sent(t)).toMatchObject({
      title: ko.resumeTitle,
      data: { campaign: 'daily_resume', reminderStage: 1, target: { screen: 'home' } },
    });
  });

  it('받는 사람의 언어로 보낸다', async () => {
    await run(me);
    await ctx.env.DB.prepare(
      `INSERT INTO career_activity (profile_id, state, last_active_at, lang) VALUES (?, 'active', ?, 'en')`,
    )
      .bind(me, at('12:00'))
      .run();
    await queueDailyResume(ctx.env, NOW);
    const t = transport();
    await runPersonalPush(ctx.env, NOW, t);
    expect(sent(t)).toMatchObject({ title: en.resumeTitle, body: en.resumeBody });
  });

  it('20시대가 아니거나 꺼져 있으면 쌓지 않는다', async () => {
    await run(me);
    for (const kst of ['19:55', '21:00'])
      expect(await queueDailyResume(ctx.env, Date.parse(at(kst)))).toEqual({ created: 0 });
    for (const off of [{ DAILY_RESUME_PUSH_ENABLED: '0' }, { ENVIRONMENT: 'staging' as const }])
      expect(await queueDailyResume({ ...ctx.env, ...off }, NOW)).toEqual({ created: 0 });
  });

  it.each([
    ['끝낸 판', { status: 'finished', score: 10 }],
    ['웹에서 시작한 판(앱에 저널이 없다)', { channel: 'web' }],
    ['시작한 곳을 모르는 옛 판', { channel: null }],
    ['엔진 판이 바뀐 판', { rev: ENGINE_REV - 1 }],
    ['방금 시작한 판', { started_at: at('19:30') }],
    ['방금까지 뛴 판', { progress_at: at('19:30'), last_season: 4 }],
  ])('%s은 보내지 않는다', async (_name, o) => {
    await run(me, o);
    expect(await queueDailyResume(ctx.env, NOW)).toEqual({ created: 0 });
  });

  it('알림을 껐거나, 오늘 다른 독려를 받았거나, 기기가 오래됐으면 보내지 않는다', async () => {
    await run(me);
    await nudge(me, at('09:00'));
    expect(await queueDailyResume(ctx.env, NOW)).toEqual({ created: 0 });
    await ctx.env.DB.prepare('DELETE FROM notifications').run();
    await ctx.env.DB.prepare('UPDATE push_devices SET updated_at = ?')
      .bind(new Date(NOW - 15 * 86400_000).toISOString())
      .run();
    expect(await queueDailyResume(ctx.env, NOW)).toEqual({ created: 0 });
    await ctx.env.DB.prepare('DELETE FROM push_devices').run();
    expect(await queueDailyResume(ctx.env, NOW)).toEqual({ created: 0 });
  });

  it('쌓은 뒤 보내기 전에 더 뛰었거나 끝냈으면 보내지 않는다', async () => {
    await run(me);
    await queueDailyResume(ctx.env, NOW);
    await run(me, { progress_at: new Date(NOW + 1000).toISOString(), last_season: 5 });
    const t = transport();
    await runPersonalPush(ctx.env, NOW + 2000, t);
    expect(t).not.toHaveBeenCalled();
  });

  it('알림 받기(출석 독려 주제)를 끄면 보내지 않는다', async () => {
    await run(me);
    await ctx.env.DB.prepare(
      'INSERT INTO push_preferences (profile_id, topic_attendance) VALUES (?, 0)',
    )
      .bind(me)
      .run();
    expect(await queueDailyResume(ctx.env, NOW)).toEqual({ created: 0 });
  });

  it('출석 독려(19시대)는 이 푸시를 받을 사람만 비켜 가고, 꺼져 있으면 그대로 보낸다', async () => {
    const waiting = (await issueGoogleCookie(ctx)).profileId;
    const other = (await issueGoogleCookie(ctx)).profileId;
    await addAppPushDevice(ctx, waiting);
    await addAppPushDevice(ctx, other);
    await run(waiting);
    await run(other, { status: 'finished', score: 10 });
    const seven = Date.parse(at('19:05'));
    // 지금 뛰는 중이면 20시 푸시를 못 받을 수 있으니 출석 독려를 막지 않는다.
    await run(waiting, { progress_at: at('18:50'), last_season: 2 });
    expect(await queueAttendanceReminders(ctx.env, seven)).toEqual({ created: 2 });
    await ctx.env.DB.prepare('DELETE FROM notifications').run();
    await run(waiting);
    expect(await queueAttendanceReminders(ctx.env, seven)).toEqual({ created: 1 });
    expect((await rows('notifications')).map((n) => n.profile_id)).toEqual([other]);
    expect(await queueDailyResume(ctx.env, NOW)).toEqual({ created: 1 });
    // 사람마다 그날 독려는 하나다.
    const by = (await rows('notifications')).map((n) => n.profile_id);
    expect(new Set(by).size).toBe(by.length);
    await ctx.env.DB.prepare('DELETE FROM notifications').run();
    expect(
      await queueAttendanceReminders({ ...ctx.env, DAILY_RESUME_PUSH_ENABLED: '0' }, seven),
    ).toEqual({ created: 2 });
  });

  it('19시대에 비켜 간 뒤 이어 하기를 못 받게 된 사람에게는 20시대에 출석 독려를 대신 보낸다', async () => {
    const [finished, playing, waiting, attended] = (await Promise.all(
      Array.from({ length: 4 }, async () => {
        const id = (await issueGoogleCookie(ctx)).profileId;
        await addAppPushDevice(ctx, id);
        await run(id);
        return id;
      }),
    )) as [string, string, string, string];
    // 오늘 판과 상관없이 19시대에 받지 않은 사람(늦게 기기를 등록)은 20시대 후보가 아니다.
    const late = (await issueGoogleCookie(ctx)).profileId;
    const seven = Date.parse(at('19:05'));
    expect(await queueAttendanceReminders(ctx.env, seven)).toEqual({ created: 0 });
    await addAppPushDevice(ctx, late);
    await run(finished, { status: 'finished', score: 10 });
    await run(playing, { progress_at: at('19:58'), last_season: 3 });
    await run(attended, { status: 'finished', score: 9 });
    await ctx.env.DB.prepare(
      `INSERT INTO owner_attendance (profile_id, stamps, streak, best_streak, last_day, grace_week, claim_id, updated_at)
       VALUES (?, 1, 1, 1, ?, NULL, 'claim', ?)`,
    )
      .bind(attended, DAY, at('19:30'))
      .run();
    expect(
      await queueAttendanceReminders({ ...ctx.env, DAILY_RESUME_PUSH_ENABLED: '0' }, NOW),
    ).toEqual({ created: 0 });
    expect(await queueAttendanceReminders(ctx.env, NOW)).toEqual({ created: 2 });
    expect(await queueDailyResume(ctx.env, NOW)).toEqual({ created: 1 });
    expect(await queueAttendanceReminders(ctx.env, NOW + 300_000)).toEqual({ created: 0 });
    expect(await queueAttendanceReminders(ctx.env, Date.parse(at('21:00')))).toEqual({
      created: 0,
    });
    expect(
      Object.fromEntries((await rows('notifications')).map((n) => [n.profile_id, n.source_key])),
    ).toEqual({
      [finished]: `attendance-reminder:${DAY}:${finished}`,
      [playing]: `attendance-reminder:${DAY}:${playing}`,
      [waiting]: `daily-resume:${DAY}:${waiting}`,
    });
    const t = transport();
    await runPersonalPush(ctx.env, NOW, t);
    expect(JSON.parse(String(t.mock.calls[0]![1]!.body))).toHaveLength(3);
  });

  it('19시대에 쌓아 남은 출석 독려는 20시대에 보내지 않는다', async () => {
    const id = (await issueGoogleCookie(ctx)).profileId;
    await addAppPushDevice(ctx, id);
    expect(await queueAttendanceReminders(ctx.env, Date.parse(at('19:55')))).toEqual({
      created: 1,
    });
    const t = transport();
    await runPersonalPush(ctx.env, NOW, t);
    expect(t).not.toHaveBeenCalled();
  });
});
