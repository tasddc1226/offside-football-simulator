import { describe, expect, it } from 'vitest';
import { BODY_LIMITS, bodyError, type Body } from '@offside/contracts/body';
import { DETAIL_GROUP, SELECTABLE_DETAIL_POSITIONS } from '@offside/contracts/positions';
import { clubById } from './clubs.js';
import { ATTR_KEYS, isJpSchool, LAST_PHASE, TRAITS, TYPES, type Pos } from './data.js';
import { mainRole, ovr, ovrRole, roleChoices } from './attributes.js';
import { newGame, resolveChoice } from './engine.js';
import { nationOf } from './nation.js';
import { eventById } from './events-data.js';
import { acceptOption, endSeason } from './season.js';
import { playPhase } from './turn.js';
import { createRng, getActiveRng, pick, ri, setActiveRng } from './rng.js';
import {
  bodyEditable,
  bodyWaiting,
  editPlayerInfo,
  firstSeasonEditOpen,
  nationBlock,
  nationEditable,
  playerEditError,
} from './player-edit.js';
import { migrateSave } from './save.js';
import type { GameState } from './types.js';

// T-11-804 첫 시즌 선수 정보 고치기. '같은 시드에서 체격 A로 만든 뒤 B로 고친 선수'와 '처음부터 B로 만든 선수'가 같은지를
// 시드 여러 개로 확인한다(동치 하네스). 체격 선택은 게임 RNG를 쓰지 않는 따로 둔 LCG로 고른다.

const POSES: Pos[] = ['FW', 'MF', 'DF', 'GK'];

function lcg(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

function randomBody(r: () => number): Body {
  const { height: H, weight: Wt } = BODY_LIMITS;
  for (;;) {
    const b = {
      h: H.min + Math.floor(r() * (H.max - H.min + 1)),
      w: Wt.min + Math.floor(r() * (Wt.max - Wt.min + 1)),
    };
    if (!bodyError(b)) return b;
  }
}

interface Setup {
  seed: number;
  pos: Pos;
  type: string;
  dpos?: (typeof SELECTABLE_DETAIL_POSITIONS)[number];
}

function setupOf(i: number, r: () => number): Setup {
  const pos = POSES[i % 4]!;
  // 타깃맨(역할이 둘인 유형)을 자주 넣는다.
  const types = TYPES[pos];
  const type = pos === 'FW' && i % 3 === 0 ? 'target' : types[Math.floor(r() * types.length)]!.id;
  const dposList = SELECTABLE_DETAIL_POSITIONS.filter((d) => DETAIL_GROUP[d] === pos);
  const dpos = r() < 0.6 ? dposList[Math.floor(r() * dposList.length)] : undefined;
  return { seed: 0x804 + i * 7919, pos, type, ...(dpos && { dpos }) };
}

function make(
  o: Setup,
  body: Body | undefined,
  foot: GameState['foot'] = '오른발',
  name = 'EDIT',
  nation?: string,
): GameState {
  setActiveRng(createRng(o.seed));
  const s = newGame(
    {
      name,
      number: 9,
      pos: o.pos,
      dpos: o.dpos,
      body,
      foot,
      ...(nation && { nation }),
      type: o.type,
      trait: TRAITS[o.seed % TRAITS.length]!.id,
      cid: '00000000-0000-4000-8000-000000000804',
    },
    o.seed,
  );
  return s;
}

/** 체격 고치기가 바꾸는 필드를 뺀 나머지(이 부분은 두 선수가 완전히 같아야 한다). */
const CHANGED = ['sub', 'attrs', 'seasonStart', 'seasonStartSub', 'peak', 'peakProfile', 'body'];
const strip = (s: GameState) =>
  Object.fromEntries(Object.entries(s).filter(([k]) => !CHANGED.includes(k)));

function maxDiff(
  a: Record<string, number | undefined>,
  b: Record<string, number | undefined>,
): number {
  let m = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
    m = Math.max(m, Math.abs((a[k] ?? 0) - (b[k] ?? 0)));
  return m;
}

/** 생성 때 체격 보정이 하한 5에 걸린 세부 능력치(원래 값을 알 수 없어 동치 비교에서 뺀다). */
function clampedKeys(s: GameState): Set<string> {
  return new Set(
    Object.entries(s.sub)
      .filter(([, v]) => v <= 5)
      .map(([k]) => k),
  );
}

function playPhases(s: GameState, n: number) {
  for (let ph = 0; ph < n && ph <= LAST_PHASE; ph++) {
    s.training = s.cond < 45 ? 'rest' : pick(ATTR_KEYS);
    const { ev } = playPhase(s);
    if (ev) resolveChoice(s, ev, ri(0, eventById(ev)!.choices.length - 1));
  }
}

describe('첫 시즌 선수 정보 고치기 (T-11-804)', () => {
  it('첫 경기 전에 체격을 고친 선수는 처음부터 그 체격으로 만든 선수와 같다 (시드 600개)', () => {
    const r = lcg(804);
    let worstSub = 0;
    let worstAttr = 0;
    let targets = 0;
    let flips = 0;
    for (let i = 0; i < 600; i++) {
      const o = setupOf(i, r);
      if (o.type === 'target') targets++;
      const A = randomBody(r);
      const B = randomBody(r);
      // 이름도 함께 고친다 — 커리어 첫 소식(gameStart)의 이름까지 처음부터 그 이름으로 만든 선수와 같아야 한다(strip이 log를 본다).
      const edited = make(o, A, '오른발', 'BEFORE');
      const role = roleChoices(edited)[0]!;
      const ovrBefore = ovrRole(edited, role);
      const rngBefore = getActiveRng().getState();
      expect(editPlayerInfo(edited, { body: B, foot: '왼발', name: 'AFTER' })).toBe(true);
      // 고치기는 RNG를 쓰지 않는다.
      expect(getActiveRng().getState()).toEqual(rngBefore);
      const fresh = make(o, B, '왼발', 'AFTER');
      expect(edited.log).toEqual(fresh.log);
      const skip = new Set([...clampedKeys(make(o, A)), ...clampedKeys(fresh)]);
      const keep = (x: Record<string, number>) =>
        Object.fromEntries(Object.entries(x).filter(([k]) => !skip.has(k)));
      const ds = maxDiff(keep(edited.sub), keep(fresh.sub));
      worstSub = Math.max(
        worstSub,
        ds,
        maxDiff(keep(edited.seasonStartSub), keep(fresh.seasonStartSub)),
      );
      if (!skip.size) worstAttr = Math.max(worstAttr, maxDiff(edited.attrs, fresh.attrs));
      expect(edited.body).toEqual(fresh.body);
      expect(mainRole(edited)).toBe(mainRole(fresh));
      // 기본 역할 OVR 실수값은 고치기 전과 같다(표시 OVR이 흔들리지 않는다).
      expect(Math.abs(ovrRole(edited, role) - ovrBefore)).toBeLessThan(1e-9);
      // 처음부터 B로 만든 선수와는 W 키 0.1 반올림만큼만 다르다. 표시 OVR은 반올림 경계에서만 1 다를 수 있다.
      if (!skip.size)
        expect(Math.abs(ovrRole(edited, role) - ovrRole(fresh, role))).toBeLessThanOrEqual(0.1);
      expect(Math.abs(edited.peak - fresh.peak)).toBeLessThanOrEqual(1);
      if (edited.peak !== fresh.peak) flips++;
      expect(ovr(edited)).toBe(edited.peak);
      expect(maxDiff(edited.peakProfile!.roles, fresh.peakProfile!.roles)).toBeLessThanOrEqual(1);
      expect(maxDiff(edited.peakProfile!.attrs, fresh.peakProfile!.attrs)).toBeLessThanOrEqual(1);
      expect(edited.sub).toEqual(edited.seasonStartSub);
      expect(strip(edited)).toEqual(strip(fresh));
    }
    expect(targets).toBeGreaterThan(40);
    expect(flips).toBeLessThan(30);
    expect(worstSub).toBeLessThanOrEqual(0.1 + 1e-9);
    expect(worstAttr).toBeLessThanOrEqual(0.15);
  });

  it('체격을 원래 값으로 되돌리면 처음 선수로 돌아온다', () => {
    const r = lcg(11);
    for (let i = 0; i < 100; i++) {
      const o = setupOf(i, r);
      const A = randomBody(r);
      const s = make(o, A);
      const orig = structuredClone(s);
      const B = randomBody(r);
      editPlayerInfo(s, { body: B });
      editPlayerInfo(s, { body: A });
      // 보정이 하한 5에 걸린 칸은 원래 값을 알 수 없어 뺀다.
      const skip = new Set([...clampedKeys(orig), ...clampedKeys(make(o, B))]);
      for (const k of Object.keys(orig.sub))
        if (!skip.has(k)) expect(Math.abs(s.sub[k]! - orig.sub[k]!)).toBeLessThan(1e-9);
      expect(s.peak).toBe(orig.peak);
    }
  });

  it('첫 경기 뒤에 체격을 고치면 그동안 오른 만큼(growth)은 그대로 두고 분포만 옮긴다', () => {
    const r = lcg(22);
    for (let i = 0; i < 80; i++) {
      const o = setupOf(i, r);
      const s = make(o, randomBody(r));
      playPhases(s, 3 + (i % 4));
      expect(firstSeasonEditOpen(s)).toBe(true);
      expect(s.season.played).toBeGreaterThan(0);
      const growth = (x: GameState) =>
        Object.fromEntries(
          Object.keys(x.sub).map((k) => [k, x.sub[k]! - (x.seasonStartSub[k] ?? 0)]),
        );
      const before = growth(s);
      const role = roleChoices(s)[0]!;
      const single = roleChoices(s).length === 1;
      const o0 = ovrRole(s, role);
      const rngBefore = getActiveRng().getState();
      expect(editPlayerInfo(s, { body: randomBody(r) })).toBe(true);
      expect(getActiveRng().getState()).toEqual(rngBefore);
      const after = growth(s);
      // 보정이 상하한(5 · 99)에 걸린 칸만 빼고, 시즌 동안 오른 양은 부동소수 오차 안에서 같다(sub와 seasonStartSub에 같은
      // 선형 보정이 들어간다).
      const free = (v: number) => v > 5 + 1e-9 && v < 99 - 1e-9;
      const ks = Object.keys(before).filter((k) => free(s.sub[k]!) && free(s.seasonStartSub[k]!));
      for (const k of ks) expect(Math.abs(after[k]! - before[k]!)).toBeLessThan(1e-9);
      // 기본 역할 OVR 실수값은 고치기 전과 같다(역할이 하나인 선수는 표시 OVR도 같다).
      expect(Math.abs(ovrRole(s, role) - o0)).toBeLessThan(1e-9);
      if (single) expect(ovr(s)).toBe(Math.round(o0));
    }
  });

  it('첫 시즌 결산 뒤와 은퇴 뒤에는 막힌다', () => {
    const r = lcg(33);
    const o = setupOf(1, r);
    const s = make(o, { h: 180, w: 74 });
    playPhases(s, LAST_PHASE + 1);
    expect(firstSeasonEditOpen(s)).toBe(true);
    endSeason(s);
    expect(s.career.length).toBe(1);
    expect(firstSeasonEditOpen(s)).toBe(false);
    expect(bodyEditable(s)).toBe(false);
    const snap = JSON.stringify(s);
    expect(playerEditError(s, { foot: '왼발' })).toBe('closed');
    expect(editPlayerInfo(s, { name: 'NEW', foot: '왼발', body: { h: 190, w: 80 } })).toBe(false);
    expect(JSON.stringify(s)).toBe(snap);

    const t = make(o, { h: 180, w: 74 });
    t.retired = true;
    expect(firstSeasonEditOpen(t)).toBe(false);
    expect(editPlayerInfo(t, { foot: '왼발' })).toBe(false);
    expect(t.foot).toBe('오른발');
  });

  it('이름 · 주발은 바꾸고, 잘못된 값은 아무것도 바꾸지 않는다', () => {
    const s = make(setupOf(2, lcg(44)), { h: 183, w: 77 });
    expect(editPlayerInfo(s, { name: '  손흥민  ', foot: '양발' })).toBe(true);
    expect(s.name).toBe('손흥민');
    expect(s.foot).toBe('양발');
    expect(editPlayerInfo(s, { name: '손흥민', foot: '양발', body: { h: 183, w: 77 } })).toBe(
      false,
    );
    const snap = JSON.stringify(s);
    expect(playerEditError(s, { name: '   ' })).toBe('name');
    expect(playerEditError(s, { name: 'x'.repeat(13) })).toBe('name');
    expect(playerEditError(s, { body: { h: 150, w: 60 } })).toBe('body');
    expect(playerEditError(s, { body: { h: 160, w: 100 } })).toBe('body');
    expect(playerEditError(s, { foot: '발' as GameState['foot'] })).toBe('foot');
    expect(editPlayerInfo(s, { name: '바뀜', body: { h: 150, w: 60 } })).toBe(false);
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('선택을 기다리는 동안에는 체격만 막고 이름 · 주발은 고친다', () => {
    const s = make(setupOf(4, lcg(77)), { h: 180, w: 74 });
    s.pending = { type: 'event', id: 'x' };
    expect(bodyEditable(s)).toBe(false);
    expect(bodyWaiting(s)).toBe(true);
    const snap = JSON.stringify(s);
    expect(playerEditError(s, { body: { h: 190, w: 80 } })).toBe('body');
    expect(editPlayerInfo(s, { body: { h: 190, w: 80 } })).toBe(false);
    expect(JSON.stringify(s)).toBe(snap);
    expect(editPlayerInfo(s, { name: '기다림', foot: '왼발' })).toBe(true);
    expect(s.body).toEqual({ h: 180, w: 74 });
    s.pending = null;
    expect(bodyEditable(s)).toBe(true);
    expect(bodyWaiting(s)).toBe(false);
  });

  it('이름을 고치면 커리어 첫 소식의 이름도 바뀌고, 다른 소식은 그대로다', () => {
    const o = setupOf(6, lcg(88));
    const s = make(o, { h: 180, w: 74 }, '오른발', '처음');
    playPhases(s, 2);
    const others = s.log.slice(0, -1).map((e) => e.text);
    expect(s.log.at(-1)!.text).toContain('처음');
    editPlayerInfo(s, { name: '나중' });
    expect(s.log.at(-1)!.text).toBe(make(o, { h: 180, w: 74 }, '오른발', '나중').log.at(-1)!.text);
    expect(s.log.slice(0, -1).map((e) => e.text)).toEqual(others);
  });

  it('체격 입력 전에 만든 선수는 이름 · 주발만 고친다', () => {
    const s = make(setupOf(3, lcg(55)), undefined);
    expect(bodyEditable(s)).toBe(false);
    expect(playerEditError(s, { body: { h: 180, w: 74 } })).toBe('body');
    expect(editPlayerInfo(s, { foot: '왼발' })).toBe(true);
    expect(s.body).toBeUndefined();
  });

  it('고친 세이브를 저장했다 다시 읽어도 그대로이고, 이어서 같은 커리어로 진행한다', () => {
    const o = setupOf(5, lcg(66));
    const a = make(o, { h: 170, w: 65 });
    editPlayerInfo(a, { name: '저장', foot: '왼발', body: { h: 192, w: 88 } });
    const saved = JSON.parse(JSON.stringify(a)) as GameState;
    migrateSave(saved);
    const b = saved;
    expect(b.name).toBe('저장');
    expect(b.foot).toBe('왼발');
    expect(b.body).toEqual({ h: 192, w: 88 });
    expect(b.sub).toEqual(a.sub);
    expect(b.seasonStartSub).toEqual(a.seasonStartSub);
    expect(firstSeasonEditOpen(b)).toBe(true);
    // 같은 RNG 상태에서 이어 가면 두 상태가 같은 시즌을 보낸다.
    const st = getActiveRng().getState();
    playPhases(a, LAST_PHASE + 1);
    getActiveRng().setState(st);
    playPhases(b, LAST_PHASE + 1);
    expect(b.season).toEqual(a.season);
  });
});

describe('첫 시즌 국적 바꾸기 (T-11-918)', () => {
  const B: Body = { h: 180, w: 74 };

  it('첫 경기 전에 바꾼 선수는 처음부터 그 국적으로 만든 선수와 같다 (시드 40개 · 나라 넷)', () => {
    const r = lcg(918);
    for (let i = 0; i < 40; i++) {
      const o = setupOf(i, r);
      for (const [from, to] of [
        [undefined, 'JP'],
        ['JP', 'KR'],
        ['BR', 'GB-ENG'],
        [undefined, 'AU'],
      ] as const) {
        const a = make(o, B, '오른발', 'EDIT', from);
        expect(editPlayerInfo(a, { nation: to })).toBe(true);
        const b = make(o, B, '오른발', 'EDIT', to);
        const { flags: fa, ...ra } = a;
        const { flags: fb, ...rb } = b;
        expect(ra).toEqual(rb);
        expect(fa).toEqual({ ...fb, nationEdited: true });
      }
    }
  });

  it('2026 본선 진출 칸이 없는 옛 세이브도 새 나라 전력으로 다시 정한다', () => {
    const s = make(setupOf(3, lcg(3)), B);
    delete s.nat.qual[2026];
    editPlayerInfo(s, { nation: 'JP' });
    expect(s.nat.qual[2026]).toBe(nationOf(s).str >= 70);
  });

  it('대한민국으로 바꾸면 국적 필드를 지운다', () => {
    const s = make(setupOf(1, lcg(1)), B, '오른발', 'EDIT', 'JP');
    editPlayerInfo(s, { nation: 'KR' });
    expect('nation' in s).toBe(false);
  });

  it('커리어당 한 번만 바꾼다', () => {
    const s = make(setupOf(2, lcg(2)), B);
    expect(editPlayerInfo(s, { nation: 'JP' })).toBe(true);
    expect(nationBlock(s)).toBe('used');
    const snap = JSON.stringify(s);
    expect(playerEditError(s, { nation: 'BR' })).toBe('nation');
    expect(editPlayerInfo(s, { nation: 'BR', foot: '왼발' })).toBe(false);
    expect(JSON.stringify(s)).toBe(snap);
    // 이미 바꾼 뒤에도 지금 국적을 그대로 실어 다른 칸을 고칠 수 있다.
    expect(editPlayerInfo(s, { nation: 'JP', foot: '왼발' })).toBe(true);
    expect(s.foot).toBe('왼발');
    // 지금 국적과 같으면 바꾼 것이 아니라 횟수를 쓰지 않는다.
    const t = make(setupOf(2, lcg(2)), B);
    expect(editPlayerInfo(t, { nation: 'KR', foot: '왼발' })).toBe(true);
    expect(t.flags.nationEdited).toBeUndefined();
  });

  it('없는 나라 코드 · 결산 뒤 · 선택 대기 · 오늘의 커리어는 막는다', () => {
    const s = make(setupOf(3, lcg(3)), B);
    expect(playerEditError(s, { nation: 'XX' })).toBe('nation');
    s.pending = { type: 'event', id: 'x' };
    expect(nationBlock(s)).toBe('waiting');
    s.pending = null;
    expect(nationEditable(s)).toBe(true);
    const d = { ...s, daily: { day: '2026-12-13', seed: 1 } } as GameState;
    expect(nationBlock(d)).toBe('daily');
    playPhases(s, LAST_PHASE + 1);
    endSeason(s);
    expect(nationBlock(s)).toBe('closed');
  });

  it('대표팀 발탁 · 경기 기록이나 병역 결정이 있으면 막는다', () => {
    const o = setupOf(4, lcg(4));
    const cases: ((s: GameState) => void)[] = [
      (s) => (s.nat.caps = 1),
      (s) => (s.nat.debutYear = 2026),
      (s) =>
        s.nat.tours.push({ key: 'ag', name: '아시안게임', stage: '조별', inSquad: false } as never),
      (s) => (s.nat.captain = true),
    ];
    for (const f of cases) {
      const s = make(o, B);
      f(s);
      expect(nationBlock(s)).toBe('national');
      expect(editPlayerInfo(s, { nation: 'JP' })).toBe(false);
    }
    const mil: ((s: GameState) => void)[] = [
      (s) => (s.mil.exempt = '아시안게임 금메달'),
      (s) => (s.mil.serving = true),
      (s) => (s.mil.served = true),
      (s) => (s.mil.type = 'sangmu'),
    ];
    for (const f of mil) {
      const s = make(o, B);
      f(s);
      expect(nationBlock(s)).toBe('military');
    }
  });

  it('국적을 바꾸면 커리어 첫 소식의 나라도 바뀌고, 저장했다 읽어도 그대로다', () => {
    const o = setupOf(6, lcg(6));
    const s = make(o, B);
    playPhases(s, 1);
    editPlayerInfo(s, { nation: 'JP', name: '새이름' });
    expect(s.log.at(-1)!.text).toBe(make(o, B, '오른발', '새이름', 'JP').log.at(-1)!.text);
    const saved = JSON.parse(JSON.stringify(s)) as GameState;
    migrateSave(saved);
    expect(saved.nation).toBe('JP');
    expect(saved.flags.nationEdited).toBe(true);
    expect(nationBlock(saved)).toBe('used');
  });
});

describe('T-11-1018 일본 고교', () => {
  const B: Body = { h: 180, w: 74 };
  it('일본 국적은 일본 고교에서 시작하고 상대도 일본 학교다. 능력치 · 전력 · 난수는 한국 학교와 같다', () => {
    const o = setupOf(4, lcg(4));
    const kr = make(o, B);
    const seedKr = getActiveRng().getState();
    const jp = make(o, B, '오른발', undefined, 'JP');
    expect(getActiveRng().getState()).toEqual(seedKr);
    expect(isJpSchool(jp.club.id)).toBe(true);
    expect(isJpSchool(kr.club.id)).toBe(false);
    expect(jp.club.str).toBe(kr.club.str);
    expect(jp.attrs).toEqual(kr.attrs);
    expect(jp.season.rivals).toEqual(kr.season.rivals);
    expect(jp.season.opp!.every(isJpSchool)).toBe(true);
    expect(jp.log.at(-1)!.text).not.toContain('유학');
    expect(clubById(jp.club.id)?.name).toBe(jp.club.name);
  });
  it('진학하면 일본 대학으로 간다', () => {
    const s = make(setupOf(4, lcg(4)), B, '오른발', undefined, 'JP');
    acceptOption(s, { kind: 'uni', name: '', desc: '' });
    expect(s.leagueId).toBe('uni');
    expect(isJpSchool(s.club.id)).toBe(true);
  });
});
