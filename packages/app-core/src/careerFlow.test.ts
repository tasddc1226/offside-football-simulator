import { newGame } from '@offside/game/engine';
import type { GameState } from '@offside/game/types';
import { setStorage } from '@offside/game/storage';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createGameActions, type GameHost } from './game-actions.js';
import { seasonOvrLine } from './growth.js';
import { playBlock } from './keyMoments.js';
import { createSheetController, HOLD_MS, initialSheetState } from './sheet-controller.js';
import { initialAppState } from './state.js';

// T-11-990 개막 전 커리어 흐름: 결과 창에서 바로 다음 장면, 연출 넘기기, 첫 훈련, 결산 OVR.
const mem = new Map<string, string>();
setStorage({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) });
beforeEach(() => {
  mem.clear();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

function setup() {
  const state = initialAppState();
  const sheet = createSheetController(initialSheetState(), {
    tick: async () => {},
    painted: async () => {},
    motionOK: () => false,
  });
  const host: GameHost = {
    state,
    sheet,
    save: vi.fn(),
    toast: vi.fn(),
    scrollTop: vi.fn(),
    uploadSeason: vi.fn(),
    uploadRetirement: vi.fn(),
    trackPage: vi.fn(),
    analytics: {
      replace: vi.fn(),
      start: vi.fn(),
      play: vi.fn(),
      firstSeason: vi.fn(),
      retire: vi.fn(),
    },
  };
  return { state, sheet, host, a: createGameActions(host) };
}

it('새 커리어의 첫 훈련은 고른 주력이고, 엔진 기본값은 휴식 그대로다', () => {
  const { state, a } = setup();
  state.C.focus = ['dri', 'sho'];
  a.startCareer('QA', 9);
  expect(state.G!.training).toBe('dri');
  expect(
    newGame(
      { name: 'QA', number: 9, pos: 'FW', foot: '오른발', focus: ['dri', 'sho'], trait: 'late' },
      1,
    ).training,
  ).toBe('rest');
});

it('연출을 넘기면 남은 단계를 기다리지 않는다', async () => {
  const { sheet } = setup();
  let done = false;
  void sheet.playSteps('t', ['a', 'b', 'c', 'd'], 1000).then(() => (done = true));
  await vi.advanceTimersByTimeAsync(100);
  const v = sheet.state.view;
  if (v?.kind !== 'steps') throw new Error('steps');
  v.skip!();
  v.skip?.();
  await vi.advanceTimersByTimeAsync(200);
  expect(done).toBe(true);
  expect(v).toMatchObject({ active: 4, progress: 1, skip: null });
  expect(sheet.state.busy).toBe(false);
});

it('넘기지 않으면 전처럼 단계마다 기다린다', async () => {
  const { sheet } = setup();
  let done = false;
  void sheet.playSteps('t', ['a', 'b'], 1000).then(() => (done = true));
  await vi.advanceTimersByTimeAsync(2100);
  expect(done).toBe(false);
  await vi.advanceTimersByTimeAsync(100);
  expect(done).toBe(true);
});

/** 구간을 진행해 결과 창(중계 끝)까지 간다. */
async function toResult(go: boolean) {
  const h = setup();
  for (let n = 0; n < 60; n++) {
    h.a.startCareer('QA', 9);
    for (let i = 0; i < 2; i++) {
      h.state.G!.pending = null;
      const run = h.a.advance();
      for (let k = 0; k < 40; k++) {
        await vi.advanceTimersByTimeAsync(1000);
        const v = h.sheet.state.view;
        if (h.sheet.state.buttons.length) break;
        if (v?.kind !== 'block' && v?.kind !== 'steps') break;
      }
      if (h.sheet.state.buttons.length < 2) h.sheet.state.buttons[0]?.fn();
      else {
        const labels = h.sheet.state.buttons.map((b) => b.label);
        const type = h.state.G!.pending!.type;
        h.sheet.state.buttons[go ? 0 : 1]!.fn();
        await run;
        await vi.advanceTimersByTimeAsync(50);
        return { ...h, labels, type };
      }
      await run;
    }
  }
  throw new Error('이어질 장면이 있는 구간을 찾지 못했다');
}

it("결과 창의 첫 버튼은 기다리는 장면을 바로 열고 '잠시 닫기'는 리포트로 돌아간다", async () => {
  const on = await toResult(true);
  expect(on.labels[0]).toMatch(/ →$/);
  expect(on.labels[1]).toBe('잠시 닫기');
  expect(on.sheet.state.open).toBe(true);
  expect(on.sheet.state.view?.kind).toBe(on.type === 'event' ? 'event' : 'notice');
  const off = await toResult(false);
  expect(off.sheet.state.open).toBe(false);
  expect(off.state.G!.pending).not.toBeNull();
  expect(off.state.report).not.toBeNull();
});

it('시즌 결산 OVR 줄', () => {
  expect(seasonOvrLine(60, 68)).toBe('OVR 60 → 68');
  expect(seasonOvrLine(80, 80)).toBe('OVR 80');
  expect(seasonOvrLine(undefined, 80)).toBeNull();
});

it('결승 장면에서 멈췄다 돌아와도 끝나면 건너뛰기를 지우고 두 버튼만 남긴다', async () => {
  const { sheet } = setup();
  const b = { games: [] } as unknown as Parameters<typeof playBlock>[2];
  let go: boolean | null = null;
  void playBlock(
    sheet,
    { eyebrow: '', title: '', back: false, matches: 0 },
    b,
    [],
    ['x'],
    { pause: async () => ({ b, rows: [], extras: ['x'] }) },
    () => 'next',
  ).then((v) => (go = v));
  await vi.advanceTimersByTimeAsync(3000);
  const v = sheet.state.view;
  if (v?.kind !== 'block') throw new Error('block');
  expect(v.skip).toBeNull();
  expect(sheet.state.buttons).toHaveLength(2);
  sheet.state.buttons[0]!.fn!();
  await vi.advanceTimersByTimeAsync(0);
  expect(go).toBe(true);
});

it('T-11-990 결과 창에서 세리머니를 바로 열면 그 사이에 시트가 닫힌 채로 리포트가 보이지 않는다', async () => {
  // 시즌 탭은 시트가 닫히고 리포트가 있으면 결과 안내를 시작하고 본 것으로 친다. 화면 갱신(마이크로태스크)마다 그 틈을 찾는다.
  let found = 0;
  for (let n = 0; n < 60 && !found; n++) {
    const h = setup();
    h.a.startCareer('QA', 9);
    for (let i = 0; i < 2; i++) {
      h.state.G!.pending = null;
      const run = h.a.advance();
      for (let k = 0; k < 40; k++) {
        await vi.advanceTimersByTimeAsync(1000);
        if (h.sheet.state.buttons.length) break;
        const kind = h.sheet.state.view?.kind;
        if (kind !== 'block' && kind !== 'steps') break;
      }
      const goal = (h.state.G as GameState).pending?.type === 'celebration';
      let gap = false;
      let open = h.sheet.state.open;
      if (goal)
        Object.defineProperty(h.sheet.state, 'open', {
          get: () => open,
          set: (v: boolean) => {
            open = v;
            if (!v) queueMicrotask(() => (gap ||= !open && !!h.state.report));
          },
        });
      h.state.report = null;
      h.sheet.state.buttons[0]?.fn();
      await run;
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(50);
      if (goal) {
        found++;
        expect(h.sheet.state.view).toMatchObject({ kind: 'notice', eyebrow: '골 세리머니' });
        expect(h.state.report).not.toBeNull();
        expect(gap).toBe(false);
        break;
      }
    }
  }
  expect(found).toBe(1);
});

it('T-11-990 결과 창 버튼을 두 번 눌러도 둘째 탭이 새 장면의 선택으로 들어가지 않는다', async () => {
  // 안드로이드에서 첫 해트트릭 장면이 보이기도 전에 첫 동작이 골라지고, 이벤트는 열리자마자 닫혔다.
  const { state, sheet, a } = setup();
  a.startCareer('QA', 9);
  const s = state.G!;
  const event = { type: 'event', id: 'puskas', then: null } as const;
  s.pending = {
    type: 'celebration',
    rd: 3,
    gf: 3,
    ga: 0,
    opp: 'k3-11',
    total: 14,
    picks: [18, 5, 11],
    reason: 'hat',
    next: event,
  };
  a.nextPending();
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(50);
  sheet.pressButton(0); // 둘째 탭
  expect(s.pending!.type).toBe('celebration');
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  sheet.pressButton(0);
  expect(s.pending).toBe(event);
  sheet.pressButton(0); // 동작을 두 번 눌러도 팬 반응이 남는다
  expect(sheet.state.view).toMatchObject({ kind: 'notice', eyebrow: '팬 반응' });
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  sheet.pressButton(0);
  sheet.pressButton(0); // 이벤트의 '잠시 닫기'가 눌리지 않는다
  expect(sheet.state.view?.kind).toBe('event');
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  sheet.pressButton(0);
  expect(sheet.state.open).toBe(false);
});

it("T-11-990 '건너뛰기'를 두 번 눌러도 그 자리에 생긴 버튼이 결과 창을 닫지 않는다", async () => {
  const { sheet } = setup();
  const b = { games: [] } as unknown as Parameters<typeof playBlock>[2];
  let go: boolean | null = null;
  void playBlock(
    sheet,
    { eyebrow: '', title: '', back: false, matches: 0 },
    b,
    [],
    [],
    undefined,
    () => 'next',
  ).then((v) => (go = v));
  await vi.advanceTimersByTimeAsync(0);
  expect(sheet.state.buttons).toHaveLength(2);
  sheet.pressButton(1); // 둘째 탭
  await vi.advanceTimersByTimeAsync(0);
  expect(go).toBeNull();
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  sheet.pressButton(1);
  await vi.advanceTimersByTimeAsync(0);
  expect(go).toBe(false);
});

it('T-11-990 이벤트 선택지를 두 번 눌러도 결과를 건너뛰고 시즌 결산으로 가지 않는다', async () => {
  const { state, sheet, a } = setup();
  a.startCareer('QA', 9);
  const s = state.G!;
  s.pending = { type: 'event', id: 'golden-boot', then: 'seasonEnd' };
  a.nextPending();
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  await a.chooseEvent(1); // 안전한 선택: 판정 연출 없이 결과가 바로 뜬다
  expect(sheet.state.view?.kind).toBe('eventResult');
  sheet.pressButton(0); // 둘째 탭
  expect(sheet.state.view?.kind).toBe('eventResult');
  expect(s.pending).toMatchObject({ type: 'seasonEnd' });
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  sheet.pressButton(0);
  expect(s.pending).toMatchObject({ type: 'market' });
});

it('시즌 결산 광고 버튼은 두 번 눌러도 한 번만 부르고, 못 보고 돌아오면 다시 누를 수 있다', async () => {
  // T-11-990(두 번 누르기 막기)과 T-11-998(광고 버튼 잠금)이 결산 창에서 같이 돈다.
  const { state, sheet, host, a } = setup();
  let finish: (msg: string) => void = () => {};
  const claim = vi.fn((_: 'season', onEarned: () => void) =>
    new Promise<string>((r) => (finish = r)).then((msg) => {
      if (!msg) onEarned();
      return msg;
    }),
  );
  host.reward = { offer: () => 'ad', claim };
  a.startCareer('QA', 9);
  const s = state.G!;
  s.pending = { type: 'seasonEnd' };
  a.nextPending();
  await vi.advanceTimersByTimeAsync(5000);
  expect(sheet.state.view?.kind).toBe('season');
  expect(sheet.state.buttons.map((b) => b.reward)).toEqual(['season', undefined]);
  const money = s.money;

  // 창이 막 바뀐 동안의 둘째 탭은 광고도 부르지 않는다.
  sheet.hold();
  sheet.pressButton(0);
  expect(claim).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(HOLD_MS);

  sheet.pressButton(0);
  sheet.pressButton(0);
  expect(claim).toHaveBeenCalledTimes(1);
  expect(sheet.state.busy).toBe(true);
  finish('광고를 불러오지 못했어요');
  await vi.advanceTimersByTimeAsync(0);
  expect(sheet.state).toMatchObject({ busy: false, hold: false, open: true });
  expect(sheet.state.buttons).toHaveLength(2);
  expect(s.money).toBe(money);

  sheet.pressButton(0);
  expect(claim).toHaveBeenCalledTimes(2);
  finish('');
  await vi.advanceTimersByTimeAsync(0);
  expect(s.money).toBeGreaterThan(money);
  expect(sheet.state.buttons.map((b) => b.reward)).toEqual([undefined]);
  expect(sheet.state.view?.kind).toBe('season');
});
