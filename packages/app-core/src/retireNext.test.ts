import { describe, expect, it, vi } from 'vitest';
import { BALANCE_SPEC, resolveBalance } from '@offside/contracts/balance';
import { retireTeamBridge } from './retireTeamBridge.js';
import {
  createRetireNextMetrics,
  NEXT_RUN_EXP_ID,
  NEXT_RUN_ARM,
  NEXT_RUN_EXP_KEY,
  nextRunEligible,
  nextRunOn,
  retireOrder,
  sameDraftOf,
} from './retireNext.js';
import { setStartVia, takeStartVia } from './startVia.js';

describe('다음 선수 버튼 규칙 (T-11-996)', () => {
  const on = { values: resolveBalance({ nextRunExpShare: 0.5 }) };

  it('밸런스 키 기본값 · 범위는 그대로다(0이면 끔, 0보다 크면 켬)', () => {
    expect(BALANCE_SPEC[NEXT_RUN_EXP_KEY]).toMatchObject({ def: 0, min: 0, max: 0.5 });
    expect(nextRunOn(on)).toBe(true);
    expect(nextRunOn({ values: { nextRunExpShare: 0.05 } })).toBe(true);
  });

  it('첫 은퇴는 버튼이 없고 두 번째 은퇴부터 모두에게 있다', () => {
    expect(retireOrder(1)).toBe('first');
    expect(retireOrder(2)).toBe('repeat');
    expect(nextRunEligible(on, 1)).toBe(false);
    for (const n of [2, 3, 4, 30]) expect(nextRunEligible(on, n)).toBe(true);
  });

  it('스위치 0이면 모두 끈다', () => {
    const off = { values: resolveBalance({ nextRunExpShare: 0 }) };
    expect(nextRunEligible(off, 2)).toBe(false);
    expect(nextRunOn(off)).toBe(false);
  });

  it('값이 없거나 아직 못 불러왔으면 끈다', () => {
    for (const latest of [
      { values: {} },
      { values: resolveBalance() },
      { values: { nextRunExpShare: Number.NaN } },
    ])
      expect(nextRunEligible(latest, 5)).toBe(false);
  });

  it('은퇴 1~3회이고 팀이 없으면 팀 카드가 먼저다(고정 줄 버튼은 숨고 두 번째부터 카드 안 버튼)', () => {
    for (const retires of [1, 2, 3, 4]) {
      const card = retireTeamBridge({
        on: true,
        account: 'member',
        team: 'none',
        upload: 'done',
        retires,
      });
      expect(!!card?.first).toBe(retires <= 3);
      expect(nextRunEligible(on, retires)).toBe(retires >= 2);
    }
  });
});

describe('sameDraftOf', () => {
  it('포지션 · 세부 포지션 · 주력을 그대로 가져온다', () => {
    const d = sameDraftOf({ pos: 'FW', dpos: 'ST', focus: ['sho', 'pac'] });
    expect(d).toEqual({ pos: 'FW', dpos: 'ST', focus: ['sho', 'pac'] });
  });
  it('세부 포지션이 없으면 null로 둔다', () => {
    expect(sameDraftOf({ pos: 'GK', focus: ['def', 'phy'] })?.dpos).toBeNull();
  });
  it('주력이 없거나 깨진 옛 커리어 · 모르는 포지션이면 null', () => {
    expect(sameDraftOf({ pos: 'FW' })).toBeNull();
    expect(sameDraftOf({ pos: 'FW', focus: ['sho'] })).toBeNull();
    expect(sameDraftOf({ pos: 'FW', focus: ['sho', 'sho'] })).toBeNull();
    expect(sameDraftOf({ pos: 'FW', focus: ['sho', 'xxx'] })).toBeNull();
    expect(sameDraftOf({ pos: 'ZZ', focus: ['sho', 'pac'] })).toBeNull();
  });
});

describe('startVia', () => {
  it('한 번 읽으면 other로 돌아간다', () => {
    expect(takeStartVia()).toBe('other');
    setStartVia('retire_quick');
    expect(takeStartVia()).toBe('retire_quick');
    expect(takeStartVia()).toBe('other');
  });
  it('같은 조건으로 들어왔어도 다른 조건으로 시작하면 retire_full로 센다', () => {
    setStartVia('retire_quick', 'DF|CB|def,phy');
    expect(takeStartVia('DF|CB|def,phy')).toBe('retire_quick');
    setStartVia('retire_quick', 'DF|CB|def,phy');
    expect(takeStartVia('GK|GK|def,phy')).toBe('retire_full');
  });
});

describe('createRetireNextMetrics', () => {
  const setup = (ok = true) => {
    const io = { ok, sent: [] as [string, Record<string, string>][] };
    const m = createRetireNextMetrics({
      allowed: () => io.ok,
      send: (name, params) => io.sent.push([name, params]),
    });
    return { io, m };
  };

  it('노출은 커리어마다 한 번, 계측 이름 · arm · 은퇴 순서만 보낸다', () => {
    const { io, m } = setup();
    m.view({ cid: 'c1', order: 'first' });
    m.view({ cid: 'c1', order: 'first' });
    expect(io.sent).toEqual([
      [
        'retire_next_view',
        { exp_id: NEXT_RUN_EXP_ID, arm: NEXT_RUN_ARM, goal_kind: 'none', retire_order: 'first' },
      ],
    ]);
    expect(JSON.stringify(io.sent)).not.toContain('c1');
    // 실험(retire_next_v1 · treatment/control) 집계와 섞이지 않는다.
    expect(io.sent[0]![1]).toMatchObject({ exp_id: 'retire_next_repeat', arm: 'rollout' });
  });

  it('보낼 수 없으면 들고 있다가 ready()에서 보내고, 그 전 클릭은 버린다', () => {
    const { io, m } = setup(false);
    m.view({ cid: 'c2', order: 'repeat' });
    m.click('next');
    expect(io.sent).toEqual([]);
    io.ok = true;
    m.ready();
    m.click('next');
    expect(io.sent.map((e) => e[0])).toEqual(['retire_next_view', 'retire_next_click']);
    expect(io.sent[1]![1]).toEqual({ exp_id: NEXT_RUN_EXP_ID, arm: NEXT_RUN_ARM, cta: 'next' });
    // 같은 노출에서 같은 버튼은 한 번만.
    m.click('next');
    expect(io.sent).toHaveLength(2);
  });

  it('떠나면 보내지 못한 노출을 버린다', () => {
    const { io, m } = setup(false);
    m.view({ cid: 'c3', order: 'first' });
    m.end();
    io.ok = true;
    m.ready();
    expect(io.sent).toEqual([]);
  });

  it('send가 던져도 화면에 새지 않는다', () => {
    const m = createRetireNextMetrics({
      allowed: () => true,
      send: vi.fn(() => {
        throw new Error('x');
      }),
    });
    expect(() => m.view({ cid: 'c4', order: 'first' })).not.toThrow();
    expect(() => m.click('same')).not.toThrow();
  });
});
