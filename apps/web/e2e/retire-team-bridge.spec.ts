import { test, expect, type Page } from '@playwright/test';
import { API, resumeWithSave } from './helpers.js';

// T-11-898 은퇴 화면 → 팀 다리(밸런스 retireTeamBridge, 기본 켬). 이번 시즌 팀이 없는 사람의 은퇴 첫 화면에 '이 선수로 내 팀 만들기'
// 카드를 두고, 은퇴 1~3회에는 '다음 선수' 버튼(두 번째 은퇴부터)보다 먼저 보인다. 판정 규칙은 app-core retireTeamBridge.test.ts가 고정한다.
const PROFILE_ID = 'e2e-next-0';

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

async function stub(
  page: Page,
  o: {
    bridge?: number;
    google?: boolean;
    team?: boolean;
    nextShare?: number;
    state?: { google: boolean };
  },
) {
  const calls = { ownerTeam: 0 };
  await page.route(`${API}/v1/balance`, (r) =>
    r.fulfill(
      json({
        data: {
          version: 12,
          values: {
            nextRunExpShare: o.nextShare ?? 0.5,
            ...(o.bridge === undefined ? {} : { retireTeamBridge: o.bridge }),
          },
          activatedAt: '2026-12-10T00:00:00.000Z',
        },
      }),
    ),
  );
  await page.route(`${API}/v1/profile`, (r) =>
    r.fulfill(
      json({
        data: {
          id: PROFILE_ID,
          linked: { google: !!(o.state?.google ?? o.google), toss: false, apple: false },
          googleEmailMasked: (o.state?.google ?? o.google) ? 'e***@example.com' : null,
          recoveryCodeIssuedAt: null,
          createdAt: '2026-12-01T00:00:00.000Z',
          nickname: null,
        },
      }),
    ),
  );
  await page.route(/\/v1\/owner-team(\?.*)?$/, (r) => {
    calls.ownerTeam++;
    return r.fulfill(
      json({
        data: {
          season: 3,
          current: 3,
          cupSeason: null,
          seasons: [],
          team: o.team
            ? {
                id: 'tm_e2e',
                season: 3,
                name: 'E2E FC',
                manager: '',
                formation: '4-4-2',
                slots: Array(11).fill(null),
                filled: 0,
                ovr: 50,
                createdAt: '2026-12-01T00:00:00.000Z',
                updatedAt: '2026-12-01T00:00:00.000Z',
              }
            : null,
          players: [],
          lastManager: null,
          matchesLeft: 10,
          matchesPerDay: 10,
        },
      }),
    );
  });
  await page.route(/\/v1\/careers\/[^/]+\/(seasons\/\d+|retirement)$/, (r) =>
    r.fulfill(json({ data: {} })),
  );
  return calls;
}

async function retire(page: Page, { first = false } = {}) {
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
    age: 34,
    pos: 'DF',
    dpos: 'CB',
    focus: ['def', 'phy'],
  });
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: '은퇴하기' }).click();
  await sheet.getByRole('button', { name: '은퇴한다' }).click();
  await expect(page.locator('[data-credit="player"]')).toBeVisible();
}

const card = (page: Page) => page.locator('[data-retire-bridge]');

test('로그인하지 않은 두 번째 은퇴: 첫 화면에 로그인 카드가 먼저 오고 아래 다음 선수는 숨긴다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls = await stub(page, {});
  await retire(page);
  await expect(card(page)).toHaveAttribute('data-retire-bridge', 'login');
  await expect(card(page)).toBeInViewport();
  await expect(card(page).getByRole('heading')).toHaveText('이 선수로 내 팀 만들기');
  await expect(card(page).locator('[data-act="bridge-login"]')).toBeVisible();
  // 다음 선수를 받는 사람이라도 이번에는 카드가 먼저다. 카드 안 글자 버튼으로 같은 길을 둔다.
  await page.waitForTimeout(600);
  await expect(page.locator('[data-act="next-run"]')).toHaveCount(0);
  await expect(card(page).locator('[data-act="bridge-next"]')).toBeVisible();
  await expect(page.locator('[data-act="share-home"]')).toBeVisible();
  // 로그인하지 않은 사람은 내 팀을 묻지 않는다.
  expect(calls.ownerTeam).toBe(0);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(0);
  await page.screenshot({ path: test.info().outputPath('retire-bridge-login-390.png') });
});

test('로그인하지 않은 첫 은퇴: 카드만 있고 다음 선수 길은 없다', async ({ page }) => {
  await stub(page, {});
  await retire(page, { first: true });
  await expect(card(page)).toHaveAttribute('data-retire-bridge', 'login');
  await page.waitForTimeout(600);
  await expect(page.locator('[data-act="next-run"]')).toHaveCount(0);
  await expect(card(page).locator('[data-act="bridge-next"]')).toHaveCount(0);
});

test('로그인을 마치면 은퇴 선수 상세가 아니라 내 팀 만들기 화면으로 간다', async ({ page }) => {
  const state = { google: false };
  await stub(page, { state });
  // 구글 로그인은 바로 성공해 앱의 OAuth 복귀 주소로 돌아온 것처럼 한다(share-career.spec과 같은 방법).
  await page.route(`${API}/v1/auth/google/start`, (r) => {
    state.google = true;
    return r.fulfill({
      status: 302,
      headers: { location: `${new URL(page.url()).origin}/settings?google=linked` },
    });
  });
  await retire(page);
  await card(page).locator('[data-act="bridge-login"]').click();
  await expect(page.getByText('구글 계정을 연결했어요.')).toBeVisible();
  await expect(page.locator('[data-team-pitch]').first()).toBeVisible();
  await expect(page.locator('[data-credit="player"]')).toHaveCount(0);
});

test('로그인했고 이번 시즌 팀이 없으면 내 팀 만들기 버튼으로 팀 화면에 간다', async ({ page }) => {
  const calls = await stub(page, { google: true, team: false });
  await retire(page);
  await expect(card(page)).toHaveAttribute('data-retire-bridge', 'team');
  await card(page).locator('[data-act="bridge-team"]').click();
  await expect(card(page)).toHaveCount(0);
  // 1분 메모라 은퇴 화면과 팀 화면이 같은 조회를 나눠 쓴다.
  expect(calls.ownerTeam).toBe(1);
});

test('계정 확인이 늦어도 다음 선수가 먼저 보였다가 카드에 밀려 사라지지 않는다', async ({
  page,
}) => {
  await stub(page, {});
  await page.route(`${API}/v1/profile`, async (r) => {
    await new Promise((done) => setTimeout(done, 4000));
    await r.fallback();
  });
  await retire(page);
  // 확인이 끝나기 전에는 버튼을 정하지 않는다.
  await page.waitForTimeout(3300);
  await expect(page.locator('[data-act="next-run"]')).toHaveCount(0);
  await expect(card(page)).toHaveAttribute('data-retire-bridge', 'login');
  await expect(page.locator('[data-act="next-run"]')).toHaveCount(0);
});

test('이번 시즌 팀이 있으면 카드가 없고 다음 선수 버튼은 그대로다', async ({ page }) => {
  await stub(page, { google: true, team: true });
  await retire(page);
  await expect(page.locator('[data-act="next-run"]')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test('retireTeamBridge 0이면 지금 화면 그대로다', async ({ page }) => {
  await stub(page, { bridge: 0 });
  await retire(page);
  await expect(page.locator('[data-act="next-run"]')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});
