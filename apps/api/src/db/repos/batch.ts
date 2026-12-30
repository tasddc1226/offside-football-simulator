import type { SQL } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { Db } from '../client.js';

/**
 * Drizzle `db.batch` 래퍼. 빈 배열이면 no-op. D1에는 대화형 트랜잭션이 없으므로(설계 결정 2) 한 요청의
 * 여러 쓰기는 이 함수로 묶어 보낸다:
 *
 * ```ts
 * await runBatch(db, [
 *   db.update(profiles).set({ deletedAt: now }).where(eq(profiles.id, id)),
 *   db.delete(idempotency).where(eq(idempotency.ownerProfileId, id)),
 * ]);
 * ```
 *
 * batch는 단일 SQL 트랜잭션으로 실행되므로 항목 하나가 실패하면 전부 롤백된다.
 */
export async function runBatch(db: Db, statements: BatchItem<'sqlite'>[]): Promise<unknown[]> {
  if (statements.length === 0) return [];
  return db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
}

/**
 * 값이 붙은 원시 SQL을 batch에 넣는다. drizzle(0.45)의 D1 batch는 `db.run(sql`…${값}`)`에서 준비된 문장(stmt)을 찾는데 원시
 * 쿼리에는 그것이 없어 던진다. 그래서 stmt만 붙여 준다.
 */
export function rawItem(db: Db, query: SQL, action: 'run' | 'all' = 'run'): BatchItem<'sqlite'> {
  const item = action === 'run' ? db.run(query) : db.all(query);
  return Object.assign(item, { stmt: db.$client.prepare(item.getQuery().sql) });
}
