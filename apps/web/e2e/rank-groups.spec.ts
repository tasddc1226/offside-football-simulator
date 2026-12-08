import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { API, ok } from './helpers.js';

// T-11-864a 구간 · 루키 랭킹: 홈 '내 팀 순위' 줄은 출석 조회(teamGroup)에 실려 와 새 요청이 없고, 누르면 기록실 팀 랭킹을 그 탭으로
// 연다. 탭을 고르면 group 쿼리로 받고, 다시 홈에 와도 출석 조회는 메모로 한 번이다.
const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

test('홈 구간 순위 줄 → 루키 탭 랭킹, 탭 전환은 group 쿼리, 홈 재방문에 출석 조회를 다시 부르지 않는다', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('ft_session', '1');
    localStorage.setItem('ft_owner', '1');
  });
  let attendance = 0;
  await page.route(`${API}/v1/attendance`, (r) => {
    attendance++;
    return r.fulfill(
      ok({
        today,
        checkedIn: true,
        stamps: 3,
        streak: 3,
        bestStreak: 3,
        teamGroup: { season: 3, group: 'ovr90', rank: 41, rookie: 7 },
      }),
    );
  });
  const queries: string[] = [];
  await page.route(`${API}/v1/teams?*`, (route) => {
    const sp = new URL(route.request().url()).searchParams;
    queries.push(sp.toString());
    const group = sp.get('group');
    const items = [
      {
        rank: 1,
        teamId: 'tem_00000000-0000-4000-8000-000000000002',
        name: group === 'rookie' ? '새내기 FC' : '구간 1위 FC',
        manager: '감독',
        formation: '4-3-3',
        ovr: group === 'ovr95' ? 96 : 91,
        rating: 1180,
        record: { w: 5, d: 1, l: 2 },
        likes: 0,
        createdAt: '2026-12-02T00:00:00.000Z',
      },
    ];
    return route.fulfill(
      ok({
        season: 3,
        seasons: [{ id: 3, name: '시즌 3' }],
        sort: 'rating',
        page: 1,
        total: group === 'ovr100' ? 0 : 1,
        ...(group ? { group } : {}),
        items: group === 'ovr100' ? [] : items,
      }),
    );
  });
  await page.route(`${API}/v1/teams/divisions**`, (route) =>
    route.fulfill(
      ok({
        season: 3,
        bounds: [1050, 1200, 1400, 1700, 1800, 1900, 2000],
        guard: 30,
        counts: [1, 0, 0, 0, 0, 0, 0, 0],
        total: 1,
      }),
    ),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const row = page.locator('[data-act="home-team-rank"]');
  await expect(row).toContainText('OVR 90~94 구간 41위 · 루키 7위');
  await expect(row).toHaveAttribute('data-home-team-rank', 'ovr90');
  expect(
    (await new AxeBuilder({ page }).include('[data-act="home-team-rank"]').analyze()).violations,
  ).toEqual([]);
  if (process.env.SHOT_DIR)
    await row.screenshot({ path: `${process.env.SHOT_DIR}/web-home-team-rank.png` });

  await row.click();
  const list = page.locator('[data-team-ranking]');
  const tabs = list.locator('[data-rank-groups]');
  await expect(tabs.locator('[data-rank-group="rookie"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => queries.at(-1)).toBe('sort=rating&page=1&group=rookie');
  await expect(list.locator('[data-rank-team]')).toContainText('새내기 FC');
  // 구간 · 루키 탭을 고르면 디비전 탭은 숨긴다.
  await expect(list.locator('[data-rank-divisions]')).toHaveCount(0);
  await expect(list.locator('[data-rank-group-foot]')).toBeVisible();
  if (process.env.SHOT_DIR)
    await list.screenshot({ path: `${process.env.SHOT_DIR}/web-ranking-rookie.png` });

  await tabs.locator('[data-rank-group="ovr95"]').click();
  await expect.poll(() => queries.at(-1)).toBe('sort=rating&page=1&group=ovr95');
  await tabs.locator('[data-rank-group="ovr100"]').click();
  await expect(list).toContainText('이 구간에는 아직 팀이 없어요.');
  await tabs.locator('[data-rank-group="all"]').click();
  await expect.poll(() => queries.at(-1)).toBe('sort=rating&page=1');
  await expect(list.locator('[data-rank-divisions]')).toBeVisible();
  // 다른 정렬에는 구간 탭이 없다.
  await list.locator('[data-rank-sort="ovr"]').click();
  await expect(tabs).toHaveCount(0);
  // 같은 탭을 다시 골라도 메모로 다시 부르지 않는다.
  await list.locator('[data-rank-sort="rating"]').click();
  const before = queries.length;
  await tabs.locator('[data-rank-group="ovr95"]').click();
  await expect(list.locator('[data-rank-team]')).toHaveCount(1);
  expect(queries.length).toBe(before);

  await page.locator('[data-act="home"]').first().click();
  await expect(row).toBeVisible();
  expect(attendance).toBe(1);
});
