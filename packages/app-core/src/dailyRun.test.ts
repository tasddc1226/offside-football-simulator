import type { DailyStartResponse } from '@offside/contracts';
import { BAL } from '@offside/game/balance';
import { CLUBS } from '@offside/game/data';
import { dailyCanonical, replayDaily, type DailyJournal } from '@offside/game/daily';
import { ENGINE_REV } from '@offside/game/engine-rev';
import { createRng, getActiveRng, setActiveRng } from '@offside/game/rng';
import { setStorage } from '@offside/game/storage';
import type { GameState, HofEntry } from '@offside/game/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { auctionView, doAuction, doAuctionRefresh } from './auction-view.js';
import { saveGame } from './career.js';
import { isDailyRun } from './dailyHook.js';
import {
  dailySpecOf,
  dailyStateFor,
  DAILY_SAVE_KEY,
  openDailyRun,
  playDailyRun,
  enterDaily,
  leaveDaily,
  loadDaily,
  pruneDaily,
  resumeDaily,
} from './dailyRun.js';
import { createGameActions, type GameHost } from './game-actions.js';
import { buyPeek, peekView } from './potential-peek.js';
import { createSheetController, initialSheetState } from './sheet-controller.js';
import { initialAppState } from './state.js';
import './keyMoments.js';
import { dailyTapTarget } from './dailyStore.js';
import { sendDailyProgress, startDailyRun } from './api/daily.js';
import { dailyChallengeText as DL } from './i18n/ko/dailyChallenge.js';

vi.mock('./api/daily.js', () => ({
  startDailyRun: vi.fn(),
  finishDailyRun: vi.fn(),
  sendDailyProgress: vi.fn(async () => ({ ok: true, data: { ok: true } })),
}));

const mem = new Map<string, string>();
setStorage({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) });

const DAY = '2026-12-01';
const start = (seed = 4242): DailyStartResponse => ({
  runId: 'dly_test',
  status: 'started',
  fresh: true,
  rev: ENGINE_REV,
  startedAt: '2026-12-01T03:00:00.000Z',
  challenge: {
    day: DAY,
    seed,
    rev: ENGINE_REV,
    bal: { v: 3, values: { potMean: 77 } },
    cs: { v: 0, values: {} },
  },
});

/**
 * 화면 액션(game-actions)만으로 데일리 판을 은퇴까지 뛴다. 시트가 열려 있으면 기본 버튼 · 첫 선택지를 누른다(감속 모션이라
 * 미니게임은 확률 판정). retireAt 나이가 되면 이적 시장에서 은퇴한다. resumeAt 시즌 뒤에 한 번 앱을 껐다 켠 것처럼 판을 다시 연다.
 */
async function playThroughActions(opts: {
  retireAt: number;
  seed?: number;
  resumeAt?: number;
  /** 미니게임을 켜고 바늘 위치를 정한다(null은 시간 초과). */
  tap?: () => number | null;
  /** 구간을 진행하기 전마다 선수 탭에서 하는 일(경매 · 평가 보기). */
  between?: (G: GameState) => void;
  /** T-11-990 결과 창에서 '잠시 닫기'를 누르고, 연출은 눌러서 넘긴다. */
  later?: boolean;
}) {
  const state = initialAppState();
  state.G = enterDaily(start(opts.seed), { name: '오늘선수', number: 10 });
  const sheet = createSheetController(initialSheetState(), {
    tick: async () => {},
    painted: async () => {},
    motionOK: () => !!opts.tap,
  });
  let retired: HofEntry | null = null;
  const host: GameHost = {
    state,
    sheet,
    save: () => void saveGame(state.G),
    toast: vi.fn(),
    scrollTop: vi.fn(),
    uploadSeason: vi.fn(),
    uploadRetirement: vi.fn(),
    dailyMilestone: vi.fn(),
    trackPage: (p) => {
      if (p === 'dailyResult')
        retired = loadDaily()?.result ? ({ score: loadDaily()!.result!.score } as HofEntry) : null;
    },
    analytics: {
      replace: vi.fn(),
      start: vi.fn(),
      play: vi.fn(),
      firstSeason: vi.fn(),
      retire: vi.fn(),
    },
  };
  const a = createGameActions(host);
  /** 연출(판정 · 중계)은 타이머로 흐르므로 시간을 밀어 끝까지 보낸다. 구간 중계 시트는 확인을 눌러야 끝난다. */
  async function pump(p: Promise<unknown>) {
    let done = false;
    void p.finally(() => (done = true));
    for (let k = 0; k < 400 && !done; k++) {
      await vi.advanceTimersByTimeAsync(4000);
      const v = sheet.state.view;
      if (v?.kind === 'block') {
        const b = sheet.state.buttons;
        if (opts.later && b.length > 1) closed++;
        (opts.later ? b.at(-1) : b.find((x) => x.cls === 'btn-primary'))?.fn();
      } else if (opts.later && v?.kind === 'steps') v.skip?.();
      else if (v?.kind === 'minigame' && v.ok === null) v.onTap(opts.tap!());
    }
    if (!done) throw new Error('stuck');
  }
  let resumed: { before: string; after: string } | null = null;
  let closed = 0;
  for (let t = 0; t < 4000 && !retired; t++) {
    const G = state.G!;
    if (
      opts.resumeAt &&
      !resumed &&
      G.career.length === opts.resumeAt &&
      !G.pending &&
      !sheet.state.view
    ) {
      const before = dailyCanonical(G, getActiveRng().getState().seed);
      leaveDaily();
      const back = resumeDaily(DAY)!;
      resumed = { before, after: dailyCanonical(back, getActiveRng().getState().seed) };
      state.G = back;
      continue;
    }
    const v = sheet.state.view;
    if (v) {
      if (v.kind === 'event') await pump(a.chooseEvent(0));
      else if (v.kind === 'contract') v.onSign();
      else if (v.kind === 'market') {
        const p = G.pending;
        const n = p?.type === 'market' ? (p.m?.options.length ?? 0) : 0;
        if (G.age >= opts.retireAt || n === 0) a.doRetire();
        else a.pickOption(0);
      } else {
        const ok =
          sheet.state.buttons.find((b) => b.cls === 'btn-primary') ?? sheet.state.buttons[0];
        if (ok) ok.fn();
        else await vi.advanceTimersByTimeAsync(600);
      }
    } else if (G.pending) a.nextPending();
    else {
      opts.between?.(G);
      await pump(a.advance());
    }
    await vi.advanceTimersByTimeAsync(1000);
  }
  return {
    milestones: host.dailyMilestone,
    state,
    retired: retired as HofEntry | null,
    resumed,
    closed,
  };
}

describe('오늘의 커리어 판 (T-11-865b)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T03:00:00.000Z'));
    mem.clear();
    vi.mocked(sendDailyProgress).mockClear();
  });
  afterEach(() => {
    leaveDaily();
    vi.useRealTimers();
  });

  it('화면 액션으로 은퇴까지 뛴 저널을 서버처럼 다시 돌리면 같은 상태다 · 일반 세이브는 건드리지 않는다', async () => {
    const { state, retired } = await playThroughActions({ retireAt: 30 });
    expect(retired).not.toBeNull();
    const G = state.G!;
    expect(G.retired).toBe(true);
    expect(isDailyRun(G)).toBe(true);
    expect(mem.has('ft_save')).toBe(false);
    const saved = loadDaily()!;
    expect(saved.status).toBe('done');
    expect(saved.stray ?? 0).toBe(0);
    expect(saved.result!.score).toBe(retired!.score);
    expect(saved.result!.summary).toMatchObject({ retireAge: G.age, seasons: G.career.length });
    const live = dailyCanonical(G, getActiveRng().getState().seed);
    leaveDaily();
    const rep = replayDaily(
      dailySpecOf(saved.challenge, saved.rev),
      JSON.parse(JSON.stringify(saved.j)) as DailyJournal,
    );
    expect(rep.ok).toBe(true);
    if (rep.ok) expect(dailyCanonical(rep.s, rep.rng)).toBe(live);
  }, 60_000);

  it('도중에 앱을 껐다 켜도(저널로 다시 열기) 같은 상태에서 이어진다', async () => {
    const { milestones, resumed, retired, state } = await playThroughActions({
      retireAt: 28,
      resumeAt: 3,
    });
    expect(milestones).toHaveBeenCalledTimes(3);
    expect(milestones).toHaveBeenNthCalledWith(1, 'phase_one');
    expect(milestones).toHaveBeenNthCalledWith(2, 'season_one');
    expect(milestones).toHaveBeenNthCalledWith(3, 'season_five');
    expect(resumed).not.toBeNull();
    expect(resumed!.after).toBe(resumed!.before);
    expect(retired).not.toBeNull();
    const saved = loadDaily()!;
    // T-11-970 끝낸 시즌마다 한 번씩만 알리고(다시 열어도 반복하지 않는다), 은퇴한 뒤에는 알리지 않는다.
    const sent = vi.mocked(sendDailyProgress).mock.calls.map(([day, b]) => [day, b.season]);
    expect(sent.length).toBeGreaterThan(2);
    expect(sent).toEqual(sent.map((_, i) => [DAY, i + 1]));
    expect(sent.length).toBeLessThanOrEqual(state.G!.career.length);
    const live = dailyCanonical(state.G!, getActiveRng().getState().seed);
    leaveDaily();
    const rep = replayDaily(dailySpecOf(saved.challenge, saved.rev), saved.j);
    expect(rep.ok && dailyCanonical(rep.s, rep.rng)).toBe(live);
  }, 60_000);

  // 결과 창이 다음 장면을 바로 열든, 닫아 두고 나중에 열든, 연출을 넘기든 저널과 점수가 같아야 한다.
  it('이어 보기 · 잠시 닫기 · 연출 넘기기가 달라도 저널과 재현 점수가 같다 (T-11-990)', async () => {
    const runs = [];
    for (const later of [false, true]) {
      mem.clear();
      const { state, retired, closed } = await playThroughActions({
        retireAt: 33,
        seed: 77,
        later,
      });
      expect(retired).not.toBeNull();
      expect(closed > 0).toBe(later);
      const saved = loadDaily()!;
      const live = dailyCanonical(state.G!, getActiveRng().getState().seed);
      leaveDaily();
      const rep = replayDaily(dailySpecOf(saved.challenge, saved.rev), saved.j);
      expect(rep.ok ? rep.entry.score : rep.error).toBe(saved.result!.score);
      expect(rep.ok && dailyCanonical(rep.s, rep.rng)).toBe(live);
      // 세리머니 장면은 데일리 판에 없다.
      expect(state.G!.celebrations).toBeUndefined();
      runs.push({ ops: saved.j.ops, score: saved.result!.score });
    }
    expect(runs[1]).toEqual(runs[0]);
  }, 60_000);

  it('첫 훈련은 데일리 판에서 휴식 그대로다 (T-11-990)', () => {
    expect(enterDaily(start(), { name: 'A', number: 1 }).training).toBe('rest');
  });

  it('판에서 나오면 구단명 · 밸런스 · 활성 RNG가 들어가기 전으로 돌아간다', () => {
    CLUBS[0]!.name = '내가 바꾼 이름';
    const potMean = BAL.potMean;
    setActiveRng(createRng(99));
    const before = getActiveRng().getState().seed;
    const G = enterDaily(start(), { name: 'A', number: 1 });
    expect(G.daily).toEqual({ day: DAY, seed: 4242 });
    expect(BAL.potMean).toBe(77);
    expect(CLUBS[0]!.name).not.toBe('내가 바꾼 이름');
    leaveDaily();
    expect(CLUBS[0]!.name).toBe('내가 바꾼 이름');
    expect(BAL.potMean).toBe(potMean);
    expect(getActiveRng().getState().seed).toBe(before);
  });

  it('이어 하기: 다른 날 · 다른 엔진 판 · 끝난 판은 열지 않고, 지난날 판은 지운다', () => {
    enterDaily(start(), { name: 'A', number: 1 });
    leaveDaily();
    expect(dailyStateFor(DAY)).toBe('playing');
    // T-11-970 홈 칸: 진행 중이면 바로 판, 끝냈으면 결과, 날이 바뀌었거나 판이 없으면 소개.
    const noon = '2026-12-01T03:00:00.000Z';
    expect(dailyTapTarget(DAY, noon)).toBe('play');
    expect(dailyTapTarget(DAY, '2026-12-01T15:00:00.000Z')).toBe('daily');
    expect(resumeDaily('2026-12-02')).toBeNull();
    const saved = loadDaily()!;
    mem.set(DAILY_SAVE_KEY, JSON.stringify({ ...saved, rev: ENGINE_REV + 1 }));
    expect(resumeDaily(DAY)).toBeNull();
    mem.set(DAILY_SAVE_KEY, JSON.stringify({ ...saved, status: 'done' }));
    expect(resumeDaily(DAY)).toBeNull();
    expect(dailyTapTarget(DAY, noon)).toBe('dailyResult');
    pruneDaily('2026-12-01T15:10:00.000Z');
    // 끝냈지만 결과를 못 올린 판은 받는 시간(다음 날 0시 + 30분) 동안 남긴다.
    expect(loadDaily()).not.toBeNull();
    pruneDaily('2026-12-01T16:00:00.000Z');
    expect(loadDaily()).toBeNull();
    expect(dailyTapTarget(DAY, noon)).toBe('daily');
  });

  it('데일리 판 세이브는 ft_daily에만 쓴다', () => {
    const G: GameState = enterDaily(start(), { name: 'A', number: 1 });
    expect(saveGame(G)).toBe(true);
    expect(mem.has('ft_save')).toBe(false);
    expect(JSON.parse(mem.get(DAILY_SAVE_KEY)!)).toMatchObject({
      runId: 'dly_test',
      status: 'playing',
    });
  });

  it('opens a new daily run, then resumes without spending a second ticket', async () => {
    const today = {
      day: DAY,
      open: true,
      endsAt: '2026-12-01T15:00:00.000Z',
      challenge: start().challenge,
      players: 1,
    };
    const state = initialAppState();
    const save = vi.fn();
    const track = vi.fn();
    const scroll = vi.fn();
    const play = () => playDailyRun(today, state, save, track, scroll, vi.fn());
    vi.mocked(startDailyRun).mockClear().mockResolvedValueOnce({ ok: true, data: start() });
    expect(await play()).toBeNull();
    expect(state.screen).toBe('game');
    expect(state.tab).toBe('season');
    expect(track).toHaveBeenCalledWith({ kind: 'daily', action: 'start' });
    leaveDaily();
    expect(await play()).toBeNull();
    expect(track).toHaveBeenLastCalledWith({ kind: 'daily', action: 'resume' });
    expect(startDailyRun).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(save).not.toHaveBeenCalled();
  });

  it('이미 시작한 도전권인데 이 기기에 저널이 없으면 새로 시작하지 않는다(하루 한 번)', async () => {
    const today = {
      day: DAY,
      open: true,
      endsAt: '2026-12-01T15:00:00.000Z',
      challenge: start().challenge,
      players: 1,
    };
    vi.mocked(startDailyRun).mockResolvedValueOnce({
      ok: true,
      data: { ...start(), fresh: false },
    });
    expect(await openDailyRun(today)).toEqual({ ok: false, text: DL.otherDevice });
    expect(loadDaily()).toBeNull();
    vi.mocked(startDailyRun).mockResolvedValueOnce({ ok: true, data: start() });
    const r = await openDailyRun(today);
    expect(r.ok && isDailyRun(r.s)).toBe(true);
    expect(loadDaily()?.runId).toBe('dly_test');
  });
  it('미니게임을 크게 빗나가거나 시간이 지나도 판정이 멈추지 않고, 저널에는 탭 오차 2로 남는다 (T-11-940)', async () => {
    let k = 0;
    const { state, retired } = await playThroughActions({
      retireAt: 28,
      // 시간 초과 · 양 끝(구간에서 멀리) · 가운데 근처를 번갈아 누른다.
      tap: () => [null, 0, 1, 0.5][k++ % 4]!,
    });
    expect(retired).not.toBeNull();
    const saved = loadDaily()!;
    const taps = saved.j.ops.flatMap((o) => (o.t === 'ev' && o.d !== undefined ? [o.d] : []));
    expect(taps).toContain(2);
    expect(Math.max(...taps)).toBeLessThanOrEqual(2);
    const live = dailyCanonical(state.G!, getActiveRng().getState().seed);
    leaveDaily();
    const rep = replayDaily(dailySpecOf(saved.challenge, saved.rev), saved.j);
    expect(rep.ok && dailyCanonical(rep.s, rep.rng)).toBe(live);
  }, 60_000);

  // 앱의 경매품 광고 새로 받기와 웹의 유료 평가 보기는 저널에 남지 않아, 쓰면 서버 재현이 어긋나 정상 판이 거절됐다.
  it('저널에 없는 입력(경매품 새로 받기 · 유료 평가 보기)은 데일리 판을 바꾸지 못한다 (T-11-989)', async () => {
    let bought = 0;
    const { state, retired } = await playThroughActions({
      retireAt: 32,
      seed: 5,
      between: (G) => {
        for (let round = 0; round < 2; round++) {
          if (auctionView(G, 'free')) for (const i of [0, 1, 2]) if (doAuction(G, i)) bought++;
          doAuctionRefresh(G);
        }
        buyPeek(G);
      },
    });
    expect(retired).not.toBeNull();
    expect(bought).toBeGreaterThan(0);
    const saved = loadDaily()!;
    const live = dailyCanonical(state.G!, getActiveRng().getState().seed);
    leaveDaily();
    const rep = replayDaily(dailySpecOf(saved.challenge, saved.rev), saved.j);
    expect(rep.ok ? rep.entry.score : rep.error).toBe(saved.result!.score);
    expect(rep.ok && dailyCanonical(rep.s, rep.rng)).toBe(live);
  }, 60_000);

  it('데일리 판에는 경매품 새로 받기 · 유료 평가 보기 버튼이 없다 (T-11-989)', () => {
    const G = enterDaily(start(), { name: 'A', number: 1 });
    G.contract = { years: 3, salary: 20000 };
    G.money = 1e7;
    G.career = [{ year: G.year - 1 } as GameState['career'][number]];
    expect(auctionView(G, 'ad')!.adButton).toBeUndefined();
    expect(peekView(G, null, 'pay').kind).toBe('locked');
    // 앱의 광고 평가 보기는 화면 표시만 바꾸므로 그대로 둔다.
    expect(peekView(G, null, 'ad').kind).toBe('available');
    const normal = structuredClone(G);
    delete normal.daily;
    expect(auctionView(normal, 'ad')!.adButton).toBeTruthy();
    expect(peekView(normal, null, 'pay').kind).toBe('available');
  });

  it('저널 중간 입력을 다시 돌릴 수 없으면 그 앞까지 이어 하고 저널을 줄여 둔다 (T-11-940)', async () => {
    await playThroughActions({ retireAt: 26, resumeAt: 2 });
    leaveDaily();
    const saved = loadDaily()!;
    const ops = saved.j.ops.slice(0, 6);
    const bad = { ...saved, status: 'playing' as const, result: undefined };
    bad.j = {
      ...saved.j,
      ops: [...ops, { t: 'ev', id: 'nope', c: 0 }, ...saved.j.ops.slice(6, 9)],
    };
    mem.set(DAILY_SAVE_KEY, JSON.stringify(bad));
    const back = resumeDaily(DAY);
    expect(back && isDailyRun(back)).toBe(true);
    expect(loadDaily()!.j.ops).toEqual(ops);
  }, 60_000);

  it('엔진 판이 다른 판을 이어 하려 하면 업데이트 안내를 보인다 (T-11-940)', async () => {
    enterDaily(start(), { name: 'A', number: 1 });
    leaveDaily();
    mem.set(DAILY_SAVE_KEY, JSON.stringify({ ...loadDaily()!, rev: ENGINE_REV + 1 }));
    const today = {
      day: DAY,
      open: true,
      endsAt: '2026-12-01T15:00:00.000Z',
      challenge: start().challenge,
      players: 1,
    };
    expect(await openDailyRun(today)).toEqual({ ok: false, text: DL.update });
  });
});
