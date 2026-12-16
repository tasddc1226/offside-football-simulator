import { describe, expect, it, vi } from 'vitest';
import { screenBack, setScreenBack } from './screenBack';

describe('screenBack', () => {
  it('등록한 손잡이를 돌려주고 해제하면 비운다', () => {
    const fn = vi.fn();
    const off = setScreenBack(fn);
    expect(screenBack()).toBe(fn);
    off();
    expect(screenBack()).toBeNull();
  });

  it('다른 화면이 새로 등록했으면 옛 해제가 새 손잡이를 지우지 않는다', () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = setScreenBack(a);
    const offB = setScreenBack(b);
    offA();
    expect(screenBack()).toBe(b);
    offB();
    expect(screenBack()).toBeNull();
  });
});
