import { expect, test, type Page } from '@playwright/test';
import { API, ok } from './helpers.js';

// T-11-373 강화 창은 열 때 상태를 한 번만 읽는다. 시도와 응답이 창 상태를 다시 부르지 않는지 요청 횟수로 고정한다.
const CAREER = '00000000-0000-4000-8000-000000000011';
const PLAYER = {
  careerId: CAREER,
  pos: 'FW',
  dpos: 'ST',
  peak: 85,
  roles: { GK: 25, CB: 50, FB: 62, DM: 60, CM: 70, AM: 82, W: 84, ST: 85 },
  attrs: { pac: 88, sho: 91, pas: 70, dri: 84, def: 35, phy: 78 },
  number: 9,
  publicName: '강화 선수',
  legendScore: 500,
  cardValue: 1_000_000,
};

// T-11-938 내 강화 기록(서버가 센 값).
const MINE = {
  tries: 1234,
  success: 517,
  expectedBp: 5_126_500,
  spent: 1_250_000,
  since: '2026-11-06T00:00:00.000Z',
  steps: [
    { from: 0, tries: 600, success: 545, expectedBp: 5_400_000 },
    { from: 1, tries: 420, success: 310, expectedBp: 3_150_000 },
    { from: 5, tries: 214, success: 52, expectedBp: 535_000 },
  ],
};
const MINE_EMPTY = { tries: 0, success: 0, expectedBp: 0, spent: 0, since: null, steps: [] };

// T-11-934 랭크 경기 수입 줄은 이번 시즌 팀이 있을 때만 보인다.
const MY_TEAM = {
  id: 'tem_00000000-0000-4000-8000-000000000001',
  season: 1,
  name: '내 팀',
  manager: '홍감독',
  formation: '4-3-3',
  layout: null,
  logo: null,
  slots: ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'CM', 'CM', 'LW', 'ST', 'RW'].map((slot, i) => ({
    slot,
    careerId: i === 9 ? CAREER : null,
    name: i === 9 ? '강화 선수' : '유스 선수',
    pos: i === 9 ? 'FW' : null,
    rating: i === 9 ? 85 : 50,
    fit: 1,
  })),
  ovr: 56,
  lines: { atk: 60, mid: 52, def: 48, gk: 50 },
  rating: 1000,
  record: { w: 0, d: 0, l: 0 },
  likes: 0,
  views: 0,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

async function stub(
  page: Page,
  rookie?: { until: string; scale: number },
  // T-11-939 gauge: 게이지를 켠 카드(+7, 게이지 gauge/8).
  opt: { team?: boolean; balance?: number; gauge?: number; mine?: object } = {},
) {
  const hits = {
    state: 0,
    attempt: 0,
    auto: [] as { budget: number; level: number; fails: number }[],
    stats: 0,
    mine: 0,
    costs: [] as number[],
    bodies: [] as Record<string, unknown>[],
  };
  await page.route(`${API}/**`, async (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path === '/v1/profile')
      return r.fulfill(
        ok({
          id: 'u1',
          linked: { google: true, toss: false },
          googleEmailMasked: 'te***@gmail.com',
          recoveryCodeIssuedAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          nickname: '구단주',
        }),
      );
    if (path === '/v1/card-enhance/mine') {
      hits.mine++;
      return r.fulfill(ok(opt.mine ?? MINE));
    }
    if (path === '/v1/card-enhance/stats') {
      hits.stats++;
      return r.fulfill(
        ok({
          generatedAt: '2026-11-19T03:00:00.000Z',
          attempts: 3284,
          since: '2026-11-05T02:12:42.987Z',
          rows: [
            { rateBp: 9000, attempts: 606, success: 547 },
            { rateBp: 7200, attempts: 2678, success: 1943 },
          ],
        }),
      );
    }
    if (path === '/v1/boards/viewer')
      return r.fulfill(ok({ admin: false, google: true, nickname: '구단주' }));
    if (path === '/v1/owner-team')
      return r.fulfill(
        ok({
          season: 1,
          current: 1,
          seasons: [{ id: 1, name: '시즌 1' }],
          team: opt.team ? MY_TEAM : null,
          players: [PLAYER],
          lastManager: null,
          matchesLeft: 10,
          matchesPerDay: 10,
          enhanceOpen: true,
        }),
      );
    // T-11-679 자동 강화: 첫 요청은 몫을 다 써서(more) 이어 보내게 하고, 두 번째에 목표에 닿는다.
    if (path === `/v1/cards/${CAREER}/enhance/auto`) {
      const body = r.request().postDataJSON() as { budget: number; level: number; fails: number };
      hits.auto.push(body);
      return r.fulfill(
        ok(
          hits.auto.length === 1
            ? {
                tries: [
                  { success: false, from: 0, to: 0, cost: 100_000 },
                  { success: true, from: 0, to: 1, cost: 100_000 },
                ],
                spent: 200_000,
                balance: 99_800_000,
                card: { level: 1, fails: 0, tier: 'normal' },
                stop: 'more',
              }
            : {
                tries: [{ success: true, from: 1, to: 2, cost: 200_000 }],
                spent: 200_000,
                balance: 99_600_000,
                card: { level: 2, fails: 0, tier: 'normal' },
                stop: 'target',
              },
        ),
      );
    }
    if (path === `/v1/cards/${CAREER}/enhance`) {
      if (r.request().method() === 'GET') {
        hits.state += 1;
        if (opt.gauge !== undefined)
          return r.fulfill(
            ok({
              rules: {
                open: true,
                costScale: 1,
                rateScale: 1,
                gauge: { from: 5, step: 1, max: 8 },
              },
              card: { level: 7, fails: opt.gauge, tier: 'normal', gauge: opt.gauge },
              balance: 100_000_000,
            }),
          );
        return r.fulfill(
          ok({
            rules: { open: true, costScale: 1, rateScale: 1, ...(rookie ? { rookie } : {}) },
            card: { level: 0, fails: 0, tier: 'normal' },
            balance: opt.balance ?? 100_000_000,
          }),
        );
      }
      hits.attempt += 1;
      hits.costs.push((r.request().postDataJSON() as { cost: number }).cost);
      hits.bodies.push(r.request().postDataJSON() as Record<string, unknown>);
      if (opt.gauge !== undefined)
        return r.fulfill(
          ok({
            success: true,
            sure: true,
            from: 7,
            to: 8,
            cost: 3_000_000,
            balance: 97_000_000,
            card: { level: 8, fails: 0, tier: 'normal', gauge: 0 },
          }),
        );
      return r.fulfill(
        ok({
          success: true,
          from: 0,
          to: 1,
          cost: 100_000,
          balance: 99_900_000,
          card: { level: 1, fails: 0, tier: 'normal' },
        }),
      );
    }
    return r.fulfill({ status: 503, body: '' });
  });
  return hits;
}

test('강화 창은 열 때 상태를 한 번만 읽고, 시도 뒤에도 다시 읽지 않는다', async ({ page }) => {
  const hits = await stub(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const sheet = page.locator('[data-enhance-sheet]');
  await expect(sheet.locator('[data-act="enhance-go"]')).toBeEnabled();
  // T-11-939 게이지를 켜지 않았으면(기본) 게이지 칸이 없다.
  await expect(sheet.locator('[data-enhance-gauge]')).toHaveCount(0);
  // 응답을 받아 그린 뒤에도 요청이 이어지지 않는다.
  await page.waitForTimeout(500);
  expect(hits.state).toBe(1);

  await sheet.locator('[data-act="enhance-go"]').click();
  // T-11-639 누르면 게이지가 차고, 결과가 나오면 결과 연출로 바뀐다.
  await expect(sheet.locator('[data-enhance-stage] .gauge i')).toBeVisible();
  await expect(sheet.locator('[data-enhance-level]')).toHaveText('+1');
  await expect(sheet.locator('[data-enhance-stage]')).toHaveAttribute('data-fx', 'success');
  await expect(sheet.locator('[data-enhance-stage] .gauge i')).toHaveCount(0);
  // 전체 화면 연출은 눌림을 막지 않는다.
  await expect(page.locator('[data-enhance-burst="success"]')).toHaveCSS('pointer-events', 'none');
  await expect(sheet.locator('[data-enhance-result]')).toBeVisible();
  await page.waitForTimeout(300);
  expect(hits.attempt).toBe(1);
  expect(hits.state).toBe(1);
});

test('그라운드 선수를 눌러 강화 창을 연다', async ({ page }) => {
  await stub(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="team-auto"]').click();
  await page.locator('[data-pitch-frame] [data-slot]', { hasText: '강화 선수' }).first().click();
  await page.locator('[data-player-peek] [data-act="player-enhance"]').click();
  await expect(page.locator('[data-player-peek]')).toHaveCount(0);
  await expect(page.locator('[data-enhance-sheet] [data-act="enhance-go"]')).toBeEnabled();
});

test('T-11-679 자동 강화: 목표 · 쓸 금액을 골라 시작하면 이어서 보내고, 목표에 닿으면 멈춘 이유와 결과를 보여 준다', async ({
  page,
}) => {
  const hits = await stub(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const sheet = page.locator('[data-enhance-sheet]');
  await sheet.locator('[data-enhance-auto] summary').click();
  await sheet.locator('[data-enhance-auto-target]').selectOption('2');
  const budget = Number(await sheet.locator('[data-enhance-auto-budget]').inputValue());
  expect(budget).toBeGreaterThan(0);
  await sheet.locator('[data-act="enhance-auto-go"]').click();
  // 끝나도 자동 강화 칸이 접히지 않고 결과가 보인다.
  await expect(sheet.locator('[data-enhance-auto-result="target"]')).toBeVisible();
  // T-11-757 결과 연출 동안은 강화 버튼을 막아 화면을 누르다 강화가 나가지 않게 하고, 연출이 끝나면 다시 연다.
  await expect(sheet.locator('[data-act="enhance-go"]')).toBeDisabled();
  await expect(sheet.locator('[data-act="enhance-go"]')).toBeEnabled();
  await expect(sheet.locator('[data-enhance-auto-result="target"]')).toContainText(
    '목표 +2에 닿아 멈췄어요.',
  );
  await expect(sheet.locator('[data-enhance-auto-result]')).toContainText(
    '3번 시도했어요(성공 2 · 유지 1 · 하락 0).',
  );
  await expect(sheet.locator('[data-enhance-level]')).toHaveText('+2');
  // 두 번째 요청은 첫 요청 뒤 상태 · 남은 금액으로 보낸다. 창 상태는 다시 읽지 않는다.
  expect(hits.auto).toEqual([
    expect.objectContaining({ level: 0, fails: 0, budget, target: 2 }),
    expect.objectContaining({ level: 1, fails: 0, budget: budget - 200_000, target: 2 }),
  ]);
  expect(hits.state).toBe(1);
});

test('T-11-728 내 구단 메뉴의 카드 강화로 팀 화면 라커룸까지 바로 내려가고, 창 맨 위에 효과 안내가 있다', async ({
  page,
}) => {
  await stub(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="owner-enhance"]').click();
  await expect(page.locator('[data-team-locker]')).toBeInViewport();
  const btn = page.locator('[data-team-locker] [data-act="enhance"]').first();
  await expect(btn).toHaveText('강화');
  await btn.click();
  const sheet = page.locator('[data-enhance-sheet]');
  await expect(sheet.locator('[data-enhance-effect]')).toContainText('팀 OVR에 더해져요');
});

test('T-11-758 강화 창은 지금 확률의 실제 성공률 한 줄만 보여 주고, 표는 확률 도감의 확률과 공정성에서 펼칠 때 보인다', async ({
  page,
}) => {
  const hits = await stub(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const sheet = page.locator('[data-enhance-sheet]');
  // +0 카드의 이번 시도 확률(90%)에 모인 실제 결과.
  await expect(sheet.locator('[data-enhance-actual]')).toContainText('90.3%');
  await expect(sheet.locator('[data-enhance-actual]')).toContainText('606');

  // 창을 다시 열어도 또 받지 않는다.
  await sheet.locator('button.close').click();
  await page.locator('[data-act="enhance"]').first().click();
  await expect(page.locator('[data-enhance-actual]')).toBeVisible();
  expect(hits.stats).toBe(1);

  // 확률별 표는 확률 도감에 있다. 이미 받은 집계라 다시 부르지 않는다.
  await page.locator('[data-act="enhance-odds"]').click();
  await expect(page.locator('#fairness')).toHaveAttribute('open', '');
  const stats = page.locator('[data-fair-enhance-stats]');
  await stats.locator('summary').click();
  await expect(stats.locator('[data-fair-enhance-row="9000"]')).toHaveText('90%90.3%606');
  await expect(stats.locator('[data-fair-enhance-row="7200"]')).toHaveText('72%72.6%2,678');
  await expect(stats).toContainText('3,284');
  expect(hits.stats).toBe(1);
});

test('T-11-864c 새 구단주 할인: 강화 창에 할인 비용 · 정가 · 남은 날을 보이고, 할인 비용을 본 값으로 보낸다', async ({
  page,
}) => {
  const until = new Date(Date.now() + 20 * 86_400_000 - 3_600_000).toISOString();
  const hits = await stub(page, { until, scale: 0.5 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const sheet = page.locator('[data-enhance-sheet]');
  await expect(sheet.locator('[data-enhance-rookie]')).toHaveText(
    '새 구단주 할인: +1~+4 강화 비용 50% 할인 · 20일 남음',
  );
  await expect(sheet.locator('[data-enhance-cost]')).toContainText('5억');
  await expect(sheet.locator('[data-enhance-list-cost]')).toHaveText('정가 10억');
  if (process.env.SHOT_DIR)
    await sheet.screenshot({ path: `${process.env.SHOT_DIR}/web-enhance-rookie.png` });
  await sheet.locator('[data-act="enhance-go"]').click();
  await expect(sheet.locator('[data-enhance-level]')).toHaveText('+1');
  expect(hits.costs).toEqual([50_000]);
});

test('T-11-934 강화 창에 랭크 경기 수입 한 줄(밸런스 금액 · 오늘 남은 판)이 있고, 누르면 랭크 경기로 간다', async ({
  page,
}) => {
  await stub(page, undefined, { team: true });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const sheet = page.locator('[data-enhance-sheet]');
  // /v1/balance를 받지 못하면 기본값(중계권료 3억 · 승리 수당 2억)으로 그린다.
  const line = sheet.locator('[data-enhance-rank="rank_enhance"]');
  await expect(line).toContainText('랭크 경기 한 판 3억, 이기면 5억을 받아요.');
  await expect(line).toContainText('오늘 10판 남았어요.');
  await expect(sheet.locator('[data-enhance-rank="rank_short"]')).toHaveCount(0);
  await line.locator('[data-act="enhance-rank"]').click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-match-mode="ranked"]')).toHaveAttribute('aria-pressed', 'true');
});

test('T-11-934 구단 자금이 모자라면 막힘 안내 바로 밑에 랭크 경기 수입 줄이 있다', async ({
  page,
}) => {
  await stub(page, undefined, { team: true, balance: 50_000 });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const sheet = page.locator('[data-enhance-sheet]');
  await expect(sheet.locator('[data-enhance-block]')).toHaveText('구단 자금이 모자라요.');
  await expect(
    sheet.locator('[data-enhance-rank="rank_short"] [data-act="enhance-rank"]'),
  ).toBeVisible();
  await expect(sheet.locator('[data-enhance-rank="rank_enhance"]')).toHaveCount(0);
});

test('T-11-934 이번 시즌 팀이 없으면 랭크 경기 수입 줄이 없다', async ({ page }) => {
  await stub(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const sheet = page.locator('[data-enhance-sheet]');
  await expect(sheet.locator('[data-act="enhance-go"]')).toBeEnabled();
  await expect(sheet.locator('[data-enhance-rank]')).toHaveCount(0);
});

test('T-11-939 강화 게이지: 남은 실패 수 · 가득 차면 확정 성공(100%)을 보이고, 본 게이지와 함께 보낸다', async ({
  page,
}) => {
  const hits = await stub(page, undefined, { gauge: 8 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const sheet = page.locator('[data-enhance-sheet]');
  const gauge = sheet.locator('[data-enhance-gauge]');
  await expect(gauge).toHaveAttribute('data-enhance-gauge', '8');
  await expect(gauge.locator('[data-enhance-gauge-text]')).toHaveText(
    '게이지가 찼어요. 이번 시도는 확정 성공이에요.',
  );
  await expect(sheet.locator('[data-enhance-rate]')).toHaveText('100%');
  await expect(sheet.locator('[data-enhance-down]')).toHaveText('0%');
  await expect(sheet.locator('[data-enhance-fail-note]')).toHaveCount(0);
  if (process.env.SHOT_DIR)
    await sheet.screenshot({ path: `${process.env.SHOT_DIR}/web-enhance-gauge-full.png` });
  await sheet.locator('[data-act="enhance-go"]').click();
  await expect(sheet.locator('[data-enhance-level]')).toHaveText('+8');
  await expect(sheet.locator('[data-enhance-result]')).toContainText('확정 성공!');
  await expect(gauge).toHaveAttribute('data-enhance-gauge', '0');
  await expect(gauge.locator('[data-enhance-gauge-text]')).toHaveText(
    '8번 더 실패하면 다음은 확정 성공이에요.',
  );
  expect(hits.bodies).toEqual([
    expect.objectContaining({ level: 7, fails: 8, gauge: 8, rateBp: 10_000, downBp: 0 }),
  ]);
  if (process.env.SHOT_DIR) {
    await page.waitForTimeout(2500);
    await sheet.screenshot({ path: `${process.env.SHOT_DIR}/web-enhance-gauge-after.png` });
  }
  expect(hits.state).toBe(1);
});

test('T-11-938 내 강화 기록: 펼칠 때만 받아 요약 한 줄 · 단계별 표를 보이고, 다시 펼쳐도 또 받지 않는다', async ({
  page,
}) => {
  const hits = await stub(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const sheet = page.locator('[data-enhance-sheet]');
  await expect(sheet.locator('[data-act="enhance-go"]')).toBeEnabled();
  await page.waitForTimeout(300);
  expect(hits.mine).toBe(0);

  const mine = sheet.locator('[data-enhance-mine]');
  await mine.locator('summary').click();
  await expect(mine.locator('[data-enhance-mine-summary]')).toHaveText(
    '지금까지 1,234번 시도, 517번 성공했어요(표시 확률대로면 약 513번).',
  );
  await expect(mine.locator('[data-enhance-mine-row="0"]')).toHaveText('+0 → +1600545540.0');
  await expect(mine.locator('[data-enhance-mine-row="5"]')).toHaveText('+5 → +62145253.5');
  await expect(mine).toContainText('강화에 쓴 구단 자금');
  await mine.screenshot({ path: test.info().outputPath('enhance-mine.png') });
  expect(hits.mine).toBe(1);

  await mine.locator('summary').click();
  await mine.locator('summary').click();
  await expect(mine.locator('[data-enhance-mine-summary]')).toBeVisible();
  await page.waitForTimeout(300);
  expect(hits.mine).toBe(1);

  // 펼친 채 강화하면 끝난 뒤 새 숫자를 한 번 받는다.
  await sheet.locator('[data-act="enhance-go"]').click();
  await expect(sheet.locator('[data-enhance-result]')).toBeVisible();
  await expect.poll(() => hits.mine).toBe(2);
});

test('T-11-938 내 강화 기록: 시도가 없으면 빈 상태 문구를 보인다', async ({ page }) => {
  await stub(page, undefined, { mine: MINE_EMPTY });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="team"]').click();
  await page.locator('[data-act="enhance"]').first().click();
  const mine = page.locator('[data-enhance-sheet] [data-enhance-mine]');
  await mine.locator('summary').click();
  await expect(mine.locator('[data-enhance-mine-empty]')).toHaveText('아직 강화한 기록이 없어요.');
  await expect(mine.locator('table')).toHaveCount(0);
});
