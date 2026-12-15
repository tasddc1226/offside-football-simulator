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

test('길드 추천 카드: A군 홈에 보이고, 닫으면 다시 보이지 않는다', async ({ page }) => {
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

// T-11-950 새 구단주 신규 환영 길드 추천. 실험 밖(실험 꺼짐)이고 길드에 없고 첫 구단주 팀이 7일 안이면 같은 자리에 카드를 보이고,
// 누르면 찾기 화면을 '신규 환영만'으로 연다. 대상 판정은 받은 신청 수 조회(?welcome=1) 한 번에 얹는다.
async function stubWelcome(page: Page, firstTeamAt: string | null | undefined, welcome = 1) {
  const calls = { pending: [] as string[], list: [] as string[], profile: 0 };
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript(() => {
    localStorage.setItem('ft_session', '1');
    localStorage.setItem('ft_owner', '1');
  });
  await page.route(`${API}/v1/balance`, (r) =>
    r.fulfill(
      ok({
        version: 13,
        values: { guildOpen: 1, guildWelcome: welcome },
        activatedAt: '2026-12-01T00:00:00.000Z',
      }),
    ),
  );
  await page.route(`${API}/v1/profile`, (r) => {
    calls.profile++;
    return r.fulfill({ status: 500, body: '{}' });
  });
  await page.route(
    (u) => u.href.startsWith(API) && u.pathname === '/v1/friends/pending',
    (r) => {
      calls.pending.push(new URL(r.request().url()).search);
      return r.fulfill(ok({ received: 0, ...(firstTeamAt !== undefined ? { firstTeamAt } : {}) }));
    },
  );
  await page.route(
    (u) => u.href.startsWith(API) && u.pathname === '/v1/guilds/me',
    (r) =>
      r.fulfill(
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
      ),
  );
  await page.route(
    (u) => u.href.startsWith(API) && u.pathname === '/v1/guilds',
    (r) => {
      calls.list.push(new URL(r.request().url()).search);
      return r.fulfill(
        ok({
          open: true,
          items: [
            {
              id: 'gld_1',
              name: '새벽축구회',
              emblem: { shape: 's', pattern: 'plain', text: 'FC', bg: '#1c4a35', fg: '#f0b437' },
              intro: '처음 오신 분 환영해요',
              lang: 'ko',
              joinMode: 'open',
              welcomeNew: true,
              members: 6,
              max: 20,
              active: 4,
            },
          ],
          more: false,
        }),
      );
    },
  );
  return calls;
}

test('신규 환영 추천: 첫 팀 7일 안이면 카드, 누르면 신규 환영만 켠 찾기 화면', async ({ page }) => {
  const calls = await stubWelcome(page, '2026-12-03T00:00:00.000Z');
  await page.goto('/');
  const promo = page.locator('[data-guild-promo="welcome"]');
  await expect(promo).toBeVisible();
  expect(calls.pending.every((q) => q === '?welcome=1')).toBe(true);
  expect(calls.profile).toBe(0);
  await page.locator('[data-act="guild-promo-open"]').click();
  await expect(page.locator('[data-guild-welcome]')).toBeChecked();
  await expect.poll(() => calls.list.some((q) => q.includes('welcome=1'))).toBe(true);
  // 같은 조회를 다시 부르지 않는다(메모 5분).
  expect(calls.pending.length).toBe(1);
});

for (const [name, at, on] of [
  ['첫 팀 7일 지남', '2026-11-29T00:00:00.000Z', 1],
  ['길드원(싣지 않음)', undefined, 1],
  ['팀 없음', null, 1],
  ['추천 꺼짐', '2026-12-06T00:00:00.000Z', 0],
] as const) {
  test(`신규 환영 추천: ${name}이면 없다`, async ({ page }) => {
    const calls = await stubWelcome(page, at, on);
    await page.goto('/');
    await expect(page.locator('[data-act="home-market"]')).toBeVisible();
    await expect.poll(() => calls.pending.length).toBeGreaterThan(0);
    if (!on) expect(calls.pending.every((q) => q === '')).toBe(true);
    await expect(page.locator('[data-guild-promo]')).toHaveCount(0);
  });
}
