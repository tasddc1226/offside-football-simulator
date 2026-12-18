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
import { opsPushText } from '../i18n/ko/opsPush.js';
import { fanoutNewsEvent, newsPushStatements } from './enqueue.js';
import { runOpsPush } from './opsPush.js';
import { runPersonalPush } from './personal.js';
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

describe('xmasComeback', () => {
  // T-11-975 크리스마스 이벤트 오픈일(12-19 11:00 KST)에 쉬는 사람에게 보내는 복귀 푸시.
  const AT = Date.parse('2026-12-19T02:00:00.000Z');
  beforeEach(() => vi.setSystemTime(AT));
  let seq = 0;
  /** 앱 기기가 있고 마지막 방문이 daysAgo일 전인 프로필. */
  async function member(daysAgo: number) {
    const profileId = `prf_00000000-0000-4000-8000-0000000001${(seq++).toString(16).padStart(2, '0')}f0`;
    const at = new Date(AT).toISOString();
    await sql(
      `INSERT INTO profiles (id, settings_json, created_at, last_seen_at) VALUES (?, '{}', ?, ?)`,
      profileId,
      at,
      at,
    );
    await addAppPushDevice(ctx, profileId);
    await sql(
      `UPDATE push_devices SET updated_at = ? WHERE profile_id = ?`,
      new Date(AT - daysAgo * DAY).toISOString(),
      profileId,
    );
    return { profileId };
  }
  const notice = async (at: number, author: string) => {
    const now = new Date(at).toISOString();
    await ctx.env.DB.batch([
      ctx.env.DB.prepare(
        `INSERT INTO board_posts (id, board, author_profile_id, title, body, created_at, updated_at)
         VALUES ('pst_xmas', 'notice', ?, '크리스마스 이벤트', '본문', ?, ?)`,
      ).bind(author, now, now),
      ...newsPushStatements(ctx.env.DB, 'pst_xmas', 'notice', now),
    ]);
    await fanoutNewsEvent(ctx.env.DB, 'pst_xmas', 'notice', now);
  };
  const newsTo = async () =>
    (
      await ctx.env.DB.prepare('SELECT profile_id FROM push_news_deliveries').all<{
        profile_id: string;
      }>()
    ).results.map((r) => r.profile_id);

  it('마지막 방문이 7~30일 전인 사람에게만 쌓고 홈을 열며, 알림은 3일 남고 푸시는 그날 20시에 끝난다', async () => {
    const lapsed = await member(10);
    const edge = await member(29);
    await member(3);
    await member(31);
    const off = await member(12);
    await sql(
      `INSERT INTO push_preferences (profile_id, topic_comeback) VALUES (?, 0)`,
      off.profileId,
    );
    expect(await runOpsPush(ctx.env, { key: 'xmasComeback', dryRun: true }, AT)).toMatchObject({
      created: 0,
      remaining: 2,
    });
    expect(await runOpsPush(ctx.env, { key: 'xmasComeback', dryRun: false }, AT)).toMatchObject({
      created: 2,
      remaining: 0,
    });
    expect((await runOpsPush(ctx.env, { key: 'xmasComeback', dryRun: false }, AT)).created).toBe(0);
    const made = await rows('notifications');
    expect(made.map((n) => n.profile_id).sort()).toEqual([lapsed.profileId, edge.profileId].sort());
    expect(made[0]).toMatchObject({
      kind: 'return',
      topic: 'comeback',
      title: opsPushText.xmasComeback.title,
      target_json: JSON.stringify({ type: 'screen', screen: 'home' }),
      expires_at: new Date(AT + 3 * DAY).toISOString(),
    });
    expect((await rows('push_deliveries'))[0]).toMatchObject({
      expires_at: '2026-12-19T11:00:00.000Z',
    });
    const send = transport();
    await runPersonalPush(ctx.env, AT, send);
    expect(sentTitles(send)).toEqual(Array(2).fill(opsPushText.xmasComeback.title));
  });

  it('이벤트 기간 전 · 뒤나 밸런스 xmasEvent 0이면 쌓지 않는다', async () => {
    await member(10);
    const before = Date.parse('2026-12-18T02:00:00.000Z');
    const after = Date.parse('2027-01-05T02:00:00.000Z');
    for (const at of [before, after])
      expect(await runOpsPush(ctx.env, { key: 'xmasComeback', dryRun: false }, at)).toMatchObject({
        created: 0,
      });
    await sql(
      `INSERT INTO balance_versions (status, values_json, note, created_at, updated_at, created_by, activated_at)
       VALUES ('active', '{"xmasEvent":0}', '', ?1, ?1, 'test', ?1)`,
      new Date(AT).toISOString(),
    );
    expect(await runOpsPush(ctx.env, { key: 'xmasComeback', dryRun: false }, AT)).toMatchObject({
      created: 0,
      remaining: 1,
    });
    expect(await rows('notifications')).toHaveLength(0);
  });

  it('같은 날 공지 푸시와 두 번 가지 않는다: 먼저 쌓인 쪽 하나만 간다', async () => {
    const lapsed = await member(10);
    const active = await member(1);
    // 복귀 푸시가 먼저: 공지 푸시는 복귀 푸시를 받은 사람을 건너뛰고(알림함 글은 남긴다) 나머지에게 간다.
    await runOpsPush(ctx.env, { key: 'xmasComeback', dryRun: false }, AT);
    await notice(AT + 3600_000, active.profileId);
    expect(await newsTo()).toEqual([active.profileId]);
    expect(
      (await rows('notifications')).filter((n) => n.kind === 'news').map((n) => n.profile_id),
    ).toHaveLength(2);
    // 공지가 먼저 간 사람: 그날 복귀 푸시 대상에서 빠진다.
    const late = await member(15);
    await sql(`DELETE FROM push_news_deliveries`);
    await sql(`DELETE FROM push_news_events`);
    await sql(`DELETE FROM notifications WHERE kind = 'news'`);
    await sql(`DELETE FROM board_posts`);
    await notice(AT + 2 * 3600_000, active.profileId);
    expect((await newsTo()).sort()).toEqual([active.profileId, late.profileId].sort());
    expect(
      await runOpsPush(ctx.env, { key: 'xmasComeback', dryRun: true }, AT + 3 * 3600_000),
    ).toMatchObject({ remaining: 0 });
    expect(lapsed.profileId).not.toBe(late.profileId);
  });

  it('전날 받은 복귀 푸시는 오늘 공지 푸시를 막지 않는다', async () => {
    const lapsed = await member(10);
    await runOpsPush(ctx.env, { key: 'xmasComeback', dryRun: false }, AT);
    await notice(AT + DAY, lapsed.profileId);
    expect(await newsTo()).toEqual([lapsed.profileId]);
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
