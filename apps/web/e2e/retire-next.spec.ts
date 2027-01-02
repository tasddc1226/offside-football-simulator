import { test, expect, type Page } from '@playwright/test';
import { API, resumeWithSave } from './helpers.js';

// T-11-856 · T-11-996 은퇴 화면 '다음 선수'. 서버 최신 밸런스 nextRunExpShare가 0보다 크면 두 번째 은퇴부터
// 아래 고정 줄에 '다음 선수'를 두고, 누르면 방금 선수의 조건으로 후보 카드 단계를 바로 연다. 첫 은퇴는 그 버튼이 없다.
const PROFILE_ID = 'e2e-next-0';

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function stub(page: Page, o: { share?: number; profile?: string }) {
  const calls = { profile: 0 };
  if (o.share !== undefined)
    await page.route(`${API}/v1/balance`, (r) =>
      r.fulfill(
        json({
          data: {
            version: 11,
            // T-11-898 팀 다리 카드는 retire-team-bridge.spec이 따로 본다.
            values: { nextRunExpShare: o.share, retireTeamBridge: 0 },
            activatedAt: '2026-11-30T00:00:00.000Z',
          },
        }),
      ),
    );
  await page.route(`${API}/v1/profile`, (r) => {
    calls.profile++;
    if (!o.profile)
      return r.fulfill(
        json({ error: { code: 'UNAUTHENTICATED', message: '세션 없음', retryable: false } }, 401),
      );
    return r.fulfill(
      json({
        data: {
          id: o.profile,
          linked: { google: false, toss: false, apple: false },
          googleEmailMasked: null,
          recoveryCodeIssuedAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          nickname: null,
        },
      }),
    );
  });
  await page.route(/\/v1\/careers\/[^/]+\/(seasons\/\d+|retirement)$/, (r) =>
    r.fulfill(json({ data: {} })),
  );
  return calls;
}

/** 센터백 · 주력 수비·피지컬 선수로 이적 시장에서 바로 은퇴한다. 30세 이상이면 공유 바가 붙는다. */
async function retire(
  page: Page,
  age = 34,
  patch: Record<string, unknown> = {},
  { first = false } = {},
) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  if (!first)
    await page.addInitScript(() => {
      // 앞서 은퇴한 선수 한 명(이번이 두 번째 은퇴). 화면을 다시 열어도 덮어쓰지 않는다.
      if (!localStorage.getItem('ft_hof'))
        localStorage.setItem(
          'ft_hof',
          JSON.stringify([
            {
              id: 'e2e-old',
              name: '앞선 선수',
              pos: 'DF',
              score: 10,
              apps: 1,
              goals: 0,
              assists: 0,
            },
          ]),
        );
    });
  await resumeWithSave(page, {
    pending: { type: 'market', res: null, m: null },
    age,
    pos: 'DF',
    dpos: 'CB',
    focus: ['def', 'phy'],
    ...patch,
  });
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: '은퇴하기' }).click();
  await sheet.getByRole('button', { name: '은퇴한다' }).click();
  await expect(page.locator('[data-credit="player"]')).toBeVisible();
}

const nextBtn = (page: Page) => page.locator('[data-act="next-run"]');

async function noOverflow(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(0);
}

test('꺼짐(기본): 서버 값을 못 받으면 두 번째 은퇴도 지금 화면(공유 바의 홈 버튼)이다', async ({
  page,
}) => {
  const calls = await stub(page, { profile: PROFILE_ID });
  await retire(page);
  const atRetire = calls.profile;
  await expect(page.locator('[data-act="share-home"]')).toBeVisible();
  await page.waitForTimeout(800);
  await expect(nextBtn(page)).toHaveCount(0);
  // 은퇴 업로드 큐의 세션 확인(outbox.ts) 한 번 말고는 묻지 않는다.
  expect(calls.profile - atRetire).toBeLessThanOrEqual(1);
});

test('스위치 0이면 두 번째 은퇴도 지금 화면이다', async ({ page }) => {
  await stub(page, { share: 0, profile: PROFILE_ID });
  await retire(page);
  await page.waitForTimeout(800);
  await expect(nextBtn(page)).toHaveCount(0);
});

test('첫 은퇴는 다음 선수 버튼이 없다(공유 바의 홈 버튼 그대로)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stub(page, { share: 0.5, profile: PROFILE_ID });
  await retire(page, 34, {}, { first: true });
  await expect(page.locator('[data-act="share-home"]')).toBeVisible();
  await page.waitForTimeout(800);
  await expect(nextBtn(page)).toHaveCount(0);
  await expect(page.locator('[data-act="my-club"]')).toBeAttached();
  await page.screenshot({ path: test.info().outputPath('retire-first-390.png') });
});

test('세션이 없어도 두 번째 은퇴면 다음 선수가 있다', async ({ page }) => {
  await stub(page, { share: 0.5 });
  await retire(page);
  await expect(nextBtn(page)).toBeVisible();
});

for (const width of [320, 390]) {
  test(`두 번째 은퇴(${width}px): 공유 바의 홈 자리에 다음 선수, 공유 버튼은 그대로이고 가로로 넘치지 않는다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await stub(page, { share: 0.5, profile: PROFILE_ID });
    await retire(page);
    const bar = page.locator('[data-share="bar"]');
    await expect(bar.locator('[data-act="next-run"]')).toBeVisible();
    await expect(bar.locator('[data-act="share-home"]')).toHaveCount(0);
    const share = bar.locator('[data-act="share-career"]');
    await expect(share).toBeVisible();
    // 공유 버튼을 줄이지 않는다(두 버튼이 같은 폭).
    const [nw, sw] = await Promise.all([
      nextBtn(page).evaluate((el) => el.getBoundingClientRect().width),
      share.evaluate((el) => el.getBoundingClientRect().width),
    ]);
    expect(Math.abs(nw - sw)).toBeLessThanOrEqual(1);
    // 크레딧 끝의 새 커리어는 그대로고 내 구단 만들기는 첫 은퇴에만 있다.
    await expect(page.locator('[data-act="new"]')).toBeAttached();
    await expect(page.locator('[data-act="my-club"]')).toHaveCount(0);
    await noOverflow(page);
    await page.screenshot({ path: test.info().outputPath(`retire-next-${width}.png`) });
  });
}

test('두 번째 은퇴: 공유 바가 없는 짧은 커리어도 아래 고정 줄에 다음 선수만 둔다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await stub(page, { share: 0.5, profile: PROFILE_ID });
  await retire(page, 25);
  await expect(page.locator('[data-share="bar"]')).toHaveCount(0);
  await expect(page.locator('[data-retire-next="bar"] [data-act="next-run"]')).toBeVisible();
  await noOverflow(page);
});

test('두 번째 은퇴 원탭: 같은 조건으로 후보 카드 단계가 바로 열리고, 그 조건으로 시작한다', async ({
  page,
}) => {
  await stub(page, { share: 0.5, profile: PROFILE_ID });
  await retire(page);
  await nextBtn(page).click();
  const sheet = page.locator('#sheet');
  await expect(sheet).toContainText('주력');
  await sheet.getByRole('button', { name: '이 조건으로 후보 보기' }).click();
  // 포지션 · 주력 단계를 건너뛰고 후보 카드가 바로 나온다.
  await expect(page.locator('[data-cand="0"]')).toBeVisible();
  await page.locator('[data-cand="0"]').click();
  await page.locator('[data-act="start"]').click();
  await expect(page.locator('.player h1')).toBeVisible();
  const g = await page.evaluate(() => JSON.parse(localStorage.getItem('ft_save')!));
  expect(g.retired).toBeFalsy();
  expect(g.pos).toBe('DF');
  expect(g.dpos).toBe('CB');
  expect([...g.focus].sort()).toEqual(['def', 'phy']);
});

test('두 번째 은퇴: 다른 포지션으로는 지금 만들기 첫 단계를 연다', async ({ page }) => {
  await stub(page, { share: 0.5, profile: PROFILE_ID });
  await retire(page);
  await nextBtn(page).click();
  await page.locator('#sheet').getByRole('button', { name: '다른 포지션으로' }).click();
  await expect(page.locator('.cw-steps')).toBeVisible();
  await expect(page.locator('[data-cand="0"]')).toHaveCount(0);
});

test('두 번째 은퇴: 주력을 남기지 않은 옛 커리어면 시트 없이 만들기 첫 단계로 간다', async ({
  page,
}) => {
  await stub(page, { share: 0.5, profile: PROFILE_ID });
  await retire(page, 34, { focus: null });
  await nextBtn(page).click();
  await expect(page.locator('.cw-steps')).toBeVisible();
  await expect(
    page.locator('#sheet').getByRole('button', { name: '이 조건으로 후보 보기' }),
  ).toHaveCount(0);
});

test('두 번째 은퇴 원탭: 세부 포지션이 없던 선수도 주력은 그대로 두고 지금 세부 포지션 기본값으로 시작한다', async ({
  page,
}) => {
  await stub(page, { share: 0.5, profile: PROFILE_ID });
  await retire(page, 34, { pos: 'FW', dpos: null, focus: ['phy', 'def'] });
  await nextBtn(page).click();
  await page.locator('#sheet').getByRole('button', { name: '이 조건으로 후보 보기' }).click();
  await page.locator('[data-cand="0"]').click();
  await page.locator('[data-act="start"]').click();
  await expect(page.locator('.player h1')).toBeVisible();
  const g = await page.evaluate(() => JSON.parse(localStorage.getItem('ft_save')!));
  expect(g.pos).toBe('FW');
  expect([...g.focus].sort()).toEqual(['def', 'phy']);
});
