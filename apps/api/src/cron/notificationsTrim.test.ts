import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestD1, type TestD1 } from '../test/d1.js';
import {
  isKstPeak,
  NOTIFICATIONS_TRIM,
  NOTIFICATIONS_TRIM_KEY,
  trimNotifications,
  type NotificationsTrimMeta,
} from './notificationsTrim.js';
import { NOTIFICATION_RETENTION_DAYS, notificationExpiry } from '../notificationRetention.js';

const DAY = 86_400_000;
// 2026-12-10 04:00 KST(피크 밖).
const NOW = Date.parse('2026-12-09T19:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();
let ctx: TestD1;

/** 알림 n개(만든 시각 createdAt, 만료 expiresAt). 읽음 여부와 상관없이 지워져야 하므로 절반은 읽지 않은 채로 둔다. */
async function seed(
  prefix: string,
  n: number,
  createdAt: number,
  expiresAt = createdAt + 90 * DAY,
) {
  const db = ctx.env.DB;
  const stmts = Array.from({ length: n }, (_, i) =>
    db
      .prepare(
        `INSERT INTO notifications (id, profile_id, source_key, kind, title, body, target_json, created_at, read_at, expires_at)
         VALUES (?1, 'p1', ?1, 'team', 't', 'b', '{}', ?2, ?3, ?4)`,
      )
      .bind(`${prefix}${i}`, iso(createdAt), i % 2 ? iso(createdAt) : null, iso(expiresAt)),
  );
  for (let i = 0; i < stmts.length; i += 500) await db.batch(stmts.slice(i, i + 500));
}
const ids = async () =>
  (
    await ctx.env.DB.prepare('SELECT id FROM notifications ORDER BY id').all<{ id: string }>()
  ).results.map((r) => r.id);
const count = async (table: string) =>
  (await ctx.env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const meta = async () =>
  JSON.parse(
    (await ctx.env.DB.prepare('SELECT value FROM app_meta WHERE key=?')
      .bind(NOTIFICATIONS_TRIM_KEY)
      .first<{ value: string }>())!.value,
  ) as NotificationsTrimMeta;

beforeEach(async () => {
  ctx = await createTestD1();
  await ctx.env.DB.prepare(
    "INSERT INTO profiles(id,settings_json,created_at,last_seen_at) VALUES ('p1','{}','2026-10-01T00:00:00Z','2026-10-01T00:00:00Z')",
  ).run();
});
afterEach(async () => {
  await ctx.dispose();
});

describe('T-11-896 trimNotifications', () => {
  it('보관 기간은 60일이고 새 알림의 만료도 60일 뒤다', () => {
    expect(NOTIFICATION_RETENTION_DAYS).toBe(60);
    expect(notificationExpiry('2026-12-09T00:00:00.000Z')).toBe('2027-02-07T00:00:00.000Z');
  });

  it('만든 지 60일 지난 알림(읽지 않은 것 포함)과 만료된 알림만 지우고 발송 기록도 함께 지운다', async () => {
    await seed('old', 2, NOW - 61 * DAY); // 90일 만료로 만든 옛 행: 만료 전이지만 60일 지남
    await seed('keep', 2, NOW - 59 * DAY);
    await seed('exp', 1, NOW - DAY, NOW - 1000); // 짧은 만료(운영 푸시 등)
    await ctx.env.DB.batch([
      ctx.env.DB.prepare(
        "INSERT INTO push_results (id, notification_id, state, updated_at) VALUES ('r1','old0','accepted',?1),('r2','keep0','accepted',?1)",
      ).bind(iso(NOW)),
      ctx.env.DB.prepare(
        "INSERT INTO push_interactions (notification_id, clicked_at) VALUES ('old1', ?1)",
      ).bind(iso(NOW)),
    ]);

    const r = await trimNotifications(ctx.env.DB, undefined, () => NOW);

    expect(r).toEqual({ today: 3, deleted: 3, doneToday: true });
    expect(await ids()).toEqual(['keep0', 'keep1']);
    expect(await count('push_results')).toBe(1);
    expect(await count('push_interactions')).toBe(0);
    expect(await meta()).toMatchObject({ at: iso(NOW), deleted: 3, today: 3, total: 3 });
  });

  it('한 번에 chunk × perStep까지만 지우고, 하루 상한에 닿으면 그날은 멈춘다', async () => {
    const limits = { ...NOTIFICATIONS_TRIM, pauseMs: 0, chunk: 4, perStep: 3, perDay: 20 };
    const perCall = limits.chunk * limits.perStep;
    await seed('a', perCall + 2, NOW - 70 * DAY);

    const first = await trimNotifications(ctx.env.DB, undefined, () => NOW, { limits });
    expect(first).toEqual({ today: perCall, deleted: perCall, doneToday: false });
    expect(await count('notifications')).toBe(2);

    // 하루 상한에 닿았으면 지우지 않는다.
    const capped = await trimNotifications(
      ctx.env.DB,
      { ...first, today: limits.perDay },
      () => NOW,
      { limits },
    );
    expect(capped).toMatchObject({ deleted: 0, doneToday: true });
    expect(await count('notifications')).toBe(2);

    // 오늘 남은 몫(perDay - today)이 chunk보다 작아도 한 문장은 chunk만큼 지운다 — 상한은 문장 사이에서 본다.
    const next = await trimNotifications(ctx.env.DB, first, () => NOW, { limits });
    expect(next).toEqual({ today: perCall + 2, deleted: 2, doneToday: true });
    expect(await meta()).toMatchObject({ deleted: 2, today: perCall + 2, total: perCall + 2 });
  });

  it('한 번의 시간 예산을 넘기면 다음 문장을 돌리지 않는다', async () => {
    const limits = { ...NOTIFICATIONS_TRIM, chunk: 2, perStep: 5 };
    await seed('a', 6, NOW - 70 * DAY);
    let t = NOW;
    const clock = vi.fn(() => {
      const v = t;
      t += NOTIFICATIONS_TRIM.stepMs + 1;
      return v;
    });
    const r = await trimNotifications(ctx.env.DB, undefined, clock, { limits });
    expect(r).toEqual({ today: 2, deleted: 2, doneToday: false });
  });

  it('T-11-1012 작은 묶음으로 지우고 문장 사이에 쉬며, 느린 문장 뒤에는 그 틱을 멈춘다', async () => {
    expect(NOTIFICATIONS_TRIM.chunk).toBeLessThanOrEqual(500);
    expect(NOTIFICATIONS_TRIM.pauseMs).toBeGreaterThan(0);
    const limits = { ...NOTIFICATIONS_TRIM, chunk: 2, perStep: 3, pauseMs: 30 };
    await seed('a', 8, NOW - 70 * DAY);

    const pauses = vi.spyOn(globalThis, 'setTimeout');
    const first = await trimNotifications(ctx.env.DB, undefined, () => NOW, { limits });
    expect(first).toEqual({ today: 6, deleted: 6, doneToday: false });
    expect(pauses.mock.calls.filter(([, ms]) => ms === limits.pauseMs)).toHaveLength(2);
    pauses.mockRestore();

    // 시작 · 문장 앞 · 문장 뒤 순서로 시각을 읽는다. 첫 문장이 slowMs를 넘겼다.
    const times = [NOW, NOW, NOW + limits.slowMs + 1];
    await seed('b', 4, NOW - 70 * DAY);
    const slow = await trimNotifications(ctx.env.DB, first, () => times.shift() ?? NOW, { limits });
    expect(slow).toEqual({ today: 8, deleted: 2, doneToday: false });
  });

  it('한국 시간 19~24시(피크)와 꺼 둔 때는 지우지 않고 그날 몫을 넘긴다', async () => {
    await seed('a', 3, NOW - 70 * DAY);
    const peak = Date.parse('2026-12-09T11:30:00.000Z'); // 20:30 KST
    expect(isKstPeak(peak)).toBe(true);
    expect(isKstPeak(Date.parse('2026-12-09T09:59:59.000Z'))).toBe(false); // 18:59 KST
    expect(isKstPeak(Date.parse('2026-12-09T15:00:00.000Z'))).toBe(false); // 00:00 KST
    expect(isKstPeak(NOW)).toBe(false);

    expect(await trimNotifications(ctx.env.DB, undefined, () => peak)).toEqual({
      today: 0,
      deleted: 0,
      doneToday: true,
      skipped: 'peak',
    });
    expect(await meta()).toMatchObject({ deleted: 0, skipped: 'peak' });
    expect(
      await trimNotifications(ctx.env.DB, undefined, () => NOW, { disabled: true }),
    ).toMatchObject({ deleted: 0, skipped: 'disabled' });
    expect(await count('notifications')).toBe(3);

    await trimNotifications(ctx.env.DB, undefined, () => NOW);
    expect(await count('notifications')).toBe(0);
    expect(await meta()).toMatchObject({ deleted: 3, total: 3, skipped: null });
  });

  it('두 조건 모두 인덱스로 찾는다(표 전체를 훑지 않는다)', async () => {
    const plan = await ctx.env.DB.prepare(
      `EXPLAIN QUERY PLAN SELECT rowid FROM notifications WHERE created_at < ?1 OR expires_at < ?2 LIMIT 10`,
    )
      .bind(iso(NOW), iso(NOW))
      .all<{ detail: string }>();
    const detail = plan.results.map((r) => r.detail).join('\n');
    expect(detail).toContain('notifications_created_idx');
    expect(detail).toContain('notifications_expires_idx');
    expect(detail).not.toMatch(/SCAN notifications(?! USING)/);
  });
});
