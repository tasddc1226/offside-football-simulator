import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { resumeWithSave, retireFromMarket } from './helpers.js';

const fixture = JSON.parse(
  readFileSync(
    new URL('../../../packages/game/src/__fixtures__/save-fw26.json', import.meta.url),
    'utf8',
  ),
);

test('옛 진행 세이브의 재평가 로그를 가리며 능력치·훈련은 계속 보여 준다', async ({ page }) => {
  const reassessment = {
    t: '2029 프리시즌',
    text: '스카우트 재평가: 잠재력 S → A등급. 성장 곡선이 예상보다 일찍 꺾였다는 평가입니다.',
    kind: 'bad',
  };
  await resumeWithSave(page, {
    ...fixture,
    log: [reassessment, { t: '2029 프리시즌', text: '팀 훈련을 마쳤습니다.', kind: '' }],
    pending: null,
  });
  await expect(page.locator('.player')).not.toContainText('잠재력');
  await expect(page.getByText('팀 훈련을 마쳤습니다.', { exact: true })).toBeVisible();
  await expect(page.getByText(/스카우트 재평가/)).toHaveCount(0);
  await expect(page.locator('[data-train]').first()).toBeVisible();
  await page.locator('[data-tab="player"]').click();
  await expect(page.locator('[data-pot]')).toHaveText('잠재력 평가는 은퇴할 때 공개돼요.');
  // 표시 필터가 원본 로그를 삭제하지 않는다.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ft_save')!).log[0].text)).toBe(
    reassessment.text,
  );
});

test('옛 저장본의 첫 시즌 결산·재평가 notes에서 등급이 새지 않는다', async ({ page }) => {
  const rec = fixture.career[0];
  await resumeWithSave(page, {
    career: [rec],
    pending: {
      type: 'market',
      m: null,
      res: {
        rec,
        trophies: [],
        awards: [],
        notes: ['스카우트 재평가 · 잠재력 S → A', '군 복무 종료'],
        gala: [],
        tours: [],
        miles: [],
        titles: [],
      },
    },
  });
  const sheet = page.locator('#sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('군 복무 종료');
  await expect(sheet.locator('[data-scout-first]')).toHaveCount(0);
  await expect(sheet).not.toContainText('스카우트 재평가');
  await expect(sheet).not.toContainText('잠재력');
});

// T-11-935 재평가 줄은 언어와 상관없는 tag로 판정한다. 21세 줄은 숨기고 24세 줄은 등급 없이 안내만 보인다.
const END_NOTICE =
  '스카우트 재평가가 끝났어요. 실제 잠재력은 은퇴 때 공개되고, 그때 더 바뀔 수 있어요.';

test('tag 달린 재평가 로그는 21세는 숨기고 24세는 등급 없는 안내로 보인다', async ({ page }) => {
  await resumeWithSave(page, {
    ...fixture,
    log: [
      {
        t: '2029 프리시즌',
        text: 'スカウト再評価：ポテンシャル B → Aランク。遅咲きの才能という評価です。',
        kind: 'good',
        tag: 'rescoutEnd',
      },
      {
        t: '2026 프리시즌',
        text: '球探重新評估：潛力 C~A → B~A級。',
        kind: 'good',
        tag: 'rescout',
      },
      { t: '2026 프리시즌', text: '팀 훈련을 마쳤습니다.', kind: '' },
    ],
    pending: null,
  });
  await expect(page.getByText(END_NOTICE, { exact: true })).toBeVisible();
  await expect(page.getByText(/ランク|級/)).toHaveCount(0);
  await expect(page.getByText('팀 훈련을 마쳤습니다.', { exact: true })).toBeVisible();
  if (process.env.SHOT_DIR) {
    await page.getByText(END_NOTICE, { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.SHOT_DIR}/feed-rescout-end.png` });
  }
});

test('마지막 재평가 시즌의 결산에는 등급 없이 안내 한 줄이 붙는다', async ({ page }) => {
  const rec = fixture.career[0];
  await resumeWithSave(page, {
    career: [rec],
    pending: {
      type: 'market',
      m: null,
      res: {
        rec,
        trophies: [],
        awards: [],
        notes: ['군 복무 종료'],
        gala: [],
        tours: [],
        miles: [],
        titles: [],
        rescoutEnd: true,
      },
    },
  });
  const sheet = page.locator('#sheet');
  await expect(sheet).toContainText(`군 복무 종료 · ${END_NOTICE}`);
  await expect(sheet).not.toContainText('등급');
  if (process.env.SHOT_DIR)
    await sheet.screenshot({ path: `${process.env.SHOT_DIR}/season-rescout-end.png` });
});

test('은퇴 기록은 재접속 후 기록실에서도 같은 잠재력과 최고 OVR을 표시한다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await retireFromMarket(page, 34);
  const original = await page.locator('[data-legend-pot]').innerText();
  await page.evaluate(() => localStorage.removeItem('ft_save'));
  await page.reload();
  await page.locator('.main-nav [data-act="owner"]').click();
  await page.locator('[data-act="open-owner-players"]').click();
  await page.locator('[data-my-player]').first().click();
  expect(await page.locator('[data-legend-pot]').innerText()).toBe(original);
});

test('잠재력이 기록되지 않은 옛 은퇴 선수는 평가 카드를 만들지 않는다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await retireFromMarket(page, 34);
  await page.evaluate(() => {
    const entries = JSON.parse(localStorage.getItem('ft_hof')!);
    delete entries[0].pot;
    localStorage.setItem('ft_hof', JSON.stringify(entries));
    localStorage.removeItem('ft_save');
  });
  await page.reload();
  await page.locator('.main-nav [data-act="owner"]').click();
  await page.locator('[data-act="open-owner-players"]').click();
  await page.locator('[data-my-player]').first().click();
  await expect(page.locator('[data-credit="player"]')).toBeVisible();
  await expect(page.locator('[data-legend-pot]')).toHaveCount(0);
});
