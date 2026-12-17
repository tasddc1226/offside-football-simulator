import {
  DailyDaySchema,
  DailyFinishRequestSchema,
  DailyMeResponseSchema,
  DailyProgressRequestSchema,
  DailyProgressResponseSchema,
  DailyStartRequestSchema,
  DailyStartResponseSchema,
  DailyTodayResponseSchema,
  DailyBoardResponseSchema,
  type DailyBoardResponse,
  type DailyTodayResponse,
} from '@offside/contracts';
import {
  DAILY,
  DAILY_KEEP_DAYS,
  type DailyStatus,
  dailyAcceptsFinish,
  dailyDayOf,
  dailyEndsAt,
  dailyShift,
} from '@offside/contracts/daily-challenge';
import { resolveBalance } from '@offside/contracts';
import type { Context, Hono } from 'hono';
import { journalKeyFor, putJournal } from '../daily/journal.js';
import { getActiveBalance } from '../db/repos/balance.js';
import {
  boardView,
  challengeView,
  countPlayers,
  ensureChallenge,
  finishRun,
  getChallenge,
  getRun,
  meView,
  moveJournalToR2,
  noteProgress,
  startRun,
  topScore,
} from '../db/repos/daily.js';
import { getProfile, hasAccount } from '../db/repos/profiles.js';
import { edgeCached } from '../edgeCache.js';
import { EDGE } from '../edgeKeys.js';
import { getDb, type AppEnv } from '../env.js';
import { parseWithAppError } from '../errors.js';
import { logErrorText } from '../logError.js';
import { dailyText as en } from '../i18n/en/daily.js';
import { dailyText as ja } from '../i18n/ja/daily.js';
import { dailyText as ko } from '../i18n/ko/daily.js';
import { dailyText as zh } from '../i18n/zh/daily.js';
import { reqLang } from '../lang.js';
import { getSessionOrThrow, requireProfile } from '../middleware/requireProfile.js';
import { conflictError, NO_STORE, notFoundError, nowIso, ok, readBody } from './shared.js';

// T-11-865 데일리 시드 챌린지(오늘의 커리어). 하루(한국 날짜) 하나, 모두에게 같은 선수 · 시드 · 고정 밸런스로 공식 도전 한 번.
// 결과는 카드 · 명예의 전당 · 구단 자금에 들어가지 않는다. 밸런스 dailyOpen이 0이면 닫혀 있다(기본).
// - today: 세션 · 프로필을 조회하지 않는 공개 조회(엣지 캐시) · 쓰지 않는다. 그날 챌린지는 5분 cron이나 첫 start가 만든다.
// - start · finish · me: 세션 필요(익명 프로필도 할 수 있다). 순위는 로그인 구단주만.
// 재현 검증(0시 확정)은 이 요청 경로에서 하지 않는다 — 엔진은 확정 cron에서만 불러온다(ADR-014 덧붙임).

const TEXT = { ko, en, ja, zh };
const T = (c: Context<AppEnv>) => TEXT[reqLang(c)];
/** 열려 있을 때 today 캐시(참여 인원은 근사). 닫혀 있을 땐 짧게(열면 곧 보이게). */
const TODAY_TTL = 3600;
const CLOSED_TTL = 300;
/** 열렸지만 그날 챌린지가 아직 없을 때(0시 직후 cron 전). */
const PREPARING_TTL = 30;
/** 순위표: 진행 중인 날은 1분(쓰기마다 지우지 않는다), 확정된 날은 1시간. */
const BOARD_TTL = 60;
const BOARD_FINAL_TTL = 3600;

/** T-11-970 어제 1위가 확정되기 전 새벽에는 짧게 담아 확정된 점수가 곧 보이게 한다. */
const TOP_PENDING_TTL = 300;
const TOP_PENDING_MS = 7 * 3600_000;

const dailyOpen = (values: Parameters<typeof resolveBalance>[0] | undefined) =>
  resolveBalance(values).dailyOpen >= 1;

export function registerDailyRoutes(app: Hono<AppEnv>) {
  app.get('/v1/daily/today', async (c) => {
    const db = getDb(c);
    const now = nowIso();
    const day = dailyDayOf(now);
    const endsAt = dailyEndsAt(day);
    // 다음 0시를 넘겨 담지 않는다.
    const left = Math.max(1, Math.floor((Date.parse(endsAt) - Date.now()) / 1000));
    // 어제가 아직 확정되지 않았을 수 있는 시간(0시~7시)이고 1위 점수가 비었으면 짧게 담는다.
    const early = Date.parse(endsAt) - Date.now() > 86400_000 - TOP_PENDING_MS;
    const data = await edgeCached<DailyTodayResponse>(
      c,
      EDGE.dailyToday(day),
      (d) =>
        Math.min(
          !d.open
            ? CLOSED_TTL
            : !d.challenge
              ? PREPARING_TTL
              : early && d.lastTop == null
                ? TOP_PENDING_TTL
                : TODAY_TTL,
          left,
        ),
      async () => {
        const balance = await getActiveBalance(db);
        if (!dailyOpen(balance?.values))
          return { day, open: false, endsAt, challenge: null, players: 0, lastTop: null };
        // 공개 조회는 쓰지 않는다. 그날 챌린지는 5분 cron(0시 첫 실행)이나 start가 만든다 — 그 전엔 '준비 중'(challenge null).
        const [row, players, top] = await Promise.all([
          getChallenge(db, day),
          countPlayers(db, day),
          topScore(db, dailyShift(day, -1)),
        ]);
        const challenge = row ? challengeView(row) : null;
        return { day, open: true, endsAt, challenge, players, lastTop: top.score };
      },
    );
    return ok(c, DailyTodayResponseSchema, data, 200, 'public, max-age=60');
  });

  app.post('/v1/daily/:day/start', requireProfile, async (c) => {
    const db = getDb(c);
    const now = nowIso();
    const day = parseWithAppError(DailyDaySchema, c.req.param('day'));
    const body = readBody(c, DailyStartRequestSchema);
    if (day !== dailyDayOf(now)) throw conflictError(T(c).day, 'DAILY_DAY');
    const balance = await getActiveBalance(db);
    if (!dailyOpen(balance?.values)) throw notFoundError(T(c).closed, 'DAILY_CLOSED');
    const { profileId, channel } = getSessionOrThrow(c);
    const [challenge, existing] = await Promise.all([
      ensureChallenge(db, c.env.DB, day, now),
      getRun(db, day, profileId),
    ]);
    // 이미 시작했으면 그 도전권을 그대로 돌려준다(엔진 판이 그 뒤 바뀌었어도).
    let run = existing;
    if (!run) {
      // 그날 판보다 옛 엔진이면 업데이트 안내. 같은 날 배포로 더 새 판이 된 기기는 그 판으로 기록하고, 확정 때 서버 판과 다르면
      // 재현하지 않는다(unverifiable — 순위는 보이고 보상만 보류, 오너 결정).
      if (body.rev < challenge.engineRev) throw conflictError(T(c).rev, 'DAILY_REV');
      const profile = await getProfile(db, profileId);
      run = await startRun(
        db,
        day,
        profileId,
        body.rev,
        !!profile && hasAccount(profile) && !profile.deletedAt,
        now,
        channel,
      );
    }
    return ok(
      c,
      DailyStartResponseSchema,
      {
        runId: run.runId,
        status: run.status as DailyStatus,
        rev: run.rev,
        startedAt: run.startedAt,
        fresh: !existing,
        challenge: challengeView(challenge),
      },
      200,
      NO_STORE,
    );
  });

  // T-11-970 시즌을 끝낼 때마다 한 번(판당 많아야 30번쯤). 세션 확인 + PK 한 줄 쓰기뿐이고, 맞지 않으면 조용히 넘긴다.
  app.post('/v1/daily/:day/progress', requireProfile, async (c) => {
    const now = nowIso();
    const day = parseWithAppError(DailyDaySchema, c.req.param('day'));
    const body = readBody(c, DailyProgressRequestSchema);
    if (dailyAcceptsFinish(day, now))
      await noteProgress(getDb(c), day, getSessionOrThrow(c).profileId, body, now);
    return ok(c, DailyProgressResponseSchema, { ok: true }, 200, NO_STORE);
  });

  app.post('/v1/daily/:day/finish', requireProfile, async (c) => {
    const db = getDb(c);
    const now = nowIso();
    const day = parseWithAppError(DailyDaySchema, c.req.param('day'));
    const body = readBody(c, DailyFinishRequestSchema);
    const profileId = getSessionOrThrow(c).profileId;
    const [run, challenge] = await Promise.all([getRun(db, day, profileId), getChallenge(db, day)]);
    if (!run || !challenge) throw notFoundError(T(c).notStarted, 'DAILY_NOT_STARTED');
    if (run.runId !== body.runId) throw conflictError(T(c).run, 'DAILY_RUN');
    // 이미 받은 결과면 다시 쓰지 않고 그대로 돌려준다(업로드 재시도).
    if (run.status === 'started') {
      if (!dailyAcceptsFinish(day, now)) throw conflictError(T(c).late, 'DAILY_LATE');
      const j = body.journal;
      const json = JSON.stringify(j);
      // 저널은 시작한 엔진 판으로 기록된다(도중에 앱이 업데이트돼도 j.rev는 시작 때 판).
      if (
        j.rev !== run.rev ||
        j.day !== day ||
        j.seed !== challenge.seed ||
        new TextEncoder().encode(json).length > DAILY.journalMaxBytes
      )
        throw conflictError(T(c).journal, 'DAILY_JOURNAL');
      const profile = await getProfile(db, profileId);
      // T-11-970 저널을 결과와 같은 쓰기로 D1에 먼저 남기고, R2에 쓴 것을 확인한 뒤 옮긴다. 그 사이 요청이 끊겨도 저널이
      // 사라지지 않는다(전에는 R2 쓰기 전에 끊기면 재시도가 저널을 다시 쓰지 않아 확정 때 거절됐다). 이긴 요청만 옮긴다.
      const won = await finishRun(db, run, {
        score: body.score,
        summary: body.summary,
        journalJson: json,
        // 시작한 뒤 로그인했으면 순위에 넣는다.
        linked: !!profile && hasAccount(profile) && !profile.deletedAt,
        now,
      });
      const key = journalKeyFor(c.env, day, run.runId);
      if (won && key && (await putJournal(c.env, key, json)))
        await moveJournalToR2(db, run, key).catch((e: unknown) =>
          console.error(
            JSON.stringify({
              level: 'error',
              job: 'daily-journal-move',
              error: logErrorText(e, 300),
            }),
          ),
        );
    }
    const after = await getRun(db, day, profileId);
    return ok(
      c,
      DailyMeResponseSchema,
      await meView(db, day, after, profileId, now),
      200,
      NO_STORE,
    );
  });

  app.get('/v1/daily/:day/me', requireProfile, async (c) => {
    const db = getDb(c);
    const day = parseWithAppError(DailyDaySchema, c.req.param('day'));
    const profileId = getSessionOrThrow(c).profileId;
    const run = await getRun(db, day, profileId);
    return ok(
      c,
      DailyMeResponseSchema,
      await meView(db, day, run, profileId, nowIso()),
      200,
      NO_STORE,
    );
  });

  // 순위표(세션 · 프로필 조회 없음). 첫 페이지만 엣지에 담는다: 진행 중인 날은 1분, 확정된 날은 1시간(다시 바뀌지 않는다).
  app.get('/v1/daily/:day/board', async (c) => {
    const db = getDb(c);
    const day = parseWithAppError(DailyDaySchema, c.req.param('day'));
    const now = nowIso();
    // 앞날 · 보관 기간 밖은 비어 있다(캐시 키가 늘지 않게 거절).
    if (day > dailyDayOf(now) || day < dailyShift(dailyDayOf(now), -DAILY_KEEP_DAYS))
      throw notFoundError(T(c).noBoard, 'DAILY_DAY');
    const data = await edgeCached<DailyBoardResponse>(
      c,
      EDGE.dailyBoard(day),
      (d) => (d.final ? BOARD_FINAL_TTL : BOARD_TTL),
      () => boardView(db, day, now),
    );
    return ok(c, DailyBoardResponseSchema, data, 200, 'public, max-age=60');
  });
}
