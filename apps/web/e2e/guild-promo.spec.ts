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
// 누르면 찾기 화면을 '신규 환영만'으로 연다. 대상 판정은 받은 신청 수 조회 한 번에 얹는다.
async function stubWelcome(
  page: Page,
  firstTeamAt: string | null | undefined,
  welcome = 1,
  joinFail = false,
) {
  const calls = { pending: [] as string[], list: [] as string[], profile: 0, join: [] as string[] };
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
    (u) => u.href.startsWith(API) && /^\/v1\/guilds\/[^/]+\/join$/.test(u.pathname),
    (r) => {
      calls.join.push(new URL(r.request().url()).pathname);
      return r.fulfill(
        joinFail
          ? {
              status: 409,
              json: {
                error: {
                  code: 'VALIDATION_FAILED',
                  message: '자리가 없어요.',
                  retryable: false,
                  details: { reason: 'GUILD_FULL' },
                },
                meta: { requestId: 'req_e2e' },
              },
            }
          : ok({ state: 'joined', id: 'gld_1' }),
      );
    },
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
    await expect(page.locator('[data-guild-promo]')).toHaveCount(0);
  });
}

// T-11-981 guildWelcome 2: 추천 길드 한 곳과 '바로 가입'. 같은 대상(첫 팀 7일 안, 길드 없음)에게 보이고 기기에서 노출을 줄인다
// (하루 3번 · 닫으면 3일 · 모두 7일). 추천 길드는 찾기 화면과 같은 목록 조회(메모)를 쓴다.
const TEAM_AT = '2026-12-03T00:00:00.000Z';
const WELCOME_LIST = '?lang=ko&welcome=1';

test('바로 가입 카드: 추천 길드를 보이고 그 자리에서 가입하면 길드 화면으로 간다', async ({
  page,
}) => {
  const calls = await stubWelcome(page, TEAM_AT, 2);
  await page.goto('/');
  const card = page.locator('[data-guild-promo="join"]');
  await expect(card).toBeVisible();
  await expect(card.locator('[data-guild-promo-guild="gld_1"]')).toContainText('새벽축구회');
  await expect(card).toContainText('6/20명');
  await expect(card).toContainText('최근 7일 4명 활동');
  await expect(card).toContainText('처음 오신 분 환영해요');
  expect(calls.list).toEqual([WELCOME_LIST]);
  await card.locator('[data-act="guild-promo-join"]').click();
  await expect(page.locator('[data-guild-find]')).toBeVisible();
  expect(calls.join).toEqual(['/v1/guilds/gld_1/join']);
});

test('바로 가입 카드: 가입하지 못하면 이유를 한 줄로 보이고 홈에 남는다', async ({ page }) => {
  const calls = await stubWelcome(page, TEAM_AT, 2, true);
  await page.goto('/');
  const card = page.locator('[data-guild-promo="join"]');
  await card.locator('[data-act="guild-promo-join"]').click();
  await expect(card.locator('[data-guild-promo-fail]')).toHaveText('자리가 없어요.');
  await expect(card.locator('[data-act="guild-promo-join"]')).toBeDisabled();
  expect(calls.join.length).toBe(1);
});

test('바로 가입 카드: 다른 길드 보기는 신규 환영만 켠 찾기 화면을 같은 목록 조회로 연다', async ({
  page,
}) => {
  const calls = await stubWelcome(page, TEAM_AT, 2);
  await page.goto('/');
  await page.locator('[data-guild-promo="join"] [data-act="guild-promo-open"]').click();
  await expect(page.locator('[data-guild-welcome]')).toBeChecked();
  await expect(page.locator('[data-guild-card="gld_1"]')).toBeVisible();
  // 카드가 읽은 목록을 찾기 화면이 그대로 쓴다(다시 부르지 않는다).
  expect(calls.list).toEqual([WELCOME_LIST]);
  expect(calls.join.length).toBe(0);
});

test('바로 가입 카드: 닫으면 다시 열어도 보이지 않고 목록도 부르지 않는다', async ({ page }) => {
  const calls = await stubWelcome(page, TEAM_AT, 2);
  await page.goto('/');
  await page.locator('[data-guild-promo="join"] [data-act="guild-promo-close"]').click();
  await expect(page.locator('[data-guild-promo]')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('[data-act="home-market"]')).toBeVisible();
  await expect.poll(() => calls.pending.length).toBe(2);
  await expect(page.locator('[data-guild-promo]')).toHaveCount(0);
  expect(calls.list.length).toBe(1);
});

test('바로 가입 카드: 하루 세 번 보인 뒤에는 그날 보이지 않는다', async ({ page }) => {
  const calls = await stubWelcome(page, TEAM_AT, 2);
  await page.goto('/');
  await expect(page.locator('[data-guild-promo="join"]')).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(page.locator('[data-guild-promo="join"]')).toBeVisible();
  }
  await page.reload();
  await expect(page.locator('[data-act="home-market"]')).toBeVisible();
  await expect.poll(() => calls.pending.length).toBe(4);
  await expect(page.locator('[data-guild-promo]')).toHaveCount(0);
  expect(calls.list.length).toBe(3);
});

test('바로 가입 카드: 추천할 길드가 없으면 카드가 없다', async ({ page }) => {
  const calls = await stubWelcome(page, TEAM_AT, 2);
  await page.route(
    (u) => u.href.startsWith(API) && u.pathname === '/v1/guilds',
    (r) => {
      calls.list.push(new URL(r.request().url()).search);
      return r.fulfill(ok({ open: true, items: [], more: false }));
    },
  );
  await page.goto('/');
  await expect(page.locator('[data-act="home-market"]')).toBeVisible();
  // 내 언어 → 모든 언어 순서로 한 번씩만 묻는다.
  await expect.poll(() => calls.list).toEqual([WELCOME_LIST, '?welcome=1']);
  await expect(page.locator('[data-guild-promo]')).toHaveCount(0);
});
