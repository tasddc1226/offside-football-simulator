/**
 * T-11-865 오늘의 커리어 0시 확정(V1). 그날 결과를 받는 시간(다음 날 0시 + 여유)이 지나면 5분 cron이 한 번:
 *
 * 1. 로그인 구단주의 상위 판을 점수 순으로 서버에서 다시 돌린다(엔진은 여기서만 동적 import — ADR-014 덧붙임). 기기가 보낸 점수 ·
 *    은퇴 나이 · 시즌 수와 같으면 verified, 다르거나 입력을 다시 돌릴 수 없으면 rejected(순위에서 빠진다). 거절을 건너뛰며 상위
 *    DAILY_VERIFY_TOP명을 채우되, 한 번에 DAILY_VERIFY_MAX판까지만 돌린다.
 * 2. 시작한 엔진 판이 지금 서버 판과 다르면(그날 엔진이 바뀐 배포) 다시 돌리지 않고 unverifiable — 순위는 보이고 보상만 보류한다.
 * 3. T-11-970 저널 읽기 실패는 판의 잘못이 아니므로 거절하지 않는다. 그 판만 finished로 두고 그날 확정을 미뤄 다음 5분에 다시 본다(이미
 *    정한 판은 다시 돌리지 않는다). 한 판이 읽히지 않으면 저장소 장애로 보고 그 실행에서는 R2를 더 읽지 않는다. RETRY_UNTIL_MS가 지나도
 *    안 되면 unverifiable로 두고 확정한다. 읽은 뒤의 예외(깨진 저널 · 요약, 엔진 안 예외)는 다시 돌려도 같으므로 바로 unverifiable이다.
 *    저널 자체가 없어진 판도 서버 쪽 유실이라 unverifiable이다. verified가 아닌 까닭은 daily_runs.verify_note와 로그에 남긴다.
 * 4. 그날 결과를 낸 프로필의 연속 참여를 갱신하고, 보관 기간이 지난 날의 저널(R2)을 지운다.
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
  dailyEndsAt,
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
  /** 일시 오류로 다음 5분에 다시 볼 판. 0이 아니면 그날은 아직 확정되지 않았다. */
  retry: number;
  replays: number;
  ms: number;
};

/** retry: 저널을 읽지 못해 아직 정하지 않았다(상태는 finished 그대로). note는 verified가 아닌 까닭(로그 · verify_note). */
type Verdict = { v: 'verified' | 'rejected' | 'unverifiable' | 'retry'; note?: string };

/** 일시 오류를 다시 보는 시한(그날이 끝난 뒤). 아침 결과 푸시(9시) 전에 확정이 끝나게 새벽까지만 기다린다. */
const RETRY_UNTIL_MS = 6 * 3600_000;
/** 한 번 돌 때 저널 읽기를 이어서 해 보는 횟수와 사이 시간. */
const READ_TRIES = 3;
const READ_WAIT_MS = 200;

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
    // 일시 오류로 미룬 날은 메모하지 않는다(다음 5분에 같은 날을 이어서 본다).
    if (!out?.retry) finalDays.add(day);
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
  const verdicts: ({ c: Candidate } & Verdict)[] = [];
  const giveUp = Date.parse(now) >= Date.parse(dailyEndsAt(day)) + RETRY_UNTIL_MS;
  let replays = 0;
  // 이번 실행에서 R2 읽기가 실패했는가. 후보마다 기다리지 않게 나머지 R2 판은 바로 다음 실행으로 미룬다.
  let readDown = false;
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
    // 앞선 실행이 일부만 정하고 미뤘으면 그때 채운 수부터 센다.
    const done = await d1
      .prepare(
        `SELECT count(*) AS n FROM daily_runs
         WHERE day = ?1 AND linked = 1 AND status IN ('verified', 'unverifiable')`,
      )
      .bind(day)
      .first<{ n: number }>();
    let kept = done?.n ?? 0;
    // 엔진은 다시 돌릴 판이 있을 때만 불러온다(일반 요청 경로에는 싣지 않는다).
    let engine: Awaited<ReturnType<typeof loadEngine>> | null = null;
    for (const c of results) {
      if (kept >= DAILY_VERIFY_TOP) break;
      if (c.rev !== ENGINE_REV) {
        verdicts.push({ c, v: 'unverifiable', note: `rev ${c.rev} != ${ENGINE_REV}` });
        kept++;
        continue;
      }
      if (readDown && !giveUp && !c.journalJson) {
        verdicts.push({ c, v: 'retry', note: 'read: skipped after an earlier read failure' });
        kept++;
        continue;
      }
      engine ??= await loadEngine();
      replays++;
      // 시한이 지난 마지막 실행은 건너뛰지 않고 판마다 한 번씩은 읽어 본다(읽히는 판까지 보류로 두지 않게).
      let v = await verify(env, engine, challengeView(challenge), c, readDown ? 1 : READ_TRIES);
      if (v.v === 'retry') {
        readDown = true;
        if (giveUp) v = { ...v, v: 'unverifiable' };
      }
      verdicts.push({ c, ...v });
      if (v.v !== 'rejected') kept++;
    }
  }
  for (const { c, v, note } of verdicts)
    if (note)
      console.warn(
        JSON.stringify({ level: 'warn', job: 'daily-verify', day, run: c.runId, v, note }),
      );
  const retry = verdicts.filter((x) => x.v === 'retry').length;
  const stmts: D1PreparedStatement[] = verdicts.map(({ c, v, note }) =>
    v === 'retry'
      ? d1
          .prepare(
            `UPDATE daily_runs SET verify_note = ?1
             WHERE day = ?2 AND profile_id = ?3 AND run_id = ?4 AND status = 'finished' AND verify_note IS NOT ?1`,
          )
          .bind(note ?? null, day, c.profileId, c.runId)
      : d1
          .prepare(
            `UPDATE daily_runs SET status = ?1, verify_note = ?2, verified_at = ?3
             WHERE day = ?4 AND profile_id = ?5 AND run_id = ?6 AND status = 'finished'`,
          )
          .bind(v, note ?? null, now, day, c.profileId, c.runId),
  );
  const result = (): DailyFinalResult => {
    const count = (v: Verdict['v']) => verdicts.filter((x) => x.v === v).length;
    const out = {
      day,
      verified: count('verified'),
      rejected: count('rejected'),
      unverifiable: count('unverifiable'),
      retry,
      replays,
      ms: Math.round(performance.now() - t0),
    };
    console.log(JSON.stringify({ level: 'info', job: 'daily-final', ...out }));
    return out;
  };
  // 다시 볼 판이 남았으면 정해진 판만 적고 그날 확정(연속 참여 · 확정 표시)은 다음 실행으로 미룬다.
  if (retry) {
    await retryTransientWrite(() => d1.batch(stmts));
    return result();
  }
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
  return result();
}

const loadEngine = async () => {
  const [daily, player] = await Promise.all([
    import('@offside/game/daily'),
    import('@offside/game/daily-player'),
  ]);
  return { replayDaily: daily.replayDaily, dailySpecFor: player.dailySpecFor };
};

const noteOf = (kind: string, detail: unknown) => `${kind}: ${logErrorText(detail, 200)}`;

/** 저널을 읽는다. 읽기 예외는 잠깐 쉬고 몇 번 더 해 본 뒤 던진다. */
async function readWithRetry(env: FinalEnv, c: Candidate, tries: number): Promise<string | null> {
  for (let i = 1; ; i++) {
    try {
      return await readJournal(env, c);
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, READ_WAIT_MS * i));
    }
  }
}

/**
 * 한 판을 다시 돌려 기기 결과와 견준다. 거절은 입력을 다시 돌려 확인한 것만이다: 저널이 그날 판으로 돌지 않거나(replay) 결과가 다르다
 * (mismatch). 저널을 읽지 못했으면 retry, 저널이 사라졌거나 읽은 뒤 예외가 나면(다시 해도 같다) unverifiable.
 */
async function verify(
  env: FinalEnv,
  engine: Awaited<ReturnType<typeof loadEngine>>,
  challenge: ReturnType<typeof challengeView>,
  c: Candidate,
  tries: number,
): Promise<Verdict> {
  let json: string | null;
  try {
    json = await readWithRetry(env, c, tries);
  } catch (e) {
    return { v: 'retry', note: noteOf('read', e) };
  }
  if (!json) return { v: 'unverifiable', note: 'journal missing' };
  try {
    const spec = engine.dailySpecFor({
      day: challenge.day,
      seed: challenge.seed,
      rev: c.rev,
      bal: { v: challenge.bal.v, values: challenge.bal.values as never },
      cs: challenge.cs,
    });
    const r = engine.replayDaily(spec, JSON.parse(json) as DailyJournal);
    if (!r.ok) return { v: 'rejected', note: noteOf(`replay@${r.at}`, r.error) };
    const sum = c.summary ? (JSON.parse(c.summary) as DailySummary) : null;
    const diff = (
      [
        ['score', c.score, r.entry.score],
        ['age', sum?.retireAge, r.entry.age],
        ['seasons', sum?.seasons, r.s.career.length],
      ] as const
    ).filter(([, device, server]) => device !== server);
    return diff.length
      ? {
          v: 'rejected',
          note: `mismatch: ${diff.map(([k, d, sv]) => `${k} ${d ?? '-'}!=${sv}`).join(', ')}`,
        }
      : { v: 'verified' };
  } catch (e) {
    return { v: 'unverifiable', note: noteOf('error', e) };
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
