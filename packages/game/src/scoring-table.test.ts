import { expect, it } from 'vitest';
import './index.js';
import { newGame, newSeason } from './engine.js';
import { scoringTable, scoringRank } from './scoring-table.js';
import { createRng, setActiveRng, getActiveRng } from './rng.js';
import { seasonAwards } from './comps.js';
import { endSeason } from './season.js';

const player = () => {
  setActiveRng(createRng(599));
  return newGame(
    { name: 'T', number: 9, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
    599,
  );
};
it('ranking reads are stable, monotone and do not use the career RNG', () => {
  const s = player();
  const rng = getActiveRng().getState();
  expect(scoringTable(s)!.every((r) => !r.goals && !r.assists)).toBe(true);
  s.season.played = 10;
  const half = scoringTable(s)!;
  expect(scoringTable(s)).toEqual(half);
  s.season.played = 20;
  const full = scoringTable(s)!;
  for (const row of half) {
    const next = full.find((r) => r.id === row.id)!;
    expect(next.goals).toBeGreaterThanOrEqual(row.goals);
    expect(next.assists).toBeGreaterThanOrEqual(row.assists);
  }
  expect(getActiveRng().getState()).toEqual(rng);
});
it('joint first place gets the same league award shown in the table', () => {
  const s = player();
  s.season.played = 20;
  const rivals = scoringTable(s)!.filter((r) => !r.me);
  s.season.goals = Math.max(...rivals.map((r) => r.goals));
  s.season.assists = Math.max(...rivals.map((r) => r.assists));
  const rows = scoringTable(s)!;
  expect(
    scoringRank(
      rows,
      rows.find((r) => r.me)!,
      'goals',
    ),
  ).toBe(1);
  const ctx = { rank: 8, avg: 6, trophies: [], tours: [] };
  expect(seasonAwards(s, ctx).awards).toEqual(expect.arrayContaining(['득점왕', '도움왕']));
  s.season.goals--;
  s.season.assists--;
  expect(seasonAwards(s, ctx).awards).not.toContain('득점왕');
  expect(seasonAwards(s, ctx).awards).not.toContain('도움왕');
});
it('season-end and save recovery keep the same competitors and records', () => {
  const s = player();
  s.season.played = 20;
  const before = scoringTable(s);
  const res = endSeason(s);
  s.pending = { type: 'market', res, m: null };
  expect(scoringTable(s)).toEqual(before);
  expect(scoringTable(JSON.parse(JSON.stringify(s)))).toEqual(before);
});
it('a season started on version 1 keeps its competitors; only the next season rounds strengths', () => {
  const s = player();
  s.season.played = 20;
  // 이 배포 전에 시작한 시즌: 전력을 반올림하지 않고 해시한 순위표(고정값)가 그대로 남는다.
  s.season.scoringVersion = 1;
  // 고정값이 기계(arm64 · x64)마다 다르지 않게 전력은 나눗셈만으로 만든다.
  s.season.rivals = s.season.rivals.map((_, i) => 70 + i / 7);
  const goals = () => scoringTable(s)!.map((r) => `${r.goals}/${r.assists}`);
  const before = goals();
  expect(before).toMatchInlineSnapshot(`
    [
      "12/1",
      "5/4",
      "6/2",
      "5/3",
      "10/4",
      "2/5",
      "11/1",
      "4/7",
      "13/4",
      "5/6",
      "8/3",
      "3/8",
      "7/4",
      "5/7",
      "12/4",
      "2/5",
      "10/1",
      "3/5",
      "11/3",
      "4/6",
      "8/4",
      "3/3",
      "6/3",
      "5/7",
      "0/0",
    ]
  `);
  s.season.scoringVersion = 2;
  expect(goals()).not.toEqual(before);
  s.season = newSeason(s);
  expect(s.season.scoringVersion).toBe(2);
});
it('version 2 ignores the last digits of strengths and leaves the strengths themselves alone', () => {
  const s = player();
  s.season.played = 20;
  const before = scoringTable(s);
  const raw = [...s.season.rivals];
  expect(raw.some((v) => v !== Number(v.toFixed(6)))).toBe(true);
  s.season.rivals = raw.map((v, i) => v * (1 + (i % 2 ? 1 : -1) * Number.EPSILON));
  expect(s.season.rivals).not.toEqual(raw);
  expect(scoringTable(s)).toEqual(before);
  s.season.scoringVersion = 1;
  expect(scoringTable(s)).not.toEqual(before);
});
it('old seasons keep legacy rules until a new season', () => {
  const s = player();
  delete s.season.scoringVersion;
  expect(scoringTable(s)).toBeNull();
  s.season = newSeason(s);
  expect(scoringTable(s)).not.toBeNull();
});
