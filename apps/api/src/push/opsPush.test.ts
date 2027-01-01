import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestD1, type TestD1 } from '../test/d1.js';
import {
  ADMIN_EMAIL,
  callJson,
  issueAdminCookie,
  issueCookie,
  issueGoogleCookie,
} from '../test/http.js';
import { addAppPushDevice } from '../test/push.js';
import { OPS_PUSH_CHUNK } from '@offside/contracts';
import { applySeasonSchedule } from '@offside/contracts/service-seasons';
import { opsPushText } from '../i18n/ko/opsPush.js';
import { saveSeasonSchedule } from '../seasonSchedule.js';
import { getPushPerformance } from '../db/repos/pushPerformance.js';
import { fanoutNewsEvent, newsPushStatements } from './enqueue.js';
import { runOpsPush } from './opsPush.js';
import { queueAttendanceReminders } from './attendanceReminder.js';
import { runPersonalPush } from './personal.js';
import { measureRetention } from './retention.js';
import { localizeNotification, pushText } from './text.js';

// T-11-851 운영자가 날을 정해 한 번 보내는 푸시.
const NOW = Date.parse('2026-12-04T00:05:00.000Z'); // KST 12-04 09:05
const DAY = 86400_000;
let ctx: TestD1;
let baseEnv: TestD1['env']['ENVIRONMENT'];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  ctx = await createTestD1();
  baseEnv = ctx.env.ENVIRONMENT;
  Object.assign(ctx.env, { ENVIRONMENT: 'production', PERSONAL_PUSH_ENABLED: '1' });
});
afterEach(async () => {
  vi.useRealTimers();
  await ctx.dispose();
});

const sql = (q: string, ...v: unknown[]) =>
  ctx.env.DB.prepare(q)
    .bind(...v)
    .run();
const rows = async (table: string) =>
  (await ctx.env.DB.prepare(`SELECT * FROM ${table}`).all<Record<string, unknown>>()).results;
const team = (profileId: string, season: number, filled: number) =>
  sql(
    `INSERT INTO owner_teams (id, profile_id, season, name, formation, slots_json, filled, ovr, created_at, updated_at)
     VALUES (?, ?, ?, 'FC', '4-4-2', '[]', ?, 80, ?, ?)`,
    `tm_${profileId}_${season}`,
    profileId,
    season,
    filled,
    new Date(NOW).toISOString(),
    new Date(NOW).toISOString(),
  );
const transport = () =>
  vi.fn(async (_url: string | URL | Request, init?: RequestInit) =>
    Response.json({
      data: JSON.parse(String(init?.body)).map((_: unknown, i: number) => ({
        status: 'ok',
        id: `t${i}`,
      })),
    }),
  );
const sentTitles = (send: ReturnType<typeof transport>) =>
  send.mock.calls.flatMap(([, init]) =>
    JSON.parse(String(init?.body)).map((m: { title: string }) => m.title),
  );

describe('league3Entry', () => {
  it('자격을 갖추고 아직 신청하지 않은 로그인 구단주에게만 쌓고, 다시 불러도 한 번이다', async () => {
    const yes = await issueGoogleCookie(ctx);
    const entered = await issueGoogleCookie(ctx);
    const short = await issueGoogleCookie(ctx);
    const anon = await issueCookie(ctx);
    for (const p of [yes, entered, short, anon]) await addAppPushDevice(ctx, p.profileId);
    await team(yes.profileId, 2, 8);
    await team(entered.profileId, 2, 11);
    await team(short.profileId, 2, 7);
    await team(anon.profileId, 2, 11);
    await sql(
      `INSERT INTO league_entries (season, profile_id, status, created_at, updated_at) VALUES (3, ?, 'active', ?, ?)`,
      entered.profileId,
      new Date(NOW).toISOString(),
      new Date(NOW).toISOString(),
    );
    expect(await runOpsPush(ctx.env, { key: 'league3Entry', dryRun: true }, NOW)).toEqual({
      key: 'league3Entry',
      dryRun: true,
      created: 0,
      remaining: 1,
    });
    expect(await rows('notifications')).toHaveLength(0);
    expect(await runOpsPush(ctx.env, { key: 'league3Entry', dryRun: false }, NOW)).toMatchObject({
      created: 1,
      remaining: 0,
    });
    expect(
      await runOpsPush(ctx.env, { key: 'league3Entry', dryRun: false }, NOW + 60_000),
    ).toMatchObject({
      created: 0,
      remaining: 0,
    });
    const [n] = await rows('notifications');
    expect(n).toMatchObject({
      profile_id: yes.profileId,
      kind: 'team',
      topic: 'league',
      title: opsPushText.league3Entry.title,
      source_key: `ops:league3Entry:${yes.profileId}`,
    });
    expect(await rows('push_deliveries')).toHaveLength(1);
    const send = transport();
    await runPersonalPush(ctx.env, NOW, send);
    expect(sentTitles(send)).toEqual([opsPushText.league3Entry.title]);
  });

  it('쌓은 뒤 보내기 전에 신청했으면 보내지 않고, 철회 · 탈락한 사람은 다시 받는다', async () => {
    const later = await issueGoogleCookie(ctx);
    const withdrawn = await issueGoogleCookie(ctx);
    for (const p of [later, withdrawn]) {
      await addAppPushDevice(ctx, p.profileId);
      await team(p.profileId, 2, 11);
    }
    const at = new Date(NOW).toISOString();
    await sql(
      `INSERT INTO league_entries (season, profile_id, status, created_at, updated_at) VALUES (3, ?, 'withdrawn', ?, ?)`,
      withdrawn.profileId,
      at,
      at,
    );
    expect(await runOpsPush(ctx.env, { key: 'league3Entry', dryRun: false }, NOW)).toMatchObject({
      created: 2,
    });
    await sql(
      `INSERT INTO league_entries (season, profile_id, status, created_at, updated_at) VALUES (3, ?, 'active', ?, ?)`,
      later.profileId,
      at,
      at,
    );
    const send = transport();
    await runPersonalPush(ctx.env, NOW + 60_000, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1]!.body).toContain(opsPushText.league3Entry.title);
    const tokens = send.mock.calls.flatMap(([, init]) =>
      JSON.parse(String(init?.body)).map((m: { to: string }) => m.to),
    );
    expect(tokens).toHaveLength(1);
  });

  it('알림은 그날 자정에, 푸시는 그날 20시에 끝나고 20시가 지나면 쌓지 않는다', async () => {
    const p = await issueGoogleCookie(ctx);
    await addAppPushDevice(ctx, p.profileId);
    await team(p.profileId, 2, 11);
    const late = Date.parse('2026-12-04T10:00:00.000Z'); // KST 19:00
    await runOpsPush(ctx.env, { key: 'league3Entry', dryRun: false }, late);
    const [n] = await rows('notifications');
    expect(n!.expires_at).toBe('2026-12-04T15:00:00.000Z');
    const [d] = await rows('push_deliveries');
    expect(d!.expires_at).toBe('2026-12-04T11:00:00.000Z');
    const p2 = await issueGoogleCookie(ctx);
    await addAppPushDevice(ctx, p2.profileId);
    await team(p2.profileId, 2, 11);
    const night = Date.parse('2026-12-04T11:30:00.000Z'); // KST 20:30
    expect(await runOpsPush(ctx.env, { key: 'league3Entry', dryRun: false }, night)).toMatchObject({
      created: 0,
      remaining: 1,
    });
  });

  it('리그 알림을 끈 사람에게는 쌓지 않는다', async () => {
    const off = await issueGoogleCookie(ctx);
    await addAppPushDevice(ctx, off.profileId);
    await team(off.profileId, 2, 11);
    await sql(
      `INSERT INTO push_preferences (profile_id, topic_league) VALUES (?, 0)`,
      off.profileId,
    );
    expect((await runOpsPush(ctx.env, { key: 'league3Entry', dryRun: true }, NOW)).remaining).toBe(
      0,
    );
  });
});

describe('league3Comeback', () => {
  const visit = (profileId: string, daysAgo: number) =>
    sql(
      `UPDATE push_devices SET updated_at = ? WHERE profile_id = ?`,
      new Date(NOW - daysAgo * DAY).toISOString(),
      profileId,
    );
  /** 끝 두 글자를 정한 프로필(리텐션 비교군 = 끝 두 글자 < 0x1a). 익명 프로필 생성 한도를 피해 직접 넣는다. */
  let seq = 0;
  async function member(holdout = false) {
    const profileId = `prf_00000000-0000-4000-8000-0000000000${(seq++).toString(16).padStart(2, '0')}${holdout ? '05' : 'f0'}`;
    const at = new Date(NOW).toISOString();
    await sql(
      `INSERT INTO profiles (id, settings_json, created_at, last_seen_at) VALUES (?, '{}', ?, ?)`,
      profileId,
      at,
      at,
    );
    return { profileId };
  }

  it('리텐션 비교군 기간이 끝났으면 비교군도 받는다', async () => {
    const holdout = await member(true);
    await addAppPushDevice(ctx, holdout.profileId);
    await visit(holdout.profileId, 10);
    const ended = { ...ctx.env, RETENTION_HOLDOUT_UNTIL: new Date(NOW - DAY).toISOString() };
    expect((await runOpsPush(ended, { key: 'league3Comeback', dryRun: true }, NOW)).remaining).toBe(
      1,
    );
  });

  it('마지막 방문이 7~28일 전이고 비교군이 아닌 사람에게만 보낸다', async () => {
    const lapsed = await member();
    const recent = await member();
    const old = await member();
    const holdout = await member(true);
    for (const p of [lapsed, recent, old, holdout]) await addAppPushDevice(ctx, p.profileId);
    await visit(lapsed.profileId, 10);
    await visit(recent.profileId, 3);
    await visit(old.profileId, 29);
    await visit(holdout.profileId, 10);
    const env = { ...ctx.env, RETENTION_HOLDOUT_UNTIL: new Date(NOW + DAY).toISOString() };
    expect(await runOpsPush(env, { key: 'league3Comeback', dryRun: false }, NOW)).toMatchObject({
      created: 1,
      remaining: 0,
    });
    const [n] = await rows('notifications');
    expect(n).toMatchObject({ profile_id: lapsed.profileId, kind: 'return', topic: 'comeback' });
    const send = transport();
    await runPersonalPush(ctx.env, NOW, send);
    expect(sentTitles(send)).toEqual([opsPushText.league3Comeback.title]);
  });

  it('쌓은 뒤 보내기 전에 돌아왔으면 보내지 않는다', async () => {
    const p = await member();
    await addAppPushDevice(ctx, p.profileId);
    await visit(p.profileId, 10);
    await runOpsPush(ctx.env, { key: 'league3Comeback', dryRun: false }, NOW);
    await visit(p.profileId, -0.001);
    const send = transport();
    await runPersonalPush(ctx.env, NOW + 60_000, send);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('guildOpen', () => {
  const at = new Date(NOW).toISOString();
  const guild = () =>
    sql(
      `INSERT INTO guilds (id, name, name_key, code, emblem_json, lang, join_mode, created_at, last_active_at)
       VALUES ('gld_1', 'G', 'g', 'ABC123', '{}', 'ko', 'open', ?, ?)`,
      at,
      at,
    );

  it('길드에 안 든 로그인 구단주에게만 쌓고, 내 구단 화면을 열고, 다시 불러도 한 번이다', async () => {
    const yes = await issueGoogleCookie(ctx);
    const member = await issueGoogleCookie(ctx);
    const cooldown = await issueGoogleCookie(ctx);
    const noticeOff = await issueGoogleCookie(ctx);
    const stale = await issueGoogleCookie(ctx);
    const anon = await issueCookie(ctx);
    for (const p of [yes, member, cooldown, noticeOff, stale, anon])
      await addAppPushDevice(ctx, p.profileId);
    await guild();
    await sql(
      `INSERT INTO guild_members (profile_id, guild_id, role, joined_at, seen_at) VALUES (?, 'gld_1', 'leader', ?, ?)`,
      member.profileId,
      at,
      at,
    );
    await sql(
      `INSERT INTO guild_bans (profile_id, guild_id, until) VALUES (?, '*', ?)`,
      cooldown.profileId,
      new Date(NOW + DAY).toISOString(),
    );
    await sql(
      `INSERT INTO push_preferences (profile_id, notice) VALUES (?, 0)`,
      noticeOff.profileId,
    );
    await sql(
      `UPDATE push_devices SET updated_at = ? WHERE profile_id = ?`,
      new Date(NOW - 15 * DAY).toISOString(),
      stale.profileId,
    );
    expect(await runOpsPush(ctx.env, { key: 'guildOpen', dryRun: true }, NOW)).toEqual({
      key: 'guildOpen',
      dryRun: true,
      created: 0,
      remaining: 1,
    });
    expect(await runOpsPush(ctx.env, { key: 'guildOpen', dryRun: false }, NOW)).toMatchObject({
      created: 1,
      remaining: 0,
    });
    expect(
      await runOpsPush(ctx.env, { key: 'guildOpen', dryRun: false }, NOW + 60_000),
    ).toMatchObject({ created: 0, remaining: 0 });
    const [n] = await rows('notifications');
    expect(n).toMatchObject({
      profile_id: yes.profileId,
      kind: 'team',
      topic: null,
      title: opsPushText.guildOpen.title,
      source_key: `ops:guildOpen:${yes.profileId}`,
      expires_at: '2026-12-04T15:00:00.000Z',
    });
    expect(JSON.parse(String(n!.target_json))).toEqual({ type: 'screen', screen: 'owner' });
    const send = transport();
    await runPersonalPush(ctx.env, NOW, send);
    expect(sentTitles(send)).toEqual([opsPushText.guildOpen.title]);
  });

  it('쌓은 뒤 보내기 전에 길드에 들었거나 공지 알림을 껐으면 보내지 않는다', async () => {
    const joined = await issueGoogleCookie(ctx);
    const muted = await issueGoogleCookie(ctx);
    for (const p of [joined, muted]) await addAppPushDevice(ctx, p.profileId);
    expect(await runOpsPush(ctx.env, { key: 'guildOpen', dryRun: false }, NOW)).toMatchObject({
      created: 2,
    });
    await guild();
    await sql(
      `INSERT INTO guild_members (profile_id, guild_id, role, joined_at, seen_at) VALUES (?, 'gld_1', 'member', ?, ?)`,
      joined.profileId,
      at,
      at,
    );
    await sql(`INSERT INTO push_preferences (profile_id, notice) VALUES (?, 0)`, muted.profileId);
    const send = transport();
    await runPersonalPush(ctx.env, NOW + 60_000, send);
    expect(send).not.toHaveBeenCalled();
  });

  it('오늘 다른 독려를 받았어도 쌓는다(독려 하루 한 번 규칙과 따로다)', async () => {
    const p = await issueGoogleCookie(ctx);
    await addAppPushDevice(ctx, p.profileId);
    await sql(
      `INSERT INTO notifications (id, profile_id, source_key, kind, title, body, target_json, created_at, expires_at)
       VALUES ('ntf_r', ?, 'retention:x', 'return', 't', 'b', '{"type":"screen","screen":"home"}', ?, ?)`,
      p.profileId,
      at,
      new Date(NOW + DAY).toISOString(),
    );
    expect((await runOpsPush(ctx.env, { key: 'guildOpen', dryRun: true }, NOW)).remaining).toBe(1);
  });
});

describe('season3Comeback', () => {
  // T-11-986 시즌 3 개막 복귀 푸시. 개막 시각은 서버 시즌 일정에서만 읽는다(여기서는 2027-01-01 00:00 KST로 굳힌다).
  const OPEN = Date.parse('2026-12-31T15:00:00.000Z');
  const HOUR = 3600_000;
  const AT = OPEN + 9 * HOUR; // 09:00 KST
  const KEY = 'season3Comeback' as const;
  const iso = (time: number) => new Date(time).toISOString();
  const send = (time = AT) => runOpsPush(ctx.env, { key: KEY, dryRun: false }, time);
  const count = (time = AT) => runOpsPush(ctx.env, { key: KEY, dryRun: true }, time);
  let seq = 0;

  const schedule = (opensAt: number) =>
    saveSeasonSchedule(ctx.env.DB, [
      {
        id: 1,
        startsAt: '2026-10-05T15:00:00.000Z',
        endsAt: '2026-10-30T15:00:00.000Z',
        retireAt: 45,
      },
      { id: 2, startsAt: '2026-10-30T15:00:00.000Z', endsAt: iso(opensAt), retireAt: 46 },
      { id: 3, startsAt: iso(opensAt), endsAt: null, retireAt: 47 },
    ]);
  async function rules(values: Record<string, number>) {
    await sql(`DELETE FROM balance_versions`);
    await sql(
      `INSERT INTO balance_versions (status, values_json, note, created_at, updated_at, created_by, activated_at)
       VALUES ('active', ?1, '', ?2, ?2, 'test', ?2)`,
      JSON.stringify(values),
      iso(OPEN),
    );
  }
  /** 앱 기기가 있고 마지막 방문이 daysAgo일 전인 프로필. held면 비교군(끝에서 셋째 · 넷째 자리 < 1a). */
  async function member(daysAgo: number, held = false) {
    const id = (seq++).toString(16).padStart(4, '0');
    const profileId = `prf_00000000-0000-4000-8000-0000${id}${held ? '19' : '1a'}00`;
    await sql(
      `INSERT INTO profiles (id, settings_json, created_at, last_seen_at) VALUES (?1, '{}', ?2, ?2)`,
      profileId,
      iso(AT - 60 * DAY),
    );
    await addAppPushDevice(ctx, profileId);
    await sql(
      `UPDATE push_devices SET updated_at = ? WHERE profile_id = ?`,
      iso(AT - daysAgo * DAY),
      profileId,
    );
    return profileId;
  }
  /** 공지 글을 올리고 받는 사람까지 쓴다. 공지 푸시 대상 프로필을 돌려준다. */
  async function notice(time: number, author: string) {
    const now = iso(time);
    const id = `pst_${time}`;
    await ctx.env.DB.batch([
      ctx.env.DB.prepare(
        `INSERT INTO board_posts (id, board, author_profile_id, title, body, created_at, updated_at)
         VALUES (?1, 'notice', ?2, '시즌 3 개막', '본문', ?3, ?3)`,
      ).bind(id, author, now),
      ...newsPushStatements(ctx.env.DB, id, 'notice', now),
    ]);
    await fanoutNewsEvent(ctx.env.DB, id, 'notice', now);
    return (await rows('push_news_deliveries')).map((r) => r.profile_id);
  }
  const queued = async () =>
    (await rows('notifications')).filter((n) => n.kind === 'return').map((n) => n.profile_id);

  beforeEach(async () => {
    vi.setSystemTime(AT);
    await schedule(OPEN);
    await rules({ bigMoments: 1 });
  });
  afterEach(() => void applySeasonSchedule([]));

  it('7~30일 쉰 사람에게만 쌓는다: 알림을 끈 사람 · 오늘 독려를 받은 사람은 빼고, 홈을 열며, 20시에 끝난다', async () => {
    const lapsed = await member(10);
    const edge = await member(29);
    await member(6);
    await member(31);
    await sql(
      `INSERT INTO push_preferences (profile_id, topic_comeback) VALUES (?, 0)`,
      await member(12),
    );
    await sql(
      `INSERT INTO notifications (id, profile_id, source_key, kind, title, body, target_json, created_at, expires_at)
       VALUES ('ntf_other', ?, 'attendance-reminder:x', 'return', 't', 'b', '{}', ?, ?)`,
      await member(13),
      iso(AT - HOUR),
      iso(AT + DAY),
    );
    expect(await count()).toEqual({ key: KEY, dryRun: true, created: 0, remaining: 2 });
    expect(await rows('retention_pushes')).toHaveLength(0);
    expect(await send()).toEqual({ key: KEY, dryRun: false, created: 2, held: 0, remaining: 0 });
    const made = (await rows('notifications')).filter((n) => n.id !== 'ntf_other');
    expect(made.map((n) => n.profile_id).sort()).toEqual([lapsed, edge].sort());
    expect(made[0]).toMatchObject({
      kind: 'return',
      topic: 'comeback',
      target_json: JSON.stringify({ type: 'screen', screen: 'home' }),
      expires_at: iso(AT + 10 * DAY),
    });
    expect((await rows('push_deliveries')).map((d) => d.expires_at)).toEqual(
      Array(2).fill('2027-01-01T11:00:00.000Z'),
    );
    const push = transport();
    await runPersonalPush(ctx.env, AT, push);
    expect(sentTitles(push)).toEqual(Array(2).fill(opsPushText[KEY].title));
  });

  it('서버 시즌이 3이 아니거나, 개막 7일이 지났거나, 규칙이 꺼져 있거나, 20시가 지났으면 쌓지 않고 이유를 준다', async () => {
    await member(10);
    // 이 아이솔레이트가 옛 일정(1월 1일 개막)을 기억해도 DB의 늦춰진 일정을 따른다.
    await schedule(OPEN + 2 * DAY);
    applySeasonSchedule([]);
    expect(await count()).toMatchObject({ remaining: 1, blocked: 'season' });
    expect(await send()).toMatchObject({ created: 0, blocked: 'season' });
    await schedule(OPEN);
    expect(await send(OPEN - 5 * 60_000)).toMatchObject({ created: 0, blocked: 'season' });
    expect(await send(OPEN + 7 * DAY)).toMatchObject({ created: 0, blocked: 'season' });
    await rules({ bigMoments: 0 });
    expect(await send()).toMatchObject({ created: 0, blocked: 'rules' });
    await rules({});
    expect(await send()).toMatchObject({ created: 0, blocked: 'rules' });
    await rules({ bigMoments: 1 });
    // 20시까지 한 시간이 남지 않으면 다 나가지 못하므로 쌓지 않는다. dryRun도 같은 이유를 준다.
    expect(await send(OPEN + 19 * HOUR)).toMatchObject({ created: 0, blocked: 'late' });
    expect(await count(OPEN + 21 * HOUR)).toMatchObject({ remaining: 1, blocked: 'late' });
    expect(await rows('notifications')).toHaveLength(0);
    expect(await rows('retention_pushes')).toHaveLength(0);
  });

  it('개막 직후 밤에 쌓아도 09시부터 나가고, 그 사이 돌아온 사람은 건너뛴다', async () => {
    await member(10);
    const back = await member(11);
    await send(OPEN + 10 * 60_000);
    const push = transport();
    await runPersonalPush(ctx.env, OPEN + 20 * 60_000, push);
    expect(push).not.toHaveBeenCalled();
    await sql(
      `UPDATE push_devices SET updated_at = ? WHERE profile_id = ?`,
      iso(OPEN + HOUR),
      back,
    );
    await runPersonalPush(ctx.env, AT, push);
    expect(sentTitles(push)).toHaveLength(1);
  });

  it('저장된 뒤 응답을 잃거나 저장 전에 실패해도, 다시 부르면 한 사람에게 한 번만 쌓는다', async () => {
    const people = [await member(10), await member(11), await member(12, true)];
    const db = ctx.env.DB;
    const flaky = (committed: boolean) =>
      new Proxy(db, {
        get(target, name) {
          if (name === 'batch')
            return async (statements: D1PreparedStatement[]) => {
              // 저장 전 실패: 마지막 문장이 깨지면 앞에 쓴 원장 · 알림도 함께 되돌아간다.
              await target.batch(
                committed
                  ? statements
                  : [...statements, target.prepare('INSERT INTO nope VALUES (1)')],
              );
              throw new Error('D1 DB is overloaded');
            };
          const value = Reflect.get(target, name) as unknown;
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    const call = (committed: boolean, time: number) =>
      runOpsPush({ ...ctx.env, DB: flaky(committed) }, { key: KEY, dryRun: false }, time);
    await expect(call(false, AT)).rejects.toThrow();
    expect(await rows('retention_pushes')).toHaveLength(0);
    expect(await rows('notifications')).toHaveLength(0);
    await expect(call(true, AT + 1000)).rejects.toThrow();
    expect(await send(AT + 2000)).toMatchObject({ created: 0, held: 0, remaining: 0 });
    // 같은 순간 겹쳐 불러도, 다음 날 다시 불러도 늘지 않는다.
    await Promise.all([send(AT + 3000), send(AT + 3000)]);
    expect(await send(AT + DAY)).toMatchObject({ created: 0, remaining: 0 });
    expect((await queued()).sort()).toEqual(people.slice(0, 2).sort());
    expect(await rows('push_deliveries')).toHaveLength(2);
    expect(await rows('retention_pushes')).toHaveLength(3);
  });

  it('T-11-1012 쌓는 호출은 대상 전체를 다시 세지 않고, 묶음을 다 채웠을 때만 더 부르라고 한다', async () => {
    const db = ctx.env.DB;
    const prepared: string[] = [];
    const spied = new Proxy(db, {
      get(target, prop) {
        if (prop === 'prepare')
          return (q: string) => {
            prepared.push(q);
            return target.prepare(q);
          };
        const value = Reflect.get(target, prop) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    // 한 묶음보다 한 명 많게, 한꺼번에 넣는다(한 명씩 넣으면 부하가 있을 때 시간 한도를 넘는다).
    const many = `WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n <= ${OPS_PUSH_CHUNK}),
      m AS (SELECT printf('prf_00000000-0000-4000-8000-0000%04x1a00', n) AS id, 'ses_bulk' || n AS ses FROM s)`;
    await db.batch([
      db
        .prepare(
          `INSERT INTO profiles (id, settings_json, created_at, last_seen_at) ${many} SELECT id, '{}', ?1, ?1 FROM m`,
        )
        .bind(iso(AT - 60 * DAY)),
      db
        .prepare(
          `INSERT INTO sessions (id, profile_id, channel, token_hash, created_at, last_seen_at, expires_at)
           ${many} SELECT ses, id, 'app', ses, ?1, ?1, ?2 FROM m`,
        )
        .bind(iso(AT - 10 * DAY), iso(AT + 30 * DAY)),
      db
        .prepare(
          `INSERT INTO push_devices (installation_hash, session_id, profile_id, token, platform, app_version, updated_at)
           ${many} SELECT ses, ses, id, 'ExpoPushToken[' || ses || ']', 'ios', '1.0.3', ?1 FROM m`,
        )
        .bind(iso(AT - 10 * DAY)),
    ]);
    const env = { ...ctx.env, DB: spied };
    const call = (at: number) => runOpsPush(env, { key: KEY, dryRun: false }, at);
    const first = await call(AT);
    expect(first.created + first.held!).toBe(OPS_PUSH_CHUNK);
    expect(first.remaining).toBeNull();
    const last = await call(AT + 1000);
    expect(last.created + last.held!).toBe(1);
    expect(last.remaining).toBe(0);
    expect(prepared.filter((q) => q.startsWith('SELECT COUNT(*) AS n FROM'))).toEqual([]);
  });

  it('비교군은 알림 없이 원장에만 남고, 보낸 쪽과 같은 기준으로 복귀를 적는다', async () => {
    const sent = await member(10);
    const held = await member(10, true);
    expect(await send()).toMatchObject({ created: 1, held: 1, remaining: 0 });
    const ledger = await rows('retention_pushes');
    const [n] = await rows('notifications');
    expect(ledger.find((r) => r.profile_id === sent)).toMatchObject({
      campaign: 'season_open',
      stage: 3,
      variant: 'send',
      notification_id: n!.id,
    });
    expect(ledger.find((r) => r.profile_id === held)).toMatchObject({
      variant: 'holdout',
      notification_id: null,
    });
    await sql(`UPDATE push_devices SET updated_at = ?`, iso(AT + 2 * HOUR));
    await measureRetention(ctx.env, AT + 3 * HOUR);
    expect((await rows('retention_pushes')).map((r) => r.returned_at)).toEqual(
      Array(2).fill(iso(AT + 3 * HOUR)),
    );
    // 옛 관리자 화면이 모르는 캠페인은 성과 응답에 싣지 않는다.
    expect(
      (await getPushPerformance(ctx.env.DB, { days: '7', page: 0 }, new Date(AT + DAY))).nudges,
    ).toEqual([]);
  });

  it('비교군도 그날 저녁 출석 독려를 받지 않는다(이 원장에 없는 사람은 받는다)', async () => {
    await member(10);
    await member(10, true);
    const other = await member(3);
    await sql(`UPDATE profiles SET google_sub = id`);
    await send();
    Object.assign(ctx.env, { ATTENDANCE_REMINDER_ENABLED: '1' });
    await queueAttendanceReminders(ctx.env, OPEN + 19 * HOUR);
    expect(
      (await rows('notifications'))
        .filter((n) => String(n.source_key).startsWith('attendance-reminder:'))
        .map((n) => n.profile_id),
    ).toEqual([other]);
  });

  it('복귀 푸시가 먼저면 같은 날 공지 푸시는 받은 사람과 비교군을 건너뛴다(알림함 글은 남고 다음 날은 막지 않는다)', async () => {
    const active = await member(1);
    const all = [active, await member(10), await member(11, true)];
    await send();
    expect(await notice(AT + HOUR, active)).toEqual([active]);
    expect((await rows('notifications')).filter((n) => n.kind === 'news')).toHaveLength(3);
    await sql(`DELETE FROM push_news_deliveries`);
    expect((await notice(AT + DAY, active)).sort()).toEqual(all.sort());
  });

  it('공지 푸시가 먼저면 그 대상은 그날 복귀 푸시에서 빠진다', async () => {
    const lapsed = await member(10);
    const muted = await member(11);
    await sql(`INSERT INTO push_preferences (profile_id, notice) VALUES (?, 0)`, muted);
    expect(await notice(AT - HOUR, lapsed)).toEqual([lapsed]);
    expect(await send()).toMatchObject({ created: 1, remaining: 0 });
    expect(await queued()).toEqual([muted]);
  });
});

describe('ops push route · text', () => {
  it('관리자만 부를 수 있고 기본은 dryRun이다', async () => {
    const env: TestD1['env'] = { ...ctx.env, ENVIRONMENT: baseEnv, ADMIN_EMAILS: ADMIN_EMAIL };
    const user = await issueCookie(ctx);
    expect(
      (
        await callJson(env, 'POST', '/v1/admin/ops-push', {
          cookie: user.cookie,
          body: { key: 'league3Entry' },
        })
      ).status,
    ).toBe(403);
    const admin = await issueAdminCookie(ctx);
    const res = await callJson(env, 'POST', '/v1/admin/ops-push', {
      cookie: admin.cookie,
      body: { key: 'league3Entry' },
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: unknown }).data).toMatchObject({
      key: 'league3Entry',
      dryRun: true,
      created: 0,
    });
  });

  for (const [key, msg] of Object.entries(opsPushText))
    it(`${key}: en · ja · zh로 옮긴다`, () => {
      for (const lang of ['en', 'ja', 'zh'] as const) {
        const out = localizeNotification(msg, lang);
        expect(out.title + out.body).not.toMatch(/[가-힣]/);
      }
      expect(pushText(msg.title, 'ko')).toBe(msg.title);
    });
});
