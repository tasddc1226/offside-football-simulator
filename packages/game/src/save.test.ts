import { describe, expect, it } from 'vitest';
import fixture from './__fixtures__/save-fw26.json';
import { SUB_KEYS } from './attributes.js';
import { SAVE_VERSION } from './data.js';
import { leagueOf } from './engine.js';
import './event-registry.js';
import { createRng, rnd } from './rng.js';
import { loadSave, migrateSave } from './save.js';
import { migrateHofEntry, rescoreHofEntry } from './hof-store.js';
import { legendScore, legendSnapshot } from './legend.js';
import { controlPoints } from '@offside/contracts/hof-rules';
import type { GameState, HofEntry } from './types.js';
import { avatarSpec, lookOf } from './avatar.js';
import { lookCode } from './look.js';
import { acceptOption, endSeason } from './season.js';

// T-10-046: 저장본 마이그레이션. 지금 형식의 저장본은 그대로 두고, 옛 형식은 빠진 필드를 채운다.
// 저장 형식을 바꾸면 여기에 그 이전 형식의 사례를 더한다.

const current = (): GameState => ({
  ...(structuredClone(fixture) as unknown as GameState),
  fin: { from: 18, inj: [] },
});

/** 지금 저장본에서 형식 도입 순서대로 필드를 뺀 옛 저장본. */
function legacy(edit: (g: Record<string, unknown>) => void = () => {}): GameState {
  const g = current() as unknown as Record<string, unknown>;
  for (const k of ['rng', 'sub', 'seasonStartSub', 'bloom', 'halves', 'cid', 'titles', 'fin'])
    delete g[k];
  edit(g);
  return g as unknown as GameState;
}

describe('migrateSave (T-10-046)', () => {
  it('migrates pre-celebration saves and rescues the next event behind an invalid choice', () => {
    const s = current();
    delete s.celebrations;
    s.pending = {
      type: 'celebration',
      picks: [1, 1, 42],
      total: 1,
      rd: 1,
      gf: 1,
      ga: 0,
      opp: 'pl-3',
      reason: 'first',
      next: { type: 'seasonEnd' },
    };
    migrateSave(s);
    expect(s).not.toHaveProperty('celebrations');
    expect(s.pending).toEqual({ type: 'seasonEnd' });
  });
  it('결말 기록(fin)이 없는 진행 중 저장은 지금 나이부터 세고, 은퇴한 저장은 비워 둔다 (T-11-992)', () => {
    const s = current();
    delete s.fin;
    const old = structuredClone(s);
    migrateSave(s);
    expect(s.fin).toEqual({ from: s.age, inj: [] });
    const kept = { from: 18, inj: [{ y: 2030, n: 12 }], refuse: 2031 };
    s.fin = structuredClone(kept);
    migrateSave(s);
    expect(s.fin).toEqual(kept);
    old.retired = true;
    migrateSave(old);
    expect(old.fin).toBeUndefined();
  });
  it('preserves drawn winger offers and leaves older careers outside the playtest', () => {
    const s = current();
    expect(loadSave(s)!.G.wingerPath).toBeUndefined();
    s.wingerPath = {
      next: 1,
      direction: 'run',
      offers: ['counter', 'support', 'passer'],
      kept: 'counter',
    };
    expect(loadSave(JSON.parse(JSON.stringify(s)))!.G.wingerPath).toEqual(s.wingerPath);
    expect(
      loadSave({ ...s, wingerPath: { ...s.wingerPath, offers: [] } })!.G.wingerPath,
    ).toBeUndefined();
  });

  it('keeps a return-leg choice and its queued event across a save round trip', () => {
    const s = current();
    const next = { type: 'event', id: 'press', then: 'seasonEnd' } as const;
    s.pending = next;
    expect(loadSave(structuredClone(s))!.G.pending).toEqual(next);
    s.pending = {
      type: 'formerAway',
      rd: 22,
      clubId: 'pl-3',
      reply: 'respect',
      result: 'goal',
      next,
    };
    expect(loadSave(JSON.parse(JSON.stringify(s)))!.G.pending).toEqual(s.pending);
  });

  it('이전 시즌에 기록 순위를 소급 생성하지 않고 새 순위 시즌은 보존한다', () => {
    const old = current();
    delete old.season.scoringVersion;
    const history = structuredClone(old.career);
    expect(loadSave(old)!.G.season.scoringVersion).toBeUndefined();
    expect(old.career).toEqual(history);
    old.season.scoringVersion = 1;
    expect(loadSave(JSON.parse(JSON.stringify(old)))!.G.season.scoringVersion).toBe(1);
  });
  it('꾸미기가 없던 저장과 기록 아이템 도입 전 저장을 외형 선택값 변경 없이 읽는다', () => {
    const old = current();
    delete old.look;
    expect(loadSave(old)!.G.look).toBeUndefined();
    const customized = current();
    customized.look = { owned: ['style', 'hair'], pick: { style: 8, hair: 11 } };
    const selected = structuredClone(customized.look);
    const restored = loadSave(JSON.parse(JSON.stringify(customized)))!.G;
    expect(restored.look).toEqual(selected);
    expect(restored.look?.rec).toBeUndefined();
    restored.look!.rec = ['scorer-boots'];
    restored.look!.pick.boots = 10;
    expect(loadSave(JSON.parse(JSON.stringify(restored)))!.G.look).toEqual(restored.look);
  });
  it('기본 외형을 굳히기 전(T-11-867 이전) 저장은 커리어 ID 해시 얼굴 그대로, 굳힌 저장은 그 값 그대로 읽는다', () => {
    const old = current();
    old.cid = '0b6f3c1e-2a4d-4c8e-9f1a-7d2e5b3c4a10';
    old.look = { owned: ['hair'], pick: { hair: 3 } };
    const before = avatarSpec(old);
    const restored = loadSave(JSON.parse(JSON.stringify(old)))!.G;
    expect(restored.look).toEqual({ owned: ['hair'], pick: { hair: 3 } });
    expect(restored.look?.base).toBeUndefined();
    expect(avatarSpec(restored)).toEqual(before);
    expect(avatarSpec(restored).look.skin).toBe(lookOf(old.cid).skin);
    expect(lookCode(restored.look)).toBe('h3');

    const fresh = current();
    fresh.cid = old.cid;
    fresh.look = { owned: [], pick: {}, base: { skin: 7, hair: 14, style: 11 } };
    const back = loadSave(JSON.parse(JSON.stringify(fresh)))!.G;
    expect(back.look).toEqual(fresh.look);
    expect(avatarSpec(back).look).toMatchObject({ skin: 7, hair: 14 });
    expect(lookCode(back.look)).toBe('s7h14y11');
  });
  it('최종 표가 없는 이전 저장은 완료 기록·pending을 추정해서 다시 쓰지 않고 그대로 읽는다', () => {
    const G = current();
    delete G.season.finalTable;
    G.pending = { type: 'market', res: null, m: null };
    const history = structuredClone({ career: G.career, pending: G.pending });
    const restored = loadSave(JSON.parse(JSON.stringify(G)))!.G;
    expect(restored.season.finalTable).toBeUndefined();
    expect({ career: restored.career, pending: restored.pending }).toEqual(history);
  });

  it('완료 시즌 표는 저장·복원에서 승점·동률 순서까지 그대로 보존한다', () => {
    const G = current();
    G.season.finalTable = [
      { name: '내 팀', me: true, p: 38, w: 24, d: 5, l: 9, pts: 77 },
      { name: '상대', me: false, p: 38, w: 24, d: 5, l: 9, pts: 77 },
    ];
    const restored = loadSave(JSON.parse(JSON.stringify(G)))!.G;
    expect(restored.season.finalTable).toEqual(G.season.finalTable);
  });

  it('최종 표가 없던 옛 결산 결과도 실제 res와 커리어 순위를 보존한다', () => {
    const G = current();
    const res = endSeason(G);
    G.pending = { type: 'market', res, m: null };
    delete G.season.finalTable;
    const history = structuredClone({ career: G.career, pending: G.pending });
    const restored = loadSave(JSON.parse(JSON.stringify(G)))!.G;
    expect(restored.season.finalTable).toBeUndefined();
    expect({ career: restored.career, pending: restored.pending }).toEqual(history);
  });

  it('서버 칭호를 진행 세이브에서 위조하거나 백업으로 복원하지 않는다', () => {
    const G = current();
    G.titles = [
      { id: 'wall_of_honor', year: 2030 },
      { id: 'goals100', year: 2030 },
    ];
    G.titleSel = 'wall_of_honor';
    migrateSave(G);
    expect(G.titles).toEqual([{ id: 'goals100', year: 2030 }]);
    expect(G.titleSel).toBeUndefined();
  });
  it('T-11-054 옛 만료 제안은 총기간 그대로, 조기 제안은 추가기간을 포함해 복원한다', () => {
    for (const early of [false, true]) {
      const G = current();
      G.contract = { years: early ? 1 : 0, salary: 1000 };
      const option = {
        kind: 'renew' as const,
        name: '재계약',
        years: early ? 3 : 2,
        salary: 2000,
        desc: '',
        ...(early ? { extension: { years: 2, clubId: G.club.id, year: G.year } } : {}),
      };
      G.pending = {
        type: 'market',
        res: null,
        m: { options: [option], note: '', canRetire: false },
      };
      const saved = JSON.parse(JSON.stringify(G));
      const restored = loadSave(saved)!.G;
      expect(restored.pending).toEqual(G.pending);
      const p = restored.pending!;
      if (p.type !== 'market') throw new Error('market');
      const r = p.m!.options[0]!;
      if (!early) expect(r).not.toHaveProperty('extension');
      acceptOption(restored, r);
      expect(restored.contract).toEqual({ years: early ? 3 : 2, salary: 2000 });
    }
  });
  it('지금 형식의 저장본은 바꾸지 않고, 저장된 시드로 RNG를 되돌린다', () => {
    expect(current().v).toBe(SAVE_VERSION);
    const G = current();
    expect(migrateSave(G)).toEqual({ newCid: false });
    expect(G).toEqual(current());
    const expected = createRng(G.rng!.seed);
    expect([rnd(), rnd(), rnd()]).toEqual([expected.next(), expected.next(), expected.next()]);
  });

  it('옛 저장본: 시드·세부 능력치·bloom·전후반기·커리어 ID·칭호를 채운다', () => {
    const G = legacy((g) => {
      g.phase = 5;
      g.chains = [{ id: 'rival-3', at: 25, until: 30 }];
    });
    expect(migrateSave(G)).toEqual({ newCid: true });
    expect(typeof G.rng!.seed).toBe('number');
    expect(Object.keys(G.sub).sort()).toEqual([...SUB_KEYS].sort());
    expect(G.seasonStart).toEqual(G.attrs);
    expect(G.seasonStartSub).toEqual(G.sub);
    expect(G.bloom).toBe(0);
    expect(G.halves).toBe(1);
    expect(G.phase).toBe(3);
    expect(G.chains).toEqual([{ id: 'rival-3', at: 15, until: 18 }]);
    expect(G.cid).toMatch(/^[0-9a-f-]{36}$/);
    expect(Array.isArray(G.titles)).toBe(true);
  });

  it('4구간 저장본의 시즌 중간 구간은 치른 경기 수로 전반기/후반기를 정한다', () => {
    const tot = leagueOf(current().leagueId).matches;
    const at = (phase: number, played: number) => {
      const G = legacy((g) => {
        g.phase = phase;
        (g.season as { played: number }).played = played;
      });
      migrateSave(G);
      return G.phase;
    };
    expect(at(0, 0)).toBe(0);
    expect(at(2, tot / 2 - 1)).toBe(1);
    expect(at(3, tot / 2)).toBe(2);
    expect(at(5, tot)).toBe(3);
  });

  it('loadSave: 버전이 다르거나 없으면 버리고, 맞으면 고쳐서 돌려준다', () => {
    expect(loadSave(null)).toBeNull();
    expect(loadSave({ ...current(), v: 2 } as unknown as GameState)).toBeNull();
    expect(loadSave(legacy())).toMatchObject({ newCid: true });
  });

  it('T-10-066 이전 기록(클럽 id 없음)은 추측해 채우지 않고 그대로 읽는다 — 엠블럼은 이름으로 찾는다', () => {
    const G = current();
    expect(G.career.some((r) => 'clubId' in r)).toBe(false);
    migrateSave(G);
    expect(G.career.some((r) => 'clubId' in r)).toBe(false);
    expect(G.trophies.some((t) => 'clubId' in t)).toBe(false);
  });

  it('구단 이름이 바뀌었으면 현재 소속을 최신 이름으로', () => {
    const G = current();
    const name = G.club.name;
    G.club.name = '옛 이름';
    migrateSave(G);
    expect(G.club.name).toBe(name);
  });
});

describe('T-11-062 체육요원 저장 호환성', () => {
  it.each(['미필', '군필', '상무복무', '전환대기', '기존특례', '기존특례군필', '외국국적'])(
    '%s 옛 저장의 병역·국적·예약·계약·RNG를 보존하고 반복 이관은 동일하다',
    (kind) => {
      const G = current();
      if (kind === '군필' || kind === '기존특례군필') G.mil.served = true;
      if (kind === '상무복무' || kind === '전환대기') {
        G.mil.serving = true;
        G.mil.type = 'sangmu';
        G.mil.left = 2;
        G.mil.prevClub = {
          club: { ...G.club },
          leagueId: G.leagueId,
          contract: { ...G.contract! },
          abroad: false,
        };
      }
      if (['전환대기', '기존특례', '기존특례군필'].includes(kind))
        G.mil.exempt = '아시안게임 금메달';
      if (kind === '외국국적') G.nation = 'JP';
      Object.assign(G.mil, { applied: false, accepted: false, armyNext: false });
      const before = structuredClone(G);
      const loaded = loadSave(JSON.parse(JSON.stringify(G)))!.G;
      const expected = structuredClone(before);
      if (expected.mil.exempt) expected.mil.sportsService = { monthsLeft: null, lastYear: G.year };
      expect(loaded).toEqual(expected);
      expect(loadSave(JSON.parse(JSON.stringify(loaded)))!.G).toEqual(loaded);
    },
  );
});

describe('T-11-072 옛 은퇴 기록 국적 호환성', () => {
  const entry = (): HofEntry =>
    ({
      id: current().cid,
      name: '옛 선수',
      age: 35,
      peak: 80,
      title: '원클럽맨',
      detail: { storyLog: [{ ending: '옛 엔딩' }] },
    }) as unknown as HofEntry;

  it('같은 cid의 은퇴 저장본에 명시된 국적만 보완하고 원본·스냅샷·칭호를 보존한다', () => {
    const h = entry();
    const before = structuredClone(h);
    const s = { ...current(), retired: true, nation: 'BR' };
    const migrated = migrateHofEntry(h, s);
    expect(migrated).toEqual({ ...before, nation: 'BR' });
    expect(migrated.detail).toBe(h.detail);
    expect(h).toEqual(before);
    expect(migrateHofEntry(migrated, s)).toBe(migrated);
    expect(migrateHofEntry({ ...h, nation: 'GB-ENG' }, s).nation).toBe('GB-ENG');
  });

  it('원본 없음·다른 cid·진행 중·미기록·잘못된 국적은 추정하지 않고 옛 기록을 그대로 읽는다', () => {
    const h = entry();
    const s = { ...current(), retired: true, nation: 'BR' };
    for (const source of [
      null,
      { ...s, cid: 'other' },
      { ...s, retired: false },
      { ...s, nation: undefined },
      { ...s, nation: 'invalid' },
      { ...s, v: 2 } as unknown as GameState,
    ]) {
      expect(migrateHofEntry(h, source)).toBe(h);
    }
    const noId = { ...h };
    delete noId.id;
    expect(migrateHofEntry(noId, s)).toBe(noId);
  });
});

describe('T-11-170 T-11-168 이전 은퇴 기록의 레전드 점수', () => {
  const retired = (dpos: 'AM' | 'CM' | 'ST', score: (now: number, cut: number) => number) => {
    const s = { ...current(), pos: dpos === 'ST' ? 'FW' : 'MF', dpos } as GameState;
    s.career = s.career.map((r) => ({ ...r, apps: 30, rating: 7.5 }));
    const detail = legendSnapshot(s);
    const cut = 0.5 * controlPoints(detail.career);
    return {
      h: { id: s.cid, dpos, score: score(legendScore(detail), cut), detail } as unknown as HofEntry,
      cut,
    };
  };

  it('옛 공식 점수인 AM·CM 기록은 서버와 같은 식(옛 점수 − 0.5 × 경기 장악)으로 다시 매기고, 다시 읽어도 그대로다', () => {
    for (const d of ['AM', 'CM'] as const) {
      const { h, cut } = retired(d, (now, c) => Math.round(now + c));
      expect(cut).toBeGreaterThan(0);
      const fixed = rescoreHofEntry(h);
      expect(fixed.score).toBe(Math.round(h.score - cut));
      expect(rescoreHofEntry(fixed)).toBe(fixed);
    }
  });

  it('새 공식으로 은퇴한 기록·다른 세부 포지션·스냅샷 없는 옛 기록은 바꾸지 않는다', () => {
    const fresh = retired('AM', (now) => now).h;
    expect(rescoreHofEntry(fresh)).toBe(fresh);
    const st = retired('ST', (now, c) => Math.round(now + c)).h;
    expect(rescoreHofEntry(st)).toBe(st);
    const old = retired('CM', (now, c) => Math.round(now + c)).h;
    delete old.detail;
    expect(rescoreHofEntry(old)).toBe(old);
  });
});

it('포지션 확장 후에도 FB/W 저장과 옛 역할별 능력치를 그대로 복원한다', () => {
  for (const [pos, dpos] of [
    ['DF', 'FB'],
    ['FW', 'W'],
  ] as const) {
    const G = current();
    G.pos = pos;
    G.dpos = dpos;
    G.peakProfile = {
      attrs: { ...G.attrs },
      roles: { GK: 30, CB: 60, FB: 70, DM: 65, CM: 60, AM: 50, W: 55, ST: 40 },
    };
    const profile = structuredClone(G.peakProfile);
    const attrs = structuredClone(G.attrs);
    const loaded = loadSave(G)!.G;
    expect(loaded.dpos).toBe(dpos);
    expect(loaded.peakProfile).toEqual(profile);
    expect(loaded.attrs).toEqual(attrs);
  }
});

describe('T-11-428 성장 특성 커브 버전 호환성', () => {
  it('커브 버전이 없는 옛 저장은 그대로 읽고 버전을 채우지 않는다(예전 커브 유지)', () => {
    const g = current();
    expect(g.gcv).toBeUndefined();
    migrateSave(g);
    expect(g.gcv).toBeUndefined();
    expect(loadSave(current())?.G.gcv).toBeUndefined();
  });
});

describe('T-11-475 시대의 라이벌 저장 호환성', () => {
  it('라이벌이 없던 저장은 채우지 않고, 라이벌이 있는 저장은 그대로 보존한다', () => {
    const old = current();
    migrateSave(old);
    expect(old.era).toBeUndefined();
    const era: NonNullable<GameState['era']> = {
      cur: {
        name: '레온 피셔',
        country: 'DE',
        pos: old.pos,
        born: old.year - old.age,
        ovr: 74.5,
        pot: 86,
        curve: 1,
        clubId: 'bl-3',
        club: '도르트문트',
        leagueId: 'bl',
        since: old.year - 1,
        retireAge: 36,
        seasons: [
          {
            year: old.year - 1,
            age: old.age - 1,
            club: '도르트문트',
            clubId: 'bl-3',
            league: '분데스리가',
            apps: 30,
            goals: 12,
            assists: 6,
            cs: 0,
            rating: 7.21,
            ovr: 74,
            rank: 3,
            honors: ['분데스리가 올해의 팀'],
            ballon: 18,
          },
        ],
      },
    };
    const G = JSON.parse(JSON.stringify({ ...current(), era })) as GameState;
    migrateSave(G);
    expect(G.era).toEqual(era);
  });
});

describe('데일리 시드 챌린지 저장 호환성 (PR-0)', () => {
  it('daily가 없던 저장은 그대로 읽고 daily를 만들지 않는다', () => {
    const s = current();
    delete s.daily;
    expect(loadSave(structuredClone(s))!.G.daily).toBeUndefined();
  });

  it('데일리 판 저장은 고정 조건(daily · bal · cs)을 그대로 보존한다', () => {
    const s = current();
    s.daily = { day: '2026-12-01', seed: 123 };
    s.bal = { v: 9, values: { potMean: 77 } };
    s.cs = { v: 3, values: { 'k1-0': 80 } };
    const G = loadSave(structuredClone(s))!.G;
    expect(G.daily).toEqual({ day: '2026-12-01', seed: 123 });
    expect(G.bal).toEqual(s.bal);
    expect(G.cs).toEqual(s.cs);
  });
});
