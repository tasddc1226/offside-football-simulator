// 이야기 결산 테스트 예시(합성 값). 단위 테스트와 웹 e2e가 함께 쓴다.
import type { SeasonRecap, TeamPlayer } from '@offside/contracts';
import { FORMATIONS } from '@offside/contracts/owner-team';

const DAY = '2026-12-31T15:00:00.000Z';
type Pos = TeamPlayer['pos'];
const card = (id: string, name: string, pos: Pos, peak: number, score: number): TeamPlayer => ({
  careerId: id,
  pos,
  nation: '대한민국',
  dpos: pos === 'FW' ? 'ST' : pos === 'MF' ? 'CM' : pos === 'DF' ? 'CB' : 'GK',
  peak,
  roles: null,
  attrs: null,
  attrsEstimated: false,
  number: 9,
  publicName: name,
  legendScore: score,
  type: null,
  season: 2,
});
const CARDS = [
  card('story-lee', '이태오', 'FW', 94, 1512),
  card('story-yoon', '윤지호', 'FW', 91, 1204),
  card('story-han', '한도윤', 'MF', 89, 980),
];
/** 4-3-3 자리 순서(골키퍼부터). */
const NAMES: (readonly [string | null, string, Pos, number])[] = [
  [null, '유스 선수', 'GK', 50],
  ['b1', '조은찬', 'DF', 84],
  ['b2', '강태윤', 'DF', 86],
  ['b3', '문지환', 'DF', 85],
  [null, '유스 선수', 'DF', 50],
  ['b4', '서민재', 'MF', 86],
  ['b5', '오시우', 'MF', 87],
  ['story-han', '한도윤', 'MF', 89],
  ['story-yoon', '윤지호', 'FW', 91],
  ['story-lee', '이태오', 'FW', 94],
  ['b6', '백승하', 'FW', 88],
];

export function storyRecap(
  o: {
    retired?: 0 | 1 | 3;
    players?: number;
    team?: null;
    lineup?: boolean;
    seasonBest?: boolean;
  } = {},
): SeasonRecap {
  const retired = o.retired ?? 3;
  const mine = CARDS.slice(0, retired);
  const some = retired > 0;
  const goals = retired === 3 ? 600 : some ? 214 : 0;
  const top = retired === 3 ? 360 : goals;
  const apps = retired === 3 ? 1842 : some ? 512 : 0;
  const hasTeam = o.team !== null;
  return {
    season: 2,
    cutoff: DAY,
    closedAt: DAY,
    players: o.players ?? Math.max(1, retired),
    retired,
    best: some
      ? {
          careerId: 'story-lee',
          name: '이태오',
          pos: 'FW',
          lastClub: '서울',
          score: 1512,
          peak: 94,
          card: CARDS[0]!,
        }
      : null,
    hofRank: some ? 120 : null,
    hofRanked: 90_000,
    retiredNumbers: 0,
    wallOfHonor: 0,
    firsts: 0,
    team: hasTeam
      ? {
          name: '첫걸음FC',
          rating: 1320,
          rank: 210,
          ranked: 5200,
          wins: 28,
          draws: 3,
          losses: 9,
          goalsFor: 80,
          goalsAgainst: 41,
          bestMargin: 5,
          bestStreak: 7,
        }
      : null,
    achievements: null,
    stats: {
      apps,
      goals,
      assists: some ? 214 : 0,
      trophies: some ? 31 : 0,
      caps: some ? 187 : 0,
      ballon: 0,
      tiers: { icon: 0, legend: some ? 1 : 0, elite: 0, gold: 0, silver: 0, bronze: 0 },
      scorer: some ? { careerId: 'story-lee', name: '이태오', pos: 'FW', goals: top } : null,
    },
    squad: mine.map((c) => ({ card: c, lastClub: '서울', lastClubId: 'k1-seoul' })),
    seasonBest:
      o.seasonBest === false
        ? []
        : (['mvp', 'top_scorer', 'top_assist'] as const).map((kind, i) => ({
            special: { season: 2, kind, rank: 1 },
            card: card(`award-${i}`, ['최하늘', '정우진', '임서준'][i]!, 'FW', 97 - i, 3000 - i),
            mine: false,
          })),
    story: {
      totals: {
        owners: 16_000,
        keepers: 14_000,
        retired: 99_389,
        goals: 22_306_967,
        apps: 70_759_298,
        positions: { FW: 12_180, MF: 6_720, DF: 4_620, GK: 4_480 },
        cuts: {
          goals: [2400, 1500, 1100, 600, 400, 300, 240, 180, 150, 100, 60],
          apps: [9000, 6000, 4500, 3000, 1800, 1300, 1000, 800, 600, 450, 300],
          trophies: [200, 140, 110, 80, 50, 40, 30, 20, 15, 10, 5],
          streak: [7, 6, 5, 4, 3, 3, 2, 2, 2, 1, 1],
        },
        kinds: { streak: 440, veteran: 5300, positions: 2690, leagues: 1810, loyal: 1900 },
      },
      mine: {
        positions: { FW: Math.min(2, retired), MF: retired === 3 ? 1 : 0, DF: 0, GK: 0 },
        kinds: {
          streak: hasTeam ? 7 : 0,
          veteran: some ? 46 : 0,
          positions: some ? 2 : 0,
          leagues: some ? 2 : 0,
          loyal: retired,
        },
      },
      lineup:
        hasTeam && o.lineup !== false
          ? {
              formation: '4-3-3',
              layout: null,
              ovr: 81,
              slots: NAMES.map(([id, name, pos, rating], i) => ({
                slot: FORMATIONS['4-3-3'][i]!,
                careerId: id,
                name,
                pos: id ? pos : null,
                nation: null,
                rating,
                fit: 1,
              })),
              raised: CARDS.map((c) => ({ careerId: c.careerId, look: null })),
            }
          : null,
    },
  };
}
