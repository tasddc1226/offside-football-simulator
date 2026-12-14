// T-11-915 계약서 '지난 사인': 이 커리어에서 전에 그린 손 사인을 그대로 다시 쓴다(건의 vox_9d99).
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { resumeWithSave } from './helpers.js';

const fixture = JSON.parse(
  readFileSync(
    new URL('../../../packages/game/src/__fixtures__/save-fw26.json', import.meta.url),
    'utf8',
  ),
);
const save = {
  ...fixture,
  age: 31,
  contract: { years: 1, salary: 1000 },
  pending: { type: 'market', res: null, m: null },
};
const ink = {
  kind: 'ink',
  w: 300,
  h: 150,
  strokes: [[20, 100, 80, 40, 140, 110, 200, 30, 280, 90]],
};

test('전에 그린 손 사인이 있으면 지난 사인으로 바로 사인하고, 없으면 버튼이 없다', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await resumeWithSave(page, save);
  const option = page.locator('[data-opt]').filter({ hasText: '연장 계약' });
  await option.click();
  await expect(page.locator('[data-sign="name"]')).toBeVisible();
  await expect(page.locator('[data-sign="last"]')).toHaveCount(0);
  await page.locator('[data-sign="close"]').click();

  // 다른 커리어의 사인은 쓰지 않는다.
  await page.evaluate(
    (m) =>
      localStorage.setItem('ft_last_sign', JSON.stringify({ cid: 'other', club: 'x', mark: m })),
    ink,
  );
  await option.click();
  await expect(page.locator('[data-sign="last"]')).toHaveCount(0);
  await page.locator('[data-sign="close"]').click();

  await page.evaluate(
    ({ cid, m }) =>
      localStorage.setItem('ft_last_sign', JSON.stringify({ cid, club: 'x', mark: m })),
    { cid: save.cid, m: ink },
  );
  await option.click();
  const ok = page.locator('[data-sign="ok"]');
  await expect(ok).toBeDisabled();
  await page.locator('[data-sign="last"]').click();
  await expect(ok).toBeEnabled();
  await ok.click();
  await expect(page.locator('#sheet')).toBeHidden();
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('ft_last_sign')!));
  expect(kept.cid).toBe(save.cid);
  expect(kept.mark.kind).toBe('ink');
  expect(kept.mark.strokes).toHaveLength(1);
});
