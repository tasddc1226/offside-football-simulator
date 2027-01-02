import { test, expect } from '@playwright/test';
import { resumeWithSave, startCareer } from './helpers.js';

// T-11-218 능력치 육각형은 선수 탭에, 훈련은 시즌 탭의 버튼 9개로 고른다(T-11-200의 육각형 이동을 되돌림).
// T-11-219 시즌 탭은 아이콘으로 버튼 보기·육각형 보기를 바꿔 본다(기본은 버튼).
test('선수 탭에 육각형이 있고 시즌 탭은 훈련 버튼으로 고른다', async ({ page }) => {
  await startCareer(page);

  await expect(page.locator('[data-prep] svg.radar')).toHaveCount(0);
  await expect(page.locator('[data-prep] .train [data-train]')).toHaveCount(9);
  await page.locator('[data-train="pas"]').click();
  await expect(page.locator('[data-train="pas"]')).toHaveAttribute('aria-pressed', 'true');

  // T-11-219 자기 투자는 칸을 늘 보여 주고 한 번 눌러 고른다. 고른 투자의 설명은 아래 칸에.
  // T-11-221 '투자 안 함' 칸은 없애고, 고른 뒤에 설명 칸의 '선택 해제'로 되돌린다.
  const invest = page.locator('.invest-grid button');
  await expect(invest).toHaveCount(4);
  await page.locator('[data-invest="mental"]').click();
  await expect(page.locator('[data-invest="mental"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-invest-help]')).toContainText('멘탈 코칭');
  await page.locator('[data-invest="none"]').click();
  await expect(page.locator('[data-invest-help]')).toContainText('자금을 쓰지 않아요');

  // T-11-219 시즌 탭 훈련 방향은 아이콘으로 육각형 보기로 바꿀 수 있다. 축이 능력치 훈련, 아래 3개가 나머지 훈련이다.
  await page.locator('[data-train-view="radar"]').click();
  await expect(page.locator('[data-prep] svg.radar')).toHaveCount(1);
  await expect(page.locator('[data-prep] .tr-axis')).toHaveCount(6);
  await expect(page.locator('[data-prep] .train [data-train]')).toHaveCount(3);
  await page.locator('.tr-axis[data-train="sho"]').click();
  await expect(page.locator('.tr-axis[data-train="sho"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-train-view="buttons"]').click();
  await expect(page.locator('[data-prep] svg.radar')).toHaveCount(0);
  await expect(page.locator('[data-train="sho"]')).toHaveAttribute('aria-pressed', 'true');

  await page.locator('[data-tab="player"]').click();
  const radar = page.locator('svg.radar');
  await expect(radar).toBeVisible();
  await expect(radar.locator('polygon.rd-now')).toHaveCount(1);
});

test('T-11-1022 거의 안 오르는 특훈은 비용 옆에 알리고 좁은 화면에서도 잘리지 않는다', async ({
  page,
}) => {
  await resumeWithSave(page, {
    trait: 'star',
    age: 31,
    pot: 40,
    bloom: 0,
    money: 5_000_000,
    contract: { years: 2, salary: 1_234_500 },
  });
  const weak = page.locator('[data-invest="weak"]');
  const note = weak.locator('[data-invest-note]');
  await expect(weak.locator('.iv-cost')).toBeVisible();
  await expect(note).toHaveText('거의 안 올라요');
  // 컨디션 · 사기 투자에는 붙지 않는다.
  await expect(page.locator('[data-invest-note]')).toHaveCount(2);
  for (const width of [320, 360, 1180]) {
    await page.setViewportSize({ width, height: 780 });
    const [card, text] = [(await weak.boundingBox())!, (await note.boundingBox())!];
    expect(text.x + text.width).toBeLessThanOrEqual(card.x + card.width);
    expect(text.y + text.height).toBeLessThanOrEqual(card.y + card.height);
    expect(await weak.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await weak.click();
  const help = page.locator('[data-invest-help]');
  await expect(help).toContainText('오르지 않을 가능성이 커요');
  await expect(help).not.toContainText('▲');
  // 31세는 잠재력 강화를 할 수 없다.
  await expect(help).not.toContainText('잠재력 강화');

  await page.locator('[data-tab="player"]').click();
  await expect(page.locator('[data-prime]')).toContainText('성장이 다시 빨라지지는 않아요');
});

test('T-11-1022 잘 오르는 특훈에는 알림이 없다', async ({ page }) => {
  await resumeWithSave(page, { money: 5_000_000, pot: 99 });
  await expect(page.locator('[data-invest="weak"] .iv-cost')).toBeVisible();
  await expect(page.locator('[data-invest-note]')).toHaveCount(0);
});
