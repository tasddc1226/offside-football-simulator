import { opsD1, type Bindings } from '../env.js';
import { createDb } from '../db/client.js';
import { DAY_MS } from '../time.js';
import { sweepAutomation, AUTOMATION_SWEEP_KEY } from '../db/repos/automationEnforcement.js';
import { sweepAnomaliesPage, type AnomalyCursor } from '../db/repos/anomalies.js';
import { rebuildStaleAchievements } from '../team/ownerAchievements.js';
import { syncGoogleVoided } from '../iap/refunds.js';
import { cleanupExpired } from './cleanup.js';
import { archiveGrowth } from './growthArchive.js';
import { runCareerRetention } from './careerRetention.js';
import { DAILY_META_KEY } from './daily.js';
import { backupDay } from './backup.js';
import { logErrorText } from '../logError.js';
import { runBest11Daily, type Best11DailyCursor } from '../db/repos/best11.js';
import { pruneAbandonedCareers, type PruneResult } from './pruneAbandoned.js';
import { runKpiDaily, type KpiDailyResult } from '../db/repos/kpi.js';
import { CHAT_ROOMS } from '@offside/contracts/chat';
import { chatRoom } from '../chat/socket.js';
import { buildRetireCohort } from '../db/repos/retireCohort.js';
import { purgeEdgeOrigin } from '../edgeCache.js';
import { RETIRE_COHORT_PATH } from '@offside/contracts/retire-cohort';
import { moveClubLogos } from './clubLogoMove.js';
import { trimSeasonComps, type SeasonCompsTrimStep } from './seasonCompsTrim.js';
import { trimNotifications, type NotificationsTrimStep } from './notificationsTrim.js';

export const DAILY_STATE_KEY = 'cron:daily:state';
const LEASE_MS = 4 * 60_000;
export const DAILY_STAGES = [
  'cleanup',
  'automation',
  'anomalies',
  'growthArchive',
  'careerRetention',
  'achievements',
  'iapRefunds',
  'best11',
  'pruneAbandoned',
  'kpi',
  'retireCohort',
  'clubLogos',
  'seasonComps',
  'notifications',
] as const;
type Stage = (typeof DAILY_STAGES)[number];
export type DailyState = {
  day: string;
  stage: number;
  status: 'pending' | 'running' | 'retry' | 'complete';
  token: string;
  leaseUntil: number;
  nextAttemptAt: number;
  attempts: number;
  startedAt: number;
  updatedAt: number;
  results: Partial<Record<Stage, unknown>>;
  error?: string;
};
type StepResult = { done: boolean; result: unknown };
export type DailyStep = (
  stage: Stage,
  logicalAt: number,
  token: string,
  prior?: unknown,
) => Promise<StepResult>;

function steps(env: Bindings): DailyStep {
  return async (stage, at, token, prior) => {
    const db = createDb(env.DB);
    switch (stage) {
      case 'cleanup': {
        const result = await cleanupExpired(env.DB, at, { chunk: 1000, maxChunks: 2 }, opsD1(env));
        return { done: Object.values(result).every((n) => n < 2000), result };
      }
      case 'automation': {
        if (env.AUTOMATION_HIDE_DISABLED === '1') return { done: true, result: null };
        const saved = await env.DB.prepare('SELECT value FROM app_meta WHERE key=?')
          .bind(AUTOMATION_SWEEP_KEY)
          .first<{ value: string }>();
        const prior = saved
          ? (JSON.parse(saved.value) as { through: string; status: string })
          : null;
        if (prior?.status === 'complete' && Date.parse(prior.through) >= at)
          return { done: true, result: prior };
        const result = await sweepAutomation(env.DB, at, false, { maxPages: 1, pageSize: 100 });
        return { done: result?.status === 'complete' && Date.parse(result.through) >= at, result };
      }
      case 'anomalies': {
        const result = await sweepAnomaliesPage(
          env.DB,
          at,
          (prior as { cursor?: AnomalyCursor } | undefined)?.cursor,
        );
        return { done: result.done, result };
      }
      case 'growthArchive': {
        const result = env.BACKUP
          ? await archiveGrowth(env.DB, env.BACKUP, env.ENVIRONMENT, at, {
              maxRows: 10_000,
              suffix: token,
            })
          : 'skipped';
        return { done: result === 'skipped' || result.rows < 10_000, result };
      }
      case 'careerRetention': {
        const result = await runCareerRetention(env, at);
        return { done: result.mode !== 'busy', result };
      }
      case 'achievements': {
        const result = await rebuildStaleAchievements(db, new Date(at).toISOString(), 20);
        return { done: result.refreshed < 20, result };
      }
      case 'iapRefunds':
        return { done: true, result: await syncGoogleVoided(env, db, at) };
      case 'best11': {
        // T-11-463 마감한 시즌 확정 · 빠진 후보 채우기 · 숨김 걸러 내기(세부 포지션 몇 개씩 이어 간다).
        const result = await runBest11Daily(
          db,
          new Date(at).toISOString(),
          (prior as { cursor?: Best11DailyCursor } | undefined)?.cursor,
        );
        return { done: result.done, result };
      }
      case 'pruneAbandoned': {
        // T-11-468 버린 커리어(한 시간 안에 멈추고 일주일 넘게 갱신 없음) 정리. 하루 상한까지 cron마다 이어 간다.
        const result = await pruneAbandonedCareers(env.DB, at, prior as PruneResult | undefined);
        return { done: result.done, result };
      }
      case 'kpi': {
        // T-11-572 운영 지표 대시보드: 전날까지 KST 하루치를 kpi_daily에 모은다(처음엔 90일 거꾸로 채운다).
        const result = await runKpiDaily(
          env.DB,
          at,
          prior as KpiDailyResult | undefined,
          opsD1(env),
          env.CHAT &&
            ((start, end) =>
              Promise.all(
                CHAT_ROOMS.map(async (room) => ({
                  room,
                  ...(await chatRoom(env.CHAT!, room).countBetween(start, end)),
                })),
              )),
        );
        return { done: result.done, result };
      }
      case 'retireCohort': {
        // T-11-675 은퇴 동기 비교 분포(그 시즌 은퇴 커리어, 포지션마다 한 번 읽기). 결과는 시즌 · 포지션별 인원만 남긴다.
        const cohort = await buildRetireCohort(env.DB, new Date(at).toISOString());
        if (env.PUBLIC_API_ORIGIN)
          await purgeEdgeOrigin(env.PUBLIC_API_ORIGIN, [RETIRE_COHORT_PATH]).catch(() => {});
        const n = Object.fromEntries(Object.entries(cohort.pos).map(([p, v]) => [p, v?.n ?? 0]));
        return { done: true, result: { season: cohort.season, n } };
      }
      case 'clubLogos': {
        // T-11-683 옛 형식 구단 엠블럼 이미지를 R2로 옮긴다(틱마다 25행, 끝나면 읽기 한 번).
        const result = await moveClubLogos(env);
        return { done: result === 'skipped' || result.done, result };
      }
      case 'seasonComps': {
        // T-11-829 읽지 않는 옛 시즌 대회별 기록을 비운다(틱마다 rowid 3만, 하루 40만, 끝나면 읽기 한 번).
        const result = await trimSeasonComps(env.DB, prior as SeasonCompsTrimStep | undefined);
        return { done: result.doneToday, result };
      }
      case 'notifications': {
        // T-11-896 만든 지 60일 지났거나 만료된 알림을 지운다(틱마다 1만, 하루 6만, 한국 시간 19~24시는 건너뜀).
        const result = await trimNotifications(
          env.DB,
          prior as NotificationsTrimStep | undefined,
          Date.now,
          { disabled: env.NOTIFICATIONS_TRIM_DISABLED === '1' },
        );
        return { done: result.doneToday, result };
      }
    }
  };
}

/** One bounded stage on the existing five-minute tick. A lost cron or failed stage is picked up next time. */
export async function runDailyStep(
  env: Bindings,
  scheduledAt: number,
  execute: DailyStep = steps(env),
): Promise<DailyState | null> {
  if (env.ENVIRONMENT !== 'production' || !Number.isFinite(scheduledAt)) return null;
  const wall = Date.now();
  const dueDay = backupDay(scheduledAt);
  const { results } = await env.DB.prepare('SELECT key,value FROM app_meta WHERE key IN (?1,?2)')
    .bind(DAILY_STATE_KEY, DAILY_META_KEY)
    .all<{ key: string; value: string }>();
  const previous = results.find((r) => r.key === DAILY_STATE_KEY)?.value;
  const last = JSON.parse(results.find((r) => r.key === DAILY_META_KEY)?.value ?? 'null') as {
    ts?: string;
    day?: string;
    level?: string;
  } | null;
  let state = previous ? (JSON.parse(previous) as DailyState) : null;
  if (!state || state.status === 'complete') {
    const lastDay = state?.day ?? (last?.ts ? (last.day ?? backupDay(Date.parse(last.ts))) : null);
    if (lastDay && lastDay >= dueDay && last?.level !== 'error') return null;
    const nextDay =
      lastDay && last?.level !== 'error'
        ? new Date(Date.parse(lastDay) + DAY_MS).toISOString().slice(0, 10)
        : dueDay;
    state = {
      day: nextDay,
      stage: 0,
      status: 'pending',
      token: '',
      leaseUntil: 0,
      nextAttemptAt: 0,
      attempts: 0,
      startedAt: wall,
      updatedAt: wall,
      results: {},
    };
  }
  if (state.day > dueDay || state.leaseUntil > wall || state.nextAttemptAt > wall) return null;
  const claimed: DailyState = {
    ...state,
    token: crypto.randomUUID(),
    status: 'running',
    leaseUntil: wall + LEASE_MS,
    updatedAt: wall,
  };
  const claimedJson = JSON.stringify(claimed);
  // Compare the whole previous checkpoint: two overlapping ticks cannot own the same step.
  const claim = await env.DB.prepare(
    `INSERT INTO app_meta(key,value) VALUES (?1,?2)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE app_meta.value = ?3 RETURNING key`,
  )
    .bind(DAILY_STATE_KEY, claimedJson, previous ?? null)
    .first();
  if (!claim) return null;
  const stage = DAILY_STAGES[claimed.stage]!;
  let next: DailyState;
  try {
    const result = await execute(
      stage,
      Date.parse(claimed.day) + 19 * 3_600_000,
      claimed.token,
      claimed.results[stage],
    );
    next = {
      ...claimed,
      stage: claimed.stage + (result.done ? 1 : 0),
      status: 'pending',
      leaseUntil: 0,
      attempts: 0,
      nextAttemptAt: 0,
      updatedAt: Date.now(),
      results: { ...claimed.results, [stage]: result.result },
    };
    delete next.error;
    if (next.stage === DAILY_STAGES.length) next.status = 'complete';
  } catch (error) {
    // Do not advance the cursor or run dependent steps after failure.
    next = {
      ...claimed,
      status: 'retry',
      leaseUntil: 0,
      attempts: claimed.attempts + 1,
      nextAttemptAt: Date.now() + Math.min(3_600_000, 300_000 * 2 ** Math.min(claimed.attempts, 4)),
      updatedAt: Date.now(),
      error: logErrorText(error, 500),
    };
  }
  const owner = `EXISTS (SELECT 1 FROM app_meta WHERE key=?1 AND value=?2 AND json_extract(value,'$.leaseUntil') >= ?3)`;
  const completed = JSON.stringify({
    level: 'info',
    job: 'daily',
    day: next.day,
    ts: new Date(next.updatedAt).toISOString(),
    ...next.results,
    durationMs: next.updatedAt - next.startedAt,
  });
  // Completion and checkpoint are committed together; an expired owner cannot publish success.
  const committed = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO app_meta(key,value) SELECT ?4,?5 WHERE ${owner} AND ?6
      ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
    ).bind(
      DAILY_STATE_KEY,
      claimedJson,
      Date.now(),
      DAILY_META_KEY,
      completed,
      next.status === 'complete' ? 1 : 0,
    ),
    env.DB.prepare(
      `UPDATE app_meta SET value=?4 WHERE key=?1 AND value=?2 AND json_extract(value,'$.leaseUntil') >= ?3`,
    ).bind(DAILY_STATE_KEY, claimedJson, Date.now(), JSON.stringify(next)),
  ]);
  if (!committed[1]!.meta.changes) return null;
  if (next.status === 'complete') console.log(completed);
  console.log(
    JSON.stringify({
      level: next.status === 'retry' ? 'error' : 'info',
      job: 'daily-step',
      day: next.day,
      stage,
      status: next.status,
      attempts: next.attempts,
      durationMs: Date.now() - wall,
    }),
  );
  return next;
}

const TICK_BUDGET_MS = 5000;
const ANOMALY_PAGES_PER_TICK = 10;
const ANOMALY_PAGE_SLOW_MS = 2000;
const ANOMALY_PAGE_PAUSE_MS = 50;

/** Checkpoint each small page; allow a bounded burst only for the read-heavy anomaly scan. */
export async function runDailyTick(env: Bindings, scheduledAt: number, execute?: DailyStep) {
  const started = Date.now();
  const perform = execute ?? steps(env);
  let result: DailyState | null = null;
  let completedStages = 0;
  let anomalyPages = 0;
  let stepCount = 0;
  let yieldReason = 'time-budget';
  while (completedStages < 3 && Date.now() - started < TICK_BUDGET_MS) {
    const pageStarted = Date.now();
    let stage: Stage | undefined;
    const measured: DailyStep = (...args) => {
      stage = args[0];
      return perform(...args);
    };
    // Even a failed checkpoint read/claim must retain the overload signal so bulk work yields.
    const next = await runDailyStep(env, scheduledAt, measured).catch((error: unknown) => {
      const message = logErrorText(error);
      console.error(JSON.stringify({ level: 'error', job: 'daily-step', error: message }));
      return { status: 'retry' as const, error: message, stage: undefined };
    });
    if (next && next.stage === undefined) return next;
    if (!next) {
      yieldReason = 'no-claim';
      break;
    }
    result = next;
    stepCount++;
    if (next.status !== 'pending') {
      yieldReason = next.status;
      break;
    }
    const finished = next.stage > DAILY_STAGES.indexOf(stage!);
    if (finished) completedStages++;
    if (stage === 'anomalies') {
      anomalyPages++;
      // Include checkpoint/claim latency: a slow D1 round yields before another page starts.
      if (Date.now() - pageStarted >= ANOMALY_PAGE_SLOW_MS) {
        yieldReason = 'slow-page';
        break;
      }
      if (anomalyPages >= ANOMALY_PAGES_PER_TICK) {
        yieldReason = 'page-limit';
        break;
      }
    }
    if (finished) continue;
    if (stage !== 'anomalies') {
      yieldReason = 'partial-stage';
      break;
    }
    if (Date.now() - started + ANOMALY_PAGE_PAUSE_MS >= TICK_BUDGET_MS) break;
    // Keep user traffic interleaved instead of issuing an uninterrupted maintenance burst.
    await new Promise((resolve) => setTimeout(resolve, ANOMALY_PAGE_PAUSE_MS));
  }
  if (completedStages === 3) yieldReason = 'stage-limit';
  if (stepCount)
    console.log(
      JSON.stringify({
        level: result?.status === 'retry' ? 'error' : 'info',
        job: 'daily-tick',
        day: result?.day,
        stage: result?.stage,
        status: result?.status,
        steps: stepCount,
        anomalyPages,
        durationMs: Date.now() - started,
        yieldReason,
      }),
    );
  return result;
}
