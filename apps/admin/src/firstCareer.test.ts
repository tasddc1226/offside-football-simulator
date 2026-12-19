import { expect, it } from 'vitest';
import { firstCareer, platforms } from './firstCareer.ts';
const values = new Map<string, number>();
for (const dim of platforms)
  for (const [i, n] of [100, 80, 60, 30, 25, 20].entries()) {
    values.set('first_build_' + i + '|' + dim, dim === 'android' && i > 0 ? 0 : n);
    if (i < 4) values.set('first_run_' + i + '|' + dim, n);
  }
const index = new Map([['day', values]]);
it('uses stage users, not independent event totals or the previous rate', () => {
  const f = firstCareer(index, 'day', 'first_run', 'all')!;
  expect(f.base).toBe(300);
  expect(f.done).toBe(90);
  expect(f.steps[2]).toMatchObject({ lost: 60, rate: 0.75, share: 0.6 });
  expect(f.largest).toBe(f.steps[3]);
});
it('starts detail at observed position screen and preserves missingness', () => {
  expect(firstCareer(index, 'day', 'first_build', 'web')?.base).toBe(80);
  expect(firstCareer(index, 'day', 'first_build', 'android')).toMatchObject({
    first: 100,
    base: 0,
    largest: null,
  });
  expect(firstCareer(index, 'missing', 'first_run', 'all')).toBeNull();
  const partial = new Map(values);
  partial.delete('first_run_2|ios');
  expect(firstCareer(new Map([['day', partial]]), 'day', 'first_run', 'all')).toBeNull();
});
