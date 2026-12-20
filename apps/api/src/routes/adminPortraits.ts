import type { Hono } from 'hono';
import { PortraitControl } from '@offside/contracts';
import { requireAdmin } from '../auth/admin.js';
import { monthStart, limit } from '../db/repos/portraitOps.js';
import type { AppEnv } from '../env.js';
import { NO_STORE, readBody, nowIso, notFoundError } from './shared.js';

export function registerAdminPortraits(app: Hono<AppEnv>) {
  const path = '/v1/admin/portraits';
  app.get(path, async (c) => {
    await requireAdmin(c);
    const db = c.env.DB,
      now = nowIso(),
      days = Number(c.req.query('days'));
    const start = new Date(
      Date.parse(now) - ([7, 30, 90].includes(days) ? days : 7) * 86400000,
    ).toISOString();
    const [usage, daily, reports, stops, actors, steps, salesCount] = await db.batch([
      db
        .prepare('SELECT coalesce(sum(mills),0) spent FROM portrait_events WHERE created>=?')
        .bind(monthStart(now)),
      db
        .prepare(
          `SELECT date(created,'+9 hours') day,count(*) total,sum(state='success') generated,
 sum(state IN ('invalid','unsafe','private','face','limited')) blocked,sum(state='error' OR (state='screen' AND created<?)) failed,
 sum(state='invalid') invalid,sum(state='private') sensitive,sum(state='unsafe') unsafe,sum(state='face') face,sum(state='limited') limited,
 sum(mills) mills FROM portrait_events WHERE created>=? GROUP BY 1 ORDER BY 1 DESC`,
        )
        .bind(new Date(Date.parse(now) - 180000).toISOString(), start),
      db.prepare(
        "SELECT profile_id profile,id,reported FROM portrait_renders WHERE reported IS NOT NULL AND image<>'' ORDER BY reported LIMIT 50",
      ),
      db.prepare('SELECT scope FROM portrait_stops ORDER BY updated DESC'),
      db
        .prepare(
          `SELECT profile_id profile,count(*) attempts,sum(state IN ('unsafe','face','invalid','private','limited')) blocked FROM portrait_events WHERE created>=? AND profile_id IS NOT NULL GROUP BY profile_id ORDER BY blocked DESC,attempts DESC LIMIT 30`,
        )
        .bind(start),
      db
        .prepare(
          "SELECT step,count(distinct profile_id) n FROM feature_milestones WHERE created>=? AND step LIKE 'portrait_%' GROUP BY step",
        )
        .bind(start),
      db
        .prepare(
          "SELECT count(*) n FROM iap_purchases WHERE created_at>=? AND item='portrait' AND test=0 AND refunded_at IS NULL AND qty>revoked_qty",
        )
        .bind(start),
    ]);
    c.header('Cache-Control', NO_STORE);
    return c.json({
      data: {
        steps: Object.fromEntries(
          (steps!.results as { step: string; n: number }[]).map((r) => [r.step, r.n]),
        ),
        purchases: (salesCount!.results[0] as { n: number }).n,
        daily: daily!.results,
        reports: reports!.results,
        actors: actors!.results,
        stops: (stops!.results as { scope: string }[]).map((r) => r.scope),
        spent: (usage!.results[0] as { spent: number }).spent,
        limit,
        configured: c.env.PORTRAITS_ENABLED === '1' && !!c.env.PORTRAIT_API_KEY,
        sales: c.env.PORTRAIT_SALES === '1',
        web: c.env.WEB_PAY_PORTRAIT_ENABLED === '1',
      },
    });
  });
  app.post(path, async (c) => {
    const actor = (await requireAdmin(c)).profileId!;
    const input = readBody(c, PortraitControl);
    const db = c.env.DB;
    c.header('Cache-Control', NO_STORE);
    if (input.action === 'stop') {
      if (input.paused) {
        if (
          input.scope.startsWith('prf_') &&
          !(await db
            .prepare('SELECT 1 FROM profiles WHERE id=? AND deleted_at IS NULL')
            .bind(input.scope)
            .first())
        )
          throw notFoundError('Unknown profile', 'PROFILE_NOT_FOUND');
        await db
          .prepare('INSERT OR REPLACE INTO portrait_stops(scope,updated,actor) VALUES (?,?,?)')
          .bind(input.scope, nowIso(), actor)
          .run();
      } else await db.prepare('DELETE FROM portrait_stops WHERE scope=?').bind(input.scope).run();
      console.info(JSON.stringify({ job: 'portrait-stop', actor, ...input }));
    } else {
      const where = " WHERE profile_id=? AND id=? AND reported IS NOT NULL AND image<>''";
      console.info(JSON.stringify({ job: 'portrait-review', actor, ...input }));
      if (input.decision === 'view') {
        const image = await db
          .prepare('SELECT image FROM portrait_renders' + where)
          .bind(input.profile, input.id)
          .first<string>();
        if (!image) throw notFoundError('Report unavailable', 'REPORT_CLOSED');
        return c.json({ data: { image } });
      }
      const set =
        input.decision === 'delete' ? "image='',source='',reported=NULL" : 'reported=NULL';
      await db
        .prepare('UPDATE portrait_renders SET ' + set + where)
        .bind(input.profile, input.id)
        .run();
    }
    return c.json({ data: { ok: true } });
  });
}
