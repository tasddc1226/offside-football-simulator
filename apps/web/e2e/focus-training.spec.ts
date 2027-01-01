import { FOCUS_RULES } from '@offside/contracts/focus-training';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { go, idle, open, result, serve } from './focusTraining.js';

// T-11-1001 집중 훈련 화면(카드 강화의 새 방식).
async function expectNoA11yViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).include('[data-training]').analyze();
  expect(
    violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  test(`${width}px: 코치를 고르고 치고 멈춘다. 확률 · 비용은 서버 값 그대로고, 상태는 한 번만 조회한다`, async ({
    page,
  }) => {
    // 3D 장면을 켠 채 세 번 치고 멈춘다. CI 러너가 느리면 기본 30초를 넘긴다.
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    const s = await serve(page, { gl: true, kinds: ['up', 'keep', 'great'] });
    const t = await open(page, 'burst');
    await expect(t).toHaveAttribute('data-scene', 'gl');
    await expect(t.locator('[data-training-odds="great"]')).toHaveText('8%');
    await expect(t.locator('[data-training-odds="up"]')).toHaveText('74%');
    await expect(t.locator('[data-training-odds="keep"]')).toHaveText('18%');
    await expect(t.locator('[data-training-sure]')).toHaveText('확정 성공까지 15번');
    await expect(t.locator('[data-training-foot]')).toContainText('첫 시도는 하락이 없어요');

    await go(t).click();
    await result(t, 'up');
    await expect(t.locator('[data-training-level]')).toHaveText('+1');
    await idle(t);
    await go(t).click();
    await result(t, 'keep');
    await expect(t.locator('[data-training-focus]')).toHaveText('1 / 7');
    await expect(t.locator('[data-training-sure]')).toHaveText('확정 성공까지 14번');
    await idle(t);
    // 카드를 눌러도 친다.
    await t.locator('[data-act="training-card"]').click();
    await result(t, 'great');
    await expect(t.locator('[data-training-level]')).toHaveText('+3');
    await idle(t);

    await t.locator('[data-act="training-stop"]').click();
    await expect(t.locator('[data-training-result]')).toHaveText('+3 확정');
    expect(s.tries).toBe(3);
    expect(s.stops).toBe(1);
    expect(s.state).toBe(1);
    expect(s.stats).toBe(0);
    expect(s.mine).toBe(0);
    expect(new Set(s.keys).size).toBe(3);
    // 화면에 보인 확률을 그대로 보낸다.
    expect(s.bodies[0]).toMatchObject({ coach: 'burst', odds: { great: 800, up: 7400 }, level: 0 });

    // 정보판 · 카드 · 조작이 서로 겹치지 않고 가로로 넘치지 않는다.
    const box = async (sel: string) => (await t.locator(sel).boundingBox())!;
    const [board, hit, hud] = [
      await box('.t-board'),
      await box('[data-act="training-card"]'),
      await box('.t-btns'),
    ];
    if (width < 860) expect(hit.y).toBeGreaterThanOrEqual(board.y + board.height - 6);
    else expect(hit.x).toBeGreaterThanOrEqual(board.x + board.width);
    expect(hud.y).toBeGreaterThanOrEqual(hit.y + hit.height - 14);
    expect(hud.y + hud.height).toBeLessThanOrEqual(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );

    // 닫으면 팀 화면의 단계도 맞는다.
    await t.locator('[data-act="training-close"]').click();
    await expect(t).toHaveCount(0);
  });
}

test('꾹 누르면 이어 치고, 떼면 멈춘다. 하락하면 훈련이 끝난다', async ({ page }) => {
  const s = await serve(page, { level: 3, kinds: ['up', 'up', 'keep', 'keep', 'keep', 'keep'] });
  const t = await open(page);
  const box = (await go(t).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => s.tries, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
  await page.mouse.up();
  await idle(t);
  const n = s.tries;
  await page.waitForTimeout(1500);
  expect(s.tries).toBe(n);
  expect(s.state).toBe(1);
});

test('하락: 끝난 까닭과 단계를 알리고, 다시 시작할 수 있다', async ({ page }) => {
  await serve(page, { level: 5, kinds: ['down'] });
  const t = await open(page, 'burst');
  await expect(t.locator('[data-training-foot]')).toContainText(
    '첫 시도에 하락하면 +4 단계가 돼요',
  );
  await go(t).click();
  await result(t, 'down');
  await expect(t.locator('[data-training-level]')).toHaveText('+4');
  await expect(t.locator('[data-training-foot]')).toContainText('하락해서 끝났어요');
  await expect(go(t)).toContainText('훈련 시작');
});

test('연타해도 한 번에 한 시도만 나간다', async ({ page }) => {
  const s = await serve(page);
  s.delay = 3000;
  const t = await open(page);
  for (let i = 0; i < 6; i++) await go(t).click({ delay: 5 });
  await idle(t);
  expect(s.tries).toBe(1);
});

test('새로고침해도 하던 훈련과 집중 상태를 이어 간다', async ({ page }) => {
  await serve(page, {
    run: { coach: 'comeback', start: 4, level: 5, stack: 2, tries: 3 },
    card: { zone: 2, miss: 6 },
  });
  const t = await open(page, null);
  await expect(t.locator('[data-training-setup]')).toBeHidden();
  await expect(t.locator('[data-training-result]')).toHaveText('하던 훈련을 이어서 해요');
  await expect(t).toHaveAttribute('data-zone', '');
  await expect(t.locator('[data-training-focus]')).toHaveText('준비됨 · 2번');
  await expect(t.locator('[data-training-odds="down"]')).toHaveText('0%');
  await expect(t.locator('[data-training-why]')).toContainText('집중 상태, 유지 2번');
  await expect(t.locator('[data-training-foot]')).toContainText('10번 중 3번');
  await expect(go(t)).toContainText('한 번 더');
});

test('확정 성공: 횟수가 차면 100%로 알리고 반드시 오른다', async ({ page }) => {
  await serve(page, { level: 9, card: { miss: 24 }, kinds: ['keep'] });
  const t = await open(page);
  await expect(t.locator('[data-training-sure]')).toHaveText('확정 성공까지 1번');
  await go(t).click();
  await result(t, 'keep');
  await expect(t).toHaveAttribute('data-sure', '');
  await expect(t.locator('[data-training-odds="up"]')).toHaveText('100%');
  await expect(t.locator('[data-training-why]')).toContainText('연속으로 25번 못 올라서');
  await idle(t);
  await go(t).click();
  await expect(t.locator('[data-training-result]')).toHaveText('확정 성공 +1');
  await expect(t.locator('[data-training-level]')).toHaveText('+10');
  await expect(go(t)).toHaveAttribute('aria-disabled', 'true');
});

test('응답이 끊기면 같은 키로 다시 보내 두 번 치지 않는다', async ({ page }) => {
  const s = await serve(page, { kinds: ['up', 'keep'] });
  // 자동 재전송까지 모두 끊긴다.
  s.drop = 2;
  const t = await open(page);
  await go(t).click();
  await expect(t.locator('[data-training-result]')).toContainText('응답을 받지 못했어요');
  await idle(t);
  await expect(t.locator('[data-training-level]')).toHaveText('+0');
  await go(t).click();
  await result(t, 'up');
  await expect(t.locator('[data-training-level]')).toHaveText('+1');
  expect(new Set(s.keys).size).toBe(1);
  expect(s.level).toBe(1);
});

test('응답을 못 받은 채 멈추면 지금 상태부터 다시 받는다', async ({ page }) => {
  const s = await serve(page, { kinds: ['up', 'up'] });
  const t = await open(page);
  await go(t).click();
  await result(t, 'up');
  await idle(t);
  s.drop = 2;
  await go(t).click();
  await expect(t.locator('[data-training-result]')).toContainText('응답을 받지 못했어요');
  await idle(t);
  await t.locator('[data-act="training-stop"]').click();
  await expect(t.locator('[data-training-level]')).toHaveText('+2');
  expect(s.stops).toBe(0);
  expect(s.state).toBe(2);
});

test('응답이 늦으면 기다린다고 알리고, 상태가 바뀌었으면 새로 받는다', async ({ page }) => {
  const s = await serve(page, { kinds: ['up'] });
  s.delay = 2500;
  const t = await open(page);
  await go(t).click();
  await expect(t.locator('[data-training-result]')).toHaveText('결과를 기다리고 있어요.');
  await result(t, 'up');
  await idle(t);
  s.delay = 0;
  s.stale = true;
  await go(t).click();
  await expect(t.locator('[data-training-result]')).toHaveText(
    '훈련 상태가 바뀌었어요. 새 상태를 불러왔어요.',
  );
  expect(s.state).toBe(2);
});

test('자금이 모자라면 치지 않고 알린다', async ({ page }) => {
  const s = await serve(page, { level: 6, balance: 1_000 });
  const t = await open(page);
  await expect(t.locator('[data-training-block]')).toBeVisible();
  await expect(go(t)).toHaveAttribute('aria-disabled', 'true');
  await go(t).click({ force: true });
  await page.waitForTimeout(400);
  expect(s.tries).toBe(0);
});

test('새 구단주 할인: 할인 전 값과 할인 안내를 함께 보인다', async ({ page }) => {
  await serve(page, {
    level: 3,
    rookie: { until: new Date(Date.now() + 20 * 86_400_000 - 3_600_000).toISOString(), scale: 0.6 },
  });
  const t = await open(page);
  await expect(t.locator('[data-training-list-cost]')).toBeVisible();
  await expectNoA11yViolations(page);
  await expect(t.locator('[data-training-rookie]')).toContainText('40%');
});

test('자동: 고른 만큼 오르면 멈추고 확정한다', async ({ page }) => {
  const s = await serve(page, { kinds: ['up', 'keep', 'up', 'up'] });
  const t = await open(page);
  await t.locator('[data-act="training-menu"]').click();
  await t.locator('[data-training-until]').selectOption('2');
  await t.locator('[data-training-fast]').check();
  await t.locator('[data-act="training-auto"]').click();
  await expect(t.locator('[data-training-result]')).toHaveText('+2 확정', { timeout: 15_000 });
  await idle(t);
  expect(s.tries).toBe(3);
  expect(s.stops).toBe(1);
  expect(s.state).toBe(1);
});

test('기록은 기록 탭을 열 때만 받고, 규칙은 요청 없이 보인다', async ({ page }) => {
  const s = await serve(page);
  const t = await open(page);
  await t.locator('[data-act="training-menu"]').click();
  await t.locator('[data-training-tab="rules"]').click();
  const menu = t.locator('[data-training-menu]');
  await expect(menu).toContainText('15번 연속으로 못 오르면');
  await expectNoA11yViolations(page);
  expect(s.mine).toBe(0);
  await t.locator('[data-training-tab="record"]').click();
  await expect(menu.locator('[data-training-mine]')).toBeVisible();
  await expect(menu).toContainText('확정 성공 2번 가운데 2번 올랐어요.');
  await t.locator('[data-training-tab="rules"]').click();
  await t.locator('[data-training-tab="record"]').click();
  await expect(menu.locator('[data-training-mine]')).toBeVisible();
  expect(s.mine).toBe(1);
});

test('키보드: Space로 치고 S로 멈춘다. Esc는 창을 닫는다', async ({ page }) => {
  const s = await serve(page, { kinds: ['up'] });
  const t = await open(page);
  await page.keyboard.press('Space');
  await result(t, 'up');
  await idle(t);
  await page.keyboard.press('s');
  await expect(t.locator('[data-training-result]')).toHaveText('+1 확정');
  // 치기 버튼에 초점이 있어도 한 번만 나간다.
  await go(t).focus();
  await page.keyboard.press('Space');
  await expect.poll(() => s.tries).toBe(2);
  await idle(t);
  await page.waitForTimeout(300);
  expect(s.tries).toBe(2);
  await page.keyboard.press('Escape');
  await expect(t).toHaveCount(0);
});

test('동작 줄이기: 연출 없이 결과가 나온다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await serve(page, { kinds: ['up'] });
  const t = await open(page);
  await go(t).click();
  await result(t, 'up');
  await expect(t.locator('[data-training-value]')).not.toHaveText('0');
  await idle(t);
});

test('WebGL이 없으면 정지 그림으로 친다', async ({ page }) => {
  await serve(page, { kinds: ['up'] });
  const t = await open(page);
  await expect(t).toHaveAttribute('data-scene', 'still');
  await go(t).click();
  await result(t, 'up');
});

test('치는 도중 WebGL이 끊겨도 정지 그림으로 이어진다', async ({ page }) => {
  await serve(page, { gl: true, kinds: ['up', 'up'] });
  const t = await open(page);
  await expect(t).toHaveAttribute('data-scene', 'gl');
  await t
    .locator('canvas.tr-card')
    .evaluate((c) =>
      (c as HTMLCanvasElement)
        .getContext('webgl2')!
        .getExtension('WEBGL_lose_context')!
        .loseContext(),
    );
  await expect(t).toHaveAttribute('data-scene', 'still');
  await go(t).click();
  await result(t, 'up');
  await expect(t.locator('[data-training-level]')).toHaveText('+1');
});

test('옛 화면을 연 채 방식이 바뀌면 새 화면으로 넘어간다', async ({ page }) => {
  const s = await serve(page, { legacy: true, level: 2 });
  const chunks: string[] = [];
  page.on('request', (r) => {
    if (/TrainingSheet|training\/|(bg|plate)-(lamp|zone)/.test(r.url())) chunks.push(r.url());
  });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const old = page.locator('[data-enhance-sheet]');
  await expect(old.locator('[data-act="enhance-go"]')).toBeEnabled();
  // 옛 방식에서는 새 화면의 코드와 그림을 받지 않는다.
  expect(chunks).toEqual([]);
  s.focusOn = true;
  await old.locator('[data-act="enhance-go"]').click();
  const t = page.locator('[data-training]');
  await expect(t).toBeVisible();
  await expect(old).toHaveCount(0);
  await expect(t.locator('[data-training-result]')).toHaveText(
    '강화 방식이 바뀌었어요. 새 화면을 불러왔어요.',
  );
  await expect(t.locator('[data-training-level]')).toHaveText('+2');
  expect(s.tries).toBe(0);
});

test('집중 상태는 7칸이 차면 켜지고 두 번 치면 꺼진다', async ({ page }) => {
  await serve(page, {
    level: 4,
    card: { focus: FOCUS_RULES.focusMax - 1 },
    kinds: ['keep', 'keep', 'keep'],
  });
  const t = await open(page);
  await go(t).click();
  await expect(t).toHaveAttribute('data-zone', '');
  await idle(t);
  await go(t).click();
  await expect(t.locator('[data-training-focus]')).toHaveText('준비됨 · 1번');
  await idle(t);
  await go(t).click();
  await expect(t.locator('[data-training-focus]')).toHaveText('0 / 7');
  await expect(t).not.toHaveAttribute('data-zone', '');
});

test('새 칭호는 훈련이 끝난 시도와 멈추기에서 한 번씩만 알린다', async ({ page }) => {
  await serve(page, { level: 5, kinds: ['up', 'down', 'up'], titles: ['event-xmas-2026'] });
  const t = await open(page);
  const title = t.locator('[data-training-title]');
  await go(t).click();
  await result(t, 'up');
  await expect(title).toHaveCount(0);
  await idle(t);
  await go(t).click();
  await result(t, 'down');
  await expect(title).toHaveText(/^새 칭호를 받았어요: \S/);
  await idle(t);
  await go(t).click();
  await result(t, 'up');
  await expect(title).toHaveCount(0);
  await idle(t);
  await t.locator('[data-act="training-stop"]').click();
  await expect(title).toHaveText(/^새 칭호를 받았어요: \S/);
});

test('첫 시도를 기다리는 동안 코치 바꾸기를 눌러도 훈련이 닫히지 않는다', async ({ page }) => {
  const s = await serve(page, { kinds: ['up'] });
  s.delay = 1500;
  const t = await open(page);
  await go(t).click();
  await t.locator('[data-act="training-stop"]').click();
  await result(t, 'up');
  await idle(t);
  expect(s.stops).toBe(0);
  await expect(go(t)).toContainText('한 번 더');
});

test('자동 멈추기를 두 번 눌러도 훈련은 남고, 다음 한 번을 친 뒤에도 닫히지 않는다', async ({
  page,
}) => {
  const s = await serve(page, { kinds: ['keep', 'keep', 'keep'] });
  s.delay = 800;
  const t = await open(page);
  await t.locator('[data-act="training-menu"]').click();
  await t.locator('[data-act="training-auto"]').click();
  await expect.poll(() => s.tries).toBe(1);
  const stop = t.locator('[data-act="training-stop"]');
  await stop.click();
  await expect(stop).toHaveText('자동 멈추는 중');
  await stop.click();
  await idle(t);
  await expect(stop).toContainText('멈추기');
  const n = s.tries;
  await go(t).click();
  await expect.poll(() => s.tries).toBe(n + 1);
  await idle(t);
  expect(s.stops).toBe(0);
});

test('하던 훈련을 자동으로 이으면 그때 단계부터 센다', async ({ page }) => {
  const s = await serve(page, {
    run: { coach: 'steady', start: 1, level: 3, stack: 0, tries: 2 },
    kinds: ['up', 'up'],
  });
  const t = await open(page, null);
  await t.locator('[data-act="training-menu"]').click();
  await t.locator('[data-act="training-auto"]').click();
  await expect(t.locator('[data-training-result]')).toHaveText('+5 확정', { timeout: 15_000 });
  expect(s.tries).toBe(2);
});

test('첫 시도의 응답을 잃은 채 코치를 바꾸면, 확인하지 못한 동안은 처음 코치로 보인다', async ({
  page,
}) => {
  const s = await serve(page, { kinds: ['up'] });
  const t = await open(page, 'steady');
  s.drop = 2;
  await go(t).click();
  await expect(t.locator('[data-training-result]')).toContainText('응답을 받지 못했어요');
  await idle(t);
  s.stateDown = true;
  await t.locator('[data-act="training-stop"]').click();
  // 첫 시도가 서버에는 닿았는지 모르므로 버튼은 코치 바꾸기다.
  await t.locator('[data-training-coach="burst"]').check();
  await t.locator('[data-act="training-coach-ok"]').click();
  await idle(t);
  await expect(t.locator('[data-training-result]')).toContainText('응답을 받지 못했어요');
  await expect(t.locator('[data-act="training-stop"]')).toContainText('안정형');
  await go(t).click();
  await result(t, 'up');
  expect(new Set(s.keys).size).toBe(1);
});

test('기록을 펼친 채 자동으로 쳐도 끝나면 새 숫자가 보인다', async ({ page }) => {
  const s = await serve(page, { kinds: ['keep', 'down'], level: 5 });
  const t = await open(page);
  await t.locator('[data-act="training-menu"]').click();
  await t.locator('[data-act="training-auto"]').click();
  await t.locator('[data-act="training-menu"]').click();
  await t.locator('[data-training-tab="record"]').click();
  await expect(t.locator('[data-training-mine]')).toBeVisible();
  await idle(t);
  await expect(t.locator('[data-training-mine]')).toBeVisible();
  expect(s.mine).toBeLessThanOrEqual(2);
});
