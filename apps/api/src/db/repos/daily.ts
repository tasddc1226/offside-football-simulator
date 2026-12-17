import type {
  DailyBoardResponse,
  DailyChallenge,
  DailyMeResponse,
  DailySummary,
} from '@offside/contracts';
import {
  DAILY,
  DAILY_MARKS,
  DAILY_RANKED,
  dailyDayOf,
  dailyShift,
  dailyStreakNow,
  type DailyStatus,
} from '@offside/contracts/daily-challenge';
import { ENGINE_REV } from '@offside/game/engine-rev';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import { readStrengthState } from '../../clubStrength/store.js';
import type { Db } from '../client.js';
import { newId } from '../ids.js';
import { appMeta, dailyChallenges, dailyRuns, dailyStreaks } from '../schema.js';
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

/** 요약 JSON. 깨졌으면 null(확인 보류로 남은 판 하나가 순위표 전체를 막지 않게). */
function summaryOf(json: string | null): DailySummary | null {
  try {
    return json ? (JSON.parse(json) as DailySummary) : null;
  } catch {
    return null;
  }
}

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
  channel: string,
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
      channel,
    })
    .onConflictDoNothing();
  return (await getRun(db, day, profileId))!;
}

/** T-11-970 끝낸 시즌을 남긴다. 시작 상태인 내 도전권이고 전보다 나아갔을 때만 바뀐다(읽기 없이 PK 한 줄). */
export async function noteProgress(
  db: Db,
  day: string,
  profileId: string,
  p: { runId: string; season: number; age: number },
  now: string,
): Promise<void> {
  await db
    .update(dailyRuns)
    .set({ lastSeason: p.season, lastAge: p.age, progressAt: now })
    .where(
      and(
        eq(dailyRuns.day, day),
        eq(dailyRuns.profileId, profileId),
        eq(dailyRuns.runId, p.runId),
        eq(dailyRuns.status, 'started'),
        sql`coalesce(${dailyRuns.lastSeason}, 0) < ${p.season}`,
      ),
    );
}

/** T-11-970 그날 확정 1위 점수(순위표와 같은 조건). 확정 전이면 final: false. */
export async function topScore(
  db: Db,
  day: string,
): Promise<{ final: boolean; score: number | null }> {
  if (!(await isFinal(db, day))) return { final: false, score: null };
  const [row] = await db
    .select({ top: sql<number | null>`max(${dailyRuns.score})` })
    .from(dailyRuns)
    .where(ranked(day));
  return { final: true, score: row?.top ?? null };
}

/** 결과를 받는다. 시작 상태이고 도전권이 같을 때만 바뀐다(재시도 · 경합은 바뀐 줄 0개). */
export async function finishRun(
  db: Db,
  run: Pick<DailyRunRow, 'day' | 'profileId' | 'runId'>,
  r: {
    score: number;
    summary: DailySummary;
    journalJson: string;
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
      journalKey: null,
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

/** R2에 쓴 것을 확인한 뒤 저널 자리를 R2로 옮기고 D1 사본을 비운다. */
export async function moveJournalToR2(
  db: Db,
  run: Pick<DailyRunRow, 'day' | 'profileId' | 'runId'>,
  key: string,
): Promise<void> {
  await db
    .update(dailyRuns)
    .set({ journalKey: key, journalJson: null })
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
  profileId: string,
  now: string,
): Promise<DailyMeResponse> {
  const rankedMe =
    run?.linked === 1 &&
    run.score !== null &&
    run.finishedAt !== null &&
    DAILY_RANKED.includes(run.status as DailyStatus);
  const [[total], ahead, [streak], final] = await Promise.all([
    db.select({ n: count() }).from(dailyRuns).where(ranked(day)),
    rankedMe
      ? db
          .select({ n: count() })
          .from(dailyRuns)
          .where(
            and(
              ranked(day),
              // 순위표 · 확정과 같은 순서(점수 → 먼저 끝낸 순 → run_id).
              sql`(${dailyRuns.score} > ${run.score} OR (${dailyRuns.score} = ${run.score} AND (${dailyRuns.finishedAt} < ${run.finishedAt} OR (${dailyRuns.finishedAt} = ${run.finishedAt} AND ${dailyRuns.runId} < ${run.runId}))))`,
            ),
          )
      : Promise.resolve(null),
    db.select().from(dailyStreaks).where(eq(dailyStreaks.profileId, profileId)),
    day < dailyDayOf(now) ? isFinal(db, day) : Promise.resolve(false),
  ]);
  const rank = ahead ? (ahead[0]?.n ?? 0) + 1 : null;
  const today = dailyDayOf(now);
  // 그제까지 이어진 기록이면 어제가 확정됐는지 본다(확정 전이면 아직 끊기지 않았다). 그 밖에는 조회하지 않는다.
  const yesterday = dailyShift(today, -1);
  const yFinal =
    streak?.lastDay === dailyShift(today, -2)
      ? day === yesterday
        ? final
        : await isFinal(db, yesterday)
      : true;
  return {
    day,
    status: (run?.status as DailyStatus | undefined) ?? null,
    runId: run?.runId ?? null,
    score: run?.score ?? null,
    rank,
    ranked: total?.n ?? 0,
    linked: run?.linked === 1,
    final,
    streak: { current: dailyStreakNow(streak, today, yFinal), best: streak?.best ?? 0 },
    mark: final && rankedMe && rank !== null && rank <= DAILY_MARKS ? rank : null,
  };
}

export const dailyFinalKey = (day: string) => `daily-final:${day}`;

/** 그날 0시 확정이 끝났나. */
export async function isFinal(db: Db, day: string): Promise<boolean> {
  const [row] = await db
    .select({ key: appMeta.key })
    .from(appMeta)
    .where(eq(appMeta.key, dailyFinalKey(day)));
  return !!row;
}

type BoardRow = {
  score: number;
  status: string;
  summary: string | null;
  nickname: string | null;
};

/**
 * 순위표 첫 페이지(로그인 구단주, 점수 → 먼저 끝낸 순). 닉네임은 이 쿼리 안에서만 profiles를 left join한다(요청자 프로필은 찾지
 * 않는다). 간 길(요약)은 그날이 끝난 뒤에만 싣는다.
 */
export async function boardView(db: Db, day: string, now: string): Promise<DailyBoardResponse> {
  const statuses = DAILY_RANKED.map((st) => `'${st}'`).join(',');
  const [list, [total], final] = await Promise.all([
    db.$client
      .prepare(
        `SELECT r.score AS score, r.status AS status, r.summary_json AS summary, p.nickname AS nickname
         FROM daily_runs r
         LEFT JOIN profiles p ON p.id = r.profile_id
         WHERE r.day = ?1 AND r.linked = 1 AND r.status IN (${statuses}) AND r.score IS NOT NULL
         ORDER BY r.score DESC, r.finished_at, r.run_id LIMIT ?2`,
      )
      .bind(day, DAILY.boardLimit)
      .all<BoardRow>(),
    db.select({ n: count() }).from(dailyRuns).where(ranked(day)),
    isFinal(db, day),
  ]);
  const over = day < dailyDayOf(now);
  return {
    day,
    final,
    total: total?.n ?? 0,
    rows: list.results.map((r, i) => ({
      rank: i + 1,
      owner: r.nickname,
      score: r.score,
      status: r.status as DailyStatus,
      summary: over ? summaryOf(r.summary) : null,
    })),
  };
}
