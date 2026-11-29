import { describe, expect, it } from 'vitest';
import { scoutSureFloor } from './scoutItemsView';

describe('T-11-853 S 확정 하한은 서버 응답을 따른다', () => {
  it('sure일 때만 서버가 준 하한, 하한이 없거나 다른 모드면 undefined', () => {
    expect(scoutSureFloor({ scoutMode: 'sure', scoutFloor: 92 })).toBe(92);
    expect(scoutSureFloor({ scoutMode: 'sure' })).toBeUndefined();
    expect(scoutSureFloor({ scoutMode: 'elite', scoutFloor: 92 })).toBeUndefined();
    expect(scoutSureFloor({ scoutMode: 'normal' })).toBeUndefined();
    expect(scoutSureFloor({})).toBeUndefined();
  });
});
