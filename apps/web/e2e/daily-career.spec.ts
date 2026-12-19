import { expect, test, type Page, type Request, type Route } from '@playwright/test';
import { ENGINE_REV } from '@offside/game/engine-rev';
import { API, clearPendingEvent, ok, startCareer } from './helpers.js';

// T-11-865b 오늘의 커리어(데일리 시드 챌린지). 홈 칸 → 소개 → 시작하면 게임 화면이 그날 판으로 바뀌고(띠), 홈으로 나오면 진행 중인
// 내 커리어가 그대로 돌아온다. 끝낸 판은 결과 화면이 처음 열릴 때 한 번만 올린다. API는 page.route로 흉내 낸다.
const DAY = '2026-12-01';
const NOW = new Date('2026-12-01T12:00:00+09:00');
const challenge = {
  day: DAY,
  seed: 20261201,
  rev: ENGINE_REV,
  bal: { v: 0, values: {} },
  cs: { v: 0, values: {} },
};
const today = {
  day: DAY,
  open: true,
  endsAt: '2026-12-01T15:00:00.000Z',
  challenge,
  players: 128,
  lastTop: 5100,
};

async function stubDaily(page: Page) {
  await page.clock.install({ time: NOW });
  await page.clock.resume();
  await page.addInitScript(() => localStorage.setItem('ft_session', '1'));
  const calls = { today: 0, start: 0, progress: 0, finish: 0, me: 0, board: 0 };
  await page.route(`${API}/v1/daily/today**`, (r) => {
    calls.today++;
    return r.fulfill(ok(today));
  });
  await page.route(`${API}/v1/daily/${DAY}/start`, (r) => {
    calls.start++;
    return r.fulfill(
      ok({
        runId: 'dly_e2e',
        status: 'started',
        rev: ENGINE_REV,
        startedAt: NOW.toISOString(),
        fresh: calls.start === 1,
        challenge,
      }),
    );
  });
  await page.route(`${API}/v1/daily/${DAY}/progress`, (r) => {
    calls.progress++;
    return r.fulfill(ok({ ok: true }));
  });
  await page.route(`${API}/v1/daily/${DAY}/finish`, (r) => {
    calls.finish++;
    return r.fulfill(
      ok({
        day: DAY,
        status: 'finished',
        runId: 'dly_e2e',
        score: 1234,
        rank: 3,
        ranked: 10,
        linked: true,
        final: false,
        streak: { current: 0, best: 0 },
        mark: null,
      }),
    );
  });
  // 이미 올린 결과를 다시 열면 지금 순위 · 표식 · 연속 참여를 새로 받는다.
  await page.route(`${API}/v1/daily/${DAY}/me`, (r) => {
    calls.me++;
    return r.fulfill(
      ok({
        day: DAY,
        status: 'finished',
        runId: 'dly_e2e',
        score: 1234,
        rank: 2,
        ranked: 11,
        linked: true,
        final: false,
        streak: { current: 3, best: 5 },
        mark: null,
      }),
    );
  });
  await page.route(`${API}/v1/daily/*/board`, (r) => {
    calls.board++;
    const day = new URL(r.request().url()).pathname.split('/')[3];
    return r.fulfill(
      ok({
        day,
        final: day !== DAY,
        total: 2,
        rows: [
          { rank: 1, owner: '가나', score: 2000, status: 'finished', summary: null },
          { rank: 2, owner: null, score: 1234, status: 'finished', summary: null },
        ],
      }),
    );
  });
  return calls;
}

const normalSave = (page: Page) =>
  page.evaluate(() => {
    const g = JSON.parse(localStorage.getItem('ft_save') ?? 'null') as {
      cid: string;
      name: string;
      year: number;
      phase: number;
    } | null;
    return g && { cid: g.cid, name: g.name, year: g.year, phase: g.phase };
  });

test('오늘의 커리어: 시작하면 그날 판을 뛰고, 홈으로 나오면 내 커리어가 그대로 돌아온다', async ({
  page,
}) => {
  const calls = await stubDaily(page);
  await startCareer(page);
  const mine = await normalSave(page);
  expect(mine).not.toBeNull();
  await page.locator('[data-act="home"]').click();

  const tile = page.locator('[data-act="home-daily"]');
  await expect(tile).toContainText('오늘의 커리어');
  await expect(tile).toContainText('128명 참여');
  await expect(tile).toContainText(/오늘 선수 .+ · 어제 1위 5,100점/);
  // T-11-970 홈 칸은 히어로 바로 아래에 있고, 누르면 바로 소개 화면이다.
  const [hero, box] = [
    await page.locator('[data-act="continue"]').boundingBox(),
    await tile.boundingBox(),
  ];
  expect(box!.y).toBeGreaterThan(hero!.y);
  expect(box!.y - (hero!.y + hero!.height)).toBeLessThan(120);
  await tile.click();
  await expect(page.locator('[data-daily-player]')).toBeVisible();
  await expect(page.locator('[data-daily]')).toContainText('12/1 오늘의 커리어');
  // 홈 칸과 소개 화면은 같은 today 메모를 쓴다.
  expect(calls.today).toBe(1);
  await page.locator('[data-act="daily-start"]').click();

  await expect(page.locator('[data-daily-band]')).toHaveText(
    /^오늘의 커리어 · 1[12]시간 \d+분 남음 · 첫 시즌 진행 중$/,
  );
  expect(calls.start).toBe(1);
  // 프리시즌 한 구간을 뛰면(중계 없이 리포트만) 저널에 입력이 쌓이고, 일반 세이브는 그대로다.
  await page.locator('[data-act="advance"]').click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (JSON.parse(localStorage.getItem('ft_daily')!) as { j: { ops: unknown[] } }).j.ops.length,
      ),
    )
    .toBeGreaterThan(0);
  await clearPendingEvent(page);
  expect(await normalSave(page)).toEqual(mine);
  const dailyName = await page.locator('.player h1').textContent();

  // 홈으로 나오면 내 커리어가 돌아오고, 홈 칸은 이어 하기를 보인다.
  await page.locator('[data-act="home"]').click();
  await expect(page.locator('[data-act="continue"]')).toHaveAttribute(
    'aria-label',
    new RegExp(mine!.name),
  );
  await expect(tile).toContainText('이어 하기');
  await page.locator('[data-act="continue"]').click();
  await expect(page.locator('[data-daily-band]')).toHaveCount(0);
  await expect(page.locator('.player h1')).toContainText(mine!.name);

  // 홈 칸을 누르면 소개를 거치지 않고 저널로 바로 이어 한다(도전권을 다시 받지 않는다).
  await page.locator('[data-act="home"]').click();
  await tile.click();
  await expect(page.locator('[data-daily-band]')).toBeVisible();
  await expect(page.locator('.player h1')).toHaveText(dailyName!);
  expect(calls.start).toBe(1);
  // 시작(쓰기)이 메모를 비워 그 뒤 한 번만 다시 부르고, 홈 · 소개를 오가도 더 부르지 않는다.
  expect(calls.today).toBe(2);
});

test('오늘의 커리어 결과: 끝낸 판은 결과 화면에서 한 번만 올리고 임시 순위를 보인다', async ({
  page,
}) => {
  const calls = await stubDaily(page);
  await page.addInitScript(
    ({ challenge, rev }) => {
      if (localStorage.getItem('ft_daily')) return;
      localStorage.setItem(
        'ft_daily',
        JSON.stringify({
          v: 1,
          runId: 'dly_e2e',
          rev,
          challenge,
          j: {
            v: 1,
            rev,
            day: challenge.day,
            seed: challenge.seed,
            name: 'A',
            number: 9,
            cid: 'c',
            ops: [],
          },
          status: 'done',
          result: {
            score: 1234,
            summary: {
              retireAge: 33,
              seasons: 16,
              peak: 88,
              apps: 500,
              goals: 210,
              assists: 90,
              trophies: 7,
              clubs: [],
            },
          },
        }),
      );
    },
    { challenge, rev: ENGINE_REV },
  );
  await page.goto('/');
  const tile = page.locator('[data-act="home-daily"]');
  await expect(tile).toContainText('오늘 결과 보기');
  await tile.click();
  // T-11-970 끝낸 날은 홈 칸이 결과 화면으로 바로 간다.
  await expect(page.locator('[data-daily-score]')).toHaveText('1,234');
  await expect(page.locator('[data-daily-rank]')).toHaveText('지금 3위 / 10명');
  await expect(page.locator('[data-daily-result]')).toContainText('은퇴 나이');
  expect(calls.finish).toBe(1);

  // 다시 열어도 이미 받은 결과를 쓴다(다시 올리지 않는다).
  await page.locator('[data-act="daily-back-career"]').click();
  await tile.click();
  await expect(page.locator('[data-daily-rank]')).toHaveText('지금 2위 / 11명');
  await expect(page.locator('[data-rank-share]')).toHaveText('상위 19%');
  await expect(page.locator('[data-daily-streak]')).toHaveText('3일 연속 참여 · 최고 5일');
  expect(calls.finish).toBe(1);
  expect(calls.me).toBe(1);

  // T-11-865d 공유 이미지: 이 기기 결과로 1080×1350 이미지를 만든다(주소는 이미지에 없다).
  await page.locator('[data-act="daily-share-make"]').click();
  await expect(page.locator('[data-daily-share-preview]')).toBeVisible();

  // 순위표: 결과 화면의 [순위표 보기]는 기록실 데일리 탭 '같은 선수' 칸(오늘 순위 + 어제 확정 1~3위)으로 간다. 다른 탭에 갔다 와도
  // 날마다 1분 메모로 한 번만 받는다(오늘 · 어제 두 번).
  await page.locator('[data-act="daily-board"]').click();
  await expect(page.locator('[data-daily-seg="same"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-daily-row]')).toHaveCount(4);
  await expect(page.locator('[data-daily-yesterday-top]')).toBeVisible();
  await expect(page.locator('[data-daily-board]')).toContainText('이름 없는 구단주');
  // 끝낸 날은 '같은 선수' 칸의 버튼도 결과를 보인다.
  await expect(page.locator('[data-act="daily-open"]')).toHaveText('오늘 결과 보기');
  const boards = calls.board;
  await page.locator('[data-hof-tab="legends"]').click();
  await page.locator('[data-hof-tab="daily"]').click();
  await expect(page.locator('[data-daily-row]')).toHaveCount(4);
  expect(calls.board).toBe(boards);
  // '자유 커리어' 칸은 지금까지의 오늘의 랭킹 그대로다.
  await page.route(`${API}/v1/hof/daily**`, (r) =>
    r.fulfill(ok({ day: DAY, resetAt: '2026-12-01T15:00:00.000Z', entries: [], yesterday: null })),
  );
  await page.locator('[data-daily-seg="free"]').click();
  await expect(page.locator('[data-daily-seg-lead]')).toHaveText(
    '각자 키운 커리어로 오늘 은퇴한 선수 순위예요.',
  );
  await expect(page.locator('section[data-daily-rank]')).toBeVisible();
});

/** 홈 칸 아래 첫 블록이 응답 전후로 움직이지 않는지 본다. 응답은 release를 부를 때 나간다. */
async function heldToday(page: Page, reply: (r: Route) => Promise<void>) {
  await page.clock.install({ time: NOW });
  await page.clock.resume();
  const gates: (() => void)[] = [];
  await page.route(`${API}/v1/daily/today**`, async (r) => {
    await new Promise<void>((done) => gates.push(done));
    await reply(r);
  });
  return async () => {
    await expect.poll(() => gates.length).toBeGreaterThan(0);
    gates.splice(0).forEach((go) => go());
  };
}
/** 히어로와 그 아래 블록(소식 띠 등) 사이 간격 — 오늘의 커리어 칸이 차지한 자리. */
const gapUnderHero = (page: Page) =>
  page.evaluate(() => {
    const hero = document.querySelector('.hero-home')!;
    const isTile = (el: Element) => el.matches('.sk-block, .home-daily');
    let el = hero.nextElementSibling;
    while (el && (isTile(el) || !el.getBoundingClientRect().height)) el = el.nextElementSibling;
    return Math.round(el!.getBoundingClientRect().top - hero.getBoundingClientRect().bottom);
  });

test('오늘의 커리어를 불러오지 못하면 잡아 둔 자리에 안내를 보이고, 누르면 소개에서 다시 부른다', async ({
  page,
}) => {
  const release = await heldToday(page, (r) => r.abort());
  await page.goto('/');
  await expect(page.locator('.hero-home + .sk-block')).toHaveCount(1);
  const before = await gapUnderHero(page);
  await release();
  const retry = page.locator('[data-act="home-daily-retry"]');
  await expect(retry).toContainText('불러오지 못했어요');
  expect(await gapUnderHero(page)).toBe(before);
  await page.unroute(`${API}/v1/daily/today**`);
  await page.route(`${API}/v1/daily/today**`, (r) => r.fulfill(ok(today)));
  await retry.click();
  await expect(page.locator('[data-daily-player]')).toBeVisible();
});

test('오늘의 커리어가 닫혀 있던 기기는 다음 방문부터 자리를 잡지 않고, 실패해도 칸이 없다', async ({
  page,
}) => {
  let fail = false;
  const release = await heldToday(page, (r) =>
    fail ? r.abort() : r.fulfill(ok({ ...today, open: false, challenge: null })),
  );
  await page.goto('/');
  await release();
  await expect(page.locator('.hero-home + .sk-block')).toHaveCount(0);
  await expect(page.locator('.home-daily')).toHaveCount(0);
  const closed = await gapUnderHero(page);
  for (fail of [false, true]) {
    await page.reload();
    await expect(page.locator('.hero-home')).toBeVisible();
    await expect(page.locator('.hero-home + .sk-block')).toHaveCount(0);
    const isToday = (r: Request) => r.url().includes('/v1/daily/today');
    const done = fail
      ? page.waitForEvent('requestfailed', isToday)
      : page.waitForEvent('requestfinished', isToday);
    await release();
    await done;
    await page.waitForTimeout(200);
    await expect(page.locator('.home-daily')).toHaveCount(0);
    expect(await gapUnderHero(page)).toBe(closed);
  }
});

test('오늘의 커리어가 닫혀 있으면 데일리 탭은 칸 없이 오늘의 랭킹 그대로다', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.clock.resume();
  await page.route(`${API}/v1/daily/today**`, (r) =>
    r.fulfill(ok({ ...today, open: false, challenge: null })),
  );
  await page.route(`${API}/v1/hof/daily**`, (r) =>
    r.fulfill(ok({ day: DAY, resetAt: '2026-12-01T15:00:00.000Z', entries: [], yesterday: null })),
  );
  await page.goto('/');
  await page.locator('[data-act="hof"]').click();
  await page.locator('[data-hof-tab="daily"]').click();
  await expect(page.locator('section[data-daily-rank]')).toBeVisible();
  await expect(page.locator('[data-daily-seg]')).toHaveCount(0);
  await expect(page.locator('[data-daily-board]')).toHaveCount(0);
});
