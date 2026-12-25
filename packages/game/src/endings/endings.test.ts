import { LegendSnapshotSchema, type LegendSnapshot } from '@offside/contracts';
import { describe, expect, it } from 'vitest';
import { playCareer } from '../__fixtures__/play-career.js';
import { gEndingsKo } from '../i18n/draft/gEndings.js';
import { gLegacyText } from '../i18n/ko/gLegacy.js';
import { gLegendText } from '../i18n/ko/gLegend.js';
import { gManagerText } from '../i18n/ko/gManager.js';
import { gPlayStyleText } from '../i18n/ko/gPlayStyle.js';
import { gTitlesText } from '../i18n/ko/gTitles.js';
import { legendSnapshot } from '../legend.js';
import { getActiveRng } from '../rng.js';
import { TITLES } from '../titles.js';
import { matchEndings, pickEnding } from './index.js';
import { ENDINGS } from './table.js';

type Row = LegendSnapshot['career'][number];
/** 구단 · 리그 · 시즌 수로 만든 시즌들. 나이는 첫 줄이 19세다. */
function career(...spells: [club: string, league: string, n: number, over?: Partial<Row>][]) {
  const out: Row[] = [];
  for (const [club, league, n, over] of spells)
    for (let i = 0; i < n; i++)
      out.push({
        year: 2030 + out.length,
        age: 19 + out.length,
        club,
        league,
        apps: 30,
        goals: 1,
        assists: 1,
        cs: 0,
        rating: 6.8,
        rank: 9,
        ovr: 70,
        honors: [],
        ...over,
      });
  return out;
}
function record(rows: Row[], over: Partial<LegendSnapshot> = {}): LegendSnapshot {
  const z = rows.at(-1);
  return LegendSnapshotSchema.parse({
    number: 9,
    pos: 'MF',
    age: (z?.age ?? 34) + 1,
    peak: Math.max(70, ...rows.map((r) => r.ovr)),
    lastClub: z?.club ?? '서울 스칼렛',
    career: rows,
    trophies: [],
    awards: [],
    ballon: [],
    nat: { caps: 20 },
    storyLog: [],
    miles: [],
    ...over,
  });
}
const cup = (year: number, club: string) => ({ year, t: 'K리그1 우승', club });
const lineOf = (d: LegendSnapshot, id: string) => matchEndings(d).find((e) => e.id === id)?.line;
const A = '서울 스칼렛';
const names = ENDINGS.map((e) => gEndingsKo[e.id]);

describe('확정 엔딩 8개', () => {
  it.each<[string, LegendSnapshot, string]>([
    [
      'one',
      record(career([A, 'K리그1', 12]), { trophies: [cup(2031, A)] }),
      `프로 첫 팀도 마지막 팀도 ${A}입니다. 12시즌 동안 이 팀에서 360경기를 뛰었습니다.`,
    ],
    [
      'short',
      record(career([A, 'K리그1', 6])),
      '25세, 조금 일찍 축구화를 벗었습니다. 프로 6시즌 동안 180경기를 뛰었습니다.',
    ],
    [
      'rehab',
      record(career([A, 'K리그1', 12]), {
        storyLog: [{ year: 2035, key: 'rehab', name: '재활', ending: '조용한 복귀' }],
      }),
      '2035년에 재활을 마치고 돌아왔습니다. 이듬해부터 은퇴할 때까지 180경기를 더 뛰었습니다.',
    ],
    [
      'notro',
      record(career([A, 'K리그1', 12])),
      '우승은 한 번도 없었습니다. 그래도 12시즌 동안 360경기에 나섰습니다.',
    ],
    [
      'late',
      record(career([A, 'K리그1', 13], [A, 'K리그1', 1, { ovr: 80 }])),
      `32세에 ${A}에서 최고 OVR 80을 찍었습니다. 스무 살 때는 70이었습니다.`,
    ],
    [
      'climb',
      record(career(['가', 'K3리그', 2], ['나', '프리미어리그', 3])),
      'K3리그 가에서 프리미어리그 나까지 2년이 걸렸습니다.',
    ],
    [
      'nomad',
      record(
        career(
          ...['가', '나', '다', '라', '마', '바'].map((c): [string, string, number] => [
            c,
            'K리그1',
            1,
          ]),
          ['사', 'K리그1', 3],
        ),
      ),
      '가에서 시작해 7개 팀에서 뛰었습니다. 가장 오래 머문 곳은 사, 3시즌이었습니다.',
    ],
    [
      'cap0',
      record(career([A, 'K리그1', 6], ['나', 'K리그1', 3]), { nat: { caps: 0 } }),
      `A매치 기록은 없습니다. 소속팀에서 270경기를 뛰었고, 그중 180경기가 ${A}에서였습니다.`,
    ],
  ])('%s', (id, d, line) => {
    expect(lineOf(d, id)).toBe(line);
  });

  it('확정 id는 그대로다', () => {
    expect(ENDINGS.filter((e) => e.status === 'approved').map((e) => e.id)).toEqual(
      ['one', 'short', 'rehab', 'notro', 'late', 'climb', 'nomad', 'cap0'], // 바꾸거나 다시 쓰지 않는다
    );
  });
});

describe('기본 문장', () => {
  const two = career([A, 'K리그1', 9], ['나', 'K리그1', 3]);
  it('맞는 엔딩이 없으면 이름 없이 기록만 말한다', () => {
    const d = record(two, { trophies: [cup(2031, A)] });
    expect(pickEnding(d)).toEqual({
      id: null,
      cat: null,
      name: null,
      line: `프로 12시즌, 360경기를 뛰었습니다. 가장 오래 뛴 팀은 ${A}, 9시즌이었습니다.`,
    });
  });
  it('마지막 시즌에 우승했으면 그 우승을 말한다', () => {
    expect(pickEnding(record(two, { trophies: [cup(2041, '나')] })).line).toBe(
      '마지막 시즌을 K리그1 우승으로 마쳤습니다. 프로 12시즌, 360경기를 뛰었습니다.',
    );
  });
  it('시즌 기록이 없는 옛 기록도 한 문장이 나온다', () => {
    expect(pickEnding(record([], { age: 35 }), { drafts: true }).line).toBe(
      `35세, ${A}에서 마지막 휘슬이 울렸습니다.`,
    );
  });
});

describe('고르는 규칙', () => {
  const real = Array.from({ length: 24 }, (_, i) => legendSnapshot(playCareer(i)));

  it('기록과 RNG를 바꾸지 않고, 같은 기록이면 같은 엔딩이다', () => {
    const rng = getActiveRng().getState();
    for (const d of real) {
      const before = JSON.stringify(d);
      const a = pickEnding(d, { drafts: true });
      // 서버를 다녀온 기록(스키마가 키 순서를 바꾼다)도 같다.
      expect(pickEnding(LegendSnapshotSchema.parse(JSON.parse(before)), { drafts: true })).toEqual(
        a,
      );
      expect(JSON.stringify(d)).toBe(before);
    }
    expect(getActiveRng().getState()).toEqual(rng);
  });

  it('초안은 켜지 않으면 나오지 않는다', () => {
    const ok = new Set(ENDINGS.filter((e) => e.status === 'approved').map((e) => e.id));
    for (const d of real) for (const e of matchEndings(d)) expect(ok.has(e.id!)).toBe(true);
  });

  it('아주 드문 일은 다른 엔딩보다 먼저다', () => {
    const d = record(career([A, 'K리그1', 6], ['나', 'K리그1', 2], [A, 'K리그1', 2]));
    expect(pickEnding(d, { drafts: true }).id).toBe('firstHome');
  });

  it('커리어마다 엔딩이 갈리고 문장에 빈 값이 없다', () => {
    const got = real.map((d) => pickEnding(d, { drafts: true }).id);
    expect(new Set(got).size).toBeGreaterThanOrEqual(15);
    for (const d of real)
      for (const e of matchEndings(d, { drafts: true }))
        expect(e.line).not.toMatch(/undefined|NaN|null|\[object|월드컵|FIFA|\(으\)/);
  });

  it('상무에서 한 우승을 내 구단의 우승으로 말하지 않는다', () => {
    const d = record(
      career([A, 'K리그1', 4], ['김천 상무', 'K리그2', 1, { clubId: 'sangmu' }], [A, 'K리그1', 5]),
      { trophies: [{ year: 2034, t: 'K리그2 우승', club: '김천 상무', clubId: 'sangmu' }] },
    );
    const ids = matchEndings(d, { drafts: true }).map((e) => e.id);
    expect(ids).not.toContain('single');
    expect(ids).not.toContain('notro');
  });
});

describe('엔딩 목록', () => {
  it('이름과 문장이 다른 엔딩이 100개를 넘는다', () => {
    expect(ENDINGS.length).toBeGreaterThanOrEqual(100);
    expect(new Set(ENDINGS.map((e) => e.id)).size).toBe(ENDINGS.length);
    expect(new Set(names).size).toBe(ENDINGS.length);
    // 표에 없는 문구가 남지 않는다.
    const used = new Set<string>(ENDINGS.map((e) => e.id));
    expect(Object.keys(gEndingsKo).filter((k) => !k.endsWith('_l') && !used.has(k))).toEqual([]);
    expect(ENDINGS.every((e) => `${e.id}_l` in gEndingsKo && e.common > 0)).toBe(true);
  });

  it('칭호 · 성향 카드 · 감독 엔딩 · 등급 · 유산 이름과 겹치지 않는다', () => {
    const taken = new Set(
      [
        ...[gTitlesText, gPlayStyleText, gManagerText, gLegendText, gLegacyText].flatMap((x) =>
          Object.values(x as Record<string, unknown>),
        ),
        ...TITLES.map((t) => t.name),
      ].filter((x) => typeof x === 'string'),
    );
    expect(taken.size).toBeGreaterThan(100);
    expect(names.filter((n) => taken.has(n))).toEqual([]);
  });
});
