// T-11-1005 이야기로 보는 시즌 결산: 결산 화면에서 열고, 끝까지 넘기고, 공유 카드 · 반응 · 요청 횟수를 확인한다.
import { test, expect, type Page } from '@playwright/test';
import type { SeasonRecap } from '@offside/contracts';
import { storyRecap } from '@offside/app-core/__fixtures__/seasonStory';
import { API, ok, fail } from './helpers.js';
import { archiveFixture } from './fixtures/owner-archive.js';

async function openRecap(page: Page, recap: SeasonRecap) {
  const calls = { recap: 0 };
  await page.addInitScript(() => localStorage.setItem('ft_session', '1'));
  await page.route(`${API}/v1/**`, (r) => r.fulfill(fail(503, 'UNAVAILABLE', 'unavailable')));
  await page.route(`${API}/v1/profile`, (r) =>
    r.fulfill(
      ok({
        id: 'story-test',
        linked: { google: true },
        nickname: '기록테스트',
        googleEmailMasked: 'a***@example.com',
        recoveryCodeIssuedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    ),
  );
  const line = archiveFixture.owner.seasons[0]!;
  await page.route(`${API}/v1/owner/archive`, (r) =>
    r.fulfill(
      ok({
        ...archiveFixture,
        owner: {
          ...archiveFixture.owner,
          seasons: [{ ...line, season: 2, name: '시즌 2', closed: true }],
          cupHonors: [],
        },
        honors: [],
      }),
    ),
  );
  await page.route(`${API}/v1/owner/season-recap?season=2`, (r) => {
    calls.recap++;
    return r.fulfill(ok({ season: 2, status: 'ready', honors: [], recap }));
  });
  // 라커룸 칸은 옆으로 움직여서, 움직임을 줄인 상태로 누른다.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="open-owner-hall"]').click();
  await page.locator('[data-room-zone="0"]').click();
  return calls;
}
const story = (page: Page) => page.locator('[data-season-story]');
const next = (page: Page) => page.locator('[data-act="story-next"]').click();

test('결산 이야기를 끝까지 넘기고 반응을 남긴다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const calls = await openRecap(page, storyRecap());
  await page.locator('[data-act="story-open"]').click();
  await expect(story(page)).toHaveAttribute('data-season-story', 'open');
  await expect(page.locator('[data-story-led] strong')).toHaveText('2,230만');
  await page.keyboard.press('ArrowRight');
  await expect(story(page)).toHaveAttribute('data-season-story', 'mine');
  await next(page);

  // 퀴즈: 답하기 전에는 넘어가지 않고, 고르면 정답을 보여 준다.
  await page.locator('[data-quiz="238"]').click();
  await expect(page.locator('[data-quiz-result]')).toHaveText('정답은 360골이에요.');
  await next(page);
  await expect(page.locator('[data-story-page="goal"]')).toContainText('이태오');

  const seen = [];
  while (await page.locator('[data-act="story-next"]').isVisible()) {
    await next(page);
    seen.push(await story(page).getAttribute('data-season-story'));
  }
  expect(seen).toEqual([
    'fulltime',
    'squad',
    'team',
    'position',
    'rank',
    'kind',
    'champ',
    'cards',
    'next',
  ]);
  await page.locator('[data-react="fun"]').click();
  await expect(page.locator('.ask [role=status]')).toHaveText('알려줘서 고마워요.');

  // 닫았다 다시 열어도 결산을 다시 부르지 않고, 고른 답이 남는다.
  await page.locator('[data-act="story-close"]').click();
  await expect(story(page)).toHaveCount(0);
  await page.locator('[data-act="story-open"]').click();
  await expect(story(page)).toHaveAttribute('data-season-story', 'open');
  expect(await page.evaluate(() => localStorage.getItem('ft_story_react_s2'))).toContain('fun');
  await page.keyboard.press('Escape');
  await expect(story(page)).toHaveCount(0);
  expect(calls.recap).toBe(1);
});

test('공유 카드는 이름 없이 시작하고 고른 크기의 이미지로 저장한다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openRecap(page, storyRecap());
  await page.locator('[data-act="story-open"]').click();
  for (const key of ['mine', 'quiz']) {
    await next(page);
    await expect(story(page)).toHaveAttribute('data-season-story', key);
  }
  await next(page); // 정답 보기
  await next(page);
  await page.locator('[data-act="story-card"]').click();
  const studio = page.locator('[data-story-sheet] [data-story-share]');
  await expect(studio).toHaveAttribute('data-ready', 'scorer-story-false');
  await studio.locator('[data-shape="feed"]').click();
  await expect(studio).toHaveAttribute('data-ready', 'scorer-feed-false');
  expect(
    await studio.locator('canvas').evaluate((c: HTMLCanvasElement) => [c.width, c.height]),
  ).toEqual([1080, 1350]);
  await studio.getByRole('checkbox').check();
  await expect(studio).toHaveAttribute('data-ready', 'scorer-feed-true');
  await studio.locator('[data-card="time"]').click();
  await expect(studio).toHaveAttribute('data-ready', 'time-feed-true');
  // 이름이 없는 카드에는 이름 넣기가 없다.
  await expect(studio.getByRole('checkbox')).toHaveCount(0);
  const download = page.waitForEvent('download');
  await studio.locator('[data-act="story-share"]').click();
  expect((await download).suggestedFilename()).toBe('offside-recap-s2-time-feed.jpg');
  await page.locator('[data-act="story-sheet-close"]').click();
  await expect(story(page)).toHaveAttribute('data-season-story', 'goal');
});

test('집계가 없는 결산에는 이야기 버튼이 없다', async ({ page }) => {
  const recap = storyRecap();
  delete recap.story;
  await openRecap(page, recap);
  await expect(page.locator('[data-recap]')).toBeVisible();
  await expect(page.locator('[data-act="story-open"]')).toHaveCount(0);
});
