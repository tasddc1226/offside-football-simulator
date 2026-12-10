import { beforeEach, describe, expect, it } from 'vitest';
import { setStorage } from '@offside/game/storage';
import { MANAGER_LIST_FOLD_KEY, managerListFolded, setManagerListFolded } from './managerListFold';

describe('T-11-914 내 감독 칸 접기', () => {
  let mem: Map<string, string>;
  beforeEach(() => {
    mem = new Map();
    setStorage({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) });
  });

  it('기본은 펼침이고, 접으면 기기에 남는다', () => {
    expect(managerListFolded()).toBe(false);
    setManagerListFolded(true);
    expect(mem.get(MANAGER_LIST_FOLD_KEY)).toBe('true');
    expect(managerListFolded()).toBe(true);
    setManagerListFolded(false);
    expect(managerListFolded()).toBe(false);
  });

  it('저장소가 깨진 값이면 펼침으로 본다', () => {
    mem.set(MANAGER_LIST_FOLD_KEY, '{');
    expect(managerListFolded()).toBe(false);
  });
});
