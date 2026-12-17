// T-11-971 감독 엔딩 크레딧: 구단별 장 묶기 · 우승 목록 · 기기에 남기는 값 · 옛 카드.
import { beforeEach, describe, expect, it } from 'vitest';
import type { ManagerCareer, ManagerResult } from '@offside/contracts';
import {
  M3_ATTRS,
  acceptOffer,
  answerEvent,
  canRetire,
  closeWindow,
  continueBlock,
  continueReview,
  managerResult3,
  newManager3,
  playBlock,
  restSeason,
  retire,
  spendPoint,
  startSeason,
  stayAtClub,
  targetOptions,
  type M3State,
} from '@offside/game/manager3';
import { setStorage } from '@offside/game/storage';
import {
  MANAGER_CREDITS_KEY,
  keepManagerCredits,
  managerBestSeason,
  managerChapters,
  managerCredits,
  managerCreditScenes,
  managerHonours,
  seasonsText,
  spanText,
} from './managerCredits.js';

type Row = NonNullable<ManagerResult['history']>[number];
const row = (n: number, club: string | null, over: Partial<Row> = {}): Row => ({
  n,
  club,
  league: club ? 'k1' : null,
  rank: club ? 5 : 0,
  teams: club ? 12 : 0,
  w: club ? 10 : 0,
  d: club ? 5 : 0,
  l: club ? 3 : 0,
  title: false,
  cup: false,
  promoted: false,
  relegated: false,
  sacked: false,
  ...over,
});
const result = (over: Partial<ManagerResult> = {}): ManagerResult => ({
  mastery: { '4-3-3': 'S', '4-4-2': 'B', '3-5-2': 'C' } as ManagerResult['mastery'],
  style: 'attack',
  specials: ['wing'],
  grade: 'A',
  ending: 'promoter',
  seasons: 9,
  titles: 1,
  cups: 0,
  promotions: 2,
  sacked: 0,
  clubs: 2,
  topLeague: 'k1',
  wins: 150,
  draws: 80,
  losses: 70,
  ...over,
});
const origin: ManagerCareer['origin'] = {
  pos: 'MF',
  dpos: 'CM',
  seasons: 15,
  apps: 420,
  clubs: 3,
  trophies: 4,
  caps: 30,
  peak: 86,
  legendScore: 650,
  retireAge: 34,
  nation: null,
};
const career: ManagerCareer = {
  id: 'mgr_00000000-0000-4000-8000-000000000971',
  careerId: '00000000-0000-4000-8000-000000000002',
  status: 'active',
  engine: 3,
  seed: 971,
  origin,
  result: null,
  publicName: null,
  number: null,
  startedAt: '2026-12-17T00:00:00.000Z',
  finishedAt: null,
};

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  setStorage({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) });
});

describe('managerChapters', () => {
  it('같은 구단을 연달아 맡은 시즌을 한 장으로 묶고 리그 · 성적 · 일을 모은다', () => {
    const [a, b, ...rest] = managerChapters([
      row(1, 'A', { league: 'k2', promoted: true }),
      row(2, 'A', { title: true }),
      row(3, 'A', { title: true, cup: true }),
      row(4, 'B'),
    ]);
    expect(rest).toEqual([]);
    expect(a).toMatchObject({ club: 'A', from: 1, to: 3, seasons: 3, w: 30, d: 15, l: 9 });
    expect(a!.leagues).toEqual(['k2', 'k1']);
    expect(a!.events.map((e) => [e.kind, e.seasons])).toEqual([
      ['mile', [1]],
      ['trophy', [2, 3]],
      ['trophy', [3]],
    ]);
    expect(b).toMatchObject({ club: 'B', from: 4, to: 4, seasons: 1 });
  });

  it('쉬었다 돌아오거나 경질 뒤 다시 맡으면 새 장이다', () => {
    const at = (rows: Row[]) => managerChapters(rows).map((c) => [c.club, c.from, c.to]);
    expect(at([row(1, 'A'), row(2, null), row(3, 'A')])).toEqual([
      ['A', 1, 1],
      ['A', 3, 3],
    ]);
    expect(at([row(1, 'A', { sacked: true }), row(2, 'A')])).toEqual([
      ['A', 1, 1],
      ['A', 2, 2],
    ]);
    expect(managerChapters(undefined)).toEqual([]);
  });

  it('시즌 표기', () => {
    expect(seasonsText([3, 5])).toBe('3 · 5시즌');
    expect(spanText({ from: 1, to: 4 })).toBe('1 — 4시즌');
    expect(spanText({ from: 2, to: 2 })).toBe('2시즌');
  });
});

describe('우승 · 최고 시즌', () => {
  it('시즌 기록이 있으면 리그별 우승 시즌을, 없으면 횟수만 보인다', () => {
    const h = managerHonours(
      result({
        history: [
          row(1, 'A', { league: 'k2', title: true, promoted: true }),
          row(2, 'A', { title: true }),
          row(3, 'A', { title: true, cup: true }),
        ],
      }),
    );
    expect(h.map((x) => `${x.name} | ${x.when}`)).toEqual([
      'K리그2 우승 | 1시즌',
      'K리그1 우승 ×2 | 2 · 3시즌',
      '컵 우승 | 3시즌',
      '승격 | 1시즌',
    ]);
    // 횟수만 아는 줄은 when에 이미 횟수가 있어 이름에 ×n을 붙이지 않는다.
    const v3 = { awards: 2 } as NonNullable<ManagerResult['v3']>;
    expect(managerHonours(result({ v3 })).map((x) => `${x.name} | ${x.when}`)).toEqual([
      '리그 우승 | 1회',
      '승격 | 2회',
      '올해의 감독 | 2회',
    ]);
    expect(managerHonours(result({ titles: 0, promotions: 0 }))).toEqual([]);
  });

  it('최고 시즌은 우승이 먼저, 쉰 시즌은 세지 않는다', () => {
    const best = managerBestSeason(
      result({
        history: [row(1, null), row(2, 'A', { rank: 1 }), row(3, 'B', { rank: 3, title: true })],
      }),
    );
    expect(best).toMatchObject({ n: 3, club: 'B' });
    expect(best!.badges).toHaveLength(1);
    expect(managerBestSeason(result({ history: [row(1, null)] }))).toBeNull();
    expect(managerBestSeason(result())).toBeNull();
  });
});

describe('managerCredits', () => {
  const ended = (id: string) => ({
    id,
    age: 47,
    history: [
      { n: 1, topScorer: { name: 'x', goals: 10 } },
      { n: 2, topScorer: { name: 'y', goals: 25 } },
      { n: 3, topScorer: null },
      { n: 4, topScorer: { name: 'x', goals: 12 } },
    ],
  });

  it('확정 뒤에는 기기에 남긴 나이 · 득점 선수를 쓰고, 없으면 비운다', () => {
    const s = ended(career.id);
    const now = managerCredits(career, result(), '감독', s, true);
    expect(now).toMatchObject({ pending: true, fresh: true, age: 47, faceAge: 43 });
    expect(now.stars).toEqual([
      { name: 'x', goals: 22, seasons: 2 },
      { name: 'y', goals: 25, seasons: 1 },
    ]);
    expect(managerCredits(career, result(), '감독')).toMatchObject({ age: null, stars: [] });
    keepManagerCredits(s);
    expect(managerCredits(career, result(), '감독')).toMatchObject({
      pending: false,
      fresh: false,
      age: 47,
      stars: now.stars,
    });
  });

  it('기기에는 최근 20명만 남긴다', () => {
    for (let i = 0; i < 25; i++) keepManagerCredits(ended(`mgr_${i}`));
    keepManagerCredits(ended('mgr_10'));
    const ids = Object.keys(JSON.parse(store.get(MANAGER_CREDITS_KEY)!) as object);
    expect(ids).toHaveLength(20);
    expect(ids[0]).toBe('mgr_5');
    expect(ids.at(-1)).toBe('mgr_10');
  });

  it('시즌 기록이 없는 옛 카드도 통산 · 등급 장면은 그린다', () => {
    const s = managerCreditScenes(managerCredits(career, result(), '감독'));
    expect(s).toMatchObject({ chapters: [], clubs: [], lastClub: null, best: null, winRate: 50 });
    expect(s.stats.map(([, v]) => v)).toEqual([9, 300, 150, 1, 0, 2]);
    expect(
      managerCreditScenes(managerCredits(career, result({ wins: 0, draws: 0, losses: 0 }), '감독'))
        .winRate,
    ).toBeNull();
  });

  it('감독 커리어 3을 끝까지 한 결과로 장면을 만든다', () => {
    const s = newManager3({ id: career.id, careerId: career.careerId, seed: 971, origin });
    for (let i = 0; i < 4000 && s.phase !== 'done'; i++) advance(s);
    const r = managerResult3(s)!;
    const c = managerCredits(career, r, '감독', s, true);
    const v = managerCreditScenes(c);
    expect(v.chapters.reduce((a, x) => a + x.seasons, 0)).toBe(
      r.history!.filter((h) => h.club).length,
    );
    expect(v.chapters.reduce((a, x) => a + x.w, 0)).toBe(r.wins);
    expect(v.clubs).toContain(v.lastClub);
    expect(v.best?.club).toBeTruthy();
    expect(c.stars.length).toBeGreaterThan(0);
    expect(c.age).toBe(s.age);
  });
});

/** 첫 선택지만 고르며 한 단계 진행하고, 6시즌째부터 은퇴한다. */
function advance(s: M3State) {
  const quit = s.season >= 6 && canRetire(s);
  switch (s.phase) {
    case 'offers':
      if (quit) return retire(s);
      if (s.offers.length) return acceptOffer(s, 0);
      return s.club ? stayAtClub(s) : restSeason(s);
    case 'preseason':
      return startSeason(s, targetOptions(s)[0]!);
    case 'window':
      return closeWindow(s);
    case 'block':
      return playBlock(s);
    case 'blockResult': {
      const ev = s.lastReport?.event;
      if (ev && ev.choice === null) answerEvent(s, 0);
      return continueBlock(s);
    }
    case 'review':
      while (s.points > 0 && M3_ATTRS.some((a) => spendPoint(s, a)));
      return quit ? retire(s) : continueReview(s);
  }
}
