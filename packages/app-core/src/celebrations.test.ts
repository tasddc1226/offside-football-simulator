import { expect, it, vi, afterEach } from 'vitest';
import { loadSave } from '@offside/game/save';
import type { GameState } from '@offside/game/types';
import type { BlockResult } from '@offside/game/match';
import fixture from '../../game/src/__fixtures__/save-fw26.json';
import { createSheetController, initialSheetState } from './sheet-controller';
import { careerChapters } from '@offside/game/retirement-report';
import { GOAL_LINE_WORDS } from '@offside/game/goal-lines';
import { FANS_MS, hatLines, options, planGoal, showGoal } from './celebrations';
import { playerStyleText } from './i18n/ko/playerStyle';
import { playerStyle as en } from './i18n/en/playerStyle';
import { playerStyle as ja } from './i18n/ja/playerStyle';
import { playerStyle as zh } from './i18n/zh/playerStyle';
import {
  commitPortrait,
  readPortrait,
  signature,
  writePortrait,
  permitted,
  setFrequency,
} from './playerStyle';

const career = () => {
  const s = structuredClone(fixture) as unknown as GameState;
  s.career = [];
  s.season.goals = 1;
  s.pending = { type: 'seasonEnd' };
  return s;
};
const block = { goals: 1, games: [{ rd: 3, g: 1, opp: 'pl-3', gf: 2, ga: 1 }] } as BlockResult;
function memory() {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
  });
  return data;
}
afterEach(() => vi.unstubAllGlobals());
it('keeps a portrait out of the draft save, transfers it only to the matching career and removes it on replacement', () => {
  const store = memory();
  const p = { frame: 'gold', image: 'data:image/jpeg;base64,YQ==' } as const;
  expect(writePortrait('a', p, true)).toBe(true);
  expect(store.size).toBe(0);
  expect(commitPortrait('a')).toBe(true);
  expect(readPortrait('a')).toEqual(p);
  expect(permitted('gold', false, true)).toBe(false);
  expect(permitted('mint', true, false)).toBe(true);
  commitPortrait('b', 'a');
  expect(readPortrait('a').image).toBe('');
  expect(store.has('ft_save')).toBe(false);
});
it('retains three distinct moves after reload and consumes the pending scene exactly once', () => {
  memory();
  const s = career();
  const rng = structuredClone(s.rng);
  planGoal(s, block, false);
  const restored = loadSave(JSON.parse(JSON.stringify(s)))!.G;
  const p = restored.pending;
  if (p?.type !== 'celebration') throw Error('missing scene');
  expect(p).toEqual(s.pending);
  expect(p.reason).toBe('first');
  expect(new Set(p.picks).size).toBe(3);
  expect(p.picks.every((i) => i < 20)).toBe(true);
  const sheet = createSheetController(initialSheetState(), {
    tick: async () => {},
    painted: async () => {},
    motionOK: () => false,
  });
  const save = vi.fn();
  showGoal(sheet, restored, p, () => false, save, sheet.closeSheet);
  const button = sheet.state.buttons[1]!;
  button.fn();
  button.fn();
  expect(save).toHaveBeenCalledTimes(1);
  expect(restored.pending).toEqual({ type: 'seasonEnd' });
  expect(restored.celebrations?.counts[p.picks[1]!]).toBe(1);
  expect(restored.rng).toEqual(rng);
});
it('excludes expired member signatures and keeps a direct-choice threshold of five', () => {
  const s = career();
  const counts = Array<number>(23).fill(0);
  counts[20] = 4;
  expect(signature(counts)).toBe(-1);
  counts[20] = 5;
  s.celebrations = { counts, last: [0, 1, 2] };
  expect(options(s, 18, false, () => 0)).toEqual([18, 3, 4]);
  expect(options(s, 18, true, () => 0)).toEqual([18, 20, 3]);
});
it('skips ordinary goals by default and auto-resolves highlights without increasing direct choices', () => {
  memory();
  const s = career();
  s.season.goals = 2;
  planGoal(s, block, false);
  expect(s.pending?.type).toBe('seasonEnd');
  setFrequency('auto');
  s.season.goals = 1;
  planGoal(s, block, false);
  expect(s.pending?.type).toBe('seasonEnd');
  expect(s.celebrations?.counts.every((n) => n === 0)).toBe(true);
});

const hatBlock = (...rounds: number[]) =>
  ({
    goals: rounds.length * 3,
    games: rounds.map((rd) => ({ rd, g: 3, opp: 'pl-3', gf: 3, ga: 0, rating: 9 })),
  }) as BlockResult;
/** 통산 60골을 넣은 다음 시즌. 해트트릭 구간이 50 · 100골 기록과 겹치지 않는다. */
const scorer = () => {
  const s = career();
  s.career = [{ year: s.year - 1, goals: 60, lgGoals: 60, clubId: s.club.id }] as never;
  s.miles = [];
  s.season.goals = 6;
  return s;
};
it('T-11-990 해트트릭은 커리어 첫 번째만 장면이고, 그 뒤는 결과 창 한 줄과 이정표로 남는다', () => {
  memory();
  const s = scorer();
  planGoal(s, hatBlock(2, 5), false);
  expect(s.pending).toMatchObject({ type: 'celebration', reason: 'hat', rd: 2 });
  // 장면으로 여는 경기는 결과 창에 또 적지 않는다.
  expect(hatLines(s, hatBlock(2, 5))).toHaveLength(1);
  s.season.goals = 9;
  s.pending = { type: 'seasonEnd' };
  planGoal(s, hatBlock(9), false);
  expect(s.pending).toEqual({ type: 'seasonEnd' });
  expect(hatLines(s, hatBlock(9))).toEqual(['9R 해트트릭! 3골 폭발 (평점 9)']);
  expect(s.miles).toHaveLength(2);
  // '자주 보기'를 고른 유저는 전처럼 매번 장면으로 본다.
  setFrequency('often');
  s.season.goals = 12;
  planGoal(s, hatBlock(12), false);
  expect(s.pending).toMatchObject({ type: 'celebration', reason: 'hat' });
});
it('T-11-990 자동으로 두면 장면은 없고 이정표에만 쌓인다', () => {
  memory();
  setFrequency('auto');
  const s = scorer();
  planGoal(s, hatBlock(2, 5), false);
  planGoal(s, hatBlock(9), false);
  expect(s.pending).toEqual({ type: 'seasonEnd' });
  expect(s.miles).toHaveLength(3);
});
it('T-11-990 팬 반응은 고른 창에서 이어 보이고, 이어질 장면이 없으면 저절로 닫힌다', () => {
  memory();
  vi.useFakeTimers();
  const open = (motion: boolean, next?: () => { label: string; fn: () => void }[]) => {
    const s = career();
    s.pending = null;
    planGoal(s, block, false);
    const p = s.pending as unknown;
    const sheet = createSheetController(initialSheetState(), {
      tick: async () => {},
      painted: async () => {},
      motionOK: () => motion,
    });
    const close = vi.fn(sheet.closeSheet);
    showGoal(sheet, s, p as never, () => false, vi.fn(), close, next);
    sheet.state.buttons[0]!.fn();
    return { sheet, close };
  };
  const auto = open(true);
  expect(auto.sheet.state.view).toMatchObject({ kind: 'notice', eyebrow: '팬 반응' });
  vi.advanceTimersByTime(FANS_MS);
  expect(auto.close).toHaveBeenCalledTimes(1);
  // 감속 모션이면 직접 닫을 때까지 둔다.
  const still = open(false);
  vi.advanceTimersByTime(FANS_MS * 4);
  expect(still.sheet.state.open).toBe(true);
  // 이어질 장면이 있으면 그 버튼을 보이고 저절로 넘어가지 않는다.
  const go = vi.fn();
  const more = open(true, () => [{ label: '시즌 결산 보기 →', fn: go }]);
  vi.advanceTimersByTime(FANS_MS * 4);
  expect(more.close).not.toHaveBeenCalled();
  expect(more.sheet.state.buttons.map((b) => b.label)).toEqual(['시즌 결산 보기 →']);
  vi.useRealTimers();
});
it('T-11-990 은퇴 여정이 읽는 세리머니 문구가 네 언어 사전과 같다', () => {
  for (const [i, d] of [playerStyleText, en, ja, zh].entries()) {
    const P = d as { goal: string; record: string; moves: string };
    const moves = P.moves.split('/');
    const W = GOAL_LINE_WORDS;
    expect([W.goal[i], W.record[i]]).toEqual([P.goal, P.record]);
    expect([W.first[i], W.newClub[i], W.hat[i], W.milestone[i]]).toEqual(moves.slice(16, 20));
  }
});
it('T-11-990 이번 규칙으로 쌓은 이정표를 은퇴 여정이 해트트릭 횟수로 묶는다', () => {
  memory();
  setFrequency('auto');
  const s = scorer();
  s.career.push({ ...s.career[0]!, year: s.year, club: s.club.name, league: '', age: 20 });
  planGoal(s, hatBlock(2, 5, 9), false);
  const texts = careerChapters(s).flatMap((c) => c.events.map((e) => e.text));
  expect(texts).toEqual(['해트트릭 3번']);
});
