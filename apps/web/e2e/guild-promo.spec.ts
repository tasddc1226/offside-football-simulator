import { test, expect, type Page } from '@playwright/test';
import { API, ok } from './helpers.js';

// T-11-860f 길드 추천 카드 노출 실험. 길드 · 실험이 켜져 있고 가입 3일 안의 로그인 구단주면 프로필 해시로 군을 정해
// A군 홈에만 카드를 보인다. 닫으면 이 기기에서 다시 보이지 않는다. 프로필은 한 번만 확인한다.

const NOW = '2026-12-07T03:00:00Z';
// guildPromoArmOf: prf_a2 → a, prf_b2 → b (guild_promo_v1).
async function stub(page: Page, o: { id: string; promo?: number; createdAt?: string }) {
  const calls = { profile: 0, guildMe: 0 };
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript(() => {
    localStorage.setItem('ft_session', '1');
    localStorage.setItem('ft_owner', '1');
  });
  await page.route(`${API}/v1/balance`, (r) =>
    r.fulfill(
      ok({
        version: 12,
        values: { guildOpen: 1, guildPromo: o.promo ?? 1 },
        activatedAt: '2026-12-01T00:00:00.000Z',
      }),
    ),
  );
  await page.route(`${API}/v1/profile`, (r) => {
    calls.profile++;
    return r.fulfill(
      ok({
        id: o.id,
        settings: {
          reducedMotion: 'SYSTEM',
          textScale: 100,
          theme: 'SYSTEM',
          defaultSimulationMode: 'FAST',
        },
        linked: { google: true, toss: false, apple: false },
        googleEmailMasked: null,
        recoveryCodeIssuedAt: null,
        createdAt: o.createdAt ?? '2026-12-06T00:00:00.000Z',
        nickname: '새구단주',
      }),
    );
  });
  await page.route(
    (u) => u.href.startsWith(API) && u.pathname === '/v1/guilds/me',
    (r) => {
      calls.guildMe++;
      return r.fulfill(
        ok({
          open: true,
          owner: true,
          guild: null,
          applications: [],
          pending: [],
          cooldownUntil: null,
          createBlock: 'careers',
          mission: null,
          reward: null,
        }),
      );
    },
  );
  return calls;
}

test('길드 추천 카드: A군 홈에 보이고, 닫으면 다시 보이지 않는다', async ({
  page,
}) => {
  const calls = await stub(page, { id: 'prf_a2' });
  await page.goto('/');
  const promo = page.locator('[data-guild-promo]');
  await expect(promo).toBeVisible();
  await page.locator('[data-act="guild-promo-close"]').click();
  await expect(promo).toHaveCount(0);
  await page.reload();
  await expect(page.locator('[data-act="home-market"]')).toBeVisible();
  await expect(promo).toHaveCount(0);
  expect(calls.profile).toBeLessThanOrEqual(2);
});

test('길드 추천 카드: 누르면 길드 화면으로 간다', async ({ page }) => {
  const calls = await stub(page, { id: 'prf_a2' });
  await page.goto('/');
  await page.locator('[data-act="guild-promo-open"]').click();
  await expect(page.locator('[data-guild-promo]')).toHaveCount(0);
  await expect.poll(() => calls.guildMe).toBe(1);
});

for (const [name, o] of [
  ['B군', { id: 'prf_b2' }],
  ['실험 꺼짐', { id: 'prf_a2', promo: 0 }],
  ['가입 3일 지남', { id: 'prf_a2', createdAt: '2026-11-20T00:00:00.000Z' }],
] as const) {
  test(`길드 추천 카드: ${name}이면 없다`, async ({ page }) => {
    const calls = await stub(page, o);
    await page.goto('/');
    await expect(page.locator('[data-act="home-market"]')).toBeVisible();
    if (name !== '실험 꺼짐') await expect.poll(() => calls.profile).toBe(1);
    await expect(page.locator('[data-guild-promo]')).toHaveCount(0);
  });
}
