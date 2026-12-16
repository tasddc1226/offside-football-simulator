import { describe, expect, it } from 'vitest';
import { BALANCE_SPEC, resolveBalance } from '@offside/contracts/balance';
import {
  BRIDGE_FIRST_RETIRES,
  RETIRE_TEAM_BRIDGE_KEY,
  bridgeTeamOf,
  retireTeamBridge,
  retireTeamBridgeOn,
} from './retireTeamBridge.js';

const base = { on: true, account: 'guest', team: 'unknown', upload: 'done', retires: 1 } as const;

describe('retireTeamBridge (T-11-898 은퇴 화면 → 팀 다리)', () => {
  it('기본값은 켬(1)이고 0이면 끈다. 값을 못 받으면 기본값을 따른다', () => {
    expect(BALANCE_SPEC[RETIRE_TEAM_BRIDGE_KEY]).toMatchObject({ def: 1, min: 0, max: 1 });
    expect(retireTeamBridgeOn({ values: resolveBalance() })).toBe(true);
    expect(retireTeamBridgeOn({ values: resolveBalance({ retireTeamBridge: 0 }) })).toBe(false);
    expect(retireTeamBridgeOn({ values: {} })).toBe(true);
    expect(retireTeamBridge({ ...base, on: false })).toBeNull();
  });

  it('로그인하지 않았으면 로그인 카드, 로그인했고 이번 시즌 팀이 없으면 내 팀 만들기 카드', () => {
    expect(retireTeamBridge(base)).toEqual({ kind: 'login', waiting: false, first: true });
    expect(retireTeamBridge({ ...base, account: 'member', team: 'none' })).toEqual({
      kind: 'team',
      waiting: false,
      first: true,
    });
  });

  it('팀이 있거나 팀 여부 · 계정을 모르면 보이지 않는다(고인물 화면은 그대로)', () => {
    expect(retireTeamBridge({ ...base, account: 'member', team: 'has' })).toBeNull();
    expect(retireTeamBridge({ ...base, account: 'member', team: 'unknown' })).toBeNull();
    expect(retireTeamBridge({ ...base, account: 'unknown' })).toBeNull();
  });

  it('거절된 기록에는 보이지 않고, 아직 올라가지 않은 기록은 기다림으로 표시한다', () => {
    expect(retireTeamBridge({ ...base, upload: 'rejected' })).toBeNull();
    expect(retireTeamBridge({ ...base, upload: 'pending' })?.waiting).toBe(true);
    expect(retireTeamBridge({ ...base, upload: 'sending' })?.waiting).toBe(true);
  });

  it(`첫 은퇴 ${BRIDGE_FIRST_RETIRES}회까지만 '다음 선수'보다 먼저 온다`, () => {
    expect(retireTeamBridge({ ...base, retires: BRIDGE_FIRST_RETIRES })?.first).toBe(true);
    expect(retireTeamBridge({ ...base, retires: BRIDGE_FIRST_RETIRES + 1 })?.first).toBe(false);
  });

  it('내 팀 조회 응답에서 이번 시즌 팀 여부를 읽는다', () => {
    expect(bridgeTeamOf(undefined)).toBe('unknown');
    expect(bridgeTeamOf('error')).toBe('unknown');
    expect(bridgeTeamOf({ current: 3, team: null })).toBe('none');
    expect(bridgeTeamOf({ current: 3, team: { id: 't' } })).toBe('has');
    // 휴식기에는 새 팀을 만들 수 없다.
    expect(bridgeTeamOf({ current: null, team: null })).toBe('has');
  });
});
