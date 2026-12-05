/**
 * T-11-865 오늘의 커리어 0시 확정(V1). 그날 결과를 받는 시간(다음 날 0시 + 여유)이 지나면 5분 cron이 한 번:
 *
 * 1. 로그인 구단주의 상위 판을 점수 순으로 서버에서 다시 돌린다(엔진은 여기서만 동적 import — ADR-014 덧붙임). 기기가 보낸 점수 ·
 *    은퇴 나이 · 시즌 수와 같으면 verified, 다르거나 다시 돌릴 수 없으면 rejected(순위에서 빠진다). 거절을 건너뛰며 상위
 *    DAILY_VERIFY_TOP명을 채우되, 한 번에 DAILY_VERIFY_MAX판까지만 돌린다.
 * 2. 시작한 엔진 판이 지금 서버 판과 다르면(그날 엔진이 바뀐 배포) 다시 돌리지 않고 unverifiable — 순위는 보이고 보상만 보류한다.
 * 3. 그날 결과를 낸 프로필의 연속 참여를 갱신하고, 보관 기간이 지난 날의 저널(R2)을 지운다.
 *
 * 같은 날을 두 번 돌리지 않게 app_meta에 표시를 남긴다. 상태 변경은 finished인 줄만 바꾼다(조건부).
 */
import type { DailyJournal } from '@offside/game/daily';
import { ENGINE_REV } from '@offside/game/engine-rev';
import type { DailySummary } from '@offside/contracts';
import {
  DAILY_KEEP_DAYS,
  DAILY_VERIFY_MAX,
  DAILY_VERIFY_TOP,
  dailyDayOf,
  dailyFinalizable,
  dailyShift,
} from '@offside/contracts/daily-challenge';
import { createDb, type Db } from '../db/client.js';
import { challengeView, dailyFinalKey, getChallenge, isFinal } from '../db/repos/daily.js';
import { retryTransientWrite } from '../db/retry.js';
import type { Bindings } from '../env.js';
import { logErrorText } from '../logError.js';
import { journalKeyOf, readJournal } from './journal.js';

type FinalEnv = Pick<Bindings, 'DB' | 'BACKUP' | 'ENVIRONMENT'>;

type Candidate = {
  profileId: string;
  runId: string;
  rev: number;
  score: number;
  summary: string | null;
  journalKey: string | null;
  journalJson: string | null;
};

export type DailyFinalResult = {
  day: string;
  verified: number;
  rejected: number;
  unverifiable: number;
  replays: number;
  ms: number;
};

type Verdict = 'verified' | 'rejected' | 'unverifiable';

/** 이 아이솔레이트가 확정을 확인한 날짜들(5분마다 app_meta를 다시 읽지 않는다). */
const finalDays = new Set<string>();
export const resetDailyFinalMemo = () => finalDays.clear();

/** 놓친 날을 다시 보는 범위(일). 하루 내내 확정이 실패한 날도 이어서 확정한다(연속 참여가 날짜 순으로 쌓이게 오래된 날부터). */
const CATCH_UP_DAYS = 3;

/**
 * 5분 cron: 받는 시간이 끝났는데 아직 확정하지 않은 날(어제, 놓쳤으면 그 전날들)을 오래된 날부터 한 번에 하루 확정한다.
 * 챌린지가 없던 날(닫혀 있던 날)은 건너뛴다. 한 일이 없으면 null.
 */
export async function runDailyFinal(env: FinalEnv, at: number): Promise<DailyFinalResult | null> {
  const now = new Date(at).toISOString();
  const today = dailyDayOf(now);
  const db = createDb(env.DB);
  for (let n = CATCH_UP_DAYS; n >= 1; n--) {
    const day = dailyShift(today, -n);
    if (finalDays.has(day) || !dailyFinalizable(day, now)) continue;
    if (await isFinal(db, day)) {
      finalDays.add(day);
      continue;
    }
    const out = await finalizeDay(env, db, day, now);
    finalDays.add(day);
    if (out) return out;
  }
  return null;
}

export async function finalizeDay(
  env: FinalEnv,
  db: Db,
  day: string,
  now: string,
): Promise<DailyFinalResult | null> {
  const t0 = performance.now();
  const d1 = db.$client;
  const challenge = await getChallenge(db, day);
  if (!challenge) return null;
  const verdicts: { c: Candidate; v: Verdict; score?: number }[] = [];
  let replays = 0;
  {
    const { results } = await d1
      .prepare(
        `SELECT profile_id AS profileId, run_id AS runId, rev, score, summary_json AS summary,
           journal_key AS journalKey, journal_json AS journalJson
         FROM daily_runs
         WHERE day = ?1 AND linked = 1 AND status = 'finished' AND score IS NOT NULL
         ORDER BY score DESC, finished_at, run_id LIMIT ?2`,
      )
      .bind(day, DAILY_VERIFY_MAX)
      .all<Candidate>();
    let kept = 0;
    // 엔진은 다시 돌릴 판이 있을 때만 불러온다(일반 요청 경로에는 싣지 않는다).
    let engine: Awaited<ReturnType<typeof loadEngine>> | null = null;
    for (const c of results) {
      if (kept >= DAILY_VERIFY_TOP) break;
      if (c.rev !== ENGINE_REV) {
        verdicts.push({ c, v: 'unverifiable' });
        kept++;
        continue;
      }
      engine ??= await loadEngine();
      replays++;
      const v = await verify(env, engine, challengeView(challenge), c);
      verdicts.push({ c, ...v });
      if (v.v !== 'rejected') kept++;
    }
  }
  const stmts: D1PreparedStatement[] = verdicts.map(({ c, v, score }) =>
    d1
      .prepare(
        `UPDATE daily_runs SET status = ?1, score = coalesce(?2, score), verified_at = ?3
         WHERE day = ?4 AND profile_id = ?5 AND run_id = ?6 AND status = 'finished'`,
      )
      .bind(v, score ?? null, now, day, c.profileId, c.runId),
  );
  // 연속 참여: 그날 결과를 낸(거절되지 않은) 로그인 구단주(보상 기준과 같다). 전날까지 이어졌으면 +1, 아니면 1부터.
  const prev = dailyShift(day, -1);
  stmts.push(
    d1
      .prepare(
        `INSERT INTO daily_streaks (profile_id, current, best, last_day)
         SELECT profile_id, 1, 1, ?1 FROM daily_runs
         WHERE day = ?1 AND linked = 1 AND status IN ('finished', 'verified', 'unverifiable')
         ON CONFLICT(profile_id) DO UPDATE SET
           current = CASE WHEN daily_streaks.last_day = ?2 THEN daily_streaks.current + 1
                          WHEN daily_streaks.last_day = ?1 THEN daily_streaks.current ELSE 1 END,
           best = max(daily_streaks.best, CASE WHEN daily_streaks.last_day = ?2 THEN daily_streaks.current + 1
                          WHEN daily_streaks.last_day = ?1 THEN daily_streaks.current ELSE 1 END),
           last_day = ?1`,
      )
      .bind(day, prev),
  );
  stmts.push(
    d1
      .prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)')
      .bind(dailyFinalKey(day), now),
  );
  await retryTransientWrite(() => d1.batch(stmts));
  await pruneJournals(env, dailyShift(day, -DAILY_KEEP_DAYS));
  const count = (v: Verdict) => verdicts.filter((x) => x.v === v).length;
  const out: DailyFinalResult = {
    day,
    verified: count('verified'),
    rejected: count('rejected'),
    unverifiable: count('unverifiable'),
    replays,
    ms: Math.round(performance.now() - t0),
  };
  console.log(JSON.stringify({ level: 'info', job: 'daily-final', ...out }));
  return out;
}

const loadEngine = async () => {
  const [daily, player] = await Promise.all([
    import('@offside/game/daily'),
    import('@offside/game/daily-player'),
  ]);
  return { replayDaily: daily.replayDaily, dailySpecFor: player.dailySpecFor };
};

/** 한 판을 다시 돌려 기기 결과와 견준다. 저널이 없거나 모양이 틀리거나 다시 돌리다 막히면 거절이다. */
async function verify(
  env: FinalEnv,
  engine: Awaited<ReturnType<typeof loadEngine>>,
  challenge: ReturnType<typeof challengeView>,
  c: Candidate,
): Promise<{ v: Verdict; score?: number }> {
  try {
    const json = await readJournal(env, c);
    if (!json) return { v: 'rejected' };
    const j = JSON.parse(json) as DailyJournal;
    const spec = engine.dailySpecFor({
      day: challenge.day,
      seed: challenge.seed,
      rev: c.rev,
      bal: { v: challenge.bal.v, values: challenge.bal.values as never },
      cs: challenge.cs,
    });
    const r = engine.replayDaily(spec, j);
    if (!r.ok) return { v: 'rejected' };
    const sum = c.summary ? (JSON.parse(c.summary) as DailySummary) : null;
    const same =
      r.entry.score === c.score &&
      sum !== null &&
      r.entry.age === sum.retireAge &&
      r.s.career.length === sum.seasons;
    return same ? { v: 'verified', score: r.entry.score } : { v: 'rejected' };
  } catch (e) {
    console.error(
      JSON.stringify({ level: 'error', job: 'daily-verify', error: logErrorText(e, 300) }),
    );
    return { v: 'rejected' };
  }
}

/** 보관 기간이 지난 날의 저널을 R2에서 지운다(그날 묶음 하나만, 실패해도 확정은 끝난 것으로 둔다). */
async function pruneJournals(env: FinalEnv, day: string): Promise<void> {
  if (!env.BACKUP) return;
  const prefix = journalKeyOf(env.ENVIRONMENT, day, '').replace(/\.json$/, '');
  try {
    let cursor: string | undefined;
    do {
      const list = await env.BACKUP.list({ prefix, ...(cursor ? { cursor } : {}) });
      if (list.objects.length) await env.BACKUP.delete(list.objects.map((o) => o.key));
      cursor = list.truncated ? list.cursor : undefined;
    } while (cursor);
  } catch (e) {
    console.error(
      JSON.stringify({ level: 'error', job: 'daily-journal-prune', error: logErrorText(e, 300) }),
    );
  }
}
