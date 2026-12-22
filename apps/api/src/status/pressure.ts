import { bucketOf } from './metrics.js';

export function overloadCause(message: string) {
  if (!/D1 DB is overloaded/i.test(message)) return null;
  if (/too many resources/i.test(message)) return 'resources';
  return /queue/i.test(message) ? 'queue' : 'other';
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
  console.warn(JSON.stringify({ job: 'd1-overload', scope, operation, cause }));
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
