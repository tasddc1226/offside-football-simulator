import { beforeEach, describe, expect, it } from 'vitest';
import { setStorage } from '@offside/game/storage';
import { setLatestBalance } from '@offside/game/balance';
import {
  noteOwner,
  ownerHintState,
  pendingPath,
  recheckOwner,
  unreadBadge,
} from './friendPending.js';

// T-11-388 구단주에게만 가는 푸시로 홈을 열면 '로그인 필요' 표시만 '모름'으로 되돌린다.
describe('recheckOwner', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    setStorage({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) });
  });

  it("'로그인 필요'를 '모름'으로 되돌린다", () => {
    noteOwner(false);
    expect(ownerHintState()).toBe(false);
    recheckOwner();
    expect(ownerHintState()).toBeNull();
  });

  it('구단주 · 모름 표시는 그대로 둔다', () => {
    recheckOwner();
    expect(ownerHintState()).toBeNull();
    noteOwner(true);
    recheckOwner();
    expect(ownerHintState()).toBe(true);
  });
});

// T-11-944 길드 채팅 안 읽음 배지 숫자.
describe('unreadBadge', () => {
  it('0이면 없음, 상한부터는 99+', () => {
    expect(unreadBadge(0)).toBeNull();
    expect(unreadBadge(3)).toBe('3');
    expect(unreadBadge(99)).toBe('99+');
  });
});

// T-11-950 신규 환영 추천이 켜졌을 때만 같은 조회에 welcome=1을 붙인다.
describe('pendingPath', () => {
  it('guildOpen · guildWelcome이 모두 켜져야 붙인다', () => {
    setLatestBalance({ version: 1, values: {} });
    expect(pendingPath()).toBe('/v1/friends/pending');
    setLatestBalance({ version: 2, values: { guildOpen: 1 } });
    expect(pendingPath()).toBe('/v1/friends/pending');
    setLatestBalance({ version: 3, values: { guildOpen: 1, guildWelcome: 1 } });
    expect(pendingPath()).toBe('/v1/friends/pending?welcome=1');
  });
});
