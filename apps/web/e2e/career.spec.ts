import { test, expect, type Page } from '@playwright/test';
import { API, ok, startCareer } from './helpers.js';

// 프리시즌 → 전반기 → 후반기를 여러 시즌 돌리는 동안 확률 이벤트 선택지, 오퍼/시트 버튼,
// 경기 중계 건너뛰기 버튼이 그때그때 나타난다 — 매 스텝마다 "지금 보이는 걸 하나 고른다"는
// 방식으로 진행한다. 순수 UI 폴링이라 애니메이션 타이밍에 흔들리지 않는다.
async function clickWhateverIsNext(page: Page): Promise<boolean> {
  const candidates = [
    '#an-skip',
    // T-11-390 결정적 장면 카드는 감독에게 맡긴다.
    '#sheet [data-key-moment-choice="auto"]:visible',
    '.choice:visible',
    '[data-opt]:visible',
    // T-11-039 오퍼를 고르면 계약서가 뜬다 — 이름 사인을 넣고 확정한다.
    '#sheet [data-sign="ok"]:enabled',
    '#sheet [data-sign="name"]:enabled',
    '#sheet [data-sheet]:visible',
    '[data-act="resume"]:visible',
    '[data-act="advance"]:visible',
  ];
  for (const sel of candidates) {
    const el = page.locator(sel).first();
    if (await el.count()) {
      try {
        await el.click({ timeout: 1500 });
        return true;
      } catch {
        // 다음 후보로 넘어간다 — 클릭 사이 화면이 바뀌었을 수 있다.
      }
    }
  }
  return false;
}

test('커리어 생성 후 2시즌 이상 진행한다', async ({ page }) => {
  test.setTimeout(120_000);
  // 시즌 업로드에 조작 요약(자동 플레이 탐지, 관찰 전용)이 실린다 — Playwright는 자동화 브라우저라 webdriver가 켜져 있다.
  const signals: Record<string, unknown>[] = [];
  await page.route(`${API}/v1/profile`, (r) =>
    r.fulfill(
      ok({
        id: 'u1',
        linked: { google: false, toss: false },
        googleEmailMasked: null,
        recoveryCodeIssuedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        nickname: null,
      }),
    ),
  );
  await page.route(/\/v1\/careers\/[^/]+\/seasons\/\d+$/, (r) => {
    signals.push((r.request().postDataJSON() as { signals: Record<string, unknown> }).signals);
    return r.fulfill(ok({}));
  });
  await startCareer(page);

  const initialYear = await page.evaluate(() => {
    const raw = localStorage.getItem('ft_save');
    return raw ? (JSON.parse(raw) as { year: number }).year : null;
  });
  expect(initialYear).not.toBeNull();

  let seasonsCompleted = 0;
  for (let i = 0; i < 400 && seasonsCompleted < 2; i++) {
    const acted = await clickWhateverIsNext(page);
    if (!acted) await page.waitForTimeout(200);

    seasonsCompleted = await page.evaluate((startYear) => {
      const raw = localStorage.getItem('ft_save');
      if (!raw) return 0;
      const g = JSON.parse(raw) as { year: number };
      return Math.max(0, g.year - (startYear as number));
    }, initialYear);
  }

  expect(seasonsCompleted).toBeGreaterThanOrEqual(2);
  await expect.poll(() => signals.length).toBeGreaterThanOrEqual(1);
  expect(signals[0]).toMatchObject({ webdriver: true, synthetic: 0, touches: 0 });
  expect(signals[0]!.clicks).toBeGreaterThan(0);
  expect(signals[0]!.ms).toBeGreaterThan(0);
});

test('길게 내려도 커리어 메뉴 탭이 위에 붙어 있고 바로 옮길 수 있다(T-11-1019)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await startCareer(page);
  await page.locator('#sheet').waitFor({ state: 'hidden' });
  await page.locator('[data-tab="player"]').click();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
  const bar = await page.locator('.hof-tabs.pinned').boundingBox();
  expect(bar!.y).toBeGreaterThanOrEqual(0);
  expect(bar!.y).toBeLessThan(40);
  await page.locator('[data-tab="season"]').click();
  await expect(page.locator('[data-tab="season"]')).toHaveAttribute('aria-selected', 'true');
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

for (const width of [360, 390])
  test(`선수 탭의 능력치 숫자가 세로로 쪼개지지 않는다(${width}px, T-11-1019)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 780 });
    await startCareer(page);
    await page.locator('[data-tab="player"]').click();
    const nums = page.locator('.stat-list .num');
    await expect(nums.first()).toBeVisible();
    // 한 줄이면 글자 상자의 높이가 글자 크기의 두 배를 넘지 않는다.
    const tall = await nums.evaluateAll((els) =>
      els
        .filter((el) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          return r.getBoundingClientRect().height > parseFloat(getComputedStyle(el).fontSize) * 1.9;
        })
        .map((el) => el.textContent),
    );
    expect(tall).toEqual([]);
  });

test('OVR이 바뀔 때 뜨는 배지와 커지는 숫자가 화면 밖으로 잘리지 않는다(T-11-1021)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  // 1.6초만 보이므로 프레임마다 배지와 숫자가 가장 멀리 나간 자리를 적어 둔다.
  await page.addInitScript(() => {
    const seen = { badge: 0, left: Infinity, right: -Infinity };
    Object.assign(window, { __ovrDelta: seen });
    const tick = () => {
      const badge = document.querySelector('.ovr-delta');
      if (badge) {
        seen.badge++;
        for (const el of [badge, document.querySelector('.ovr .n')!]) {
          const r = el.getBoundingClientRect();
          seen.left = Math.min(seen.left, r.left);
          seen.right = Math.max(seen.right, r.right);
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await startCareer(page);
  const seen = () =>
    page.evaluate(
      () =>
        (window as unknown as { __ovrDelta: { badge: number; left: number; right: number } })
          .__ovrDelta,
    );
  for (let i = 0; i < 300 && !(await seen()).badge; i++)
    if (!(await clickWhateverIsNext(page))) await page.waitForTimeout(100);
  await expect.poll(async () => (await seen()).badge).toBeGreaterThan(3);
  await expect(page.locator('.ovr-delta')).toHaveCount(0);
  const r = await seen();
  expect(r.left).toBeGreaterThanOrEqual(0);
  expect(r.right).toBeLessThanOrEqual(360);
});
