import { describe, expect, it, vi } from 'vitest';
import { BALANCE_SPEC, resolveBalance } from '@offside/contracts/balance';
import { retireArm } from './retireExperiment.js';
import {
  createRetireNextMetrics,
  NEXT_RUN_EXP_ID,
  NEXT_RUN_EXP_KEY,
  nextRunArm,
  nextRunExpShare,
  sameDraftOf,
} from './retireNext.js';
import { setStartVia, takeStartVia } from './startVia.js';

describe('nextRunArm (T-11-856 고정 배정)', () => {
  it('기본값은 꺼짐(0)이고 운영 범위는 0~0.5다', () => {
    expect(BALANCE_SPEC[NEXT_RUN_EXP_KEY]).toMatchObject({ def: 0, min: 0, max: 0.5 });
    expect(nextRunExpShare({ values: resolveBalance() })).toBe(0);
    expect(nextRunExpShare({ values: resolveBalance({ nextRunExpShare: 0.5 }) })).toBe(0.5);
    expect(nextRunExpShare({ values: {} })).toBe(0);
  });

  it('ID가 없거나 비율이 0이면 실험 밖이다', () => {
    expect(nextRunArm(null, 0.5)).toBeNull();
    expect(nextRunArm('p', 0)).toBeNull();
    expect(nextRunArm('p', Number.NaN)).toBeNull();
  });

  it('비율 0.5면 전원 참여하고 군은 대략 반반, 같은 ID는 늘 같은 군이다', () => {
    const ids = Array.from({ length: 2000 }, (_, i) => `p-${i}`);
    const arms = ids.map((id) => nextRunArm(id, 0.5));
    expect(arms.every((a) => a !== null)).toBe(true);
    const t = arms.filter((a) => a === 'treatment').length;
    expect(t).toBeGreaterThan(900);
    expect(t).toBeLessThan(1100);
    expect(ids.map((id) => nextRunArm(id, 0.5))).toEqual(arms);
  });

  it('T-11-669 실험과 배정이 따로 섞이고, 옛 실험의 배정은 그대로다', () => {
    // expArm을 더해도 옛 실험(T-11-669)의 배정은 바뀌지 않아야 한다(옛 e2e ID의 군).
    expect(retireArm('e2e-profile-1', 0.5)).toBe('treatment');
    expect(retireArm('e2e-profile-0', 0.5)).toBe('control');
    const ids = Array.from({ length: 400 }, (_, i) => `q-${i}`);
    const same = ids.filter((id) => nextRunArm(id, 0.5) === retireArm(id, 0.5)).length;
    expect(same).toBeGreaterThan(120);
    expect(same).toBeLessThan(280);
  });

  it('e2e(retire-next.spec.ts)가 쓰는 ID의 군', () => {
    expect(nextRunArm('e2e-next-0', 0.5)).toBe('treatment');
    expect(nextRunArm('e2e-next-7', 0.5)).toBe('control');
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

  it('노출은 커리어마다 한 번, 실험 이름 · 군 · 은퇴 순서만 보낸다', () => {
    const { io, m } = setup();
    m.view({ arm: 'treatment', cid: 'c1', order: 'first' });
    m.view({ arm: 'treatment', cid: 'c1', order: 'first' });
    expect(io.sent).toEqual([
      [
        'retire_next_view',
        { exp_id: NEXT_RUN_EXP_ID, arm: 'treatment', goal_kind: 'none', retire_order: 'first' },
      ],
    ]);
    expect(JSON.stringify(io.sent)).not.toContain('c1');
  });

  it('보낼 수 없으면 들고 있다가 ready()에서 보내고, 그 전 클릭은 버린다', () => {
    const { io, m } = setup(false);
    m.view({ arm: 'control', cid: 'c2', order: 'repeat' });
    m.click('control', 'next');
    expect(io.sent).toEqual([]);
    io.ok = true;
    m.ready();
    m.click('control', 'next');
    expect(io.sent.map((e) => e[0])).toEqual(['retire_next_view', 'retire_next_click']);
    expect(io.sent[1]![1]).toEqual({ exp_id: NEXT_RUN_EXP_ID, arm: 'control', cta: 'next' });
    // 같은 노출에서 같은 버튼은 한 번만.
    m.click('control', 'next');
    expect(io.sent).toHaveLength(2);
  });

  it('떠나면 보내지 못한 노출을 버린다', () => {
    const { io, m } = setup(false);
    m.view({ arm: 'treatment', cid: 'c3', order: 'first' });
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
    expect(() => m.view({ arm: 'treatment', cid: 'c4', order: 'first' })).not.toThrow();
    expect(() => m.click('treatment', 'same')).not.toThrow();
  });
});
