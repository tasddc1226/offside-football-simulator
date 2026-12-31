import { describe, expect, it, vi, afterEach } from 'vitest';
import { loadSave } from '@offside/game/save';
import type { GameState } from '@offside/game/types';
import type { BlockResult } from '@offside/game/match';
import fixture from '../../game/src/__fixtures__/save-fw26.json';
import { createSheetController, initialSheetState } from './sheet-controller';
import { LegendSnapshotSchema } from '@offside/contracts';
import { ATTR_KEYS, LAST_PHASE, typesFor } from '@offside/game/data';
import { newGame, resolveChoice } from '@offside/game/engine';
import { legendSnapshot } from '@offside/game/legend';
import { careerChapters } from '@offside/game/retirement-report';
import { createRng, setActiveRng } from '@offside/game/rng';
import { acceptOption, endSeason, market, retire } from '@offside/game/season';
import { playPhase } from '@offside/game/turn';
import { fitMiles, GOAL_LINE_WORDS } from '@offside/game/goal-lines';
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
const firstGoal = (s: GameState) => ({ year: s.year - 1, t: '첫 리그 골' });
const scorer = () => {
  const s = career();
  s.career = [seasonRow(s, s.year - 1, 60)];
  s.miles = [firstGoal(s)];
  s.season.goals = 6;
  return s;
};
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
/** 은퇴할 때 남기는 스냅샷(season.ts retire와 같다). */
const retired = (s: GameState) => legendSnapshot(s, fitMiles(s.miles ?? [], s.career));
/** 은퇴 여정이 말하는 구단별 해트트릭 수. 현역 상태와 은퇴 스냅샷(서버 계약)이 같아야 한다. */
const told = (s: GameState) => {
  const of = (x: Parameters<typeof careerChapters>[0]) =>
    careerChapters(x).map((c) =>
      c.events.reduce((n, e) => n + Number(/해트트릭 (\d+)번/.exec(e.text)?.[1] ?? 0), 0),
    );
  const snap = LegendSnapshotSchema.parse(retired(s));
  expect(of(snap)).toEqual(of(s));
  return of(s);
};
const texts = (s: GameState) =>
  careerChapters(retired(s)).flatMap((c) => c.events.map((e) => e.text));
/** 장면이 떠 있으면 i번째 동작을 직접 고른다. */
const choose = (s: GameState, i: number) => {
  const p = s.pending;
  if (p?.type !== 'celebration') return null;
  const sheet = createSheetController(initialSheetState(), {
    tick: async () => {},
    painted: async () => {},
    motionOK: () => false,
  });
  showGoal(
    sheet,
    s,
    p,
    () => false,
    () => {},
    sheet.closeSheet,
  );
  sheet.state.buttons[i]!.fn();
  return p.reason;
};
const seasonRow = (s: GameState, year: number, goals: number, lgGoals = goals) =>
  ({
    year,
    age: 20,
    club: s.club.name,
    clubId: s.club.id,
    league: 'EPL',
    apps: 30,
    goals,
    lgGoals,
    assists: 0,
    cs: 0,
    rating: 7,
    rank: 1,
    ovr: 80,
    honors: [],
  }) as unknown as GameState['career'][number];
/** 이번 시즌을 결산 기록으로 남긴다(cup: 컵에서 넣은 골). */
const settleSeason = (s: GameState, cup = 0) => {
  s.career.push(seasonRow(s, s.year, s.season.goals + cup, s.season.goals));
};

it('T-11-990 해트트릭은 커리어 첫 번째만 장면이고, 그 뒤는 결과 창 한 줄로 알린다', () => {
  memory();
  const s = scorer();
  planGoal(s, hatBlock(2, 5), false);
  expect(s.pending).toMatchObject({ type: 'celebration', reason: 'hat', rd: 2 });
  // 장면으로 여는 경기는 결과 창에 또 적지 않는다.
  expect(hatLines(s, hatBlock(2, 5))).toHaveLength(1);
  expect(choose(s, 1)).toBe('hat');
  s.season.goals = 9;
  planGoal(s, hatBlock(9), false);
  expect(s.pending).toEqual({ type: 'seasonEnd' });
  expect(hatLines(s, hatBlock(9))).toEqual(['9R 해트트릭! 3골 폭발 (평점 9)']);
  // '자주 보기'를 고른 유저는 전처럼 매번 장면으로 본다.
  setFrequency('often');
  s.season.goals = 12;
  planGoal(s, hatBlock(12), false);
  expect(choose(s, 1)).toBe('hat');
  settleSeason(s);
  expect(told(s).reduce((a, b) => a + b)).toBe(4);
});
it('T-11-990 해트트릭 줄은 한 시즌에 한 줄만 쌓인다', () => {
  memory();
  for (const mode of ['auto', 'often', 'major'] as const) {
    setFrequency(mode);
    const s = scorer();
    for (let i = 1; i <= 10; i++) {
      s.season.goals = i * 3;
      planGoal(s, hatBlock(i), false);
      choose(s, i % 3);
    }
    settleSeason(s);
    expect(told(s).reduce((a, b) => a + b)).toBe(10);
    // 나머지 줄은 기록 장면과 대표 세리머니(같은 동작 다섯 번)뿐이다.
    const hat = s.miles!.filter((m) => /해트트릭/.test(m.t));
    expect(hat).toEqual([{ year: s.year, t: '리그 해트트릭 10번' }]);
    expect(s.miles!.length).toBeLessThanOrEqual(4);
  }
});
it('T-11-990 데뷔전 해트트릭은 첫 리그 골과 해트트릭 1번으로 남고, 해트트릭 장면은 다음 번에 연다', () => {
  memory();
  const s = career();
  s.miles = [];
  s.season.goals = 3;
  planGoal(s, hatBlock(1), false);
  // 기본 동작이 아니라 다른 동작을 고른다.
  expect(choose(s, 1)).toBe('first');
  settleSeason(s, 4);
  expect(told(s)).toEqual([1]);
  expect(texts(s).filter((t) => t.startsWith('첫 리그 골'))).toHaveLength(1);
  s.year++;
  s.season.goals = 3;
  planGoal(s, hatBlock(4), false);
  expect(choose(s, 0)).toBe('hat');
  settleSeason(s);
  expect(told(s)).toEqual([2]);
});
it.each([
  ['50골', 49, false],
  ['100골', 98, false],
  ['이적 후 첫 골', 60, true],
])('T-11-990 %s 장면과 겹친 해트트릭도 한 번만 세고, 장면은 다음 번에 연다', (_, had, moved) => {
  memory();
  const s = career();
  s.miles = [firstGoal(s)];
  s.career = [seasonRow(s, s.year - 1, had)];
  if (moved) Object.assign(s.career[0]!, { club: '다른 구단', clubId: 'other' });
  s.season.goals = 3;
  planGoal(s, hatBlock(1), false);
  const first = choose(s, 1);
  s.season.goals = 6;
  planGoal(s, hatBlock(2), false);
  // 이적 후 첫 골은 해트트릭 장면이 먼저다.
  expect([first, choose(s, 1)]).toEqual(moved ? ['hat', null] : ['record', 'hat']);
  settleSeason(s);
  expect(told(s).at(-1)).toBe(2);
});
it('T-11-990 이적한 뒤 본 적 있는 해트트릭이 첫 골과 겹쳐도 한 번만 센다', () => {
  memory();
  const s = career();
  s.miles = [firstGoal(s)];
  s.career = [seasonRow(s, s.year - 1, 60)];
  Object.assign(s.career[0]!, { club: '다른 구단', clubId: 'other' });
  s.celebrations = { counts: [], last: [], hat: true };
  s.season.goals = 3;
  planGoal(s, hatBlock(1), false);
  expect(choose(s, 1)).toBe('newClub');
  settleSeason(s);
  expect(told(s)).toEqual([0, 1]);
});
it('T-11-990 친정팀 원정에서 넣은 해트트릭도 세고, 해트트릭 장면은 다음 번에 연다', () => {
  memory();
  const s = scorer();
  s.pending = {
    type: 'formerAway',
    clubId: 'pl-3',
    rd: 3,
    reply: 'fans',
    result: 'goal',
    next: null,
  };
  planGoal(s, hatBlock(3), false);
  expect(choose(s, 1)).toBe('return');
  s.season.goals += 3;
  planGoal(s, hatBlock(4), false);
  expect(choose(s, 1)).toBe('hat');
  settleSeason(s);
  expect(told(s).at(-1)).toBe(2);
});
it('T-11-990 다른 동작을 고른 해트트릭도 컵 골이 있는 시즌의 은퇴 스냅샷에서 그대로 센다', () => {
  memory();
  const s = scorer();
  s.career = [seasonRow(s, s.year - 1, 90, 60)];
  s.season.goals = 3;
  planGoal(s, hatBlock(2), false);
  expect(choose(s, 2)).toBe('hat');
  settleSeason(s, 12);
  expect(told(s)).toEqual([1]);
});
it('T-11-990 한 골 경기의 대표 세리머니 줄은 해트트릭으로 세지 않는다', () => {
  memory();
  setFrequency('often');
  const s = scorer();
  s.career = [seasonRow(s, s.year - 1, 60)];
  s.season.goals = 20;
  const counts = Array<number>(23).fill(4);
  s.celebrations = { counts, last: [] };
  planGoal(s, block, false);
  expect(choose(s, 0)).toBe('goal');
  expect(s.miles).toHaveLength(2);
  settleSeason(s);
  expect(told(s)).toEqual([0]);
});
it('T-11-990 옛 저장본: 해트트릭 수를 알 수 없으면 횟수 없이 보여 주고, 애매한 줄은 단정하지 않는다', () => {
  memory();
  for (const i of [0, 1, 2, 3]) {
    const W = GOAL_LINE_WORDS;
    const line = (year: number, move: string, n: number) => ({
      year,
      t: `${W.goal[i]} · ${move} · ${W.record[i]} ${n}`,
    });
    const old = (move: string) => {
      const raw = scorer();
      const y = raw.year;
      raw.miles = [line(y - 1, W.first[i]!, 1), line(y, move, 63), line(y, '?', 67)];
      const s = loadSave(JSON.parse(JSON.stringify(raw)))!.G;
      expect(s.miles).toEqual(raw.miles);
      return s;
    };
    const hatTexts = (s: GameState) => texts(s).filter((x) => /해트트릭/.test(x));
    // 확실한 줄이 있으면 장면을 다시 열지 않는다. 업데이트 뒤 해트트릭을 더해도 전체 횟수는 모른다.
    const s = old(W.hat[i]!);
    s.season.goals = 13;
    planGoal(s, hatBlock(20, 21), false);
    expect(s.pending).toEqual({ type: 'seasonEnd' });
    settleSeason(s);
    expect(hatTexts(s)).toEqual(['리그 해트트릭 달성']);
    expect(s.miles!.at(-1)!.t).toBe('리그 해트트릭 달성');
    // 애매한 줄뿐이면 해트트릭이라고 하지 않는다. 새로 넣으면 그때부터 '달성'이다.
    const vague = old('?');
    expect(hatTexts(vague)).toEqual([]);
    vague.season.goals = 13;
    planGoal(vague, hatBlock(20), false);
    expect(choose(vague, 1)).toBe('hat');
    vague.season.goals = 16;
    planGoal(vague, hatBlock(21), false);
    settleSeason(vague);
    expect(hatTexts(vague)).toEqual(['리그 해트트릭 달성']);
    expect(vague.miles!.filter((m) => /해트트릭/.test(m.t))).toHaveLength(1);
  }
});
it('T-11-990 옛 저장본: 업데이트 전에 열린 데뷔골 장면을 이어 골라도 횟수를 센 것으로 치지 않는다', () => {
  memory();
  const s = career();
  s.miles = [];
  s.season.goals = 3;
  planGoal(s, hatBlock(1), false);
  s.miles = []; // 예전 판은 장면을 고르기 전에는 아무 줄도 남기지 않았다.
  expect(choose(s, 1)).toBe('first');
  s.season.goals = 6;
  planGoal(s, hatBlock(2), false);
  expect(choose(s, 1)).toBe('hat');
  settleSeason(s);
  expect(texts(s).filter((x) => /해트트릭/.test(x))).toEqual(['리그 해트트릭 달성']);
  expect(texts(s).filter((x) => x.startsWith('첫 리그 골 · '))).toHaveLength(1);
});
describe('T-11-990 첫 골 · 100골은 넘긴 순간에 남는다', () => {
  const goalsTold = (s: GameState) =>
    texts(s)
      .filter((x) => /^(첫 리그 골|리그 통산 \d+골)/.test(x))
      .map((x) => x.split(' · ')[0]);
  const games = (...g: [rd: number, g: number][]) =>
    ({
      goals: g.reduce((a, x) => a + x[1], 0),
      games: g.map(([rd, n]) => ({ rd, g: n, opp: 'pl-3', gf: n, ga: 0, rating: 9 })),
    }) as BlockResult;
  const visitAt = (rd: number, result: 'goal' | 'played') =>
    ({ type: 'formerAway', clubId: 'pl-3', rd, reply: 'fans', result, next: null }) as const;
  it.each([
    ['그 경기에서 첫 골', 0, games([3, 1]), 'goal', '첫 리그 골'],
    ['같은 구간 다른 경기에서 첫 골', 0, games([2, 1], [3, 1]), 'goal', '첫 리그 골'],
    ['친정팀 경기는 무득점, 다른 경기에서 첫 골', 0, games([2, 1]), 'played', '첫 리그 골'],
    ['그 경기에서 100골', 99, games([3, 1]), 'goal', '리그 통산 100골'],
    ['같은 구간 다른 경기에서 100골', 99, games([2, 1], [3, 1]), 'goal', '리그 통산 100골'],
    ['친정팀 경기는 무득점, 다른 경기에서 200골', 199, games([2, 2]), 'played', '리그 통산 200골'],
  ] as const)('친정팀 원정이 있는 구간: %s', (_, had, b, result, want) => {
    memory();
    const s = career();
    s.miles = had ? [firstGoal(s)] : [];
    s.career = [seasonRow(s, s.year - 1, had)];
    s.season.goals = b.goals;
    s.pending = visitAt(3, result);
    planGoal(s, b, false);
    choose(s, 1);
    settleSeason(s, 5);
    expect(goalsTold(s)).toEqual(had ? ['첫 리그 골', want] : [want]);
  });
  it('한 경기 네 골로 100골을 넘기고 다른 동작을 골라도 남고, 고른 동작을 함께 적는다', () => {
    memory();
    const s = scorer();
    s.career = [seasonRow(s, s.year - 1, 99)];
    s.season.goals = 4;
    planGoal(s, games([2, 4]), false);
    const p = s.pending;
    if (p?.type !== 'celebration') throw Error('missing scene');
    const move = playerStyleText.moves.split('/')[p.picks[1]!];
    expect(choose(s, 1)).toBe('record');
    settleSeason(s);
    expect(s.miles!.map((m) => m.t)).toEqual([
      '첫 리그 골',
      `리그 통산 100골 · ${move}`,
      '리그 해트트릭 1번',
    ]);
    expect(texts(s)).toContain(`리그 통산 100골 · ${move}`);
  });
  it('예전 판이 남긴 103골 줄도 100골로 읽는다', () => {
    const s = scorer();
    const W = GOAL_LINE_WORDS;
    s.career = [seasonRow(s, s.year - 1, 99), seasonRow(s, s.year, 4)];
    s.miles = [{ year: s.year, t: `${W.goal[0]} · 하늘 가리키기 · ${W.record[0]} 103` }];
    expect(goalsTold(s)).toEqual(['리그 통산 100골']);
  });
});
it('T-11-990 옛 저장본: 고르기 전에 닫은 해트트릭 장면을 이어 열어 고르면 한 번 센다', () => {
  memory();
  const s = scorer();
  planGoal(s, hatBlock(2), false);
  const back = loadSave(JSON.parse(JSON.stringify(s)))!.G;
  expect(choose(back, 1)).toBe('hat');
  expect(loadSave(JSON.parse(JSON.stringify(back)))!.G.celebrations).toMatchObject({ hat: true });
  settleSeason(back);
  expect(told(back)).toEqual([1]);
});
it('T-11-990 이정표가 300줄을 넘는 커리어도 은퇴 기록이 서버 계약을 지키고, 여정은 그대로다', () => {
  memory();
  const s = scorer();
  const y = s.year;
  s.career = [seasonRow(s, y - 1, 400), seasonRow(s, y, 400)];
  const W = GOAL_LINE_WORDS;
  const line = (year: number, move: string, n: number) => ({
    year,
    t: `${W.goal[0]} · ${move} · ${W.record[0]} ${n}`,
  });
  // 예전 판이 해트트릭마다 남긴 줄 + 친정팀 · 대표 세리머니 줄.
  s.miles = [
    line(y - 1, W.first[0], 1),
    { year: y - 1, t: '프로 데뷔' },
    ...Array.from({ length: 200 }, (_, i) =>
      line(y - 1, i % 2 ? W.hat[0] : '하늘 가리키기', 9 + i),
    ),
    ...Array.from({ length: 200 }, (_, i) => line(y, i % 2 ? W.hat[0] : '하늘 가리키기', 409 + i)),
    line(y, W.milestone[0], 700),
    // 긴 영어 구단명이 든 친정팀 줄(80자를 넘는다).
    {
      year: y,
      t: 'New England Revolutionaries · Raise both hands in respect · Career league goals 640',
    },
    { year: y, t: '프로 통산 300골' },
  ];
  const before = JSON.stringify(s.miles);
  const live = careerChapters(s).map((c) => c.events);
  const snap = retired(s);
  expect(LegendSnapshotSchema.safeParse(snap).success).toBe(true);
  expect(careerChapters(snap).map((c) => c.events)).toEqual(live);
  expect(texts(s).filter((x) => /해트트릭/.test(x))).toEqual(['리그 해트트릭 달성']);
  // 저장된 기록은 건드리지 않는다.
  expect(JSON.stringify(s.miles)).toBe(before);
  // 80자를 넘는 줄은 버리지 않고 구단 이름만 줄인다.
  s.miles = s.miles.filter((m) => m.t.length > 80 || !m.t.startsWith(W.goal[0]));
  const [cut] = retired(s).miles.filter((m) => m.t.includes('Raise both hands'));
  expect(cut!.t).toBe(
    'New England Revolutiona… · Raise both hands in respect · Career league goals 640',
  );
});
it.each(['major', 'often', 'auto'] as const)(
  'T-11-990 한 판을 끝까지 뛰면 은퇴 여정의 해트트릭 수가 실제와 같다 (%s)',
  (mode) => {
    memory();
    setFrequency(mode);
    let sum = 0;
    let seen = 0;
    for (const seed of [11, 12, 13]) {
      setActiveRng(createRng(seed));
      const s = newGame(
        {
          name: 'QA',
          number: 9,
          pos: 'FW',
          foot: '오른발',
          type: typesFor('FW')[0]!.id,
          trait: 'late',
        },
        seed,
      );
      const real = new Map<number, number>();
      let n = 0;
      let end: ReturnType<typeof retire> | undefined;
      for (let y = 0; y < 25 && !s.retired; y++) {
        for (let ph = 0; ph <= LAST_PHASE; ph++) {
          // 해트트릭이 자주 나오게 능력치를 높게 둔다.
          for (const k of ATTR_KEYS) s.attrs[k] = Math.max(s.attrs[k], 70 + y * 2);
          const r = playPhase(s);
          s.pending = null;
          if (r.block) {
            const h = r.block.games.filter((g) => (g.g ?? 0) >= 3).length;
            if (h) real.set(s.year, (real.get(s.year) ?? 0) + h);
            planGoal(s, r.block, false);
            if (choose(s, n++ % 4) === 'hat') seen++;
          }
          if (r.ev) resolveChoice(s, r.ev, 0);
        }
        endSeason(s);
        let m = market(s);
        for (let k = 0; k < 6; k++) {
          const o =
            m.options.find((x) => x.kind === 'offer' || x.kind === 'stay' || x.kind === 'renew') ??
            m.options[0];
          if (!o || (m.canRetire && s.age >= 34)) {
            end = retire(s);
            break;
          }
          if (!acceptOption(s, o, m.options)?.reopen) break;
          m = market(s);
        }
      }
      // 은퇴가 실제로 남긴 기록(업로드 본문)으로 센다.
      const { fin, ...detail } = LegendSnapshotSchema.parse(end?.detail);
      expect(detail).toEqual(retired(s));
      expect(fin?.from).toBe(18);
      const ch = careerChapters(s);
      expect(told(s)).toEqual(
        ch.map((c) =>
          [...real].reduce((a, [year, h]) => a + (c.from <= year && year <= c.to ? h : 0), 0),
        ),
      );
      // 첫 골과 100골 단위도 빠짐없이 한 번씩 남는다.
      const goals = s.career.reduce((a, x) => a + (x.lgGoals ?? x.goals), 0);
      expect(
        texts(s)
          .filter((x) => /^(첫 리그 골|리그 통산)/.test(x))
          .map((x) => x.split(' · ')[0]),
      ).toEqual([
        '첫 리그 골',
        ...Array.from(
          { length: Math.floor(goals / 100) },
          (_, i) => `리그 통산 ${(i + 1) * 100}골`,
        ),
      ]);
      sum += [...real.values()].reduce((a, b) => a + b, 0);
      expect(s.miles!.length).toBeLessThan(300);
    }
    expect(sum).toBeGreaterThan(20);
    if (mode === 'major') expect(seen).toBe(3);
    if (mode === 'auto') expect(seen).toBe(0);
  },
);
