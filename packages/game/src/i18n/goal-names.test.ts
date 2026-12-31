import { expect, it } from 'vitest';
import { names as en } from './en/_names.js';
import { names as ja } from './ja/_names.js';
import { names as zh } from './zh/_names.js';

it('T-11-990 첫 골 · 100골 · 해트트릭 이정표를 세 언어로 옮기고 고른 동작은 그대로 둔다', () => {
  const lines = ['첫 리그 골 · X', '리그 통산 100골', '리그 해트트릭 2번', '리그 해트트릭 달성'];
  const tr = (T: typeof en) =>
    lines.map((t) => {
      const [re, fn] = T.patterns.find(([r]) => r.test(t))!;
      return fn(re.exec(t)!, (x) => x);
    });
  expect([tr(en), tr(ja), tr(zh)]).toEqual([
    [
      'First league goal · X',
      '100 career league goals',
      '2 league hat-tricks',
      'Scored a league hat-trick',
    ],
    [
      'リーグ初ゴール · X',
      'リーグ通算100ゴール',
      'リーグ戦ハットトリック2回',
      'リーグ戦でハットトリック達成',
    ],
    ['聯賽首球 · X', '聯賽生涯100球', '聯賽帽子戲法2次', '聯賽上演帽子戲法'],
  ]);
});
