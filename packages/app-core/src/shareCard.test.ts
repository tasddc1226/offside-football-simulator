import { describe, expect, it } from 'vitest';
import type { PlayStyle } from '@offside/contracts';
import { STYLE_COUNTERS } from '@offside/contracts/play-style';
import type { CareerRecord, LegendSource } from '@offside/game/types';
import type { LegendView } from './state.js';
import { setCustomNames, tn } from '@offside/game/i18n/names';
import { shareCardData, shareCardKey, wrapText } from './shareCard.js';

const season = (
  year: number,
  club: string,
  league: string,
  o: Partial<CareerRecord> = {},
): CareerRecord => ({
  year,
  age: year - 2008,
  club,
  league,
  apps: 30,
  goals: 10,
  assists: 5,
  cs: 3,
  rating: 7,
  rank: 1,
  ovr: 70,
  honors: [],
  ...o,
});
const style: PlayStyle = {
  from: 18,
  betOdds: 800,
  ...(Object.fromEntries(STYLE_COUNTERS.map((k) => [k, 0])) as Record<
    (typeof STYLE_COUNTERS)[number],
    number
  >),
  bets: 16,
  betWins: 12,
  safe: 10,
  sure: 8,
};
function view(career: CareerRecord[], o: Partial<LegendView> = {}, withStyle = false): LegendView {
  const d = {
    pos: 'FW',
    peak: 88,
    career,
    trophies: [],
    awards: [],
    ballon: [],
    storyLog: [],
    miles: [],
    titles: [],
    nat: { caps: 0 },
    ...(withStyle ? { style } : {}),
  } as LegendSource;
  return {
    name: '도하람',
    number: 17,
    pos: 'FW',
    dpos: null,
    age: 34,
    lastClub: career.at(-1)!.club,
    score: 612,
    peak: 88,
    d,
    totals: { apps: 0, goals: 0, assists: 0, trophies: 4, awards: 2, caps: 30, ballon: 0 },
    own: null,
    shareId: null,
    reportId: null,
    title: null,
    ...o,
  };
}

describe('T-10-079 공유 이미지 카드 내용', () => {
  it('머리·점수·통산 기록을 은퇴 리포트와 같은 값으로 만든다', () => {
    const c = shareCardData(
      view([season(2026, '청운고', '고교 리그'), season(2027, 'A', 'K리그1')]),
      null,
    );
    expect(c.kicker).toBe('FULL TIME · NO.17');
    expect(c.sub).toBe('공격수 · 2026–2027 · 34세 은퇴');
    expect(c.pills[0]).toEqual({ text: '월드클래스 레전드', gold: true });
    expect(c.stats.map((s) => `${s.label}:${s.value}`)).toEqual([
      '시즌:2',
      '경기:60',
      '골:20',
      '도움:10',
      '트로피:4',
    ]);
    expect(c.style).toBeNull();
  });

  it('명예의 벽 대표 칭호는 점수 등급과 함께 표시하며 영구결번 유니폼을 만들지 않는다', () => {
    const c = shareCardData(view([season(2027, 'A', 'K리그1')]), 'wall_of_honor');
    expect(c.pills.map((p) => p.text)).toContain('‘명예의 벽’');
    expect(c.jersey).toBeNull();
  });

  it('영구결번이 있으면 최고 OVR 대신 결번 배지', () => {
    const v = view([season(2027, 'A', 'K리그1')], {
      rn: { kind: 'granted', clubId: 'k1-1', club: 'A', number: 17, seq: 1 },
    });
    const c = shareCardData(v, null);
    expect(c.pills.map((p) => p.text + (p.tail ?? ''))).toEqual([
      '월드클래스 레전드',
      '👑 A 영구결번 17',
    ]);
    // 점수 옆 결번 액자 — 그 구단 유니폼.
    expect(c.jersey).toEqual({ number: 17, clubId: 'k1-1' });
  });

  it('결번이 없으면 액자 없이, 모르는 구단의 결번도 구단 id째 넘긴다(기본 색은 rnFrame이 정한다)', () => {
    const one = shareCardData(view([season(2027, 'A', 'K리그1')]), null);
    expect(one.jersey).toBeNull();
    // 한 시즌이면 기간도 한 해만.
    expect(one.sub).toBe('공격수 · 2027 · 34세 은퇴');
    const v = view([season(2027, 'A', 'K리그1')], {
      rn: { kind: 'granted', clubId: 'zz-9', club: 'A', number: 3, seq: 2 },
    });
    expect(shareCardData(v, null).jersey).toEqual({ number: 3, clubId: 'zz-9' });
  });

  it('거쳐 간 구단은 줄이지 않고 처음 뛴 순서대로 한 번씩 싣고, 성향이 있으면 성향 칸을 채운다', () => {
    const clubs = ['청운고', 'A', 'B', 'C', 'B', 'D', 'E'];
    const career = clubs.map((c, i) => season(2026 + i, c, i ? 'K리그1' : '고교 리그'));
    const plain = shareCardData(view(career), null);
    expect(plain.clubs.map((c) => c.club)).toEqual(['청운고', 'A', 'B', 'C', 'D', 'E']);
    const styled = shareCardData(view(career, {}, true), null);
    expect(styled.clubs).toHaveLength(6);
    expect(styled.style?.name).toBe('타고난 강운');
  });

  it('국적을 아는 기록만 이름 앞 국기를 싣는다', () => {
    const career = [season(2027, 'A', 'K리그1')];
    expect(shareCardData(view(career, { nation: 'KR' }), null).flag).toBe('🇰🇷');
    expect(shareCardData(view(career), null).flag).toBeNull();
    expect(shareCardData(view(career, { nation: 'ZZ' }), null).flag).toBeNull();
  });

  it('성향이 없으면 대표 우승(발롱도르 먼저, 많이 든 순)을 싣는다', () => {
    const clubs = ['청운고', 'A', 'B', 'C', 'D', 'E'];
    const career = clubs.map((c, i) => season(2026 + i, c, i ? 'K리그1' : '고교 리그'));
    const d = view(career).d!;
    const v = view(career, {
      d: {
        ...d,
        trophies: [
          { year: 2030, t: 'FA컵 우승', club: 'E' },
          { year: 2030, t: '프리미어리그 우승', club: 'E' },
          { year: 2031, t: '프리미어리그 우승', club: 'E' },
        ],
        awards: [
          { year: 2030, t: '프리미어리그 득점왕' },
          { year: 2031, t: '발롱도르' },
        ],
      },
    });
    const c = shareCardData(v, null);
    expect(c.honours).toEqual([
      { count: '×1', name: '발롱도르' },
      { count: '×2', name: '프리미어리그 우승' },
      { count: '×1', name: 'FA컵 우승' },
    ]);
    // 성향 칸이 있으면 우승 칸은 없다.
    expect(shareCardData(view(career, { d: { ...v.d!, style } }), null).honours).toEqual([]);
  });
});

describe('T-11-439 이미 만든 공유 이미지가 낡았는지', () => {
  it('대표 칭호나 결번이 바뀌면 열쇠가 달라지고, 같은 기록이면 같다', () => {
    const v = view([season(2027, 'A', 'K리그1')]);
    const base = shareCardKey(shareCardData(v, null));
    expect(shareCardKey(shareCardData(view([season(2027, 'A', 'K리그1')]), null))).toBe(base);
    expect(shareCardKey(shareCardData(v, 'wall_of_honor'))).not.toBe(base);
    const rn = { kind: 'granted' as const, clubId: 'k1-1', club: 'A', number: 17, seq: 1 };
    expect(shareCardKey(shareCardData({ ...v, rn }, null))).not.toBe(base);
  });
});

describe('T-11-647 유저가 바꾼 이름', () => {
  it('공유 이미지는 남에게 보이므로 원래 이름으로 싣는다', () => {
    setCustomNames({ A: '내 구단' });
    try {
      const v = view([season(2027, 'A', 'K리그1')], {
        rn: { kind: 'granted', clubId: 'k1-1', club: 'A', number: 17, seq: 1 },
      });
      const c = shareCardData(v, null);
      expect(c.pills.map((p) => p.text)).toContain('👑 A');
      expect(c.clubs.map((x) => x.name)).toEqual(['A']);
    } finally {
      setCustomNames({});
    }
  });
});

describe('T-11-992 엔딩 칸', () => {
  const career = [season(2027, 'A', 'K리그1')];
  const ending = () => ({ name: '유일한 홈', line: '한 문장입니다.' });

  it('엔딩을 넘기면 이름과 문장을 싣고 성향은 아래 한 줄로 남긴다', () => {
    const c = shareCardData(view(career, {}, true), null, ending);
    expect(c.ending).toMatchObject({ name: '유일한 홈', line: '한 문장입니다.' });
    expect(c.ending!.note).toBe(`${c.style!.icon} ${c.style!.name}`);
  });
  it('엔딩이 없거나 못 불러왔으면 지금 카드 그대로다', () => {
    const v = view(career, {}, true);
    expect(shareCardData(v, null, () => null)).toEqual(shareCardData(v, null));
    expect(shareCardData(v, null)).not.toHaveProperty('ending');
  });
  it('유저가 바꾼 이름이 아니라 원래 이름으로 문장을 만든다', () => {
    setCustomNames({ A: '내 구단' });
    try {
      const c = shareCardData(view(career), null, (v) => ({ name: null, line: tn(v.lastClub) }));
      expect(c.ending!.line).toBe('A');
    } finally {
      setCustomNames({});
    }
  });
  it('띄어쓰기 · 글자 단위로 줄을 나누고, 줄 처음에 마침표가 오지 않는다', () => {
    const w = (s: string) => s.length;
    expect(wrapText('one two three four', 9, 3, w)).toEqual(['one two', 'three', 'four']);
    expect(wrapText('川崎でプレーしました。', 5, 3, w)).toEqual(['川崎でプ', 'レーしまし', 'た。']);
    expect(wrapText('aa bb cc dd', 2, 2, w).at(-1)).toMatch(/…$/);
    for (const row of wrapText('在FC東京藍紅出賽100場，其中20場零封。', 7, 9, w))
      expect(row).not.toMatch(/^[，。]/);
  });
});
