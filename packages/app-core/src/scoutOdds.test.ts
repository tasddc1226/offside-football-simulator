import { afterEach, expect, it } from 'vitest';
import { applyBalance, BAL, setLatestBalance, useCareerBalance } from '@offside/game/balance';
import { fairnessView } from './fairness.js';
import { scoutText as L } from './i18n/ko/scout.js';
import { scoutOddsRows, scoutWhatText } from './scoutOdds.js';

afterEach(() => {
  setLatestBalance(null);
  applyBalance();
});

const premiumS = (opened: boolean) =>
  scoutOddsRows(opened).map((r) => r.cells.find((c) => c.grade === 'S')!.pct);

// T-11-1014 커리어 없이 상점을 열면 코드 기본값(2배)으로 보였다. 후보는 뽑을 때 최신 값을 쓴다.
it('상점 확률표는 커리어 값이 아니라 뽑을 때 쓰는 최신 밸런스로 계산한다', () => {
  setLatestBalance({ version: 22, values: { potMean: 77, premiumSMult: 3 } });
  useCareerBalance(null);
  expect(BAL.premiumSMult).toBe(2);
  expect(scoutWhatText()).toBe(L.what({ mult: 3 }));
  expect(premiumS(true)).toEqual(['1.86%', '5.58%', '5.58%']);
  expect(premiumS(false)[1]).toBe('7.90%');
  // '확률과 공정성'과 같은 배수를 말한다.
  expect(JSON.stringify(fairnessView())).toContain('5.6%');
  // 진행 중인 커리어의 값은 바꾸지 않는다.
  expect(BAL.premiumSMult).toBe(2);
});

it('최신 밸런스를 받지 못했으면 기본값으로 계산한다(뽑을 때도 기본값)', () => {
  applyBalance({ premiumSMult: 3 });
  expect(scoutWhatText()).toBe(L.what({ mult: 2 }));
});
