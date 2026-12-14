import { describe, expect, it } from 'vitest';
import type { ClubAchievementGroup } from './api/team.js';
import {
  achBonusView,
  achGradeView,
  achNear,
  achPoints,
  achReward,
  achRankText,
  achSections,
  achState,
  achTotal,
  synergyRows,
  draftLines,
  profileLines,
  keeperEmpty,
  matchHintOf,
  slotsSynergy,
  synergyChips,
  synergyEffectText,
  synergyFocus,
  synergyNote,
  activeLoanOvr,
  rookieLoanLine,
} from './teamOwner.js';
import { presetLayout } from '@offside/contracts/owner-team';

type Item = ClubAchievementGroup['items'][number];
const it_ = (over: Partial<Item> & Pick<Item, 'id' | 'done'>): Item => ({
  label: over.id,
  points: 0,
  worth: 10,
  ...over,
});
const g = (
  id: string,
  items: Item[],
  category: ClubAchievementGroup['category'] = 'player',
  locked = false,
): ClubAchievementGroup => ({
  id,
  category,
  stage: id,
  title: id,
  items,
  ...(locked ? { locked: true } : {}),
});
const groups: ClubAchievementGroup[] = [
  g('first', [
    it_({ id: 'a', done: true, points: 10, worth: 0 }),
    it_({ id: 'b', done: false }),
    it_({ id: 'c', done: false, cur: 4, max: 8 }),
  ]),
  g('records', [
    it_({ id: 'goal', done: true, cur: 402, level: 2, next: 1000, points: 30, worth: 40 }),
    it_({ id: 'win', done: true, cur: 29, level: 3, next: null, points: 70, worth: 0 }),
    it_({ id: 'caps', done: false, cur: 80, level: 0, next: 100 }),
  ]),
  g('team', [it_({ id: 't', done: true, points: 20, worth: 0 })], 'team'),
  g('owner', [it_({ id: 'o', done: false, cur: 2, level: 0, next: 3 })], 'owner'),
  g('manager', [], 'manager', true),
];

describe('시즌 업적 요약', () => {
  it('열린 단계만 센다', () => {
    expect(achTotal(groups)).toEqual({ done: 4, total: 8 });
  });
  it('다음 목표에 가까운 순 — 최고 단계·숫자 없는 업적은 뺀다', () => {
    expect(achNear(groups).map((n) => n.item.id)).toEqual(['caps', 'o', 'c']);
    expect(achNear(groups, 1)[0]).toMatchObject({ group: 'records', ratio: 0.8 });
  });
  it('분류별로 묶고 점수를 센다 — 감독은 잠금', () => {
    const s = achSections(groups);
    expect(s.map((x) => [x.id, x.score, x.done, x.total, x.locked])).toEqual([
      ['player', 110, 3, 6, false],
      ['team', 20, 1, 1, false],
      ['owner', 0, 0, 1, false],
      ['manager', 0, 0, 0, true],
    ]);
    expect(s[0]!.name).toBe('선수 업적');
  });
  it('T-11-357 보상 표시 — 받은 보상과 다음 달성 보상', () => {
    const base = { id: 'x', label: 'x', done: false, points: 0, worth: 10 };
    expect(achReward(base)).toBeNull();
    expect(achReward({ ...base, reward: { boost: 1, scout: 0 } })).toBe(
      '달성 보상 잠재력 강화권 1장',
    );
    expect(
      achReward({ ...base, got: { boost: 2, scout: 0 }, reward: { boost: 0, scout: 1 } }),
    ).toBe('받은 보상 잠재력 강화권 2장 · 달성 보상 프리미엄 스카우트권 1장');
  });
  it('T-11-541 점수 보너스 칸 — 다음 보너스 · 받은 보너스(없으면 생략)', () => {
    expect(achBonusView(undefined)).toBeNull();
    const none = { boost: 0, scout: 0, reroll: 0 };
    expect(
      achBonusView({ next: 3000, reward: { boost: 1, scout: 0, reroll: 2 }, got: none }),
    ).toEqual({
      title: '점수 보너스',
      next: '3,000점에 잠재력 강화권 1장 · 리롤권 2장',
      got: null,
      note: '업적 점수 1,500점마다 받아요. 상한은 없어요.',
    });
    expect(
      achBonusView({
        next: 6000,
        reward: { boost: 1, scout: 0, reroll: 2 },
        got: { boost: 5, scout: 1, reroll: 10 },
      })?.got,
    ).toBe('받은 보너스 잠재력 강화권 5장 · 프리미엄 스카우트권 1장 · 리롤권 10장');
  });
  it('점수 표시와 등급 진행', () => {
    expect(achPoints(groups[0]!.items[0]!)).toBe('+10점');
    expect(achPoints(groups[0]!.items[1]!)).toBe('10점');
    const s1 = (score: number) => ({ season: 1, score, rank: 5, ranked: 100 });
    expect(achGradeView(s1(350))).toMatchObject({
      grade: { name: '브론즈' },
      next: { name: '실버' },
      byRank: false,
      toNext: 150,
      ratio: 0.5,
    });
    expect(achGradeView(s1(9999))).toMatchObject({ next: null, toNext: 0, ratio: 1 });
    // T-11-489 시즌 2부터는 순위: 1,000명 중 550위는 실버(상위 70%까지), 골드(상위 40% = 400위)까지 150계단.
    expect(achGradeView({ season: 2, score: 300, rank: 550, ranked: 1000 })).toMatchObject({
      grade: { id: 'silver' },
      next: { id: 'gold' },
      byRank: true,
      toNext: 150,
      ratio: 0.5,
    });
    expect(achGradeView({ season: 2, score: 0, rank: null, ranked: 1000 })).toMatchObject({
      grade: { id: 'rookie' },
      next: { id: 'bronze' },
      toNext: 101,
      ratio: 0,
    });
    expect(achRankText(12, 297)).toBe('12위 · 297명 중');
    expect(achRankText(null, 3)).toMatch(/랭킹에 올라요/);
  });
  it('장기근속과 원클럽맨의 미달성 안내는 서로 다른 조건이다', () => {
    expect(achState(it_({ id: 'long-service', done: false }))).toMatch(
      /누적 10시즌.*복귀.*상무·현역 복무 기간은 제외/,
    );
    expect(achState(it_({ id: 'one-club', done: false }))).toMatch(
      /총 프로 10시즌.*일반 구단.*상무·현역 복무는 구단 수에서 제외/,
    );
    expect(achState(it_({ id: 'long-service', done: true }))).toBe('달성 완료');
  });
  it('제자리 업적은 못 이뤘을 때만 조건을 안내한다', () => {
    expect(achState(it_({ id: 'team-fit', done: false }))).toBe(
      '미달성 · 유스 선수 없이 11명 모두 적합도 1.00이어야 해요',
    );
    expect(achState(it_({ id: 'team-fit', done: true }))).toBe('달성 완료');
    expect(achState(it_({ id: 'team-caps', done: false }))).toBe('미달성');
  });
});

describe('matchHintOf', () => {
  it('휴식기 · 지난 시즌은 경기할 수 없다', () => {
    expect(matchHintOf(null, false, 10, 1, null)).toMatch(/휴식기/);
    // T-11-113 개막 뒤 프리시즌 팀은 친선전 전용이다. 그 밖의 지난 시즌은 보기만 한다.
    expect(matchHintOf(null, false, 10, 0, 1)).toMatch(/친선전에만/);
    expect(matchHintOf(null, false, 10, 1, 2)).toMatch(/지난 시즌/);
    expect(matchHintOf(null, false, 10, 1, 1)).toMatch(/저장/);
  });
});

describe('T-11-105 편성 화면 시너지', () => {
  const base = {
    pos: 'FW',
    dpos: null,
    peak: 80,
    roles: null,
    attrs: null,
    number: 9,
    publicName: null,
    legendScore: null,
  } as const;
  const st = { ...base, careerId: 'st', type: 'target', foot: '오른발' };
  const w = { ...base, careerId: 'w', type: 'winger', foot: '오른발', raised: true };
  const layout = presetLayout('4-3-3');
  const slots: (string | null)[] = Array(11).fill(null);
  slots[9] = 'st';
  slots[8] = 'w';
  const s = slotsSynergy(layout, slots, new Map([st, w].map((p) => [p.careerId, p])));

  it('편성 중인 선발로 서버와 같은 시너지를 센다(빈 자리는 유스)', () => {
    expect(s.active.map((a) => a.id)).toEqual(['cross', 'foot']);
    expect(synergyChips(s).map((c) => [c.name, c.effect])).toEqual([
      ['크로스 공식', '공격 +2'],
      ['주발 맞춤 1명', '자리 실력 +1'],
    ]);
  });
  it('고른 칩: 듀오 선은 굵게, 선수 자리는 테두리', () => {
    expect(synergyFocus(s, 'cross')).toEqual({
      links: [{ members: [8, 9], on: true }],
      members: [8, 9],
      applied: [8, 9],
      caption: '크로스 공식 선수 보기 · 2개 모두 적용 중',
    });
    expect(synergyFocus(s, 'foot')).toMatchObject({
      links: [{ members: [8, 9], on: false }],
      members: [8],
    });
    // 칩을 고르지 않아도 켜진 시너지의 선수는 모두 표시한다.
    expect(synergyFocus(s, null)).toMatchObject({
      members: null,
      applied: [8, 9],
      caption: '시너지 2개 모두 적용 중',
    });
    expect(synergyChips(s).map((c) => c.applied)).toEqual([true, true]);
  });
  it('줄 힘은 시즌 1부터 시너지를 더한다(프리시즌 제외)', () => {
    const codes = layout.map((p) => p.slot);
    const r = Array(11).fill(70);
    expect(draftLines(codes, r, s, 0).atk).toBeLessThan(draftLines(codes, r, s, 1).atk);
  });
  it('T-11-874 줄 힘 미리보기는 그 팀 시즌의 인원 보정을 쓴다', () => {
    const codes = layout.map((p) => p.slot);
    const r = Array(11).fill(70);
    expect(draftLines(codes, r, s, 1)).toEqual(draftLines(codes, r, s, 2));
    expect(draftLines(codes, r, s, 3)).not.toEqual(draftLines(codes, r, s, 2));
  });
  it('팀 프로필 줄 힘은 감독 보정을 더한 뒤 한 번만 반올림한다(T-11-877a)', () => {
    const codes = layout.map((p) => p.slot);
    const coach = 0.4;
    // 중원 소수부가 0.1~0.5인 편성: 서버가 먼저 반올림한 값에 감독 보정을 더하면 경기 값보다 1 낮다.
    let found = false;
    for (let v = 60; v < 99 && !found; v++) {
      const r = [...Array(10).fill(70), v];
      const raw = draftLines(codes, r, s, 1);
      const frac = raw.mid - Math.floor(raw.mid);
      if (frac <= 0.1 || frac >= 0.5) continue;
      found = true;
      const lines = {
        atk: Math.round(raw.atk),
        mid: Math.round(raw.mid),
        def: Math.round(raw.def),
        gk: Math.round(raw.gk),
      };
      const slots = codes.map((slot, i) => ({ slot, rating: r[i]! }));
      const match = Math.round(raw.mid + coach);
      expect(Math.round(lines.mid + coach)).toBe(match - 1);
      expect(Math.round(profileLines({ slots, synergy: s, season: 1, lines }).mid + coach)).toBe(
        match,
      );
      // 시너지가 없는 옛 응답은 서버가 준 값을 그대로 쓴다.
      expect(profileLines({ slots, season: 1, lines })).toBe(lines);
    }
    expect(found).toBe(true);
  });
  it('효과 표기 · 반영 시즌 안내 · 시너지 표', () => {
    expect(synergyEffectText({ atk: 1, mid: 0.5 })).toBe('공격 +1 · 중원 +0.5');
    expect(synergyEffectText({})).toBe('경기 효과 없음');
    expect(synergyNote(0)).toBe('프리시즌 경기에는 반영되지 않았어요');
    expect(synergyNote(1)).toBe('경기 효과가 있는 시너지는 모두 반영돼요');
    // 규칙 전부를 적용 중 → 미적용 순으로. 켜진 것은 실제 효과, 미적용은 규칙 효과.
    const rows = synergyRows(s);
    expect(rows.slice(0, 2).map((r) => [r.id, r.state, r.effect])).toEqual([
      ['cross', 'applied', '공격 +2'],
      ['foot', 'applied', '자리 실력 +1'],
    ]);
    expect(rows.slice(2).every((r) => r.state === 'off')).toBe(true);
    expect(rows.find((r) => r.id === 'national')).toMatchObject({
      badge: false,
      effect: '나라마다 달라요(합 +1.5)',
    });
  });
});

describe('T-11-571 체력 게이지', () => {
  it('꺼져 있으면 없고, 연속 선발 단계마다 한 칸씩 준다', async () => {
    const { staminaOf, STAMINA_CELLS } = await import('./teamOwner.js');
    expect(staminaOf(null, 'a')).toBeNull();
    expect(staminaOf({ rate: 0, streaks: { a: 5 } }, 'a')).toBeNull();
    const f = { rate: 0.03, streaks: { a: 1, b: 2, c: 3, d: 9 } };
    expect(['x', 'a', 'b', 'c', 'd'].map((id) => staminaOf(f, id))).toEqual([
      { left: STAMINA_CELLS, pct: 0 },
      { left: 4, pct: 0 },
      { left: 3, pct: 3 },
      { left: 2, pct: 6 },
      { left: 1, pct: 9 },
    ]);
  });
});

describe('T-11-757 골키퍼 빈자리 알림', () => {
  const gk = presetLayout('4-3-3').findIndex((p) => p.slot === 'GK');
  const slots = (fill: (i: number) => string | null) =>
    Array.from({ length: 11 }, (_, i) => fill(i));
  it('선수는 있는데 골키퍼 자리만 비었으면 알린다', () => {
    expect(
      keeperEmpty(
        '4-3-3',
        null,
        slots((i) => (i === gk ? null : `c${i}`)),
      ),
    ).toBe(true);
  });
  it('골키퍼가 있거나 선수가 한 명도 없으면 알리지 않는다', () => {
    expect(
      keeperEmpty(
        '4-3-3',
        null,
        slots((i) => `c${i}`),
      ),
    ).toBe(false);
    expect(
      keeperEmpty(
        '4-3-3',
        null,
        slots(() => null),
      ),
    ).toBe(false);
  });
  it('자리를 옮긴 편성은 그 편성의 골키퍼 자리로 본다', () => {
    const layout = presetLayout('4-3-3');
    expect(
      keeperEmpty(
        '4-4-2',
        layout,
        slots((i) => (i === gk ? null : `c${i}`)),
      ),
    ).toBe(true);
  });
});

describe('T-11-901 rookieLoanLine', () => {
  const now = Date.parse('2026-12-10T00:00:00.000Z');
  it('activeLoanOvr: 기간 안이면 실력, 끝났거나 없으면 null', () => {
    expect(activeLoanOvr({ ovr: 68, until: '2026-12-21T00:00:00.000Z' }, now)).toBe(68);
    expect(activeLoanOvr({ ovr: 68, until: '2026-12-09T00:00:00.000Z' }, now)).toBeNull();
    expect(activeLoanOvr(null, now)).toBeNull();
  });
  it('기간이 남고 빈 자리가 있을 때만, 남은 날은 올림', () => {
    expect(rookieLoanLine({ ovr: 68, until: '2026-12-21T12:00:00.000Z' }, 3, now)).toBe(
      '빈 자리 8곳은 임대 선수(OVR 68)가 랭크 · 친선 경기에서 뛰어요 · D-12',
    );
    expect(rookieLoanLine({ ovr: 68, until: '2026-12-10T01:00:00.000Z' }, 10, now)).toContain(
      'D-1',
    );
  });
  it('임대 없음 · 기간 끝 · 11명이 다 찼으면 null', () => {
    expect(rookieLoanLine(undefined, 3, now)).toBeNull();
    expect(rookieLoanLine({ ovr: 68, until: '2026-12-09T00:00:00.000Z' }, 3, now)).toBeNull();
    expect(rookieLoanLine({ ovr: 68, until: '2026-12-21T00:00:00.000Z' }, 11, now)).toBeNull();
  });
});
