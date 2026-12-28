// T-11-1001 집중 훈련 진행: 응답을 못 받은 시도는 같은 키로 다시 보내고, 창을 닫으면 더 보내지 않으며, 방식이 바뀌면 다시 조회한다.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FOCUS_COACHES,
  focusApply,
  focusFreshRun,
  focusNext,
  focusSureLeft,
} from '@offside/contracts/focus-training';
import { createFocusSession } from './focusSession';

/** 공용 규칙으로 판정하는 가짜 서버. kinds에 넣은 결과를 차례로 낸다. */
function server(o = {}) {
  const s = { level: 3, focus: 0, zone: 0, miss: 0, balance: 1e8, run: null, on: true, ...o };
  const R = { costScale: 1 };
  const memo = new Map();
  const card = () => ({ focus: s.focus, zone: s.zone, miss: s.miss });
  const state = () => ({
    open: true,
    card: {
      level: s.level,
      tier: 'normal',
      ...card(),
      sureLeft: s.level >= 10 ? null : focusSureLeft(s.level, s.miss),
    },
    run: s.run
      ? {
          ...s.run,
          level: s.level,
          expiresAt: '2027-01-02T00:00:00.000Z',
          next: focusNext(s.run.coach, 'normal', { ...s.run, level: s.level }, card(), R),
        }
      : null,
    coaches:
      s.level >= 10
        ? []
        : FOCUS_COACHES.map((coach) => ({
            coach,
            next: focusNext(coach, 'normal', focusFreshRun(s.level), card(), R),
          })),
  });
  const calls = [];
  const kinds = [];
  /** 응답을 버릴 횟수(판정은 이미 끝났다). */
  const net = { drop: 0 };
  const lost = { ok: false, error: { code: 'NETWORK', message: '끊김', retryable: true } };
  const no = (reason) => ({ ok: false, error: { reason, message: reason, retryable: false } });
  const judge = (step, body, key) => {
    calls.push({ step, key, body });
    if (!s.on) return no('FOCUS_CLOSED');
    if (!memo.has(key)) {
      if (body.level !== s.level || body.miss !== s.miss) return no('FOCUS_STALE');
      const coach = s.run?.coach ?? body.coach;
      const run = s.run ? { ...s.run, level: s.level } : focusFreshRun(s.level);
      const n = focusNext(coach, 'normal', run, card(), R);
      const kind = kinds.shift() ?? 'keep';
      const from = s.level;
      const a = focusApply(coach, run, card(), kind);
      Object.assign(s, a.card, { level: a.run.level, balance: s.balance - n.cost });
      s.run = a.end
        ? null
        : { id: 'run', coach, start: a.run.start, stack: a.run.stack, tries: a.run.tries };
      memo.set(key, {
        kind,
        from,
        to: s.level,
        sure: n.sure,
        zone: n.zone,
        cost: n.cost,
        end: a.end,
        balance: s.balance,
        focus: state(),
        ...(a.end ? { titles: ['불굴'] } : {}),
      });
    }
    if (net.drop > 0) {
      net.drop--;
      return lost;
    }
    return { ok: true, data: memo.get(key) };
  };
  return {
    s,
    calls,
    kinds,
    net,
    state,
    start: async (b, k) => judge('start', b, k),
    again: async (b, k) => judge('try', b, k),
    stop: async () => {
      calls.push({ step: 'stop' });
      s.run = null;
      return { ok: true, data: { balance: s.balance, focus: state(), titles: ['불굴'] } };
    },
    fetch: async () => {
      calls.push({ step: 'fetch' });
      return {
        ok: true,
        data: { card: { level: s.level }, balance: s.balance, ...(s.on ? { focus: state() } : {}) },
      };
    },
  };
}
function open(sv, extra = {}) {
  const scene = Object.fromEntries(
    ['lift', 'drop', 'lower', 'impact', 'zone', 'level', 'prepare'].map((k) => [k, vi.fn()]),
  );
  const d = {
    start: sv.start,
    again: sv.again,
    stop: sv.stop,
    fetch: sv.fetch,
    scene: () => scene,
    newKey: () => `k${++open.n}`,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: () => Date.now(),
    sound: vi.fn(),
    buzz: vi.fn(),
    track: vi.fn(),
    toast: vi.fn(),
    onView: vi.fn(),
    onLevel: vi.fn(),
    onLeave: vi.fn(),
    ...extra,
  };
  const ses = createFocusSession(
    { focus: sv.state(), balance: sv.s.balance, coach: 'steady', blocked: false },
    d,
  );
  return { ses, d, scene };
}
open.n = 0;
const run = (p) => vi.runAllTimersAsync().then(() => p);
const steps = (sv) => sv.calls.map((c) => c.step);

describe('focus session', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('one tap: lifts first, swings only after the answer, and follows the server result', async () => {
    const sv = server();
    sv.kinds.push('up');
    const { ses, d, scene } = open(sv);
    const p = ses.press(false);
    expect(scene.lift).toHaveBeenCalled();
    expect(scene.drop).not.toHaveBeenCalled();
    await run(p);
    expect(scene.impact).toHaveBeenCalledWith({ kind: 'up', from: 3, to: 4, over: false });
    expect(ses.view.focus.card.level).toBe(4);
    expect(ses.view.busy).toBe(false);
    expect(d.onLevel).toHaveBeenLastCalledWith(4);
    expect(steps(sv)).toEqual(['start']);
  });

  it('a lost answer is sent again with the same key and judged once', async () => {
    const sv = server();
    sv.kinds.push('great');
    sv.net.drop = 2;
    const { ses } = open(sv);
    await run(ses.press(false));
    expect(new Set(sv.calls.map((c) => c.key)).size).toBe(1);
    expect(sv.calls).toHaveLength(3);
    expect(ses.view.focus.card.level).toBe(5);
    expect(ses.view.said.kind).toBe('great');
  });

  it('still lost: puts the hammer down, and the next tap resends the very same try', async () => {
    const sv = server();
    sv.kinds.push('up', 'up');
    sv.net.drop = 3;
    const { ses, scene } = open(sv);
    await run(ses.press(false));
    expect(scene.lower).toHaveBeenCalled();
    expect(ses.view.error).toBeTruthy();
    expect(ses.view.busy).toBe(false);
    await run(ses.press(false));
    expect(new Set(sv.calls.map((c) => c.key)).size).toBe(1);
    expect(sv.s.level).toBe(4);
    expect(ses.view.error).toBeNull();
  });

  it('changing the coach after a lost answer asks the server what happened first', async () => {
    const sv = server();
    sv.kinds.push('up');
    sv.net.drop = 3;
    const { ses } = open(sv);
    await run(ses.press(false));
    await run(ses.pick('burst'));
    expect(steps(sv).at(-1)).toBe('fetch');
    // 이미 판정된 훈련이 있으면 그 코치로 이어 한다.
    expect(ses.view.focus.run.coach).toBe('steady');
    expect(ses.view.coach).toBe('steady');
  });

  it('holding keeps hitting, letting go stops after the current one', async () => {
    const sv = server();
    const { ses } = open(sv);
    const p = ses.press();
    await vi.advanceTimersByTimeAsync(2500);
    ses.release();
    await run(p);
    expect(sv.calls).toHaveLength(3);
    expect(steps(sv)).toEqual(['start', 'try', 'try']);
  });

  it('rapid taps while busy send nothing extra', async () => {
    const sv = server();
    const { ses } = open(sv);
    const p = ses.press(false);
    for (let i = 0; i < 20; i++) void ses.press(false);
    void ses.stop();
    await run(p);
    expect(steps(sv)).toEqual(['start']);
  });

  it('stop pressed during a hit waits for that result, then stops once', async () => {
    const sv = server();
    sv.kinds.push('up', 'up');
    const { ses } = open(sv);
    await run(ses.press(false));
    const p = ses.press();
    void ses.stop();
    void ses.stop();
    await run(p);
    expect(steps(sv)).toEqual(['start', 'try', 'stop']);
    expect(ses.view.focus.run).toBeNull();
    expect(ses.view.focus.card.level).toBe(5);
    // 다음 훈련까지 따라가지 않는다.
    await run(ses.press(false));
    expect(steps(sv).at(-1)).toBe('start');
  });

  it('stopping after a lost answer drops that try instead of sending it into the next training', async () => {
    const sv = server();
    sv.kinds.push('up', 'up');
    const { ses } = open(sv);
    await run(ses.press(false));
    sv.net.drop = 3;
    await run(ses.press(false));
    expect(ses.view.error).toBeTruthy();
    await run(ses.stop());
    expect(ses.view.focus.card.level).toBe(5);
    await run(ses.press(false));
    expect(sv.calls.at(-1)).toMatchObject({ step: 'start', body: { level: 5 } });
  });

  it('a fall ends the training even while held', async () => {
    const sv = server();
    sv.kinds.push('up', 'down', 'up');
    const { ses, scene } = open(sv);
    await run(ses.press());
    expect(steps(sv)).toEqual(['start', 'try']);
    expect(scene.impact).toHaveBeenLastCalledWith({ kind: 'down', from: 4, to: 3, over: true });
    expect(ses.view.focus.run).toBeNull();
  });

  it('closing mid-hit sends no more but still reports the judged level', async () => {
    const sv = server();
    sv.kinds.push('up');
    const { ses, d, scene } = open(sv);
    const p = ses.press();
    ses.close();
    d.onView.mockClear();
    await run(p);
    expect(steps(sv)).toEqual(['start']);
    expect(d.onLevel).toHaveBeenCalledWith(4);
    expect(scene.impact).not.toHaveBeenCalled();
    expect(d.onView).not.toHaveBeenCalled();
  });

  it('auto stops itself after the chosen gain and fixes it', async () => {
    const sv = server();
    sv.kinds.push('keep', 'up', 'keep', 'up', 'up');
    const { ses } = open(sv);
    await run(ses.autoRun(2, true));
    expect(steps(sv)).toEqual(['start', 'try', 'try', 'try', 'stop']);
    expect(ses.view).toMatchObject({ auto: false, busy: false });
    expect(ses.view.focus.card.level).toBe(5);
  });

  it('auto on a training already under way counts from where auto began', async () => {
    const sv = server();
    sv.kinds.push('great', 'keep', 'up', 'up');
    const { ses, d } = open(sv);
    await run(ses.press(false));
    await run(ses.autoRun(2, true));
    expect(steps(sv)).toEqual(['start', 'try', 'try', 'try', 'stop']);
    expect(ses.view.focus.card.level).toBe(7);
    expect(d.track.mock.calls.map((c) => c[2])).toEqual([false, true, true, true]);
  });

  it('a slow refetch never overwrites a hit made after it was asked', async () => {
    const sv = server();
    sv.kinds.push('up');
    const old = { card: { level: 3 }, balance: sv.s.balance, focus: sv.state() };
    const fetch = () => new Promise((r) => setTimeout(() => r({ ok: true, data: old }), 5000));
    const { ses, d } = open(sv, { fetch });
    const back = ses.reload();
    await run(ses.press(false));
    await run(back);
    expect(ses.view.focus.card.level).toBe(4);
    expect(d.onLevel).toHaveBeenLastCalledWith(4);
  });

  it('plays the entering sound only when the card was not already in the zone', async () => {
    const sv = server({ zone: 2, miss: 15 });
    sv.kinds.push('up');
    const { ses, d } = open(sv);
    await run(ses.press(false));
    expect(ses.view.focus.card.zone).toBeGreaterThan(0);
    expect(d.sound).not.toHaveBeenCalledWith('forge-zone');
  });

  it('auto stops when the club cannot pay for the next hit', async () => {
    const sv = server();
    const cost = focusNext(
      'steady',
      'normal',
      focusFreshRun(3),
      { focus: 0, zone: 0, miss: 0 },
      { costScale: 1 },
    ).cost;
    sv.s.balance = cost;
    const { ses } = open(sv);
    await run(ses.autoRun(null, true));
    expect(steps(sv)).toEqual(['start']);
    expect(ses.ready()).toBe(false);
  });

  it('a full counter is sent and shown as the sure success the server gave', async () => {
    const sv = server({ miss: 15 });
    sv.kinds.push('up');
    const { ses } = open(sv);
    expect(ses.view.focus.card.sureLeft).toBe(0);
    await run(ses.press(false));
    expect(sv.calls[0].body.odds).toEqual({ great: 100, up: 9900, keep: 0, down: 0 });
    expect(ses.view.focus.card.miss).toBe(0);
  });

  it('stale state is fetched again; a closed mode goes back to the old window', async () => {
    const sv = server();
    const { ses, d } = open(sv);
    sv.s.miss = 4;
    await run(ses.press(false));
    expect(steps(sv)).toEqual(['start', 'fetch']);
    expect(ses.view.focus.card.miss).toBe(4);
    sv.s.on = false;
    await run(ses.press(false));
    expect(d.onLeave).toHaveBeenCalledTimes(1);
  });

  it('tells about a new title once per training', async () => {
    const sv = server();
    sv.kinds.push('down', 'up');
    const { ses, d } = open(sv);
    await run(ses.press(false));
    expect(d.toast).toHaveBeenCalledTimes(1);
    await run(ses.press(false));
    await run(ses.stop());
    expect(d.toast).toHaveBeenCalledTimes(1);
  });
});
