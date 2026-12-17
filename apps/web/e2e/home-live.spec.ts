import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { ok, API } from './helpers.js';

// T-10-030 홈 라이브 현황: 서버 숫자(0은 숨김) + 소식 티커(한 줄씩 올라감, 일시정지·감속 모션이면 멈춤).
const ID = '5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
// 응답의 now와 소식 시각을 같은 기준 시각에서 만든다 — 따로 Date.now()를 읽으면 ms가 넘어가 '30분 전'이 '29분 전'으로 내려간다.
const NOW = Date.now();
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const season = (min: number, over: Record<string, unknown> = {}) => ({
  kind: 'season',
  at: ago(min),
  name: null,
  pos: 'FW',
  club: '테스트 FC',
  league: 'K리그1',
  apps: 30,
  goals: 12,
  assists: 4,
  cs: null,
  honor: null,
  first: false,
  ...over,
});
const live = {
  now: new Date(NOW).toISOString(),
  stats: { online: 3, playing: 3, seasonsToday: 17, newToday: 0, retiredToday: 2 },
  feed: [
    {
      kind: 'retire',
      at: ago(0),
      careerId: ID,
      name: '김오프',
      pos: 'MF',
      number: 8,
      score: 540,
      lastClub: '테스트 FC',
    },
    season(4, { club: '청운고', first: true }),
    season(30, { honor: 'K리그1 우승', name: '도하람' }), // 이름 공개를 켠 진행 중 커리어(T-10-065)
    season(90, { pos: 'GK', cs: 11, goals: 0, assists: 0 }),
    season(60 * 30),
  ],
  // T-11-815 라이브 지도(cron이 굳힌 리그별 인원).
  map: {
    at: new Date(NOW).toISOString(),
    careers: 57,
    nations: 4,
    leagues: [
      { league: 'K리그1', n: 25 },
      { league: '프리미어리그', n: 20 },
      { league: 'J1리그', n: 12 },
    ],
  },
};
async function stub(page: Page, body: unknown = live, status = 200) {
  await page.route(`${API}/v1/live`, (r) =>
    r.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(status === 200 ? { data: body } : {}),
    }),
  );
}
const rowsText = (page: Page) =>
  page.locator('[data-home-live] .live-row:not([aria-hidden])').allInnerTexts();

test('숫자와 소식 티커를 보여 주고, 한 줄씩 올라가다 일시정지로 멈춘다', async ({ page }) => {
  await stub(page);
  await page.goto('/');
  const card = page.locator('[data-home-live]');
  await expect(card.getByRole('heading', { name: '지금 오프사이드에서는' })).toBeVisible();
  // 0인 숫자(오늘 새 선수)는 숨긴다.
  await expect(card.locator('[data-live-stat]')).toHaveCount(3);
  await expect(card.locator('[data-live-stat="playing"]')).toContainText('3현재 접속 중');
  await expect(card.locator('[data-live-stat="new"]')).toHaveCount(0);

  const first = await rowsText(page);
  expect(first).toHaveLength(3);
  expect(first[0]).toMatch(/김오프 은퇴 · 레전드 점수 540\s*방금/);
  expect(first[1]).toMatch(/익명의 공격수 청운고에서 첫 시즌을 마쳤어요\s*4분 전/);
  expect(first[2]).toMatch(/도하람 K리그1 우승 · 테스트 FC\s*30분 전/);
  // 한 줄 올라가면 둘째 줄이 맨 위로, 넷째 소식이 아래에서 들어온다.
  await expect
    .poll(async () => (await rowsText(page)).join('|'), { timeout: 6_000 })
    // 맨 앞에 청운고 엠블럼 글자(T-10-064)가 붙는다. ^는 빠져나가는 줄이 남은 중간 프레임을 거른다.
    .toMatch(
      /^(?:청\s+)?익명의 공격수 청운고.*\|.*K리그1 우승.*\|익명의 골키퍼 테스트 FC 시즌 30경기 무실점 11\s*1시간 전$/s,
    );

  await card.locator('[data-act="live-pause"]').click();
  await expect(card.locator('[data-act="live-pause"]')).toHaveAttribute('aria-pressed', 'true');
  // 글자 대신 아이콘: 멈추면 재생 아이콘으로 바뀐다(마우스 안내 문구도 함께).
  await expect(card.locator('[data-act="live-pause"]')).toHaveAttribute('title', '다시 재생');
  await expect(card.locator('[data-act="live-pause"] rect')).toHaveCount(0);
  await page.mouse.move(0, 0);
  const paused = await rowsText(page);
  await page.waitForTimeout(4_500);
  expect(await rowsText(page)).toEqual(paused);

  const axe = await new AxeBuilder({ page }).include('[data-home-live]').analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

// T-10-072: 소켓으로 온 새 소식은 1분 조회를 기다리지 않고 맨 위에 들어오고, 오늘 숫자도 그만큼 오른다.
test('실시간 소켓으로 온 새 소식이 바로 맨 위에 보이고 숫자가 오른다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stub(page);
  let sendEvent: (e: unknown) => void = () => {};
  let connected = false;
  await page.routeWebSocket(`${API.replace('http', 'ws')}/v1/live/ws*`, (ws) => {
    sendEvent = (event) => ws.send(JSON.stringify({ type: 'event', event }));
    connected = true;
  });
  await page.goto('/');
  const card = page.locator('[data-home-live]');
  await expect(card.locator('[data-live-stat="seasons"]')).toContainText('17');
  await expect.poll(() => connected).toBe(true);

  // 마지막 조회(now) 이전 소식·이미 보이는 소식은 무시한다.
  sendEvent(season(5, { club: '옛 소식 FC' }));
  sendEvent(live.feed[0]);
  sendEvent(season(-1, { club: '새싹고', first: true, name: '이실시' }));
  await expect(card.locator('.live-row').first()).toContainText(
    '이실시 새싹고에서 첫 시즌을 마쳤어요',
  );
  await expect(card.locator('.live-row')).toHaveCount(3);
  await expect(card).not.toContainText('옛 소식 FC');
  await expect(card.locator('[data-live-stat="seasons"]')).toContainText('18');
  await expect(card.locator('[data-live-stat="new"]')).toContainText('1오늘 새 선수');
});

test('로그인 없이 접속 수를 받고, 소켓 증감은 오늘 시즌 수와 별개로 표시한다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stub(page);
  let presence: (online: number) => void = () => {};
  await page.routeWebSocket(`${API.replace('http', 'ws')}/v1/live/ws*`, (ws) => {
    presence = (online) =>
      ws.send(
        JSON.stringify({ type: 'presence', online, at: new Date(NOW + 60_000).toISOString() }),
      );
    presence(4); // 첫 GET 응답보다 먼저 도착해도 유지한다.
  });
  await page.goto('/');
  const card = page.locator('[data-home-live]');
  await expect(card.locator('[data-live-stat="playing"]')).toContainText('4현재 접속 중');
  presence(0);
  await expect(card.locator('[data-live-stat="playing"]')).toContainText('0현재 접속 중');
  await expect(card.locator('[data-live-stat="seasons"]')).toContainText('17');
});

test('은퇴 소식을 누르면 그 선수 상세가 열린다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stub(page);
  const entry = {
    id: ID,
    name: '김오프',
    pos: 'MF',
    number: 8,
    retireAge: 35,
    peak: 88,
    legendScore: 540,
    apps: 500,
    goals: 90,
    assists: 150,
    trophies: 4,
    awards: 2,
    caps: 40,
    ballon: 0,
    lastClub: '테스트 FC',
    retiredAt: ago(0),
    hasDetail: false,
  };
  await page.route(`${API}/v1/hof/${ID}`, (r) => r.fulfill(ok({ entry, snapshot: null })));
  await page.goto('/');
  // 감속 모션이면 움직이지 않고 최신 3줄만, 일시정지 버튼도 없다.
  await expect(page.locator('[data-home-live] .live-row')).toHaveCount(3);
  await expect(page.locator('[data-act="live-pause"]')).toHaveCount(0);
  await page
    .locator('[data-home-live]')
    .getByRole('button', { name: /김오프 은퇴/ })
    .click();
  // 이름 앞에 국적 국기가 붙는다.
  await expect(page.locator('.film-open h1')).toHaveText('🇰🇷김오프');
  await page.goBack();
  await expect(page.locator('[data-home-live]')).toBeVisible();
});

// T-10-041: 실패하면 카드를 거두던 때는 아래 타일·명예의 전당이 한꺼번에 올라가 CLS 0.23이 났다.
test('서버에 연결하지 못하면 같은 자리에 안내를 띄우고, 아무 활동이 없으면 카드를 숨긴다', async ({
  page,
}) => {
  await stub(page, null, 503);
  await page.goto('/');
  await expect(page.locator('[data-home-news]')).toBeVisible();
  await expect(page.locator('[data-home-live-offline]')).toContainText('불러오지 못했어요');
  await expect(page.locator('[data-home-live-offline] .live-stats b').first()).toHaveText('–');

  await page.unroute(`${API}/v1/live`);
  await stub(page, {
    now: new Date().toISOString(),
    stats: { online: null, playing: 0, seasonsToday: 0, newToday: 0, retiredToday: 0 },
    feed: [],
  });
  await page.reload();
  await expect(page.locator('[data-home-news]')).toBeVisible();
  await expect(page.locator('[data-home-live]')).toHaveCount(0);
});

// T-10-038: 응답이 늦게 와도 카드가 끼어들며 아래 타일을 밀지 않는다(PageSpeed 모바일 CLS 0.3).
test('라이브 응답이 늦어도 첫 화면이 밀리지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 823 });
  await page.route(`${API}/v1/live`, async (r) => {
    await new Promise((res) => setTimeout(res, 800));
    await r.fulfill(ok(live));
  });
  // T-11-970 히어로 바로 아래 '오늘의 커리어' 칸도 운영처럼 열어 두고 늦게 준다(뼈대와 칸 높이가 같아야 한다).
  await page.route(`${API}/v1/daily/today**`, async (r) => {
    await new Promise((res) => setTimeout(res, 800));
    const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
    await r.fulfill(
      ok({
        day,
        open: true,
        endsAt: new Date(Date.parse(`${day}T00:00:00+09:00`) + 86400_000).toISOString(),
        challenge: {
          day,
          seed: 20261201,
          rev: 1,
          bal: { v: 0, values: {} },
          cs: { v: 0, values: {} },
        },
        players: 12,
        lastTop: 5100,
      }),
    );
  });
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as {
        value: number;
        hadRecentInput: boolean;
      }[]) {
        if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto('/');
  await expect(page.locator('[data-home-live] [data-live-stat="playing"]')).toContainText('3');
  await expect(page.locator('[data-act="home-daily"]')).toBeVisible();
  await page.waitForTimeout(300);
  // 카드가 끼어들던 때는 모바일에서 0.23+였다. 웹폰트 교체로 히어로 줄 수가 바뀌던 몫은 제목 줄 고정·문단 폭 em(T-11-050)으로
  // 없앴다(CI 리눅스엔 한글 폰트가 없어 교체 전 글꼴 폭이 크게 다르다). 남는 값은 글꼴 메트릭 차이와 라이브 자리표시 칸 수 변화다.
  expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(
    0.1,
  );
});

// T-10-045: 폴링은 분 단위(CLAUDE.md 백엔드 보호). 1분이 되기 전에는 다시 묻지 않는다.
test('라이브는 1분마다 한 번만 다시 받는다', async ({ page }) => {
  // install()만 하면 가짜 시계가 실제 시간만큼 흐른다 — CI에서 첫 화면까지 1초가 넘게 걸리면 runFor(59초)가
  // 폴링 간격(60초)을 넘겨 버린다. 로드 전에 멈춰 두고 runFor로만 시간을 보낸다.
  await page.clock.install({ time: NOW });
  await page.clock.pauseAt(NOW + 1_000);
  let calls = 0;
  await page.route(`${API}/v1/live`, (r) => {
    calls++;
    return r.fulfill(ok(live));
  });
  await page.goto('/');
  await expect(page.locator('[data-home-live]')).toBeVisible();
  expect(calls).toBe(1);
  await page.clock.runFor(59_000);
  expect(calls).toBe(1);
  await page.clock.runFor(2_000);
  await expect.poll(() => calls).toBe(2);
});

// T-10-066: 다른 유저가 구단명을 다른 클럽의 기본 이름('런던 해머스' = pl-15)으로 바꿔 올린 기록이라도, 클럽 id가
// 있으면 제 클럽(k1-0 울산 블루타이거즈)의 엠블럼을 그린다. id 없는 옛 기록은 이름으로 찾는다.
test('클럽 id가 있으면 이름이 다른 클럽의 기본 이름과 같아도 제 클럽 엠블럼을 그린다', async ({
  page,
}) => {
  await stub(page, {
    ...live,
    feed: [
      season(1, { club: '런던 해머스', clubId: 'k1-0' }),
      season(2, { club: '울산 블루타이거즈' }),
      season(3, { club: '런던 해머스' }),
    ],
  });
  await page.goto('/');
  const rows = page.locator('[data-home-live] .live-row:not([aria-hidden])');
  await expect(rows).toHaveCount(3);
  // 엠블럼마다 clipPath id가 달라 그 부분만 지우고 비교한다.
  const crest = (i: number) =>
    rows
      .nth(i)
      .locator('svg.club-badge')
      .evaluate((el) => el.innerHTML.replace(/(id="|url\(#)[^")]+/g, '$1'));
  const [renamed, byId, byName] = [await crest(0), await crest(1), await crest(2)];
  expect(renamed).toBe(byId);
  expect(renamed).not.toBe(byName);
});

// T-11-815 홈 라이브 지도: 나라 점 · 말풍선 · 칩으로 고르기.
test('라이브 지도는 지금 뛰는 나라를 보여 주고, 칩으로 나라를 고르면 말풍선이 바뀐다', async ({
  page,
}) => {
  await stub(page);
  await page.goto('/');
  const map = page.locator('[data-home-live] .live-map');
  await expect(map.locator('.live-map-head')).toContainText('57명이 지금 뛰고 있어요');
  await expect(map.locator('.live-map-head small')).toContainText('국적 4개 · 3개 나라');
  await expect(map.locator('circle.live-map-spot')).toHaveCount(3);
  await expect(
    map.getByRole('img', { name: '지금 3개 나라에서 57명이 뛰고 있어요' }),
  ).toBeVisible();
  // 처음엔 가장 최근 시즌 소식(청운고 · K리그1)의 나라를 가리킨다.
  const bubble = map.locator('.live-map-bubble');
  await expect(bubble).toContainText('대한민국 · 25명');
  await expect(bubble).toContainText('청운고에서 첫 시즌을 마쳤어요');
  await map.locator('[data-live-spot="LHR"]').click();
  await expect(map.locator('[data-live-spot="LHR"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(bubble).toContainText('잉글랜드 · 20명');
  await expect(bubble).toContainText('지금 이곳에서 시즌을 치르는 중이에요');
});

test('지도가 없는 응답이면 지도 자리를 접는다', async ({ page }) => {
  await stub(page, { ...live, map: null });
  await page.goto('/');
  await expect(page.locator('[data-home-live] [data-live-stat="playing"]')).toBeVisible();
  await expect(page.locator('[data-home-live] .live-map')).toHaveCount(0);
});
