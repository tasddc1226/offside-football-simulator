import { bucketOf } from './metrics.js';

export function overloadCause(message: string) {
  if (!/D1 DB is overloaded/i.test(message)) return null;
  if (/too many resources/i.test(message)) return 'resources';
  return /queue/i.test(message) ? 'queue' : 'other';
}

/** 이보다 오래 걸린 작업만 남긴다(cron 단계 로그 cron-step과 같은 기준). */
export const SLOW_WORK_MS = 1500;
/** 과부하 로그에 함께 남길 지난 작업의 범위. */
const RECENT_MS = 60_000;
const KEEP = 10;
type Scope = 'api' | 'cron' | 'queue';
type Work = { scope: Scope; name: string; startedAt: number };
// T-11-1012 과부하 직전에 오래 걸린 작업과 지금 도는 작업. 이 아이솔레이트가 본 것만 안다 — 다른 아이솔레이트의 작업은 같은 시각의
// cron-step · queue-slow · 느린 요청 로그로 찾는다.
const running = new Set<Work>();
let recent: (Work & { ms: number })[] = [];

/** 끝난 작업을 적는다. 이름에는 고정된 단계 이름 · 큐 이름 · 라우트 틀만 넣는다(주소 · ID 금지). */
export function noteSlowWork(scope: Scope, name: string, startedAt: number, at = Date.now()) {
  const ms = at - startedAt;
  if (ms >= SLOW_WORK_MS) recent = [...recent, { scope, name, startedAt, ms }].slice(-KEEP);
}
/** 도는 동안 과부하 로그에 running으로 보이는 작업을 시작한다. 돌려준 함수를 부르면 끝나고 걸린 시간을 준다. */
export function startWork(scope: Scope, name: string, startedAt = Date.now()) {
  const work = { scope, name, startedAt };
  running.add(work);
  return (at = Date.now()) => {
    if (running.delete(work)) noteSlowWork(scope, name, startedAt, at);
    return at - startedAt;
  };
}
/** 과부하 로그에 붙이는 지난 · 진행 중 작업. ago는 끝난 뒤 지난 시간(ms). */
function nearbyWork(at: number) {
  recent = recent.filter((w) => at - w.startedAt - w.ms <= RECENT_MS);
  return {
    recent: recent.map(({ scope, name, startedAt, ms }) => ({
      scope,
      name,
      ms,
      ago: at - startedAt - ms,
    })),
    running: [...running]
      .slice(0, KEEP)
      .map(({ scope, name, startedAt }) => ({ scope, name, ms: at - startedAt })),
  };
}

// Only the separate ops DB receives these counters. Never retry on a saturated primary.
// Callers pass a matched route template or a constant job name, never URLs or SQL.
export async function recordOverload(
  ops: Pick<D1Database, 'prepare'> | undefined,
  scope: 'api' | 'cron' | 'background',
  operation: string,
  cause: NonNullable<ReturnType<typeof overloadCause>>,
  at = Date.now(),
) {
  console.warn(JSON.stringify({ job: 'd1-overload', scope, operation, cause, ...nearbyWork(at) }));
  if (!ops) return;
  try {
    await ops
      .prepare(
        `INSERT INTO d1_overloads (bucket,scope,operation,cause,failures,last_at)
      VALUES (?1,?2,?3,?4,1,?5) ON CONFLICT(bucket,scope,operation,cause)
      DO UPDATE SET failures=failures+1,last_at=max(last_at,excluded.last_at)`,
      )
      .bind(bucketOf(at), scope, operation, cause, new Date(at).toISOString())
      .run();
  } catch {
    console.warn(JSON.stringify({ job: 'd1-overload-counter-failed' }));
  }
}
