import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { resumeWithSave, settleBlock } from './helpers.js';

// 시즌 3 커리어 규칙(밸런스 bigMoments): 자격을 갖춘 큰 무대 장면은 일반 이벤트 확률이 0이어도 처음 한 번 나온다.
// 본 기록(flags.evSeen)이 화면 상태를 거쳐 저장까지 가야 다음 구간에 또 나오지 않는다.
const fixture = JSON.parse(
  readFileSync(
    new URL('../../../packages/game/src/__fixtures__/save-fw26.json', import.meta.url),
    'utf8',
  ),
);
const OTHERS = [
  'wc-road-1',
  'nat-parade',
  'cont-cup-eve',
  'oa-wildcard',
  'ucl-anthem',
  'cont-final-medal',
  'golden-boot',
  'testimonial',
  'club-wc',
];
const quiet = { eventRatePreseason: 0, eventRateSeason: 0 };
const save = (values: Record<string, number>) => ({
  ...fixture,
  phase: 1,
  injury: 0,
  chains: [],
  story: {},
  ballon: [{ year: fixture.year - 1, rank: 7 }],
  flags: {
    ...fixture.flags,
    evSeen: Object.fromEntries(OTHERS.map((id) => [id, { t: 0, n: 1 }])),
  },
  bal: { v: 1, values: { ...quiet, ...values } },
});

test('큰 무대 장면 보장을 켜면 발롱도르 시상식이 한 번 나오고 본 기록이 저장된다', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await resumeWithSave(page, save({ bigMoments: 1 }));
  await page.locator('[data-act="advance"]').click();
  await settleBlock(page);
  await page.locator('#sheet [data-sheet="0"]').click();
  await page.locator('[data-act="resume"]').click();
  const sheet = page.locator('#sheet');
  await expect(sheet).toContainText('7위');
  await sheet.locator('[data-choice="0"]').click();
  await expect(sheet).not.toContainText('7위');
  const flags = await page.evaluate(
    () =>
      (
        JSON.parse(localStorage.getItem('ft_save')!) as {
          flags: { lastEvent: string; evSeen: Record<string, { n: number }> };
        }
      ).flags,
  );
  expect(flags.lastEvent).toBe('ballon-gala');
  expect(flags.evSeen['ballon-gala']!.n).toBe(1);
});

test('끄면 자격이 있어도 추첨에 맡긴다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await resumeWithSave(page, save({}));
  await page.locator('[data-act="advance"]').click();
  await settleBlock(page);
  await page.locator('#sheet [data-sheet="0"]').click();
  await expect(page.locator('[data-act="advance"]')).toBeVisible();
  await expect(page.locator('[data-act="resume"]')).toHaveCount(0);
  const seen = await page.evaluate(
    () =>
      (JSON.parse(localStorage.getItem('ft_save')!) as { flags: { evSeen: object } }).flags.evSeen,
  );
  expect(seen).not.toHaveProperty('ballon-gala');
});
