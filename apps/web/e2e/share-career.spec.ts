import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { retireFromMarket, API } from './helpers.js';

// T-10-029: 은퇴 화면 맨 아래 — 로그인하지 않았으면 로그인을 권하고, 구글 로그인했으면 보기 전용 공유 링크
// (/career/<id>)를 만든다. 링크를 연 사람은 크레딧 연출로 리포트를 보고 자기 커리어를 시작할 수 있다.
const profile = (google: boolean) => ({
  data: {
    id: 'u1',
    linked: { google, toss: false },
    googleEmailMasked: google ? 'te***@gmail.com' : null,
    recoveryCodeIssuedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    nickname: null,
  },
});
const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

/** 프로필·은퇴 업로드·명예의 전당 상세를 스텁한다. 상세는 이 기기가 올린 은퇴 요약을 그대로 돌려준다. */
async function stubApi(page: Page, state: { google: boolean }) {
  const uploaded = new Map<string, Record<string, unknown>>();
  await page.route(`${API}/v1/profile`, (r) => r.fulfill(json(profile(state.google))));
  await page.route(/\/v1\/careers\/[^/]+\/(seasons\/\d+|retirement)$/, async (r) => {
    const m = /careers\/([^/]+)\/retirement$/.exec(r.request().url());
    if (m) uploaded.set(m[1]!, r.request().postDataJSON() as Record<string, unknown>);
    await r.fulfill(json({ data: {} }));
  });
  await page.route(/\/v1\/hof\/[0-9a-f-]{36}$/, async (r) => {
    const id = r.request().url().split('/').pop()!;
    const b = uploaded.get(id);
    if (!b)
      return r.fulfill(
        json(
          {
            error: {
              code: 'VALIDATION_FAILED',
              message: '없음',
              retryable: false,
              details: { reason: 'HOF_NOT_FOUND' },
            },
          },
          404,
        ),
      );
    const entry = {
      id,
      name: b.publicName ?? null,
      pos: 'FW',
      number: 10,
      retireAge: b.retireAge,
      peak: b.peak,
      legendScore: b.legendScore,
      apps: b.apps,
      goals: b.goals,
      assists: b.assists,
      trophies: b.trophies,
      awards: b.awards,
      caps: b.caps,
      ballon: b.ballon,
      lastClub: b.lastClub,
      retiredAt: '2026-09-26T00:00:00.000Z',
      hasDetail: true,
      title: b.title ?? null,
    };
    await r.fulfill(json({ data: { entry, snapshot: b.snapshot } }));
  });
  return uploaded;
}

async function retireNow(page: Page) {
  await retireFromMarket(page, 34); // 짧은 커리어는 공유 카드 대신 안내가 나온다(T-10-032).
  await expect(page.locator('[data-credit="player"]')).toBeVisible();
}

test('로그인하지 않아도 공유 버튼이 화면 아래에 고정돼 링크를 복사하고, 로그인 권유는 기록 보관용이다 (T-10-067)', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // T-10-118 공유 시트가 있으면 그걸 쓰므로, 여기선 시트가 없는 브라우저(클립보드 복사 경로)로 고정한다.
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  const state = { google: false };
  const uploaded = await stubApi(page, state);
  // 구글 로그인은 바로 성공해 앱의 OAuth 복귀 주소로 돌아온 것처럼 한다.
  await page.route(`${API}/v1/auth/google/start`, (r) => {
    state.google = true;
    return r.fulfill({
      status: 302,
      headers: { location: `${new URL(page.url()).origin}/settings?google=linked` },
    });
  });
  await retireNow(page);
  // 크레딧 맨 위에서도, 맨 아래로 내려가도 공유 버튼이 보인다.
  const share = page.locator('[data-act="share-career"]');
  await expect(share).toBeInViewport();
  await page.locator('[data-act="new"]').scrollIntoViewIfNeeded();
  await expect(share).toBeInViewport();
  await expect(page.locator('[data-act="new"]')).toBeInViewport(); // 고정 버튼에 가리지 않는다
  await share.click();
  await expect(page.getByText('공유 링크를 복사했어요.')).toBeVisible();
  const url = await page.locator('.share-url').inputValue();
  expect(uploaded.has(new URL(url).pathname.split('/').pop()!)).toBe(true);

  const card = page.locator('[data-share="login"]');
  // T-11-898 팀 다리가 켜져 있으면(기본) 로그인 이유를 팀으로 말한다.
  await expect(card).toContainText('로그인하고 팀 만들기');
  await card.getByRole('button', { name: '구글로 로그인' }).click();
  await expect(page.getByText('구글 계정을 연결했어요.')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  // 설정 화면이 아니라 방금 은퇴한 선수 상세로 돌아오고, 공유 버튼은 그대로 있다.
  await expect(page.locator('.film-open h1')).toBeVisible();
  await expect(page.locator('[data-share="login"]')).toHaveCount(0);
  await expect(page.locator('[data-act="share-career"]')).toBeInViewport();
  // T-11-213 선수 상세 공유 바에는 공유 버튼만 있다 — 하단 메뉴로 홈에 간다.
  await expect(page.locator('[data-act="share-home"]')).toHaveCount(0);
  await page.locator('nav.main-nav [data-act="home"]').click();
  await expect(page.locator('[data-act="share-career"]')).toHaveCount(0);
  await expect(page.locator('[data-act="continue"], [data-act="new"]').first()).toBeVisible();
});

test('로그인했으면 공유 링크를 만들고, 링크를 연 사람은 보기 전용 리포트를 본다', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // T-10-118 공유 시트를 지원하는 브라우저면 시트를 먼저 띄운다(복사 안내 토스트는 없다).
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'share', {
      value: (data: ShareData) => {
        (window as unknown as { __shared: ShareData }).__shared = data;
        return Promise.resolve();
      },
    }),
  );
  const uploaded = await stubApi(page, { google: true });
  await retireNow(page);
  await expect(page.locator('[data-share="login"]')).toHaveCount(0);
  await page.locator('[data-act="share-career"]').click();
  await expect(page.locator('.share-url')).toBeVisible();
  const url = await page.locator('.share-url').inputValue();
  // T-11-676 공유 버튼으로 만든 링크라는 표시(UTM)가 붙는다.
  expect(url).toMatch(
    /^http:\/\/localhost:\d+\/career\/[0-9a-f-]{36}\?utm_source=offside_web&utm_medium=share&utm_campaign=career_share$/,
  );
  expect(
    await page.evaluate(() => (window as unknown as { __shared?: ShareData }).__shared?.url),
  ).toBe(url);
  await expect(page.getByText('공유 링크를 복사했어요.')).toHaveCount(0);
  expect(uploaded.has(new URL(url).pathname.split('/').pop()!)).toBe(true);

  // 링크를 연다: 환경설정 '선수 이름 공개'가 기본으로 켜져 있어 이름이 보이고(T-10-065), 주인 기능(이름 공개·공유)은 없다.
  await page.goto(url);
  await expect(page.locator('[data-shared="view"]')).toHaveText('공유받은 은퇴 커리어 · 보기 전용');
  await expect(page.locator('.film-open h1')).not.toContainText('익명의');
  await expect(page.locator('[data-credit="career"]')).toBeVisible();
  await expect(page.locator('[data-act="hof-public"]')).toHaveCount(0);
  await expect(page.locator('[data-act="share-career"]')).toHaveCount(0);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(
    axe.violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);

  // 이 브라우저엔 세이브가 있으니 내 커리어로 돌아간다(주소도 / 로 바뀐다).
  await page.locator('[data-act="shared-start"]').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('[data-act="continue"], [data-act="new"]').first()).toBeVisible();
});

test('T-11-668 공유 시트를 닫으면 조용히 끝나고, 시트가 거절되면 복사로 넘어간다', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // 첫 탭은 사용자가 시트를 닫고(AbortError), 둘째 탭은 브라우저가 시트를 거절한다(NotAllowedError).
  await page.addInitScript(() => {
    let calls = 0;
    Object.defineProperty(navigator, 'share', {
      value: () => {
        calls += 1;
        return Promise.reject(
          new DOMException('x', calls === 1 ? 'AbortError' : 'NotAllowedError'),
        );
      },
    });
  });
  await stubApi(page, { google: true });
  await retireNow(page);
  const share = page.locator('[data-act="share-career"]');
  await share.click();
  await expect(page.locator('.share-url')).toBeVisible();
  await expect(share).toBeEnabled();
  await expect(page.getByText('공유 링크를 복사했어요.')).toHaveCount(0);
  await share.click();
  await expect(page.getByText('공유 링크를 복사했어요.')).toBeVisible();
  const url = await page.locator('.share-url').inputValue();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
});

test('없는 공유 링크는 안내와 시작 버튼을 보여 준다', async ({ page }) => {
  await stubApi(page, { google: false });
  await page.goto('/career/00000000-0000-4000-8000-000000000000');
  await expect(page.locator('[data-shared="unavailable"]')).toContainText('기록을 찾을 수 없어요');
  await expect(page.locator('[data-act="shared-start"]')).toHaveText('나도 커리어 시작하기 →');
});

test('은퇴 기록이 아직 서버에 없으면 연결 오류가 아니라 "아직 올리지 못했다"고 알린다', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await stubApi(page, { google: true });
  // 은퇴 업로드가 계속 실패해(5xx) 서버엔 기록이 없다. 나중에 등록한 route가 먼저 잡는다.
  await page.route(/\/v1\/careers\/[^/]+\/retirement$/, (r) =>
    r.fulfill({
      status: 503,
      json: { error: { code: 'UNAVAILABLE', message: '점검 중', retryable: true } },
    }),
  );
  await retireNow(page);
  await page.locator('[data-act="share-career"]').click();
  await expect(
    page.getByText('기록을 아직 서버에 올리지 못했어요. 잠시 후 다시 시도해 주세요.'),
  ).toBeVisible();
  await expect(page.locator('.share-url')).toHaveCount(0);
});

test('T-11-433 은퇴 업로드가 대기 중이면 상태 줄과 다시 올리기를 보여 주고, 누르면 올라간다', async ({
  page,
}) => {
  const uploaded = await stubApi(page, { google: true });
  let down = true;
  const puts: string[] = [];
  await page.route(/\/v1\/careers\/[^/]+\/retirement$/, async (r) => {
    puts.push(r.request().url());
    if (down)
      return r.fulfill({
        status: 503,
        json: { error: { code: 'SERVICE_UNAVAILABLE', message: '점검 중', retryable: true } },
      });
    return r.fallback();
  });
  await retireNow(page);
  const status = page.locator('[data-share="bar"] .upload-status');
  await expect(status).toHaveAttribute('data-upload', 'pending');
  await expect(status).toContainText('서버 반영 대기 중이에요.');
  const tries = puts.length;
  // 폴링하지 않는다: 버튼을 누르기 전에는 다시 보내지 않는다.
  await page.waitForTimeout(1500);
  expect(puts.length).toBe(tries);

  down = false;
  await status.locator('[data-act="upload-retry"]').click();
  await expect(page.getByText('기록을 서버에 올렸어요.')).toBeVisible();
  await expect(status).toHaveCount(0);
  expect(uploaded.size).toBe(1);
});

test('T-11-433 서버가 은퇴 기록을 거절하면 이유를 보여 주고, 공유 링크도 잠시 후 대신 이유를 말한다', async ({
  page,
}) => {
  await stubApi(page, { google: true });
  await page.route(/\/v1\/careers\/[^/]+\/retirement$/, (r) =>
    r.fulfill({
      status: 400,
      json: {
        error: {
          code: 'VALIDATION_FAILED',
          message: '시즌 기록이 있어야 은퇴를 기록할 수 있어요.',
          retryable: false,
          details: { reason: 'NO_SEASONS' },
        },
      },
    }),
  );
  await retireNow(page);
  const status = page.locator('[data-share="bar"] .upload-status');
  await expect(status).toHaveAttribute('data-upload', 'rejected');
  await expect(status).toContainText(
    '서버에 올리지 못했어요. 시즌 기록이 서버에 없어서 은퇴 기록을 받지 않았어요.',
  );
  await expect(status.locator('[data-act="upload-retry"]')).toHaveCount(0);
  await page.locator('[data-act="share-career"]').click();
  await expect(
    page.getByText('서버에 올리지 못한 기록이라 링크를 만들 수 없어요.', { exact: false }),
  ).toBeVisible();
  await expect(page.getByText('잠시 후 다시 시도해 주세요.')).toHaveCount(0);
  await expect(page.locator('.share-url')).toHaveCount(0);
});

test('T-11-439 공유받은 화면은 맨 위에도 시작 버튼이 있고, 공개된 이름은 맨 아래에서 신고할 수 있다', async ({
  page,
}) => {
  const ID = '0d000000-0000-4000-8000-0000000004b8';
  const calls: string[] = [];
  page.on('request', (r) => {
    if (/\/v1\/(reports|profile)/.test(r.url())) calls.push(`${r.method()} ${r.url()}`);
  });
  await page.route(new RegExp(`/v1/hof/${ID}$`), (r) =>
    r.fulfill(
      json({
        data: {
          entry: {
            id: ID,
            name: '공유왕',
            pos: 'FW',
            number: 9,
            retireAge: 34,
            peak: 86,
            legendScore: 500,
            apps: 300,
            goals: 150,
            assists: 70,
            trophies: 3,
            awards: 1,
            caps: 0,
            ballon: 0,
            lastClub: '맨체스터 스카이블루',
            retiredAt: '2026-09-26T00:00:00.000Z',
            hasDetail: false,
            title: null,
          },
          snapshot: null,
        },
      }),
    ),
  );
  await page.goto(`/career/${ID}`);
  await expect(page.locator('[data-shared="view"]')).toBeVisible();
  const top = page.locator('[data-act="shared-start-top"]');
  await expect(top).toBeInViewport();
  await expect(top).toHaveText('나도 커리어 시작하기 →');
  const report = page.locator('[data-act="name-report"]');
  await expect(report).toHaveText('선수 이름 신고');
  // 신고 버튼이 있어도 누르기 전에는 프로필 · 신고 API를 부르지 않는다.
  expect(calls).toEqual([]);
  // T-11-676 세이브가 없는 사람은 홈을 거치지 않고 바로 선수 만들기로 간다.
  await top.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('[data-act="next-candidates"]').first()).toBeVisible();
});

test.describe('T-11-790 공유받은 화면의 앱 받기', () => {
  const ID = '0d000000-0000-4000-8000-000000000779';
  const stubShared = (page: Page) =>
    page.route(new RegExp(`/v1/hof/${ID}$`), (r) =>
      r.fulfill(
        json({
          data: {
            entry: {
              id: ID,
              name: null,
              pos: 'FW',
              number: 9,
              retireAge: 34,
              peak: 86,
              legendScore: 500,
              apps: 300,
              goals: 150,
              assists: 70,
              trophies: 3,
              awards: 1,
              caps: 0,
              ballon: 0,
              lastClub: '맨체스터 스카이블루',
              retiredAt: '2026-09-26T00:00:00.000Z',
              hasDetail: false,
              title: null,
            },
            snapshot: null,
          },
        }),
      ),
    );

  test.describe('휴대폰', () => {
    test.use({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36',
    });
    test('끝 카드의 시작 버튼 아래에 그 기기의 스토어로 가는 버튼이 있고, 공유 캠페인이 실린다', async ({
      page,
    }) => {
      await stubShared(page);
      await page.goto(
        `/career/${ID}?utm_source=offside_app&utm_medium=share&utm_campaign=career_share`,
      );
      const store = page.locator('[data-act="shared-app-store"]');
      await expect(store).toHaveText('앱 받기');
      await expect(store).toHaveAttribute('data-store', 'android');
      const href = (await store.getAttribute('href'))!;
      expect(href).toContain('play.google.com/store/apps/details');
      expect(decodeURIComponent(href)).toContain('utm_campaign=career_share');
      // 주 버튼은 그대로 웹에서 시작하기다.
      await expect(page.locator('[data-act="shared-start"]')).toHaveText('나도 커리어 시작하기 →');
    });
  });

  test('PC에서는 앱 받기 버튼을 두지 않는다', async ({ page }) => {
    await stubShared(page);
    await page.goto(`/career/${ID}`);
    await expect(page.locator('[data-act="shared-start"]')).toBeVisible();
    await expect(page.locator('[data-act="shared-app-store"]')).toHaveCount(0);
  });
});
