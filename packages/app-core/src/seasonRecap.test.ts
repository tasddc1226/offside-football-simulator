import type { OwnerHonor, SeasonRecap } from '@offside/contracts';
import { describe, expect, it } from 'vitest';
import { setLocale } from './i18n/core.js';
import { en } from './i18n/en/index.js';
import {
  honorViews,
  PHOTO_MAX,
  photoRows,
  rankLine,
  rankText,
  recapRanks,
  recapCover,
  recapShareCells,
  recapCutoffText,
  recapHeadline,
  recapHighlights,
  recapNumbers,
  recapTeamRankLine,
  recapTeamSummary,
  recapTierBars,
  signed,
  topPercent,
} from './seasonRecap.js';

const honor = (o: Partial<OwnerHonor> & Pick<OwnerHonor, 'kind'>): OwnerHonor => ({
  season: 0,
  band: null,
  rank: null,
  value: null,
  grantedAt: '2026-10-07T00:00:00.000Z',
  ...o,
});

describe('T-11-128 시즌 결산 문구', () => {
  it('휘장은 최신 시즌 · 금은동 · 종류 순, 단계로 메달 색을 정한다', () => {
    const views = honorViews([
      honor({ kind: 'pioneer', value: 3 }),
      honor({ kind: 'hof', band: 100, rank: 42 }),
      honor({ kind: 'achievements', band: 1, rank: 1 }),
      honor({ kind: 'team', band: 10, rank: 4, season: 1 }),
      honor({ kind: 'wall-of-honor', value: 2 }),
    ]);
    expect(views.map((v) => [v.season, v.kind, v.detail, v.medal])).toEqual([
      [1, 'team', '4위로 마감', 'silver'],
      [0, 'achievements', '1위로 마감', 'gold'],
      [0, 'hof', '42위로 마감', 'bronze'],
      [0, 'wall-of-honor', '2명', 'bronze'],
      [0, 'pioneer', '은퇴 선수 3명', 'bronze'],
    ]);
    expect(views.at(-1)?.title).toBe('프리시즌 개척자');
  });

  it('T-11-800 팀 휘장 이름은 시즌 1까지 팀 레이팅, 시즌 2부터 팀 RP', () => {
    const [s2, s1] = honorViews([
      honor({ kind: 'team', band: 10, rank: 4, season: 1 }),
      honor({ kind: 'team', band: 1, rank: 1, season: 2 }),
    ]);
    expect([s2?.season, s2?.title, s2?.chip]).toEqual([2, '팀 RP', '팀 RP 1위']);
    expect([s1?.season, s1?.title, s1?.chip]).toEqual([1, '팀 레이팅', '팀 레이팅 TOP 10']);
  });

  it('순위가 없으면 순위 밖, 기준 날짜는 마감 전날(한국 시각)', () => {
    expect(rankText(null, 10)).toBe('순위 밖');
    expect(rankText(3, 1818)).toBe('3위 / 1,818');
    expect(recapCutoffText({ cutoff: '2026-10-05T15:00:00.000Z' })).toBe(
      '2026년 10월 5일까지의 기록이에요',
    );
  });

  describe('결산 화면 · 공유 카드', () => {
    const team = {
      name: '수영 유나이티드',
      rating: 1088,
      rank: 5,
      ranked: 233,
      wins: 31,
      draws: 6,
      losses: 9,
      goalsFor: 68,
      goalsAgainst: 34,
      bestMargin: 5,
      bestStreak: 7,
    };
    const recap = (o: Partial<SeasonRecap> = {}): SeasonRecap => ({
      season: 0,
      cutoff: '2026-10-05T15:00:00.000Z',
      closedAt: '2026-10-06T00:00:00.000Z',
      players: 10,
      retired: 7,
      best: null,
      hofRank: 1,
      hofRanked: 43,
      retiredNumbers: 2,
      wallOfHonor: 1,
      firsts: 0,
      team,
      achievements: { score: 820, done: 20, rank: 3, ranked: 15 },
      stats: {
        apps: 2685,
        goals: 457,
        assists: 589,
        trophies: 32,
        caps: 202,
        ballon: 2,
        tiers: { icon: 1, legend: 1, elite: 0, gold: 5, silver: 0, bronze: 0 },
        scorer: null,
      },
      ...o,
    });

    it('단독 은퇴는 포지션에 맞는 통산 기록을 먼저 보여준다', () => {
      const best = { careerId: 'a', name: 'A', score: 10, peak: 90, lastClub: null };
      for (const [pos, value] of [
        ['GK', '2,685'],
        ['DF', '2,685'],
        ['MF', '589'],
        ['FW', '457'],
      ] as const) {
        expect(recapCover(recap({ retired: 1, best: { ...best, pos } }))).toMatchObject({
          title: 'A',
          value,
          share: null,
        });
      }
    });
    it('최다 득점과 대표 선수가 다르면 대표 선수의 카드를 쓰지 않는다', () => {
      const scorer = { careerId: 'b', name: null, pos: 'FW' as const, goals: 300 };
      const stats = { ...recap().stats!, goals: 600, scorer };
      const card = {
        careerId: 'a',
        pos: 'FW' as const,
        peak: 90,
        legendScore: 100,
        publicName: 'A',
        dpos: 'ST' as const,
        roles: null,
        number: 9,
        attrs: { pac: 80, sho: 90, pas: 78, dri: 83, def: 31, phy: 72 },
      };
      const best = {
        careerId: 'a',
        pos: card.pos,
        peak: 90,
        score: 100,
        name: 'A',
        lastClub: null,
        card,
      };
      const half = recapCover(recap({ stats, best }));
      expect(half).toMatchObject({ value: '300', share: { ratio: 0.5 }, cards: [] });
      expect(half?.title).not.toBe('A');
      const squad = [{ card: { ...card, careerId: 'b' }, lastClub: null, lastClubId: null }];
      expect(recapCover(recap({ stats, best, squad }))?.cards[0]?.careerId).toBe('b');
      expect(
        recapCover(recap({ stats: { ...stats, scorer: { ...scorer, goals: 299 } }, best }))?.value,
      ).toBe('600');
    });
    it('0골이면 출전, 은퇴 전이면 팀 경기, 통계가 없는 옛 결산은 기존 표지를 유지한다', () => {
      expect(recapCover(recap({ stats: { ...recap().stats!, goals: 0 } }))?.value).toBe('2,685');
      expect(recapCover(recap({ retired: 0 }))?.value).toBe(
        String(team.wins + team.losses + team.draws),
      );
      expect(recapCover(recap({ retired: 0, team: null }))).toBeNull();
      expect(recapCover(recap({ stats: null }))).toBeNull();
    });

    it('상위 %는 올림, 1% 아래는 1%, 순위가 없으면 null', () => {
      expect(topPercent(5, 233)).toBe(3);
      expect(topPercent(1, 5000)).toBe(1);
      expect(topPercent(233, 233)).toBe(100);
      expect(topPercent(null, 233)).toBeNull();
      expect(topPercent(1, 0)).toBeNull();
    });

    it('숫자 칸 · 한 줄 요약 · 자랑거리는 기록 묶음에서', () => {
      expect(recapNumbers(recap()).map((n) => [n.key, n.value])).toEqual([
        ['players', 10],
        ['retired', 7],
        ['goals', 457],
        ['assists', 589],
        ['apps', 2685],
        ['trophies', 32],
        ['caps', 202],
        ['ballon', 2],
      ]);
      expect(recapHeadline(recap())).toBe('선수 7명이 은퇴하며 457골을 남겼어요');
      expect(recapHighlights(recap())).toEqual([
        '명예의 전당 1위',
        '발롱도르 2회',
        '아이콘 카드 1장',
        '팀 레이팅 5위',
        '영구결번 2개',
        '7연승',
      ]);
    });

    it('기록 묶음이 없는 옛 결산은 선수 수만, 은퇴 선수가 없으면 팀으로 요약', () => {
      const old = recap({ stats: null, retired: 0, hofRank: null });
      expect(recapNumbers(old).map((n) => n.key)).toEqual(['players', 'retired']);
      expect(recapTierBars(old)).toEqual([]);
      expect(recapHeadline(old)).toBe('수영 유나이티드 팀으로 경쟁한 시즌이에요');
      expect(recapHighlights(old)).toEqual(['팀 레이팅 5위', '영구결번 2개', '7연승']);
    });

    it('카드 등급 막대는 높은 등급부터 비율로, 팀 요약은 승률 · 득실차', () => {
      const bars = recapTierBars(recap());
      expect(bars.map((b) => [b.tier, b.n])).toEqual([
        ['icon', 1],
        ['legend', 1],
        ['elite', 0],
        ['gold', 5],
        ['silver', 0],
        ['bronze', 0],
      ]);
      expect(recapRanks(recap()).map((r) => [r.key, r.pct, r.hot, r.meter])).toEqual([
        ['team', 3, true, 98],
        ['ach', 20, false, 81],
        ['hof', 3, true, 98],
      ]);
      expect(recapRanks(recap({ team: null, achievements: null, retired: 0 }))).toEqual([]);
      expect(rankLine(5, 233)).toBe('5위 / 233 · 상위 3%');
      expect(rankLine(null, 233)).toBe('순위 밖');
      expect(recapShareCells(recap()).map((c) => c.key)).toEqual([
        'players',
        'goals',
        'assists',
        'apps',
        'trophies',
        'ballon',
      ]);
      expect(recapTeamSummary(team)).toEqual({ played: 46, winRate: 67, goalDiff: 34 });
      expect(recapTeamSummary({ ...team, goalsAgainst: null }).goalDiff).toBeNull();
      expect([signed(34), signed(-3), signed(0)]).toEqual(['+34', '-3', '0']);
    });

    it('T-11-800 팀 순위 줄 · 자랑거리 · 공유 카드 순위는 시즌 1까지 레이팅, 시즌 2부터 RP', () => {
      const s1 = recap({ season: 1 });
      const s2 = recap({ season: 2 });
      expect(recapRanks(s1).map((r) => r.label)).toEqual(['팀 레이팅', '업적 랭킹', '명예의 전당']);
      expect(recapRanks(s2).map((r) => r.label)).toEqual(['팀 RP', '업적 랭킹', '명예의 전당']);
      expect(recapHighlights(s1)).toContain('팀 레이팅 5위');
      expect(recapHighlights(s2)).toEqual([
        '명예의 전당 1위',
        '발롱도르 2회',
        '아이콘 카드 1장',
        '팀 RP 5위',
        '영구결번 2개',
        '7연승',
      ]);
      expect(recapTeamRankLine(1, team)).toBe('레이팅 순위 5위 / 233 · 상위 3%');
      expect(recapTeamRankLine(2, team)).toBe('RP 순위 5위 / 233 · 상위 3%');
    });

    it('T-11-800 순위 밖 팀은 공유 카드 순위 줄에 순위를 두 번 쓰지 않는다', () => {
      // 전에는 '레이팅 순위 순위 밖' · 'Rating rank Unranked'였다(로그인하지 않은 구단주의 팀은 순위가 없다).
      const out = { ...team, rank: null };
      expect(recapTeamRankLine(1, out)).toBe('레이팅 · 순위 밖');
      expect(recapTeamRankLine(2, out)).toBe('RP · 순위 밖');
      setLocale('en', en);
      try {
        expect(recapTeamRankLine(1, out)).toBe('Rating · Unranked');
        expect(recapTeamRankLine(2, out)).toBe('RP · Unranked');
      } finally {
        setLocale('ko');
      }
    });
  });
});

describe('photoRows', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => i);

  it('한 줄 8명까지는 한 줄, 1등이 가운데', () => {
    expect(photoRows(ids(5))).toEqual([[3, 1, 0, 2, 4]]);
    expect(photoRows([])).toEqual([]);
  });

  it('줄을 고르게 나누고 남는 자리는 앞줄부터', () => {
    expect(photoRows(ids(20)).map((r) => r.length)).toEqual([7, 7, 6]);
    expect(photoRows(ids(9)).map((r) => r.length)).toEqual([5, 4]);
  });

  it('많아도 PHOTO_MAX명(한 줄 8명 × 3줄)까지만 세운다', () => {
    const rows = photoRows(ids(30));
    expect(PHOTO_MAX).toBe(24);
    expect(rows.map((r) => r.length)).toEqual([8, 8, 8]);
    expect(rows.flat().sort((a, b) => a - b)).toEqual(ids(24));
  });
});
