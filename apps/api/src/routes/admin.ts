import { ShareDays, ShareReportSchema } from '@offside/contracts';
import { backupControl, setBackupControl } from '../cron/backupControl.js';
import {
  BACKUP_CONTROL_PATH,
  BackupCommandSchema,
  BackupControlSchema,
  AdminSchedulesSchema,
} from '@offside/contracts';
import { readAdminSchedules } from '../cron/adminSchedules.js';
import { automationEnforcement } from '../db/repos/automationEnforcement.js';
import {
  AdminCommentListSchema,
  AdminCommentPurgeInputSchema,
  AdminCommentPurgeResultSchema,
  AdminCommentQuerySchema,
  AdminFundsOwnerSchema,
  AdminFundsQuerySchema,
  AdminFundsReportSchema,
  AdminInviteReportSchema,
  AdminItemGrantInputSchema,
  AdminItemGrantResultSchema,
  AdminRevenueQuerySchema,
  AdminRevenueSchema,
  AdminUserQuerySchema,
  AdminUserSchema,
  AdminProfileIdSchema,
  AdminNameReportListSchema,
  AdminNameReportResolveSchema,
  AdminStatsSchema,
  AnomalyReportSchema,
  CareerHiddenInputSchema,
  AutomationHoursSchema,
  AutomationReportSchema,
  AutomationEnforcementSchema,
  AutomationHistoryCursorSchema,
  PushPerformanceQuerySchema,
  PushPerformanceSchema,
} from '@offside/contracts';
import type { Hono } from 'hono';
import { requireAdmin } from '../auth/admin.js';
import { createDb } from '../db/client.js';
import { getAdminStats, listRecentComments, purgeCommentsBy } from '../db/repos/admin.js';
import { listOpenNameReports, resolveNameReports } from '../db/repos/nameReports.js';
import { getActiveBalance } from '../db/repos/balance.js';
import { anomalyReport, setCareerHidden } from '../db/repos/anomalies.js';
import { automationReport } from '../db/repos/automation.js';
import { fundsOwner, fundsReport } from '../db/repos/fundsAudit.js';
import { adminUser, grantOwnerItem } from '../db/repos/adminUsers.js';
import { revenueReport } from '../db/repos/revenue.js';
import { requireProfile } from '../middleware/requireProfile.js';
import { idempotency } from '../middleware/idempotency.js';
import { inviteReport } from '../db/repos/referrals.js';
import { edgeCached, purgeEdge } from '../edgeCache.js';
import { getDb, type AppEnv } from '../env.js';
import { conflictError, notFoundError, ok, readBody, nowIso } from './shared.js';
import { parseWithAppError } from '../errors.js';
import { EDGE, STALE } from '../edgeKeys.js';
import { getPushPerformance } from '../db/repos/pushPerformance.js';

// T-10-016 운영 도구: 대시보드와 댓글 관리. 댓글 하나 지우기는 게시판의 DELETE /v1/boards/comments/:id를 쓴다.
const STATS_TTL = 60;
/** T-11-494 자금 대조 · 자동 플레이 탐지처럼 수십만 행을 읽는 집계는 1분 동안 같은 결과를 다시 쓴다(겹쳐 누르기 방지). */
const HEAVY_TTL = 60;

export function registerAdminRoutes(app: Hono<AppEnv>): void {
  app.get('/v1/admin/share-report', async (c) => {
    await requireAdmin(c);
    const days = parseWithAppError(ShareDays, c.req.query('days'));
    const token = c.env.AGENTS_READ_TOKEN;
    if (!token) return c.body(null, 503);
    const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    try {
      const data = await edgeCached(
        c,
        '/internal/admin/share-report/' + today + '/' + days,
        900,
        async () => {
          const r = await fetch(
            'https://agents.offside-lab.com/internal/run?job=share-report&days=' + days,
            {
              method: 'POST',
              redirect: 'error',
              headers: { Authorization: 'Bearer ' + token },
              signal: AbortSignal.timeout(9000),
            },
          );
          if (!r.ok) throw new Error('report unavailable');
          return ShareReportSchema.parse(await r.json());
        },
      );
      return ok(c, ShareReportSchema, data, 200, 'private, no-store');
    } catch {
      return c.body(null, 503);
    }
  });

  app.get(BACKUP_CONTROL_PATH, async (c) => {
    await requireAdmin(c);
    return ok(c, BackupControlSchema, await backupControl(c.env.DB), 200, 'private, no-store');
  });
  app.post(BACKUP_CONTROL_PATH, async (c) => {
    const viewer = await requireAdmin(c);
    const { action, revision } = readBody(c, BackupCommandSchema);
    const data = await setBackupControl(c.env.DB, action, revision, viewer.profileId!);
    return ok(c, BackupControlSchema, data, 200, 'private, no-store');
  });
  app.get('/v1/admin/schedules', async (c) => {
    await requireAdmin(c);
    const data = await edgeCached(c, '/v1/admin/schedules', 60, () => readAdminSchedules(c.env));
    return ok(c, AdminSchedulesSchema, data, 200, 'private, no-store');
  });
  app.get('/v1/admin/push-performance', async (c) => {
    await requireAdmin(c);
    const query = parseWithAppError(PushPerformanceQuerySchema, c.req.query());
    // T-11-693 알림 표 며칠치를 훑는 무거운 집계다. 화면을 열 때마다 나가는 기본 보기는 1분 동안 같은 결과를 다시 쓴다.
    const plain =
      !query.previous &&
      !query.category &&
      !query.issues &&
      !query.tests &&
      !query.through &&
      query.page === 0;
    // T-11-715 읽기 복제본이 받을 수 있으면 그쪽으로 보낸다(주 DB를 덜 붙잡게). 집계라 몇 초 늦은 복제본도 된다.
    const load = () => getPushPerformance(c.env.DB.withSession('first-unconstrained'), query);
    const data = plain
      ? await edgeCached(c, EDGE.adminPushPerformance(query.days), HEAVY_TTL, load)
      : await load();
    return ok(c, PushPerformanceSchema, data, 200, 'private, no-store');
  });
  // 관리자 확인을 먼저 하므로 엣지 캐시는 관리자에게만 나간다. 집계라 1분 늦어도 된다. 활성 밸런스는
  // 행 하나라 매번 읽는다 — 집계 캐시에 넣으면 밸런스 활성화가 대시보드 캐시까지 지워야 한다.
  app.get(EDGE.adminStats, async (c) => {
    await requireAdmin(c);
    const db = getDb(c);
    const [stats, active] = await Promise.all([
      edgeCached(c, EDGE.adminStats, STATS_TTL, () => {
        const statsDb =
          c.env.D1_READ_SESSIONS_DISABLED === '1'
            ? db
            : createDb(c.env.DB.withSession('first-unconstrained'));
        return getAdminStats(statsDb, new Date());
      }),
      getActiveBalance(db),
    ]);
    const data = {
      ...stats,
      balance: active ? { version: active.version, activatedAt: active.activatedAt } : null,
    };
    return ok(c, AdminStatsSchema, data);
  });

  // 자동 플레이 탐지(관찰 전용). 운영자가 열 때만 읽는다(최근 hours시간 시즌, 시각 인덱스).
  app.get('/v1/admin/automation', async (c) => {
    await requireAdmin(c);
    const hours = parseWithAppError(AutomationHoursSchema, c.req.query('hours'));
    const data = await edgeCached(c, EDGE.adminAutomation(hours), HEAVY_TTL, () =>
      automationReport(getDb(c), new Date(), hours),
    );
    return ok(c, AutomationReportSchema, data, 200, 'private, no-store');
  });

  app.get('/v1/admin/automation/enforcement', async (c) => {
    await requireAdmin(c);
    const before = parseWithAppError(AutomationHistoryCursorSchema, c.req.query('before'));
    return ok(
      c,
      AutomationEnforcementSchema,
      await automationEnforcement(getDb(c), c.env.AUTOMATION_HIDE_DISABLED !== '1', before),
      200,
      'private, no-store',
    );
  });

  // T-11-153 구단 자금 대조: 전체 요약과 어긋난 구단주, 한 명의 출처별 합과 최근 움직임. 운영자가 열 때만 읽는다.
  app.get('/v1/admin/funds', async (c) => {
    await requireAdmin(c);
    const data = await edgeCached(c, EDGE.adminFunds, HEAVY_TTL, () =>
      fundsReport(getDb(c), new Date()),
    );
    return ok(c, AdminFundsReportSchema, data, 200, 'private, no-store');
  });
  app.get('/v1/admin/funds/owner', async (c) => {
    await requireAdmin(c);
    const q = parseWithAppError(AdminFundsQuerySchema, c.req.query('q'));
    const data = await fundsOwner(getDb(c), q);
    if (!data) throw notFoundError('구단 자금 기록이 없는 구단주예요.', 'FUNDS_OWNER_NOT_FOUND');
    return ok(c, AdminFundsOwnerSchema, data, 200, 'private, no-store');
  });

  // T-11-263 유저 한 명 조회(프로필 · 접속 · 커리어 · 구단 · 컵 · 결제 · 아이템 · 지급 기록). 운영자가 찾을 때만 읽는다.
  app.get('/v1/admin/users', async (c) => {
    await requireAdmin(c);
    const q = parseWithAppError(AdminUserQuerySchema, c.req.query('q'));
    const data = await adminUser(getDb(c), q, new Date());
    // i18n-ignore: 운영 도구는 한국어
    if (!data) throw notFoundError('찾는 유저가 없어요.', 'ADMIN_USER_NOT_FOUND');
    return ok(c, AdminUserSchema, data, 200, 'private, no-store');
  });

  // T-11-263 아이템 지급(+)·회수(−). 감사 기록(ITEM_GRANTED)을 남기고 지급이면 알림을 보낸다.
  app.post('/v1/admin/users/:profileId/items', requireProfile, idempotency, async (c) => {
    const viewer = await requireAdmin(c);
    const profileId = parseWithAppError(AdminProfileIdSchema, c.req.param('profileId'));
    const input = readBody(c, AdminItemGrantInputSchema);
    const res = await grantOwnerItem(
      getDb(c),
      { profileId, ...input },
      viewer.profileId!,
      nowIso(),
    );
    // i18n-ignore: 운영 도구는 한국어
    if (res === 'missing') throw notFoundError('찾는 유저가 없어요.', 'ADMIN_USER_NOT_FOUND');
    if (res === 'short')
      // i18n-ignore: 운영 도구는 한국어
      throw conflictError('가진 장수보다 많이 회수할 수 없어요.', 'ADMIN_ITEM_SHORT');
    return ok(c, AdminItemGrantResultSchema, { item: input.item, qty: res });
  });

  // T-11-263 매출(소모성 결제 · 광고 제거 알림). 운영자가 열 때만 읽는다.
  app.get('/v1/admin/revenue', async (c) => {
    await requireAdmin(c);
    const days = parseWithAppError(AdminRevenueQuerySchema, c.req.query('days'));
    const data = await revenueReport(getDb(c), new Date(), days);
    return ok(c, AdminRevenueSchema, data, 200, 'private, no-store');
  });

  // T-11-177 친구 초대 현황(T-11-171). 운영자가 열 때만 읽는다.
  app.get('/v1/admin/invites', async (c) => {
    await requireAdmin(c);
    const data = await inviteReport(getDb(c), new Date());
    return ok(c, AdminInviteReportSchema, data, 200, 'private, no-store');
  });

  // 비정상 기록: 검토 대상과 숨겨진 커리어. 매일 cron(repos/anomalies.ts)이 확실한 것은 이미 숨긴다.
  app.get('/v1/admin/anomalies', async (c) => {
    await requireAdmin(c);
    const data = await anomalyReport(c.env.DB, Date.now());
    return ok(c, AnomalyReportSchema, data, 200, 'private, no-store');
  });

  // 명예의 전당 상세·서버 기록 캐시는 바로 지우고, 목록은 TTL(1분)로 바뀐다.
  app.post('/v1/admin/careers/hidden', async (c) => {
    await requireAdmin(c);
    const { careerId, hidden } = readBody(c, CareerHiddenInputSchema);
    if (!(await setCareerHidden(c.env.DB, careerId, hidden, Date.now())))
      throw notFoundError('커리어를 찾을 수 없어요.', 'CAREER_NOT_FOUND');
    purgeEdge(c, STALE.retirementPut(careerId));
    return c.body(null, 204);
  });

  app.get('/v1/admin/comments', async (c) => {
    await requireAdmin(c);
    const q = parseWithAppError(AdminCommentQuerySchema, c.req.query());
    const data = await listRecentComments(getDb(c), q);
    return ok(c, AdminCommentListSchema, data);
  });

  app.post('/v1/admin/comments/purge', async (c) => {
    const viewer = await requireAdmin(c);
    const { profileId } = readBody(c, AdminCommentPurgeInputSchema);
    const deleted = await purgeCommentsBy(getDb(c), profileId, viewer.profileId!, nowIso());
    if (deleted) purgeEdge(c, STALE.commentsPurged());
    return ok(c, AdminCommentPurgeResultSchema, { deleted });
  });

  app.get('/v1/admin/name-reports', async (c) => {
    await requireAdmin(c);
    return ok(c, AdminNameReportListSchema, { items: await listOpenNameReports(getDb(c)) });
  });

  // 가리면 이름이 보이는 공개 조회의 엣지 캐시를 지운다(명예의 전당 목록·팀 랭킹 뒤 페이지는 TTL로).
  app.post('/v1/admin/name-reports/resolve', async (c) => {
    const viewer = await requireAdmin(c);
    const input = readBody(c, AdminNameReportResolveSchema);
    const done = await resolveNameReports(getDb(c), input, viewer.profileId!, nowIso());
    if (!done) throw notFoundError('열린 신고가 없어요.', 'NAME_REPORT_NOT_FOUND');
    if (input.action === 'hide') {
      if (input.kind === 'career') purgeEdge(c, STALE.retirementPut(input.id));
      else
        purgeEdge(c, [
          EDGE.rnOwners,
          ...(done.season !== null ? STALE.teamSaved(done.season) : []),
        ]);
    }
    return c.body(null, 204);
  });
}
