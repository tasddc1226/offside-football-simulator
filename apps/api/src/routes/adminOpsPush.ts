import type { Hono } from 'hono';
import { OpsPushBodySchema, OpsPushResultSchema } from '@offside/contracts';
import { requireAdmin } from '../auth/admin.js';
import type { AppEnv } from '../env.js';
import { runOpsPush } from '../push/opsPush.js';
import { ok, readBody } from './shared.js';

// T-11-851 운영자가 날을 정해 한 번 보내는 푸시. 기본은 dryRun(받을 사람 수만). 쌓은 알림은 5분 cron이 보낸다.
export function registerAdminOpsPushRoutes(app: Hono<AppEnv>): void {
  app.post('/v1/admin/ops-push', async (c) => {
    await requireAdmin(c);
    const body = readBody(c, OpsPushBodySchema);
    return ok(c, OpsPushResultSchema, await runOpsPush(c.env, body), 200, 'private, no-store');
  });
}
