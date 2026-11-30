import type { DailyChallenge, DailyMeResponse, DailySummary } from '@offside/contracts';
import { DAILY_RANKED, type DailyStatus } from '@offside/contracts/daily-challenge';
import { ENGINE_REV } from '@offside/game/engine-rev';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import { readStrengthState } from '../../clubStrength/store.js';
import type { Db } from '../client.js';
import { newId } from '../ids.js';
import { dailyChallenges, dailyRuns } from '../schema.js';
import { getActiveBalance } from './balance.js';

// T-11-865 데일리 시드 챌린지 저장. 그날 챌린지는 처음 필요할 때 한 번 만들고(INSERT OR IGNORE) 바꾸지 않는다. 도전은 프로필 ·
// 날짜마다 한 줄이라 조회 · 쓰기가 PK 한 번이다. 순위 계산은 daily_runs_board_idx를 탄다.

export type ChallengeRow = typeof dailyChallenges.$inferSelect;
export type DailyRunRow = typeof dailyRuns.$inferSelect;
type Spec = { bal: DailyChallenge['bal']; cs: DailyChallenge['cs'] };

export const challengeView = (row: ChallengeRow): DailyChallenge => {
  const spec = JSON.parse(row.specJson) as Spec;
  return { day: row.day, seed: row.seed, rev: row.engineRev, bal: spec.bal, cs: spec.cs };
};

export async function getChallenge(db: Db, day: string): Promise<ChallengeRow | undefined> {
  const [row] = await db.select().from(dailyChallenges).where(eq(dailyChallenges.day, day));
  return row;
}

/** 그날 챌린지(없으면 지금 활성 밸런스 · 구단 전력표 · 엔진 판으로 만든다). 동시에 만들어도 먼저 들어간 한 줄만 남는다. */
export async function ensureChallenge(
  db: Db,
  d1: D1Database,
  day: string,
  now: string,
): Promise<ChallengeRow> {
  const found = await getChallenge(db, day);
  if (found) return found;
  const [balance, strength] = await Promise.all([getActiveBalance(db), readStrengthState(d1)]);
  const spec: Spec = {
    bal: { v: balance?.version ?? 0, values: balance?.values ?? {} },
    cs: { v: strength.snapshot.v, values: strength.snapshot.values },
  };
  await db
    .insert(dailyChallenges)
    .values({
      day,
      seed: crypto.getRandomValues(new Uint32Array(1))[0]!,
      engineRev: ENGINE_REV,
      balV: spec.bal.v,
      csV: spec.cs.v,
      specJson: JSON.stringify(spec),
      createdAt: now,
    })
    .onConflictDoNothing();
  return (await getChallenge(db, day))!;
}

export async function getRun(
  db: Db,
  day: string,
  profileId: string,
): Promise<DailyRunRow | undefined> {
  const [row] = await db
    .select()
    .from(dailyRuns)
    .where(and(eq(dailyRuns.day, day), eq(dailyRuns.profileId, profileId)));
  return row;
}

/** 도전권을 만든다. 이미 있으면 그 줄을 그대로 돌려준다(하루 한 번). */
export async function startRun(
  db: Db,
  day: string,
  profileId: string,
  rev: number,
  linked: boolean,
  now: string,
): Promise<DailyRunRow> {
  await db
    .insert(dailyRuns)
    .values({
      day,
      profileId,
      runId: newId('dly'),
      status: 'started',
      rev,
      linked: linked ? 1 : 0,
      startedAt: now,
    })
    .onConflictDoNothing();
  return (await getRun(db, day, profileId))!;
}

/** 결과를 받는다. 시작 상태이고 도전권이 같을 때만 바뀐다(재시도 · 경합은 바뀐 줄 0개). */
export async function finishRun(
  db: Db,
  run: Pick<DailyRunRow, 'day' | 'profileId' | 'runId'>,
  r: {
    score: number;
    summary: DailySummary;
    journalKey: string | null;
    journalJson: string | null;
    linked: boolean;
    now: string;
  },
): Promise<boolean> {
  const res = await db
    .update(dailyRuns)
    .set({
      status: 'finished',
      score: r.score,
      summaryJson: JSON.stringify(r.summary),
      journalKey: r.journalKey,
      journalJson: r.journalJson,
      linked: r.linked ? 1 : 0,
      finishedAt: r.now,
    })
    .where(
      and(
        eq(dailyRuns.day, run.day),
        eq(dailyRuns.profileId, run.profileId),
        eq(dailyRuns.runId, run.runId),
        eq(dailyRuns.status, 'started'),
      ),
    );
  return (res.meta.changes ?? 0) > 0;
}

/** R2 쓰기가 실패했을 때 저널을 D1에 옮겨 둔다. */
export async function keepJournalInD1(
  db: Db,
  run: Pick<DailyRunRow, 'day' | 'profileId' | 'runId'>,
  json: string,
): Promise<void> {
  await db
    .update(dailyRuns)
    .set({ journalKey: null, journalJson: json })
    .where(
      and(
        eq(dailyRuns.day, run.day),
        eq(dailyRuns.profileId, run.profileId),
        eq(dailyRuns.runId, run.runId),
      ),
    );
}

/** 그날 시작한 사람 수. */
export async function countPlayers(db: Db, day: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(dailyRuns).where(eq(dailyRuns.day, day));
  return row?.n ?? 0;
}

const ranked = (day: string) =>
  and(
    eq(dailyRuns.day, day),
    eq(dailyRuns.linked, 1),
    inArray(dailyRuns.status, [...DAILY_RANKED]),
  );

/** 내 결과와 (임시) 순위. 순위는 로그인 구단주이고 순위에 드는 상태일 때만 센다(점수 → 먼저 끝낸 순). */
export async function meView(
  db: Db,
  day: string,
  run: DailyRunRow | undefined,
): Promise<DailyMeResponse> {
  const rankedMe =
    run?.linked === 1 &&
    run.score !== null &&
    run.finishedAt !== null &&
    DAILY_RANKED.includes(run.status as DailyStatus);
  const [[total], ahead] = await Promise.all([
    db.select({ n: count() }).from(dailyRuns).where(ranked(day)),
    rankedMe
      ? db
          .select({ n: count() })
          .from(dailyRuns)
          .where(
            and(
              ranked(day),
              sql`(${dailyRuns.score} > ${run.score} OR (${dailyRuns.score} = ${run.score} AND ${dailyRuns.finishedAt} < ${run.finishedAt}))`,
            ),
          )
      : Promise.resolve(null),
  ]);
  return {
    day,
    status: (run?.status as DailyStatus | undefined) ?? null,
    runId: run?.runId ?? null,
    score: run?.score ?? null,
    rank: ahead ? (ahead[0]?.n ?? 0) + 1 : null,
    ranked: total?.n ?? 0,
    linked: run?.linked === 1,
  };
}
