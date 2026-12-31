import { describe, expect, it } from 'vitest';
import {
  awardsRoll,
  careerChapters,
  careerClubs,
  honoursRoll,
  isKeyMilestone,
  nationalEvents,
} from './retirement-report.js';
import { newGame } from './engine.js';
import { createRng, setActiveRng } from './rng.js';
import { legendScore } from './legend.js';
import { legendScoreBreakdown } from './season.js';
import type { CareerRecord, LegendSource } from './types.js';

const row = (year: number, age: number, club: string, league: string, apps = 30, goals = 10) =>
  ({
    year,
    age,
    club,
    league,
    apps,
    goals,
    assists: 3,
    cs: 0,
    rating: 7,
    ovr: 70,
    honors: [],
  }) as unknown as LegendSource['career'][number];

const src = {
  pos: 'FW',
  peak: 85,
  career: [
    row(2026, 18, '해오름고', '고교 리그'),
    row(2027, 19, '강원', 'K리그1'),
    row(2028, 20, '강원', 'K리그1'),
    row(2029, 21, '리버풀', '프리미어리그'),
  ],
  trophies: [
    { year: 2027, t: 'K리그1 우승', club: '강원' },
    { year: 2028, t: 'K리그1 우승', club: '강원' },
    { year: 2029, t: '아시안컵 우승', club: '대한민국' },
  ],
  awards: [
    { year: 2028, t: '득점왕' },
    { year: 2027, t: '영플레이어상' },
    { year: 2029, t: '득점왕' },
  ],
  miles: [
    { year: 2027, t: '프로 데뷔' },
    { year: 2027, t: '프로 데뷔골' },
    { year: 2028, t: 'A매치 데뷔' },
    { year: 2029, t: '프로 통산 150골' },
  ],
  storyLog: [{ year: 2029, key: 'rival', name: '평생의 라이벌', ending: '영원한 2인자' }],
  nat: { caps: 12 },
} as unknown as LegendSource;

describe('은퇴 리포트 타임라인 (T-10-062)', () => {
  it('연달아 뛴 같은 클럽 시즌을 한 챕터로 묶고, 같은 우승은 한 줄에 연도를 모은다', () => {
    const ch = careerChapters(src);
    expect(ch.map((c) => [c.club, c.from, c.to, c.seasons, c.apps])).toEqual([
      ['해오름고', 2026, 2026, 1, 30],
      ['강원', 2027, 2028, 2, 60],
      ['리버풀', 2029, 2029, 1, 30],
    ]);
    expect(ch[1]!.events).toEqual([
      { year: 2027, kind: 'mile', text: '프로 데뷔', years: [2027] },
      { year: 2027, kind: 'trophy', text: 'K리그1 우승', years: [2027, 2028] },
    ]);
    // 100골 단위가 아닌 통산 골은 빼고, 이야기는 결말과 함께 남긴다.
    expect(ch[2]!.events.map((e) => e.text)).toEqual(['「평생의 라이벌」 영원한 2인자']);
  });

  it('T-10-066: 구단명이 바뀌어도 클럽 id가 같으면 한 챕터 · 우승도 그 챕터에, id 없는 옛 시즌은 이름으로 잇는다', () => {
    const withId = (r: ReturnType<typeof row>, clubId: string) => ({ ...r, clubId });
    const ch = careerChapters({
      ...src,
      career: [
        row(2026, 18, '강원', 'K리그1'),
        withId(row(2027, 19, '강원', 'K리그1'), 'k1-5'),
        withId(row(2028, 20, '강원 FC 2028', 'K리그1'), 'k1-5'),
        withId(row(2029, 21, '서울', 'K리그1'), 'k1-1'),
      ],
      trophies: [{ year: 2028, t: 'K리그1 우승', club: '강원 FC 2028', clubId: 'k1-5' }],
    });
    expect(ch.map((c) => [c.club, c.clubId, c.from, c.to])).toEqual([
      ['강원', 'k1-5', 2026, 2028],
      ['서울', 'k1-1', 2029, 2029],
    ]);
    expect(ch[0]!.events.filter((e) => e.kind === 'trophy').map((e) => e.years)).toEqual([[2028]]);
  });

  it('거쳐 간 구단은 처음 뛴 순서대로 한 번씩, 돌아온 구단·현역 복무는 다시 넣지 않는다', () => {
    const mil = { ...row(2030, 22, '현역 복무', '병역'), mil: true };
    expect(
      careerClubs({
        ...src,
        career: [
          ...src.career,
          mil,
          row(2032, 24, '강원', 'K리그1'),
          row(2033, 25, '셀틱', '스코티시 프리미어십'),
        ],
      }).map((c) => c.club),
    ).toEqual(['해오름고', '강원', '리버풀', '셀틱']);
  });

  it('대표팀 이정표와 클럽 밖 우승은 대표팀 장면으로 모은다', () => {
    expect(nationalEvents(src).map((e) => [e.year, e.kind, e.text])).toEqual([
      [2028, 'mile', 'A매치 데뷔'],
      [2029, 'trophy', '아시안컵 우승'],
    ]);
  });

  it('우승·수상 롤은 많이 든 순, 같으면 먼저 든 순', () => {
    expect(honoursRoll(src.awards)).toEqual([
      { name: '득점왕', years: [2028, 2029] },
      { name: '영플레이어상', years: [2027] },
    ]);
  });

  it('개인상 목록은 한 번 받은 세계 개인상도 맨 앞에 두고, 잘린 상 종류 수를 센다', () => {
    // 매년 받는 상 9종(각 2~10회) + 한 번 받은 발롱도르 · 야신 트로피.
    const yearly = Array.from({ length: 9 }, (_, k) =>
      Array.from({ length: 10 - k }, (_, y) => ({ year: 2030 + y, t: `리그 상 ${k}` })),
    ).flat();
    const items = [...yearly, { year: 2036, t: '야신 트로피' }, { year: 2035, t: '발롱도르' }];
    expect(
      honoursRoll(items)
        .slice(0, 8)
        .some((h) => h.name === '발롱도르'),
    ).toBe(false);
    const { list, more } = awardsRoll(items);
    expect(list.map((h) => h.name)).toEqual([
      '발롱도르',
      '야신 트로피',
      '리그 상 0',
      '리그 상 1',
      '리그 상 2',
      '리그 상 3',
      '리그 상 4',
      '리그 상 5',
    ]);
    expect(list[0]).toEqual({ name: '발롱도르', years: [2035] });
    expect(more).toBe(3);
  });

  it('개인상이 limit 이하면 잘리지 않고 honoursRoll 순서를 지킨다', () => {
    expect(awardsRoll(src.awards)).toEqual({ list: honoursRoll(src.awards), more: 0 });
  });

  it('자잘한 이정표는 챕터에서 뺀다', () => {
    expect(isKeyMilestone('프로 데뷔골')).toBe(false);
    expect(isKeyMilestone('프로 통산 200골')).toBe(true);
    expect(isKeyMilestone('프로 통산 150골')).toBe(false);
    expect(isKeyMilestone('프로 데뷔')).toBe(true);
  });
});

describe('legendScoreBreakdown', () => {
  it('항목 합계는 legendScore()의 값과 정확히 같다', () => {
    setActiveRng(createRng(3));
    const s = newGame(
      { name: 'a', number: 9, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'late' },
      3,
    );
    const rec: CareerRecord = {
      year: 2026,
      age: 19,
      club: 'x',
      league: 'K리그1',
      apps: 30,
      goals: 18,
      assists: 6,
      cs: 0,
      rating: 7.2,
      rank: 1,
      ovr: 70,
      honors: ['우승'],
      pro: true,
    };
    s.career.push(rec);
    s.trophies.push({ year: 2026, t: '우승', club: 'x' });
    s.peak = 70;
    const { total } = legendScoreBreakdown(s);
    expect(total).toBe(legendScore(s));
  });
});

describe('T-11-990 은퇴 여정의 세리머니 줄', () => {
  const lang = {
    ko: [
      '골 세리머니',
      '리그 통산 득점',
      '두 손으로 얼굴 감싸기',
      '손가락 세 개 펼치기',
      '팬들에게 인사하기',
      '새 등번호 가리키기',
      '기록을 기념하며 인사하기',
    ],
    en: [
      'Goal celebration',
      'Career league goals',
      'Cover your face',
      'Hold up three fingers',
      'Bow to the fans',
      'Point to your new number',
      'Salute the milestone',
    ],
    ja: [
      'ゴールパフォーマンス',
      'リーグ通算得点',
      '顔を覆う',
      '指を3本立てる',
      'ファンにお辞儀',
      '新しい背番号を指す',
      '記録を祝って一礼',
    ],
    zh: [
      '進球慶祝',
      '聯賽生涯進球',
      '雙手掩面',
      '舉起三根手指',
      '向球迷鞠躬',
      '指向新背號',
      '向紀錄致意',
    ],
  } as const;
  it.each(Object.entries(lang))(
    '%s로 저장된 커리어도 첫 골 · 100골 단위 · 해트트릭 달성만 남는다',
    (_l, w) => {
      const [goal, record, first, three, bow, number, salute] = w;
      const m = (year: number, move: string, n: number, label: string = goal) => ({
        year,
        t: `${label} · ${move} · ${record} ${n}`,
      });
      const career = [
        row(2026, 18, '해오름고', '고교 리그', 30, 20),
        row(2027, 19, '강원', 'K리그1', 30, 40),
        row(2028, 20, '강원', 'K리그1', 30, 45),
        row(2029, 21, '리버풀', '프리미어리그', 30, 40),
      ];
      const miles = [
        m(2026, first, 1),
        m(2026, three, 9),
        m(2027, bow, 27), // 다른 동작을 고른 해트트릭 — 무엇인지 알 수 없어 세지 않는다
        m(2027, salute, 52), // 50골
        m(2028, three, 70),
        m(2028, bow, 101), // 100골을 다른 동작으로
        m(2029, number, 106), // 이적 후 첫 골
        m(2029, bow, 107), // 그 시즌 2골째 (대표 세리머니)
        m(2029, bow, 115, '강원'), // 친정팀 상대 골
        m(2029, three, 120),
        { year: 2028, t: '리그 해트트릭 달성' }, // 업데이트 뒤에 넣은 해트트릭. 그전 횟수를 몰라 세지 않는다
        { year: 2029, t: '프로 데뷔' },
      ];
      const before = JSON.stringify(miles);
      const src2 = { ...src, career, miles, trophies: [], storyLog: [] };
      const lines = careerChapters(src2).map((c) => c.events.map((e) => [e.text, e.years]));
      expect(lines).toEqual([
        [
          [`첫 리그 골 · ${first}`, [2026]],
          ['리그 해트트릭 달성', []],
        ],
        [
          ['리그 해트트릭 달성', []],
          [`리그 통산 100골 · ${bow}`, [2028]],
        ],
        [
          ['리그 해트트릭 달성', []],
          ['프로 데뷔', [2029]],
        ],
      ]);
      expect(JSON.stringify(miles)).toBe(before);
    },
  );
});
