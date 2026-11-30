import { resolveBalance } from '@offside/contracts';
import { dailyDayOf } from '@offside/contracts/daily-challenge';
import { createDb } from '../db/client.js';
import { getActiveBalance } from '../db/repos/balance.js';
import { ensureChallenge, getChallenge } from '../db/repos/daily.js';
import type { Bindings } from '../env.js';

/**
 * T-11-865 5분 cron: 오늘의 커리어가 열려 있으면 그날 챌린지를 미리 만든다(0시 직후 첫 실행). 이미 있으면 조회 한 번으로 끝난다.
 * 만들어지는 순간의 활성 밸런스 · 구단 전력표가 그날 고정값이 된다.
 */
export async function prepareDailyChallenge(
  env: Pick<Bindings, 'DB'>,
  at: number,
): Promise<'exists' | 'closed' | 'created'> {
  const db = createDb(env.DB);
  const now = new Date(at).toISOString();
  const day = dailyDayOf(now);
  if (await getChallenge(db, day)) return 'exists';
  const balance = await getActiveBalance(db);
  if (resolveBalance(balance?.values).dailyOpen < 1) return 'closed';
  await ensureChallenge(db, env.DB, day, now);
  return 'created';
}
