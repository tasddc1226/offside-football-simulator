import {
  DailyDaySchema,
  DailyFinishRequestSchema,
  DailyMeResponseSchema,
  DailyStartRequestSchema,
  DailyStartResponseSchema,
  DailyTodayResponseSchema,
  type DailyTodayResponse,
} from '@offside/contracts';
import {
  DAILY,
  dailyAcceptsFinish,
  dailyDayOf,
  dailyEndsAt,
} from '@offside/contracts/daily-challenge';
import { resolveBalance } from '@offside/contracts';
import type { Context, Hono } from 'hono';
import { putJournal } from '../daily/journal.js';
import { getActiveBalance } from '../db/repos/balance.js';
import {
  challengeView,
  countPlayers,
  ensureChallenge,
  finishRun,
  getChallenge,
  getRun,
  meView,
  startRun,
} from '../db/repos/daily.js';
import { getProfile, hasAccount } from '../db/repos/profiles.js';
import { edgeCached } from '../edgeCache.js';
import { EDGE } from '../edgeKeys.js';
import { getDb, type AppEnv } from '../env.js';
import { parseWithAppError } from '../errors.js';
import { dailyText as en } from '../i18n/en/daily.js';
import { dailyText as ja } from '../i18n/ja/daily.js';
import { dailyText as ko } from '../i18n/ko/daily.js';
import { dailyText as zh } from '../i18n/zh/daily.js';
import { reqLang } from '../lang.js';
import { getSessionOrThrow, requireProfile } from '../middleware/requireProfile.js';
import { conflictError, NO_STORE, notFoundError, nowIso, ok, readBody } from './shared.js';

// T-11-865 데일리 시드 챌린지(오늘의 커리어). 하루(한국 날짜) 하나, 모두에게 같은 선수 · 시드 · 고정 밸런스로 공식 도전 한 번.
// 결과는 카드 · 명예의 전당 · 구단 자금에 들어가지 않는다. 밸런스 dailyOpen이 0이면 닫혀 있다(기본).
// - today: 세션 · 프로필을 조회하지 않는 공개 조회(엣지 캐시). 그날 챌린지가 없으면 그때 한 번 만든다(보통은 5분 cron이 먼저 만든다).
// - start · finish · me: 세션 필요(익명 프로필도 할 수 있다). 순위는 로그인 구단주만.
// 재현 검증(0시 확정)은 이 요청 경로에서 하지 않는다 — 엔진은 확정 cron에서만 불러온다(ADR-014 덧붙임).

const TEXT = { ko, en, ja, zh };
const T = (c: Context<AppEnv>) => TEXT[reqLang(c)];
/** 열려 있을 때 today 캐시(참여 인원은 근사). 닫혀 있을 땐 짧게(열면 곧 보이게). */
const TODAY_TTL = 3600;
const CLOSED_TTL = 300;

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
    const data = await edgeCached<DailyTodayResponse>(
      c,
      EDGE.dailyToday(day),
      (d) => Math.min(d.open ? TODAY_TTL : CLOSED_TTL, left),
      async () => {
        const balance = await getActiveBalance(db);
        if (!dailyOpen(balance?.values))
          return { day, open: false, endsAt, challenge: null, players: 0 };
        const [row, players] = await Promise.all([
          ensureChallenge(db, c.env.DB, day, now),
          countPlayers(db, day),
        ]);
        return { day, open: true, endsAt, challenge: challengeView(row), players };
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
    const challenge = await ensureChallenge(db, c.env.DB, day, now);
    if (body.rev !== challenge.engineRev) throw conflictError(T(c).rev, 'DAILY_REV');
    const profileId = getSessionOrThrow(c).profileId;
    const existing = await getRun(db, day, profileId);
    let run = existing;
    if (!run) {
      const profile = await getProfile(db, profileId);
      run = await startRun(
        db,
        day,
        profileId,
        challenge.engineRev,
        !!profile && hasAccount(profile) && !profile.deletedAt,
        now,
      );
    }
    return ok(
      c,
      DailyStartResponseSchema,
      {
        runId: run.runId,
        status: run.status as 'started',
        startedAt: run.startedAt,
        challenge: challengeView(challenge),
      },
      200,
      NO_STORE,
    );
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
      if (
        body.rev !== run.rev ||
        j.rev !== run.rev ||
        j.day !== day ||
        j.seed !== challenge.seed ||
        new TextEncoder().encode(json).length > DAILY.journalMaxBytes
      )
        throw conflictError(T(c).journal, 'DAILY_JOURNAL');
      const profile = await getProfile(db, profileId);
      const key = await putJournal(c.env, day, run.runId, json);
      await finishRun(db, run, {
        score: body.score,
        summary: body.summary,
        journalKey: key,
        journalJson: key ? null : json,
        // 시작한 뒤 로그인했으면 순위에 넣는다.
        linked: !!profile && hasAccount(profile) && !profile.deletedAt,
        now,
      });
    }
    const after = await getRun(db, day, profileId);
    return ok(c, DailyMeResponseSchema, await meView(db, day, after), 200, NO_STORE);
  });

  app.get('/v1/daily/:day/me', requireProfile, async (c) => {
    const db = getDb(c);
    const day = parseWithAppError(DailyDaySchema, c.req.param('day'));
    const run = await getRun(db, day, getSessionOrThrow(c).profileId);
    return ok(c, DailyMeResponseSchema, await meView(db, day, run), 200, NO_STORE);
  });
}
