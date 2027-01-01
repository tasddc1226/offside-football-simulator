import { expect, test, type Page } from '@playwright/test';
import { API, ok } from './helpers.js';

// T-11-1007 컵 화면을 열 때 내 상태(/me)를 한 번만 묻는다. 서버가 'current'를 내 구간으로 풀어 줘도 다시 묻지 않는다.
const cup = (id: string, division: string | null) => ({
  id,
  season: 2,
  edition: 3,
  division,
  ovrMax: division === 'junior' ? 70 : null,
  opensAt: '2026-11-02T12:10:00.000Z',
  closesAt: '2026-11-05T15:00:00.000Z',
  drawAt: '2026-11-06T03:00:00.000Z',
  rounds: [
    { round: 'g1', at: '2026-11-06T12:00:00.000Z', lockAt: '2026-11-06T11:00:00.000Z' },
    { round: 'f', at: '2026-11-11T12:00:00.000Z', lockAt: '2026-11-11T11:00:00.000Z' },
  ],
  capacity: 128,
  minFilled: 8,
});

async function open(page: Page, mine: string) {
  await page.clock.setFixedTime(new Date('2026-11-03T03:00:00.000Z'));
  const hits: string[] = [];
  const divisions = [
    { id: 's2-3-junior', division: 'junior', ovrMax: 70, entries: 3, phase: 'open' },
    { id: 's2-3-master', division: 'master', ovrMax: null, entries: 3, phase: 'open' },
  ];
  await page.route(`${API}/**`, (r) => {
    const path = new URL(r.request().url()).pathname;
    if (/^\/v1\/cups\/(current|s2-3-\w+)(\/me)?$/.test(path)) hits.push(path);
    const of = (id: string) => ({
      cup: cup(id, id.endsWith('junior') ? 'junior' : 'master'),
      phase: 'open',
      entries: 3,
      teams: [],
      groups: [],
      matches: [],
      championTeamId: null,
      divisions,
    });
    const me = (id: string) => ({
      cupId: id,
      entry: null,
      eligibility: { ok: true, reason: null, filled: 11 },
      next: null,
      nextOdds: null,
      locked: false,
      rerolls: 0,
      ovr: 65,
    });
    const id = /^\/v1\/cups\/(s2-3-\w+)/.exec(path)?.[1];
    const data =
      path === '/v1/profile'
        ? {
            id: 'u1',
            linked: { google: true, apple: false },
            googleEmailMasked: 'u***@example.com',
            recoveryCodeIssuedAt: null,
            createdAt: '2026-01-01T00:00:00.000Z',
          }
        : path === '/v1/cups/home'
          ? {
              cup: cup('s2-3-master', 'master'),
              phase: 'open',
              entries: 3,
              teamCount: 3,
              round: null,
              championName: null,
              champion: null,
            }
          : path === '/v1/cups/current'
            ? of('s2-3-master')
            : path === '/v1/cups/current/me'
              ? me(mine)
              : id && path === `/v1/cups/${id}`
                ? of(id)
                : id && path === `/v1/cups/${id}/me`
                  ? me(id)
                  : null;
    return data ? r.fulfill(ok(data)) : r.fulfill({ status: 503, body: '' });
  });
  await page.goto('/');
  await page.locator('[data-act="cup-open"]').click();
  await expect(page.locator('[data-act="cup-enter"]')).toBeVisible();
  return hits;
}
const active = (page: Page, division: string) =>
  expect(page.locator(`[data-cup-division="${division}"]`)).toHaveAttribute('aria-pressed', 'true');

test('내 구간이 처음 연 대회와 같으면 대회와 내 상태를 한 번씩만 받는다', async ({ page }) => {
  const hits = await open(page, 's2-3-master');
  await active(page, 'master');
  await page.waitForTimeout(500);
  expect(hits.sort()).toEqual(['/v1/cups/current', '/v1/cups/current/me']);
});

test('내 구간이 다르면 그 대회만 더 받고, 구간을 바꾸면 그 구간의 내 상태를 한 번 받는다', async ({
  page,
}) => {
  const hits = await open(page, 's2-3-junior');
  await active(page, 'junior');
  await page.waitForTimeout(500);
  expect(hits.splice(0).sort()).toEqual([
    '/v1/cups/current',
    '/v1/cups/current/me',
    '/v1/cups/s2-3-junior',
  ]);
  await page.locator('[data-cup-division="master"]').click();
  await active(page, 'master');
  await page.waitForTimeout(500);
  expect(hits.sort()).toEqual(['/v1/cups/s2-3-master', '/v1/cups/s2-3-master/me']);
});
