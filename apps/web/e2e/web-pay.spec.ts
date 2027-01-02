import { test, expect, type Page } from '@playwright/test';
import { API, fail, ok } from './helpers.js';
import { resumeFixture } from './fixtures/career-save.js';

// T-11-454 웹 결제(엑솔라). 서버가 연 구단주에게만 '웹에서 사기'를 보이고, 상품을 누르면 서버가 만든 결제창 주소로 간다.
// 결제창에서 돌아오면(`/?webpay=<주문>`) 주문 상태를 물어 결과를 알린다. 엑솔라 결제창은 가짜 페이지로 바꾼다.
// T-11-471 앱 스토어 묶음과 같은 자리(아이템별 상점 카드 · 선수 탭 강화 · 이름 변경 창)에 보이고, 결제를 시작한 화면으로 돌아온다.

const PORTRAIT_1 = 'com.offsidelab.app.portrait_1';
const PORTRAIT_3 = 'com.offsidelab.app.portrait_3';
const REROLL_15 = 'com.offsidelab.app.reroll_15';
const BOOST_3 = 'com.offsidelab.app.boost_3';
const BOOST_100 = 'com.offsidelab.app.boost_100';
const RENAME_5 = 'com.offsidelab.app.rename_5';
const ORDER = `wp_${'a'.repeat(32)}`;
const PAY_URL = 'https://sandbox-secure.xsolla.com/paystation4/?token=tok_e2e';
const config = {
  enabled: true,
  products: [
    { productId: 'com.offsidelab.app.reroll_5', item: 'reroll', qty: 5, amount: 1100 },
    { productId: PORTRAIT_1, item: 'portrait', qty: 1, amount: 1100 },
    { productId: PORTRAIT_3, item: 'portrait', qty: 3, amount: 2200 },
    { productId: REROLL_15, item: 'reroll', qty: 15, amount: 2200 },
    { productId: BOOST_3, item: 'boost', qty: 3, amount: 1100 },
    { productId: BOOST_100, item: 'boost', qty: 100, amount: 19800 },
    { productId: 'com.offsidelab.app.scout_1', item: 'scout', qty: 1, amount: 1100 },
    { productId: RENAME_5, item: 'rename', qty: 5, amount: 1100 },
  ],
};

async function setup(page: Page, cfg: unknown) {
  await page.addInitScript(() => localStorage.setItem('ft_session', '1'));
  await page.route(`${API}/v1/**`, (r) => r.fulfill(fail(503, 'UNAVAILABLE', 'unavailable')));
  await page.route(`${API}/v1/profile`, (r) =>
    r.fulfill(
      ok({
        id: 'owner-pay',
        nickname: '결제구단주',
        linked: { google: true },
        googleEmailMasked: 'f***@example.com',
        recoveryCodeIssuedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        avatarId: null,
      }),
    ),
  );
  await page.route(`${API}/v1/items`, (r) =>
    r.fulfill(ok({ reroll: 0, boost: 0, scout: 0, rename: 0 })),
  );
  await page.route(`${API}/v1/items?physique=1&portraitCount=1`, (r) =>
    r.fulfill(ok({ reroll: 0, boost: 0, scout: 0, rename: 0, portrait: 2 })),
  );
  let configCalls = 0;
  await page.route(
    `${API}/v1/web-pay/config?physique=1`,
    (r) => (configCalls++, r.fulfill(ok(cfg))),
  );
  return () => configCalls;
}

async function fakePayStation(page: Page) {
  let orderBody: unknown = null;
  await page.route(`${API}/v1/web-pay/orders`, (r) => {
    orderBody = r.request().postDataJSON();
    return r.fulfill(ok({ orderId: ORDER, payUrl: PAY_URL }, 201));
  });
  await page.route('https://sandbox-secure.xsolla.com/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<p>fake pay station</p>' }),
  );
  return () => orderBody;
}

test('웹 결제가 꺼져 있으면 묶음 없이 앱 안내를 그대로 둔다', async ({ page }) => {
  const calls = await setup(page, { enabled: false });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="shop"]').click();
  await expect(page.locator('[data-scout-shop]')).toContainText(
    '프리미엄 스카우트권은 앱에서 살 수 있어요.',
  );
  // 가진 장수가 없으면 강화권 · 변경권 카드는 그대로 숨는다.
  await expect(page.locator('[data-boost-shop]')).toHaveCount(0);
  await expect(page.locator('[data-rename-shop]')).toHaveCount(0);
  await expect(page.locator('[data-web-pay-packs]')).toHaveCount(0);
  expect(calls()).toBe(1);
});

test('커리어 없이 연 상점도 스카우트 확률을 뽑을 때 쓰는 최신 밸런스로 보인다(T-11-1014)', async ({
  page,
}) => {
  await setup(page, { enabled: false });
  await page.route(`${API}/v1/balance`, (r) =>
    r.fulfill(
      ok({
        version: 22,
        values: { potMean: 77, premiumSMult: 3 },
        activatedAt: '2026-12-31T15:00:00.000Z',
      }),
    ),
  );
  const balance = page.waitForResponse(`${API}/v1/balance`);
  await page.goto('/');
  await balance;
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="shop"]').click();
  const shop = page.locator('[data-scout-shop]');
  await expect(shop).toContainText('3배');
  await shop.locator('[data-act="scout-odds"]').click();
  await expect(shop.locator('[data-scout-odds]')).toContainText('5.58%');
  await expect(shop.locator('[data-scout-odds]')).not.toContainText('1.57%');
});

test('상점 화면: 아이템마다 앱과 같은 가격의 묶음을 보이고, 설정은 한 번만 묻는다', async ({
  page,
}) => {
  const calls = await setup(page, config);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="shop"]').click();
  const boost = page.locator('[data-boost-shop]');
  await expect(boost.locator(`[data-web-pay-product="${BOOST_3}"]`)).toHaveAccessibleName(
    '잠재력 강화권 3장 · 1,100원',
  );
  await expect(
    page.locator('[data-scout-shop] [data-web-pay-packs="scout"] button'),
  ).toHaveAccessibleName('프리미엄 스카우트권 1장 · 1,100원');
  await expect(
    page.locator('[data-rename-shop] [data-web-pay-packs="rename"] button'),
  ).toHaveAccessibleName('선수 이름 변경권 5장 · 1,100원');
  // 다른 아이템 상품은 섞이지 않는다.
  await expect(boost.locator('[data-web-pay-product]')).toHaveCount(2);
  await expect(page.locator('[data-scout-shop]')).not.toContainText('앱에서 살 수 있어요');
  expect(calls()).toBe(1);
});

test('portrait sales pause hides the card but leaves other offers available', async ({ page }) => {
  await setup(page, { ...config, products: config.products.filter((p) => p.item !== 'portrait') });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="shop"]').click();
  await expect(page.locator('[data-boost-shop]')).toBeVisible();
  await expect(page.locator('[data-portrait-shop]')).toHaveCount(0);
});
for (const width of [320, 390]) {
  test(`portrait shop shows both quantities and confirms before checkout at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await setup(page, config);
    const orderBody = await fakePayStation(page);
    await page.goto('/');
    await page.locator('[data-act="owner"]').click();
    await page.locator('[data-act="shop"]').click();
    const card = page.locator('[data-portrait-shop]');
    await expect(card).toContainText('보유 2장');
    const one = card.locator(`[data-web-pay-product="${PORTRAIT_1}"]`);
    const three = card.locator(`[data-web-pay-product="${PORTRAIT_3}"]`);
    await expect(one).toHaveAccessibleName('AI 초상화 생성권 1장 · 1,100원');
    await expect(three).toHaveAccessibleName('AI 초상화 생성권 3장 · 2,200원');
    await one.click();
    await expect(card.locator('[data-act="web-pay-cancel"]')).toHaveCount(0);
    await expect(one).toHaveAttribute('aria-expanded', 'true');
    await three.click();
    await expect(card.locator('[data-web-pay-confirm]')).toHaveCount(1);
    await expect(card.locator('[data-web-pay-confirm]')).toContainText('3장 · 2,200원');
    await three.click();
    await expect(three).toHaveAttribute('aria-expanded', 'false');
    await expect(card.locator('[data-web-pay-confirm]')).toHaveCount(0);
    expect(orderBody()).toBeNull();
    await three.click();
    await expect(card.locator('[data-web-pay-confirm]')).toContainText(
      'AI 초상화 생성권 3장 · 2,200원',
    );
    expect(orderBody()).toBeNull();
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width);
    await card.locator('[data-act="web-pay-other"]').click();
    await page.waitForURL(/sandbox-secure\.xsolla\.com/);
    expect(orderBody()).toEqual({ productId: PORTRAIT_3 });
  });

  test(`100-ticket pack shows its price and opens the correct order at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await setup(page, config);
    const orderBody = await fakePayStation(page);
    await page.goto('/');
    await page.locator('[data-act="owner"]').click();
    await page.locator('[data-act="shop"]').click();
    const button = page.locator(`[data-web-pay-product="${BOOST_100}"]`);
    await expect(button).toHaveAccessibleName('잠재력 강화권 100장 · 19,800원');
    await expect(button).toContainText('100장');
    await expect(button).toContainText('19,800원');
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width);
    await testInfo.attach(`boost-100-${width}px`, {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    // T-11-736 누르면 바로 결제창으로 가지 않고 묶음 아래에 확인 단계를 연다.
    await button.click();
    const confirm = page.locator(`[data-web-pay-confirm="${BOOST_100}"]`);
    await expect(confirm).toContainText('잠재력 강화권 100장 · 19,800원');
    const other = confirm.locator('[data-act="web-pay-other"]');
    const otherBox = await other.boundingBox();
    expect(otherBox!.x + otherBox!.width).toBeLessThanOrEqual(width);
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width);
    await testInfo.attach(`boost-100-confirm-${width}px`, {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
    expect(orderBody()).toBeNull();
    await other.click();
    await page.waitForURL(/sandbox-secure\.xsolla\.com/);
    expect(orderBody()).toEqual({ productId: BOOST_100 });
  });
}

test('상품을 누르면 서버 주문의 결제창으로 가고, 돌아오면 결제 확인을 기다려 알린다', async ({
  page,
}) => {
  const calls = await setup(page, config);
  // 가짜 결제창. 결제를 마치고 돌아오는 것은 아래에서 돌아오는 주소로 바로 연다.
  const orderBody = await fakePayStation(page);
  let statusCalls = 0;
  await page.route(`${API}/v1/web-pay/orders/${ORDER}`, (r) =>
    r.fulfill(ok({ status: ++statusCalls < 2 ? 'READY' : 'PAID' })),
  );
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="shop"]').click();
  const shop = page.locator('[data-boost-shop]');
  const product = shop.locator(`[data-web-pay-product="${BOOST_3}"]`);
  // T-11-736 취소하면 주문을 만들지 않고 확인 단계만 닫는다.
  await product.click();
  await expect(shop.locator('[data-web-pay-confirm]')).toBeVisible();
  await product.click();
  await expect(shop.locator('[data-web-pay-confirm]')).toHaveCount(0);
  expect(orderBody()).toBeNull();
  // 한국어 화면은 카카오페이를 고르면 그 수단으로 바로 여는 주문을 만든다.
  await product.click();
  await shop.locator('[data-act="web-pay-kakao"]').click();
  await page.waitForURL(/sandbox-secure\.xsolla\.com/);
  expect(orderBody()).toEqual({ productId: BOOST_3, method: 'kakaopay' });
  await page.goto(`/?webpay=${ORDER}`);
  await expect(page.getByText('결제가 끝나 아이템이 들어왔어요.')).toBeVisible();
  expect(statusCalls).toBe(2);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('[data-boost-shop]')).toBeVisible();
  expect(calls()).toBeLessThanOrEqual(2);
});

test('T-11-736 한국어가 아닌 화면은 카카오페이 없이 결제 화면으로 가는 버튼 하나만 보인다', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('ft_lang', JSON.stringify('en')));
  await setup(page, config);
  // 영어 화면은 요청 주소에 `?lang=en`이 붙어 같은 응답을 쿼리까지 받는 경로로 다시 건다.
  await page.route(/\/v1\/(profile|items|web-pay\/config)\?(physique=1&)?lang=en$/, (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.endsWith('/profile'))
      return r.fulfill(
        ok({
          id: 'owner-pay',
          nickname: 'PayOwner',
          linked: { google: true },
          googleEmailMasked: 'f***@example.com',
          recoveryCodeIssuedAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          avatarId: null,
        }),
      );
    if (path.endsWith('/items')) return r.fulfill(ok({ reroll: 0, boost: 0, scout: 0, rename: 0 }));
    return r.fulfill(ok(config));
  });
  let orderBody: unknown = null;
  await page.route(/\/v1\/web-pay\/orders\?lang=en/, (r) => {
    orderBody = r.request().postDataJSON();
    return r.fulfill(ok({ orderId: ORDER, payUrl: PAY_URL }, 201));
  });
  await page.route('https://sandbox-secure.xsolla.com/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<p>fake pay station</p>' }),
  );
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="shop"]').click();
  const shop = page.locator('[data-boost-shop]');
  await shop.locator(`[data-web-pay-product="${BOOST_3}"]`).click();
  await expect(shop.locator('[data-act="web-pay-kakao"]')).toHaveCount(0);
  await shop.locator('[data-act="web-pay-go"]').click();
  await page.waitForURL(/sandbox-secure\.xsolla\.com/);
  expect(orderBody).toEqual({ productId: BOOST_3 });
});

test('경기 화면 이름 변경 창: 변경권이 없으면 묶음을 보이고, 결제 뒤 진행 중 선수 화면으로 돌아온다', async ({
  page,
}) => {
  await page.route(`${API}/v1/**`, (r) => r.fulfill(fail(503, 'UNAVAILABLE', 'unavailable')));
  await page.addInitScript(() => localStorage.setItem('ft_session', '1'));
  await page.route(`${API}/v1/items`, (r) =>
    r.fulfill(ok({ reroll: 0, boost: 0, scout: 0, rename: 0 })),
  );
  await page.route(`${API}/v1/web-pay/config?physique=1`, (r) => r.fulfill(ok(config)));
  await page.route(`${API}/v1/web-pay/orders/${ORDER}`, (r) => r.fulfill(ok({ status: 'PAID' })));
  const orderBody = await fakePayStation(page);
  await resumeFixture(page);
  await page.locator('[data-act="rename-open"]').click();
  const dialog = page.getByRole('dialog', { name: '선수 이름 바꾸기' });
  await expect(dialog.locator('[data-rename-none]')).toBeVisible();
  const packs = dialog.locator('[data-web-pay-packs="rename"]');
  await expect(packs).toContainText('선수 이름 변경권 5장 · 1,100원');
  await packs.locator(`[data-web-pay-product="${RENAME_5}"]`).click();
  await packs.locator('[data-act="web-pay-other"]').click();
  await page.waitForURL(/sandbox-secure\.xsolla\.com/);
  expect(orderBody()).toEqual({ productId: RENAME_5 });
  await page.goto(`/?webpay=${ORDER}`);
  await expect(page.getByText('결제가 끝나 아이템이 들어왔어요.')).toBeVisible();
  await expect(page.locator('.player h1')).toBeVisible();
});

test('결제 확인이 늦으면 자동으로 들어온다고 알리고, 다음에 상점을 열 때 한 번 더 묻는다', async ({
  page,
}) => {
  await page.clock.install();
  await setup(page, config);
  let paid = false;
  let statusCalls = 0;
  await page.route(`${API}/v1/web-pay/orders/${ORDER}`, (r) => {
    statusCalls++;
    return r.fulfill(ok({ status: paid ? 'PAID' : 'READY' }));
  });
  await page.addInitScript(
    (order) =>
      localStorage.setItem('ft_webpay_pending', JSON.stringify({ orderId: order, at: Date.now() })),
    ORDER,
  );
  await page.goto(`/?webpay=${ORDER}`);
  await expect(page.getByText('결제를 확인하는 중…')).toBeVisible();
  // 확인 요청은 진짜 네트워크라, 느린 러너에서는 시계를 정해진 횟수만 감으면 마지막 확인이 아직 안 끝났을 수 있다.
  const later = page.getByText('결제가 확인되면 아이템이 자동으로 들어와요.', { exact: false });
  await expect
    .poll(
      async () => {
        await page.clock.runFor(2000);
        return later.isVisible();
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  const polled = statusCalls;
  expect(polled).toBeGreaterThanOrEqual(6);
  paid = true;
  await page.reload();
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="shop"]').click();
  await expect(page.getByText('결제가 끝나 아이템이 들어왔어요.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ft_webpay_pending'))).toBeNull();
});

test('T-11-591 클럽 멤버십: 웹 30일 이용권을 사고 돌아오면 멤버십 창을 다시 열어 새 상태를 보인다', async ({
  page,
}) => {
  const MEMBER = 'com.offsidelab.app.club_monthly';
  await setup(page, { ...config, membership: { productId: MEMBER, amount: 4900, days: 30 } });
  let paid = false;
  await page.route(`${API}/v1/membership`, (r) =>
    r.fulfill(
      ok(
        paid
          ? {
              active: true,
              until: '2026-12-01T00:00:00.000Z',
              autoRenew: null,
              store: null,
              stores: [],
            }
          : { active: false, until: null, autoRenew: null, store: null, stores: [] },
      ),
    ),
  );
  await page.route(`${API}/v1/web-pay/orders/${ORDER}`, (r) => r.fulfill(ok({ status: 'PAID' })));
  const orderBody = await fakePayStation(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="membership"]').click();
  const buy = page.locator('[data-act="member-web-buy"]');
  await expect(buy).toContainText('웹에서 30일 이용권 사기 · 4,900원');
  await buy.click();
  await page.waitForURL(/sandbox-secure\.xsolla\.com/);
  expect(orderBody()).toEqual({ productId: MEMBER });
  paid = true;
  await page.goto(`/?webpay=${ORDER}`);
  await expect(page.getByText('결제가 끝나 멤버십 혜택이 시작됐어요.')).toBeVisible();
  await expect(page.getByText('멤버십을 이용하고 있어요')).toBeVisible();
  // 웹 이용권 중에도 이어서 살 수 있다.
  await expect(page.locator('[data-act="member-web-buy"]')).toBeVisible();
});
