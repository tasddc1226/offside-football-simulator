import { describe, expect, it } from 'vitest';
import { ovr } from '@offside/game/attributes';
import { INVESTS, newGame } from '@offside/game/engine';
import { createRng, setActiveRng } from '@offside/game/rng';
import { investHelpText } from './invest-view';

const weak = INVESTS.find((d) => d.id === 'weak')!;
/** 잠재력에 닿은 선수. 첫 시즌을 마쳐 잠재력 강화가 열려 있다. */
function at(age: number, money = 1e7) {
  setActiveRng(createRng(7));
  const s = newGame(
    { name: 'a', number: 9, pos: 'FW', foot: '오른발', type: 'poacher', trait: 'normal' },
    3,
  );
  s.age = age;
  s.bloom = 0;
  s.pot = ovr(s);
  s.morale = 50;
  s.money = money;
  s.career = [{}] as typeof s.career;
  return s;
}

describe('T-11-1022 거의 안 오르는 특훈 대신 권할 것', () => {
  it('잠재력 강화는 29세까지, 몸 관리는 하락을 앞둔 시즌에만 권한다', () => {
    const young = investHelpText(at(29), weak);
    expect(young).toContain('잠재력 강화에 자금을');
    expect(young).not.toContain('몸 관리');
    const old = investHelpText(at(31), weak);
    expect(old).toContain('몸 관리에 자금을');
    expect(old).not.toContain('잠재력 강화');
  });

  it('전성기 연장으로 하락이 미뤄졌거나 자금이 모자라면 아무것도 권하지 않는다', () => {
    const s = at(31);
    s.prime = { lv: 3, fails: 0, log: [] };
    expect(investHelpText(s, weak)).not.toContain('자금을 쓰는 편이');
    expect(investHelpText(at(31, 400), weak)).not.toContain('자금을 쓰는 편이');
  });

  it('이번 시즌에 이미 강화했거나 특훈이 잘 오르면 권하지 않는다', () => {
    const s = at(29);
    s.boost = { lv: 0, fails: 1, year: s.year, log: [] };
    expect(investHelpText(s, weak)).not.toContain('자금을 쓰는 편이');
    const good = at(20);
    good.pot += 15;
    expect(investHelpText(good, weak)).not.toContain('자금을 쓰는 편이');
  });
});
