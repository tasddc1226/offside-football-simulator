import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { API, ok } from './helpers.js';

// T-11-864b 가입 3일 안 홈 '오늘 할 3가지' 카드. 구단주는 출석 조회(onboarding)에 실려 와 새 요청이 없고, 비로그인 기기는 서버를
// 부르지 않고 기기에서 처음 본 때부터 3일이다. 닫으면 다시 보이지 않는다.
const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const until = new Date(Date.now() + 2 * 86_400_000).toISOString();

test('구단주: 끝낸 단계 표시 · 다음 단계 버튼, 홈 재방문에 출석 조회를 다시 부르지 않고, 닫으면 사라진다', async ({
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
        stamps: 1,
        streak: 1,
        bestStreak: 1,
        onboarding: { until, retire: true, team: false, ranked: false },
      }),
    );
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const card = page.locator('[data-home-onboard]');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-next', 'team');
  await expect(card.locator('[data-onboard-step="retire"]')).toHaveAttribute('data-done', '1');
  await expect(card.locator('[data-onboard-step="team"]')).toHaveAttribute('data-done', '0');
  await expect(card.locator('[data-act="onboard-go"]')).toHaveCount(1);
  await expect(card.locator('[data-act="onboard-go"]')).toHaveText('팀 만들기');
  await expect(card).toContainText('하루 할당량은 없어요');
  await expect(card).toContainText('2일 남음');
  expect(
    (await new AxeBuilder({ page }).include('[data-home-onboard]').analyze()).violations,
  ).toEqual([]);
  // 히어로 아래 맨 위로 올라와 화면을 밀지 않는다(시즌 게이지 · 출석 뒤, T-11-669).
  const heroBottom = (await page.locator('.hero-home').boundingBox())!;
  const cardBox = (await card.boundingBox())!;
  expect(cardBox.y).toBeGreaterThan(heroBottom.y + heroBottom.height);
  if (process.env.SHOT_DIR)
    await card.screenshot({ path: `${process.env.SHOT_DIR}/web-home-onboarding.png` });

  await page.locator('[data-act="dex"]').click();
  await page.locator('[data-act="home"]').first().click();
  await expect(card).toBeVisible();
  expect(attendance).toBe(1);

  await card.locator('[data-act="onboard-close"]').click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.locator('[data-act="new"]').first()).toBeVisible();
  await expect(page.locator('[data-home-onboard]')).toHaveCount(0);
});

test('비로그인 첫 방문: 서버를 부르지 않고 은퇴 단계부터, 버튼은 커리어 만들기로 간다', async ({
  page,
}) => {
  let attendance = 0;
  await page.route(`${API}/v1/attendance`, (r) => {
    attendance++;
    return r.fulfill(ok({ today, checkedIn: false, stamps: 0, streak: 0, bestStreak: 0 }));
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const card = page.locator('[data-home-onboard]');
  await expect(card).toHaveAttribute('data-next', 'retire');
  await expect(card.locator('[data-act="onboard-go"]')).toHaveText('커리어 시작');
  if (process.env.SHOT_DIR)
    await card.screenshot({ path: `${process.env.SHOT_DIR}/web-home-onboarding-guest.png` });
  expect(attendance).toBe(0);
  await card.locator('[data-act="onboard-go"]').click();
  await expect(page.locator('[data-home-onboard]')).toHaveCount(0);
});

test('구단주가 3단계를 다 했으면 다 했다는 줄만, 3일이 지났으면(onboarding 없음) 카드가 없다', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('ft_session', '1');
    localStorage.setItem('ft_owner', '1');
  });
  let done = true;
  await page.route(`${API}/v1/attendance`, (r) =>
    r.fulfill(
      ok({
        today,
        checkedIn: true,
        stamps: 1,
        streak: 1,
        bestStreak: 1,
        ...(done ? { onboarding: { until, retire: true, team: true, ranked: true } } : {}),
      }),
    ),
  );
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  const card = page.locator('[data-home-onboard]');
  await expect(card).toHaveAttribute('data-next', 'done');
  await expect(card.locator('[data-act="onboard-go"]')).toHaveCount(0);
  await expect(card).toContainText('3가지를 다 했어요');
  // 320px에서도 가로로 넘치지 않는다.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  if (process.env.SHOT_DIR)
    await card.screenshot({ path: `${process.env.SHOT_DIR}/web-home-onboarding-done-320.png` });
  done = false;
  await page.evaluate(() => localStorage.removeItem('ft_onboard'));
  await page.reload();
  await expect(page.locator('[data-act="new"]').first()).toBeVisible();
  await expect(page.locator('[data-home-onboard]')).toHaveCount(0);
});
