import { describe, expect, it } from 'vitest';
import { resolveBalance } from './balance.js';
import { STARTER_HOME_FROM, STARTER_HOME_UNTIL, starterHomeOpen } from './starter-pack-rules.js';

// T-11-850 홈 스타터팩 카드 기간: 12-06 00:00 ~ 12-07 23:59 KST, 밸런스 starterHomeCard 0 끔 · 1 기간만 · 2 시작 뒤 계속.
describe('starterHomeOpen', () => {
  const before = '2026-12-05T14:59:59.999Z';
  const during = '2026-12-06T12:00:00.000Z';
  const after = '2026-12-08T03:00:00.000Z';

  it('기본값은 기간만 연다', () => {
    const mode = resolveBalance().starterHomeCard;
    expect(mode).toBe(1);
    expect(starterHomeOpen(before, mode)).toBe(false);
    expect(starterHomeOpen(STARTER_HOME_FROM, mode)).toBe(true);
    expect(starterHomeOpen(during, mode)).toBe(true);
    expect(starterHomeOpen(STARTER_HOME_UNTIL, mode)).toBe(false);
    expect(starterHomeOpen(after, mode)).toBe(false);
  });

  it('2면 시작 뒤 계속, 0이면 기간 안에서도 끈다', () => {
    expect(starterHomeOpen(before, 2)).toBe(false);
    expect(starterHomeOpen(after, 2)).toBe(true);
    expect(starterHomeOpen(during, 0)).toBe(false);
  });

  it('기간은 한국 시각 12-06 00:00부터 12-08 00:00 전까지다', () => {
    expect(STARTER_HOME_FROM).toBe(new Date('2026-12-06T00:00:00+09:00').toISOString());
    expect(STARTER_HOME_UNTIL).toBe(new Date('2026-12-08T00:00:00+09:00').toISOString());
  });
});
