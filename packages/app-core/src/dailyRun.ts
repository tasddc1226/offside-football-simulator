import type { AppState } from './state.js';
import type { FunnelEvent } from './funnelEvents.js';
// ───────── 오늘의 커리어 판 (웹 · 앱 공용, T-11-865b) ─────────
// 데일리 판은 일반 커리어 세이브(ft_save)와 따로 저장한다(ft_daily). 저장하는 것은 그날 조건 · 도전권 · 입력 저널뿐이고, 이어 할 때는
// 저널을 처음부터 다시 돌려 상태를 만든다(엔진 replay와 같은 길이라 기기 상태와 서버 재현이 어긋나지 않는다).
//
// 판에 들어갈 때 전역 세계(구단명 · 밸런스 · 구단 전력 · 활성 RNG)를 담아 두고(captureWorld), 나올 때 되돌린다. 화면은 나온 뒤 일반
// 커리어를 다시 불러온다(restoreGame). 데일리 판은 'game' · 'dailyResult' 화면에서만 열려 있다(셸이 화면을 떠날 때 leaveDaily).
import type {
  DailyChallenge,
  DailyFinishRequest,
  DailyMeResponse,
  DailyStartResponse,
  DailySummary,
  DailyTodayResponse,
} from '@offside/contracts';
import { dailyDayOf } from '@offside/contracts/daily-challenge';
import type { BalanceOverrides } from '@offside/contracts/balance';
import {
  armDailyFence,
  captureWorld,
  dailyStep,
  startDaily,
  type DailyRun,
  type DailySpec,
} from '@offside/game/daily';
import { dailySpecFor } from '@offside/game/daily-player';
import { ENGINE_REV } from '@offside/game/engine-rev';
import { LAST_PHASE } from '@offside/game/data';
import type { GameState, HofEntry, Pending } from '@offside/game/types';
import { finishDailyRun, sendDailyProgress, startDailyRun } from './api/daily.js';
import { dailyChallengeText as L } from './i18n/ko/dailyChallenge.js';
import { randomName, randomNumber, savedDraftIdentity } from './state.js';
import type { ApiError } from './api/client.js';
import { setDailyDriver } from './dailyHook.js';
import { reportError } from './errorReport.js';
import {
  dailyStateFor,
  loadDaily,
  persistDaily as persist,
  type DailySaved,
} from './dailyStore.js';

export {
  DAILY_SAVE_KEY,
  dailyStateFor,
  loadDaily,
  pruneDaily,
  type DailySaved,
} from './dailyStore.js';

let live: { run: DailyRun; saved: DailySaved; restore: () => void; disarm: () => void } | null =
  null;

/** 서버가 발행한 그날 조건 → 엔진 실행 조건. rev는 이 도전이 기록되는 엔진 판. */
export const dailySpecOf = (c: DailyChallenge, rev: number): DailySpec =>
  dailySpecFor({
    day: c.day,
    seed: c.seed,
    rev,
    bal: { v: c.bal.v, values: c.bal.values as BalanceOverrides },
    cs: c.cs,
  });

/** 이 기기 엔진으로 그 판을 할 수 있나(다르면 업데이트 안내). */
export const dailyRevOk = (rev: number): boolean => rev === ENGINE_REV;

function open(run: DailyRun, saved: DailySaved, restore: () => void): void {
  const disarm = armDailyFence(() => {
    saved.stray = (saved.stray ?? 0) + 1;
    console.warn('[daily] game rng used outside a daily step');
  });
  live = { run, saved, restore, disarm };
  setDailyDriver({
    step(s, op) {
      run.s = s;
      return dailyStep(run, op);
    },
    save(s) {
      run.s = s;
      saved.j = run.j;
      noteSeason(saved, s);
      return persist(saved);
    },
    retired: noteDailyRetired,
    leave: leaveDaily,
  });
}

/** T-11-970 시즌을 끝냈으면 서버에 한 번 알린다. 기다리지 않고, 실패해도 게임에 닿지 않는다. 은퇴한 판은 결과 업로드가 대신한다. */
function noteSeason(saved: DailySaved, s: GameState): void {
  const season = s.career.length;
  if (s.retired || season <= (saved.seasons ?? 0)) return;
  saved.seasons = season;
  void sendDailyProgress(saved.challenge.day, { runId: saved.runId, season, age: s.age }).catch(
    () => {},
  );
}

/** 판에서 나온다: 입력 감시를 풀고 전역 세계를 되돌린다. 화면은 이어서 일반 커리어를 다시 불러온다. */
export function leaveDaily(): void {
  if (!live) return;
  live.disarm();
  setDailyDriver(null);
  live.restore();
  live = null;
}

/** 도전권을 받은 뒤 판을 처음 시작한다. 이 기기 엔진 판이 도전권과 다르면 던진다(화면은 먼저 dailyRevOk로 본다). */
export function enterDaily(
  start: DailyStartResponse,
  who: { name: string; number: number },
): GameState {
  leaveDaily();
  const restore = captureWorld();
  let run: DailyRun;
  try {
    run = startDaily(dailySpecOf(start.challenge, start.rev), {
      ...who,
      cid: crypto.randomUUID(),
    });
  } catch (e) {
    restore();
    throw e;
  }
  const saved: DailySaved = {
    v: 1,
    runId: start.runId,
    rev: start.rev,
    challenge: start.challenge,
    j: run.j,
    status: 'playing',
  };
  persist(saved);
  open(run, saved, restore);
  return run.s;
}

/**
 * 저장해 둔 오늘 판을 이어 한다(저널을 처음부터 다시 돌린다). 오늘 판이 아니거나 · 끝났거나 · 엔진 판이 다르거나 · 다시 돌릴 수 없으면 null.
 */
export function resumeDaily(today = dailyDayOf(new Date().toISOString())): GameState | null {
  const r = resumeOf(today);
  return 's' in r ? r.s : null;
}

type Resume = { s: GameState } | { why: 'none' | 'rev' | 'fail' };

/**
 * T-11-940 저널 중간 입력을 다시 돌릴 수 없으면(버그로 저널 밖 변경이 섞였을 때) 판 전체를 버리지 않고 돌릴 수 있는 데까지만 이어 한다.
 * 그 앞 입력은 서버 재현도 같은 결과라 공식 도전으로 그대로 남는다. 어디서 끊겼는지는 오류 보고로 남긴다.
 */
function resumeOf(today: string): Resume {
  const saved = loadDaily();
  if (!saved || saved.status !== 'playing' || saved.challenge.day !== today) return { why: 'none' };
  if (!dailyRevOk(saved.rev)) return { why: 'rev' };
  leaveDaily();
  const restore = captureWorld();
  const j = saved.j;
  const replay = (n: number): DailyRun => {
    const run = startDaily(dailySpecOf(saved.challenge, saved.rev), {
      name: j.name,
      number: j.number,
      cid: j.cid,
    });
    for (const op of j.ops.slice(0, n)) dailyStep(run, op);
    return run;
  };
  let run: DailyRun;
  try {
    run = replay(0);
    for (let i = 0; i < j.ops.length; i++) {
      try {
        dailyStep(run, j.ops[i]!);
      } catch (e) {
        reportError('error', e, `daily.resume ${i}/${j.ops.length}`);
        // 엔진이 적용 도중 던졌으면 상태가 반쯤 바뀌었으니 그 앞까지 다시 돌린다.
        if (run.broken) run = replay(i);
        saved.j = run.j;
        persist(saved);
        break;
      }
    }
  } catch (e) {
    restore();
    console.warn('[daily] resume failed', e);
    return { why: 'fail' };
  }
  run.s.pending = pendingOf(run);
  open(run, saved, restore);
  return { s: run.s };
}

/** 다시 돌린 판의 흐름으로 화면 대기 상태(pending)를 만든다. 시즌 결산 시트는 다시 띄우지 않고 이적 시장부터 연다. */
function pendingOf(run: DailyRun): Pending | null {
  const { s, f } = run;
  if (f.ev) return { type: 'event', id: f.ev, then: s.phase > LAST_PHASE ? 'seasonEnd' : null };
  if (f.at === 'market') return { type: 'market', res: null, m: run.m };
  if (f.at === 'ended') return { type: 'market', res: null, m: null };
  if (s.phase > LAST_PHASE) return { type: 'seasonEnd' };
  return null;
}

/** 은퇴한 판의 요약(서버 계약 DailySummarySchema). 뛴 구단은 차례대로, 같은 구단 연속은 한 번. */
export function dailySummaryOf(s: GameState, entry: HofEntry): DailySummary {
  const clubs: string[] = [];
  for (const r of s.career) {
    const id = r.clubId;
    if (id && clubs[clubs.length - 1] !== id) clubs.push(id.slice(0, 40));
  }
  return {
    retireAge: entry.age,
    seasons: s.career.length,
    peak: entry.peak,
    apps: entry.apps,
    goals: entry.goals,
    assists: entry.assists,
    trophies: entry.trophies,
    clubs: clubs.slice(0, 30),
  };
}

/** 데일리 판을 은퇴했다(game-actions dailyRetire → host.dailyRetired). 결과를 굳혀 저장한다. */
export function noteDailyRetired(entry: HofEntry): void {
  if (!live) return;
  const { run, saved } = live;
  saved.j = run.j;
  saved.status = 'done';
  saved.result = { score: entry.score, summary: dailySummaryOf(run.s, entry) };
  persist(saved);
}

export type DailyUpload =
  | { ok: true; me: DailyMeResponse; saved: DailySaved }
  | { ok: false; error: ApiError; saved: DailySaved | null };

/** 결과를 올린다(이미 올렸으면 그 응답). 결과 화면이 열릴 때 · 다시 시도할 때 부른다. */
export async function uploadDailyResult(): Promise<DailyUpload> {
  const saved = loadDaily();
  const none: ApiError = { code: 'DAILY_NONE', message: '', retryable: false };
  if (!saved || saved.status !== 'done' || !saved.result) return { ok: false, error: none, saved };
  if (saved.me) return { ok: true, me: saved.me, saved };
  const r = await finishDailyRun(saved.challenge.day, {
    runId: saved.runId,
    rev: saved.rev,
    score: saved.result.score,
    summary: saved.result.summary,
    journal: saved.j as DailyFinishRequest['journal'],
  });
  if (!r.ok) return { ok: false, error: r.error, saved };
  saved.me = r.data;
  persist(saved);
  return { ok: true, me: r.data, saved };
}

export type DailyOpen =
  /** fresh: 새로 시작했다(false면 이어 하기). */
  | { ok: true; s: GameState; fresh: boolean }
  /** result: 오늘 판을 이미 끝냈다(결과 화면으로). */
  | { ok: false; result: true }
  | { ok: false; result?: false; text: string };

/**
 * 오늘의 커리어를 연다: 이 기기에 진행 중인 오늘 판이 있으면 이어 하고, 없으면 도전권을 받아 새로 시작한다. 부르기 전에 셸이 일반
 * 커리어를 저장해 둔다(판에 들어가면 화면 상태가 데일리 판으로 바뀐다).
 */
export async function openDailyRun(t: DailyTodayResponse): Promise<DailyOpen> {
  const local = dailyStateFor(t.day);
  if (local === 'done') return { ok: false, result: true };
  if (local === 'playing') {
    const r = resumeOf(t.day);
    if ('s' in r) return { ok: true, s: r.s, fresh: false };
    return { ok: false, text: r.why === 'rev' ? L.update : L.resumeFailed };
  }
  if (!t.open) return { ok: false, text: L.closed };
  if (!t.challenge) return { ok: false, text: L.preparing };
  if (ENGINE_REV < t.challenge.rev) return { ok: false, text: L.update };
  const r = await startDailyRun(t.day, ENGINE_REV);
  if (!r.ok)
    return {
      ok: false,
      text:
        r.error.reason === 'DAILY_REV'
          ? L.update
          : r.error.reason === 'DAILY_CLOSED'
            ? L.closed
            : L.startFailed,
    };
  if (r.data.status !== 'started') return { ok: false, result: true };
  // 이미 시작한 도전권인데 이 기기에 저널이 없다(다른 기기에서 시작했거나 기록을 지웠다). 새로 시작하면 같은 시드로 다시 뛰는 셈이라
  // 막는다(공식 도전은 하루 한 번).
  if (!r.data.fresh) return { ok: false, text: L.otherDevice };
  if (!dailyRevOk(r.data.rev)) return { ok: false, text: L.update };
  const who = savedDraftIdentity() ?? { name: randomName(), number: randomNumber() };
  return { ok: true, s: enterDaily(r.data, who), fresh: true };
}

/** 플랫폼이 게임 화면을 준비한 다음 일반 커리어를 보호하고 데일리 판으로 전환한다. */
export async function playDailyRun(
  t: DailyTodayResponse,
  appState: Pick<AppState, 'G' | 'report' | 'tab' | 'screen'>,
  save: () => void,
  trackFunnel: (event: FunnelEvent) => void,
  scrollTop: () => void,
  nextPending: () => void,
): Promise<string | null> {
  // 진행 중인 일반 커리어를 먼저 저장한다(판에 들어가면 화면 상태가 데일리 판으로 바뀐다).
  if (appState.G && !appState.G.daily) save();
  const r = await openDailyRun(t);
  if (!r.ok) {
    if (r.result) {
      appState.screen = 'dailyResult';
      return null;
    }
    return r.text;
  }
  trackFunnel({ kind: 'daily', action: r.fresh ? 'start' : 'resume' });
  appState.G = r.s;
  appState.report = null;
  appState.tab = 'season';
  appState.screen = 'game';
  scrollTop();
  if (r.s.pending) nextPending();
  return null;
}
