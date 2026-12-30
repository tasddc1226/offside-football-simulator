import { afterEach, describe, expect, it, vi } from 'vitest';
import { SPEC, drawFace, lightInk } from './cardTex';

/** 글자를 쓸 때의 색만 적는 가짜 캔버스. */
const recorder = () => {
  const inks: string[] = [];
  const g = {
    fillStyle: '',
    measureText: () => ({ width: 10 }),
    fillText: () => inks.push(g.fillStyle),
    fillRect: () => {},
  };
  return { inks, g: g as unknown as CanvasRenderingContext2D };
};

afterEach(() => vi.unstubAllGlobals());

describe('달아오른 카드의 글자', () => {
  it('밝은 글자로 새기는 단계만 글자 자리를 식은 채로 둔다', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => recorder().g }) });
    const look = { ovr: 87, pos: 'AM', name: '선수', flag: '', art: null };
    const cool = SPEC.map((_, lv) => {
      const m = recorder();
      drawFace(lv, look, recorder().g, { h: recorder().g, m: m.g });
      // OVR · 포지션 · 이름이 모두 같은 값이어야 한다.
      expect(m.inks).toHaveLength(3);
      return [...new Set(m.inks.map((c) => Number(c.match(/(\d+)\)$/)![1])))];
    });
    expect(cool).toEqual(SPEC.map((_, lv) => [lightInk(lv) ? 225 : 0]));
    expect(SPEC.flatMap((_, lv) => (lightInk(lv) ? [lv] : []))).toEqual([1, 7, 8, 9]);
  });
});
