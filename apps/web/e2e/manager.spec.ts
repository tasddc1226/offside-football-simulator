import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { API, ok } from './helpers.js';

// T-11-310 감독 커리어 — 시작(확인 창) · 기기에서 시즌 진행 · 확정 · 감독 칸 · 포기. 서버는 page.route로 흉내 낸다.

const A = '00000000-0000-4000-8000-000000000051';
const B = '00000000-0000-4000-8000-000000000052';
const MGR = 'mgr_00000000-0000-4000-8000-000000000061';

const candidate = (careerId: string, name: string, over: Record<string, unknown> = {}) => ({
  careerId,
  publicName: name,
  number: 8,
  pos: 'MF',
  dpos: 'CM',
  peak: 86,
  season: 0,
  cardValue: 300_000,
  inLineup: false,
  listed: false,
  ...over,
});
const ORIGIN = {
  pos: 'MF',
  dpos: 'CM',
  seasons: 14,
  apps: 400,
  clubs: 2,
  trophies: 5,
  caps: 30,
  peak: 86,
  legendScore: 600,
  retireAge: 35,
  nation: 'KR',
};

/** 감독 API를 흉내 내는 작은 서버(진행 중 하나 · 끝낸 감독 · 감독 칸). */
function server() {
  const s = {
    gets: 0,
    started: [] as unknown[],
    engines: [] as number[],
    previews: 0,
    finished: null as unknown,
    abandoned: 0,
    released: 0,
    coachPuts: [] as unknown[],
    active: null as null | Record<string, unknown>,
    managers: [] as Record<string, unknown>[],
    coachId: null as string | null,
    styleShop: undefined as undefined | { price: number; balance: number },
    styleBodies: [] as unknown[],
    candidates: [candidate(A, '감독 후보', { inLineup: true }), candidate(B, '다른 후보')],
  };
  const body = () => ({
    active: s.active,
    managers: s.managers,
    candidates: s.candidates,
    coachId: s.coachId,
    hasTeam: true,
    ...(s.styleShop ? { styleShop: s.styleShop } : {}),
  });
  async function install(page: Page) {
    await page.route(
      (u) => u.href.startsWith(API) && u.pathname === '/v1/managers',
      async (r) => {
        if (r.request().method() === 'GET') {
          s.gets++;
          return r.fulfill(ok(body()));
        }
        const { careerId, engine } = r.request().postDataJSON() as { careerId: string; engine?: 3 };
        s.started.push(careerId);
        s.engines.push(engine ?? 2);
        const c = s.candidates.find((x) => x.careerId === careerId)!;
        s.candidates = s.candidates.filter((x) => x.careerId !== careerId);
        s.active = {
          id: MGR,
          careerId,
          status: 'active',
          engine: engine ?? 2,
          seed: 12345,
          origin: ORIGIN,
          result: null,
          publicName: c.publicName,
          number: c.number,
          startedAt: '2026-10-16T00:00:00.000Z',
          finishedAt: null,
        };
        return r.fulfill(ok({ career: s.active }, 201));
      },
    );
    await page.route(`${API}/v1/managers/preview/**`, (r) => {
      s.previews++;
      return r.fulfill(ok({ origin: ORIGIN }));
    });
    await page.route(`${API}/v1/managers/${MGR}/abandon`, (r) => {
      s.abandoned++;
      const id = s.active!.careerId as string;
      s.candidates = [candidate(id, '감독 후보', { inLineup: false }), ...s.candidates];
      s.active = null;
      return r.fulfill({ status: 204, body: '' });
    });
    await page.route(`${API}/v1/managers/${MGR}/finish`, (r) => {
      const { result } = r.request().postDataJSON() as { result: Record<string, unknown> };
      s.finished = result;
      const done = { ...s.active!, status: 'done', result, finishedAt: '2026-10-16T01:00:00.000Z' };
      s.managers = [done];
      s.active = null;
      return r.fulfill(ok({ career: done }));
    });
    await page.route(`${API}/v1/managers/${MGR}/release`, (r) => {
      s.released++;
      s.managers = s.managers.filter((m) => m.id !== MGR);
      return r.fulfill(ok({ amount: 3_000_000, balance: 5_000_000 }));
    });
    await page.route(`${API}/v1/managers/${MGR}/style`, (r) => {
      const body = r.request().postDataJSON() as { to: string; price: number };
      s.styleBodies.push(body);
      const m = s.managers.find((x) => x.id === MGR)!;
      const career = { ...m, result: { ...(m.result as object), style: body.to } };
      s.managers = s.managers.map((x) => (x.id === MGR ? career : x));
      s.styleShop = { price: body.price, balance: s.styleShop!.balance - body.price };
      return r.fulfill(ok({ career, balance: s.styleShop.balance }));
    });
    await page.route(`${API}/v1/owner-team/coach`, (r) => {
      const { coach } = r.request().postDataJSON() as { coach: string | null };
      s.coachPuts.push(coach);
      s.coachId = coach;
      return r.fulfill(ok({ coach: null }));
    });
  }
  return { s, install };
}

async function stubOwner(page: Page, memberUntil?: string) {
  await page.route(`${API}/v1/profile`, (r) =>
    r.fulfill(
      ok({
        id: 'u1',
        linked: { google: true, toss: false },
        googleEmailMasked: 'te***@gmail.com',
        recoveryCodeIssuedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        nickname: '구단주',
        ...(memberUntil && { memberUntil }),
      }),
    ),
  );
  await page.route(`${API}/v1/boards/viewer`, (r) =>
    r.fulfill(ok({ admin: false, google: true, nickname: '구단주' })),
  );
  await page.route(`${API}/v1/market/funds`, (r) =>
    r.fulfill(ok({ balance: 200_000, clubValue: 500_000 })),
  );
  await page.route(`${API}/v1/careers/mine**`, (r) => r.fulfill(ok({ linked: true, entries: [] })));
}

const CREDIT_SCENES = ['highlights', 'journey', 'best', 'tactics', 'grade', 'finale'];

/** T-11-971 커리어가 끝나면 엔딩 크레딧이 먼저 열린다. 장면을 확인하고 감독 카드로 간다. */
async function throughCredits(page: Page, shot?: string) {
  const film = page.locator('[data-manager-credits]');
  await expect(film).toBeVisible();
  await expect(film.locator('h1')).not.toBeEmpty();
  for (const k of CREDIT_SCENES) await expect(film.locator(`[data-credit="${k}"]`)).toHaveCount(1);
  await expect(film.locator('[data-credit^="journey-"]').first()).toBeAttached();
  for (const k of CREDIT_SCENES)
    await film.locator(`[data-credit="${k}"]`).scrollIntoViewIfNeeded();
  await expect(film.locator('[data-manager-credits-grade]')).toContainText(/[SABCD]/);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id} (${v.impact})`)).toEqual([]);
  }
  if (shot && process.env.SHOT_DIR)
    await film.screenshot({ path: `${process.env.SHOT_DIR}/${shot}.png` });
  await film.locator('[data-act="manager-credits-done"]').click();
  await expect(film).toHaveCount(0);
}

/** 다음에 누를 수 있는 진행 버튼 하나를 누른다. 확정 단계면 false. */
async function step(page: Page): Promise<boolean> {
  const order = [
    'manager-finish',
    'manager-live-skip',
    'manager-live-done',
    'manager-accept',
    'manager-rest',
    'manager-season',
    'manager-transfer',
    'manager-choice',
    'manager-next',
    'manager-result',
    'manager-continue',
  ];
  for (const act of order) {
    const btn = page.locator(`[data-act="${act}"]`).first();
    if (await btn.isVisible()) {
      if (act === 'manager-finish') return false;
      await btn.click();
      return true;
    }
  }
  // 누를 버튼이 없으면 커리어가 끝난 것이다. 크레딧 화면은 나눠 받는 파일이라 열릴 때까지 기다린다.
  await expect(page.locator('[data-manager-credits]'), '진행할 버튼이 없어요').toBeVisible();
  return false;
}

test('옛 방식 진행 중 감독 커리어를 끝까지 하고 감독 칸에 앉힌다', async ({ page }) => {
  // 열 시즌을 넘기고 확정 확인(T-11-443)까지 거쳐 기본 30초가 빠듯하다.
  test.slow();
  await stubOwner(page);
  const { s, install } = server();
  await install(page);

  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="manager"]').click();
  await expect(page.locator('[data-manager-start]')).toContainText('다른 후보');
  // 화면을 오가도 목록을 다시 묻지 않는다(메모).
  await page.goBack();
  await page.locator('[data-act="manager"]').click();
  await expect(page.locator('[data-manager-start]')).toBeVisible();
  expect(s.gets).toBe(1);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id} (${v.impact})`)).toEqual([]);

  // T-11-648 새 커리어는 감독 키우기(엔진 3)로 시작한다. 옛 방식은 진행 중 커리어만 끝까지 간다.
  s.active = {
    id: MGR,
    careerId: A,
    status: 'active',
    engine: 2,
    seed: 12345,
    origin: ORIGIN,
    result: null,
    publicName: '감독 후보',
    number: 8,
    startedAt: '2026-10-16T00:00:00.000Z',
    finishedAt: null,
  };
  s.candidates = s.candidates.filter((c) => c.careerId !== A);
  await page.reload();
  if (!(await page.locator('[data-manager]').isVisible())) {
    await page.locator('[data-act="owner"]').click();
    await page.locator('[data-act="manager"]').click();
  }
  await expect(page.locator('[data-manager-play]')).toHaveAttribute('data-manager-play', 'offers');

  // T-11-329 시즌 단계 막대가 보인다(제의 → 준비).
  await expect(page.locator('[data-manager-steps]')).toHaveAttribute('data-manager-steps', '0');
  await expect(page.locator('[role="dialog"] [data-manager-offers]')).toBeVisible();
  // 첫 시즌 준비까지 간 뒤 새로 고쳐도 기기 세이브로 이어 한다.
  await page.locator('[data-act="manager-accept"]').first().click();
  await expect(page.locator('[data-manager-setup]')).toBeVisible();
  await expect(page.locator('[data-manager-steps]')).toHaveAttribute('data-manager-steps', '1');
  // T-11-329 진행 버튼은 화면 아래 고정 바에 있다.
  await expect(page.locator('[data-manager-bar] [data-act="manager-season"]')).toBeInViewport();
  await page.reload();
  if (!(await page.locator('[data-manager]').isVisible())) {
    await page.locator('[data-act="owner"]').click();
    await page.locator('[data-act="manager"]').click();
  }
  await expect(page.locator('[data-manager-setup]')).toBeVisible();
  // T-11-338 진행 중이면 홈 · 내 구단 맨 위의 이어 하기 카드로 바로 돌아온다(서버를 더 부르지 않는다).
  await page.goto('/');
  await expect(page.locator('[data-manager-resume]')).toContainText('감독 커리어 이어 하기');
  await expect(page.locator('[data-manager-resume]')).toContainText('1/');
  await page.locator('[data-act="owner"]').click();
  await expect(page.locator('[data-manager-resume]')).toBeVisible();
  await page.locator('[data-act="manager-resume"]').click();
  await expect(page.locator('[data-manager-setup]')).toBeVisible();

  // 첫 시즌: 이벤트를 다 보면 경기 중계가 한 경기씩 올라오고, 결산에 이번 시즌 변화가 칩으로 나온다.
  // T-11-329 이벤트 선택지에 선수 이벤트처럼 확률 칸이 붙고, 고르면 바뀐 상단 칸 옆에 변화가 뜬다.
  for (
    let i = 0;
    i < 10 && !(await page.locator('[data-act="manager-choice"]').first().isVisible());
    i++
  )
    await step(page);
  await expect(page.locator('[data-act="manager-choice"] .odds').first()).toHaveText(/%|확정/);
  // T-11-330 선수 플레이처럼 선택지는 아래에서 올라오는 창 안에 뜬다.
  await expect(page.locator('[role="dialog"] [data-act="manager-choice"]').first()).toBeVisible();
  {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id} (${v.impact})`)).toEqual([]);
  }
  const liveBox = page.locator('[data-manager-live]');
  for (let i = 0; i < 20 && !(await liveBox.isVisible()); i++) await step(page);
  await expect(liveBox.locator('.ticker div').first()).toBeVisible();
  await page.locator('[data-act="manager-live-skip"]').click();
  await expect(liveBox.locator('.ticker div')).toHaveCount(5);
  await page.locator('[data-act="manager-live-done"]').click();
  await expect(page.locator('[data-manager-result]')).toBeVisible();
  await expect(page.locator('[data-manager-change] .chip').first()).toBeVisible();

  for (let i = 0; i < 300 && (await step(page)); i++);
  await throughCredits(page);
  await expect(page.locator('[data-manager-totals]')).toBeVisible();
  await expect(page.locator('[data-manager-done]')).toContainText('등급');
  await page.locator('[data-act="manager-finish"]').click();
  // T-11-443 되돌릴 수 없으니 확인 창을 거친다. 취소하면 서버에 보내지 않는다.
  const finishSheet = page.locator('[data-manager-finish]');
  await expect(finishSheet).toContainText('선수로 돌릴 수 없어요');
  await finishSheet.getByRole('button', { name: '취소' }).click();
  await expect(finishSheet).toHaveCount(0);
  expect(s.finished).toBeFalsy();
  // T-11-451 확정 전에는 시즌을 다 마쳤어도 원래 선수로 되돌릴 수 있다(여기서는 취소만 해 본다).
  await expect(page.locator('[data-act="manager-abandon"]')).toHaveText('선수로 되돌리기');
  await page.locator('[data-act="manager-abandon"]').click();
  const undoSheet = page.locator('[data-manager-abandon]');
  await expect(undoSheet).toContainText('감독 카드는 만들어지지 않고');
  await undoSheet.getByRole('button', { name: '취소' }).click();
  await expect(undoSheet).toHaveCount(0);
  expect(s.abandoned).toBe(0);
  await page.locator('[data-act="manager-finish"]').click();
  await page.locator('[data-act="manager-finish-confirm"]').click();
  await expect
    .poll(() => s.finished)
    .toMatchObject({ seasons: expect.any(Number), grade: expect.any(String) });
  const card = page.locator(`[data-manager-card="${A}"]`);
  await expect(card).toContainText('감독 칸 효과');
  await expect(page.locator('[data-manager-start]')).toContainText('다른 후보');
  // T-11-961 끝낸 결과에 시즌 기록이 실리고, 감독 카드에서 펼쳐 다시 본다.
  const fin = s.finished as { seasons: number; history: { n: number }[] };
  expect(fin.history.length).toBeGreaterThanOrEqual(fin.seasons);
  const log = card.locator(`[data-manager-log="${A}"]`);
  await log.locator('summary').click();
  await expect(log.locator('.mg-hist li')).toHaveCount(fin.history.length);
  await expect(log.locator('.mg-hist li').first()).toContainText('1시즌');
  if (process.env.SHOT_DIR)
    await card.screenshot({ path: `${process.env.SHOT_DIR}/manager-log.png` });
  await log.locator('summary').click();

  await card.locator('[data-act="manager-seat"]').click();
  await expect(card).toContainText('우리 팀 감독');
  await card.locator('[data-act="manager-unseat"]').click();
  await expect(card.locator('[data-act="manager-seat"]')).toBeVisible();
  await expect.poll(() => s.coachPuts).toEqual([A, null]);

  // T-11-914 '내 감독' 칸은 접을 수 있고, 다시 들어와도 접힌 채로 남는다.
  const toggle = page.locator('[data-act="manager-list-toggle"]');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(card).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('ft_mgr_list_folded'))).toBe('true');
  await page.reload();
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="manager"]').click();
  await expect(page.locator('[data-act="manager-list-toggle"]')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await page.locator('[data-act="manager-list-toggle"]').click();
  await expect(page.locator(`[data-manager-card="${A}"]`)).toBeVisible();
});

test('감독 커리어를 포기하면 원래 선수로 돌아온다', async ({ page }) => {
  await stubOwner(page);
  const { s, install } = server();
  await install(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="manager"]').click();
  await page
    .locator('[data-manager-candidate]')
    .first()
    .locator('[data-act="manager-pick"]')
    .click();
  await page.locator('[data-act="manager-start"]').click();
  await expect(page.locator('[data-manager3]')).toBeVisible();
  await page.locator('[data-act="m3-abandon"]').click();
  await expect(page.locator('[data-manager-abandon]')).toContainText('원래 선수로 돌아와요');
  await page.locator('[data-act="m3-abandon-confirm"]').click();
  await expect.poll(() => s.abandoned).toBe(1);
  await expect(page.locator('[data-manager-start]')).toContainText('감독 후보');
});

test('T-11-345 끝낸 감독은 확인 창에서 받을 자금을 보고 경질한다(감독 칸에 앉아 있으면 먼저 비운다)', async ({
  page,
}) => {
  await stubOwner(page);
  const { s, install } = server();
  s.managers = [
    {
      id: MGR,
      careerId: A,
      status: 'done',
      seed: 12345,
      origin: ORIGIN,
      result: {
        mastery: { '4-3-3': 'S', '4-4-2': 'B', '3-5-2': 'C' },
        style: 'attack',
        specials: ['wing'],
        grade: 'A',
        ending: 'promoter',
        seasons: 9,
        titles: 1,
        cups: 0,
        promotions: 2,
        sacked: 0,
        clubs: 2,
        topLeague: 'k1',
        wins: 150,
        draws: 80,
        losses: 90,
      },
      publicName: '명장',
      number: 8,
      startedAt: '2026-10-16T00:00:00.000Z',
      finishedAt: '2026-10-16T01:00:00.000Z',
      releaseValue: 3_000_000,
    },
  ];
  s.coachId = A;
  await install(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="manager"]').click();
  const card = page.locator(`[data-manager-card="${A}"]`);
  // T-11-961 시즌 기록이 생기기 전에 끝낸 카드는 안내 한 줄만 보인다.
  await card.locator(`[data-manager-log="${A}"] summary`).click();
  await expect(card.locator('[data-manager-log-none]')).toContainText('시즌 기록을 남기기 전에');
  // T-11-971 그런 카드의 크레딧은 구단 장면 없이 통산 · 우승 · 등급만 보인다.
  await card.locator('[data-act="manager-credits"]').click();
  const film = page.locator('[data-manager-credits]');
  // 횟수는 한 줄에 한 번만 보인다.
  await expect(film.locator('[data-credit="honours"] .roll-line')).toHaveText([
    '리그 우승1회',
    '승격2회',
  ]);
  await expect(film.locator('[data-manager-credits-grade]')).toHaveText('A');
  for (const k of ['journey', 'best', 'players'])
    await expect(film.locator(`[data-credit="${k}"]`)).toHaveCount(0);
  await film.locator('[data-act="legend-back"]').click();
  if (process.env.SHOT_DIR)
    await card.screenshot({ path: `${process.env.SHOT_DIR}/manager-log-none.png` });
  await card.locator('[data-act="manager-release"]').click();
  const sheet = page.locator('[data-manager-release]');
  await expect(sheet).toContainText('명장 감독을 경질할까요?');
  await expect(sheet).toContainText('방출처럼 구단 자금');
  await expect(sheet).toContainText('되돌릴 수 없고');
  // 감독 칸에 앉아 있으면 경질 버튼이 잠긴다.
  await expect(sheet.locator('[data-manager-release-seated]')).toBeVisible();
  await expect(sheet.locator('[data-act="manager-release-confirm"]')).toBeDisabled();
  {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id} (${v.impact})`)).toEqual([]);
  }
  await page.locator('div.modal:not(#modal)').click({ position: { x: 4, y: 4 } });
  await card.locator('[data-act="manager-unseat"]').click();
  await expect(card.locator('[data-act="manager-seat"]')).toBeVisible();
  await card.locator('[data-act="manager-release"]').click();
  await page.locator('[data-act="manager-release-confirm"]').click();
  await expect.poll(() => s.released).toBe(1);
  await expect(page.locator('[data-manager-released]')).toContainText('명장 감독을 경질했어요');
  await expect(card).toHaveCount(0);
});

/** 감독 커리어 3에서 다음에 누를 진행 버튼 하나를 누른다. 은퇴할 수 있으면 은퇴한다. 확정 단계면 false. */
async function step3(page: Page): Promise<boolean> {
  const order = [
    'm3-finish',
    'm3-retire-confirm',
    'm3-retire',
    'm3-accept',
    'm3-stay',
    'm3-rest',
    'm3-season',
    'm3-close-window',
    'm3-play',
    'm3-choice',
    'm3-next',
    'm3-continue',
  ];
  for (const act of order) {
    const btn = page.locator(`[data-act="${act}"]`).first();
    if (await btn.isVisible()) {
      if (act === 'm3-finish') return false;
      await btn.click();
      return true;
    }
  }
  // 누를 버튼이 없으면 커리어가 끝난 것이다. 크레딧 화면은 나눠 받는 파일이라 열릴 때까지 기다린다.
  await expect(page.locator('[data-manager-credits]'), '진행할 버튼이 없어요').toBeVisible();
  return false;
}

test('T-11-648 이력서를 보고 감독 키우기를 시작해 5시즌 뒤 은퇴하고 감독 카드로 확정한다', async ({
  page,
}) => {
  test.slow();
  await stubOwner(page);
  const { s, install } = server();
  await install(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="manager"]').click();
  await expect(page.locator('[data-manager-start]')).toContainText('감독실');

  await expect(page.locator('[data-manager-candidate]').first()).toContainText('CM · 프리시즌');

  // 이력서는 확인 창을 열 때만 부른다. 같은 카드를 다시 열면 메모에서 읽는다.
  expect(s.previews).toBe(0);
  const pick = page
    .locator('[data-manager-candidate]')
    .first()
    .locator('[data-act="manager-pick"]');
  await pick.click();
  const dialog = page.locator('[data-manager-confirm]');
  await expect(dialog.locator('[data-manager-cv]')).toContainText('전술 이해');
  await expect(dialog).toContainText('선발 · 친선 편성 · 프리셋에서 빠지고');
  await dialog.getByRole('button', { name: '취소' }).click();
  await pick.click();
  await expect(dialog.locator('[data-manager-cv]')).toContainText('명성');
  expect(s.previews).toBe(1);
  {
    // 창이 다 나타난 뒤에 잰다(나타나는 0.2초 동안은 글자가 옅다).
    await expect(page.locator('.modal:has([data-manager-confirm])')).toHaveCSS('opacity', '1');
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id} (${v.impact})`)).toEqual([]);
  }
  await page.locator('[data-act="manager-start"]').click();
  await expect.poll(() => s.engines).toEqual([3]);
  await expect(page.locator('[data-manager3]')).toHaveAttribute('data-manager3', 'offers');

  // 첫 구간까지 가서 새로 고쳐도 기기 세이브로 이어 한다.
  for (let i = 0; i < 10 && !(await page.locator('[data-manager3-block]').isVisible()); i++)
    await step3(page);
  await expect(page.locator('[data-manager3-block]')).toHaveAttribute('data-manager3-block', '0');
  await page.locator('[data-manager3-block] [role="radio"]', { hasText: '4-4-2' }).click();
  await page.reload();
  if (!(await page.locator('[data-manager]').isVisible())) {
    await page.locator('[data-act="owner"]').click();
    await page.locator('[data-act="manager"]').click();
  }
  await expect(page.locator('[data-manager3-block]')).toBeVisible();
  await expect(
    page.locator('[data-manager3-block] [role="radio"][aria-checked="true"]', { hasText: '4-4-2' }),
  ).toBeVisible();
  await page.locator('[data-act="m3-play"]').click();
  await expect(page.locator('[data-manager3-result]')).toBeVisible();
  {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id} (${v.impact})`)).toEqual([]);
  }

  for (let i = 0; i < 600 && (await step3(page)); i++);
  await throughCredits(page, 'manager-credits');
  await expect(page.locator('[data-manager3-card]')).toContainText('등급');
  // 앞으로 가기로 돌아오면 확정 버튼은 남고, 등급 공개 연출은 되풀이하지 않는다.
  const film = page.locator('[data-manager-credits]');
  await page.goForward();
  await expect(film.locator('[data-act="manager-credits-done"]')).toBeVisible();
  await expect(film.locator('[data-manager-credits-grade]')).toHaveText(/^[SABCD]$/);
  await expect(film.locator('[data-manager-credits-grade] *')).toHaveCount(0);
  await page.goBack();
  // 확정 전에 다시 보고, 떠 있는 이전 버튼으로 돌아온다.
  await page.locator('[data-act="manager-credits"]').click();
  await expect(page.locator('[data-manager-credits] [data-credit="players"]')).toHaveCount(1);
  await page.locator('[data-act="legend-back"]').click();
  await page.locator('[data-act="m3-finish"]').click();
  await expect
    .poll(() => s.finished)
    .toMatchObject({ seasons: expect.any(Number), v3: { license: expect.any(String) } });
  expect((s.finished as { seasons: number }).seasons).toBeGreaterThanOrEqual(5);
  const card = page.locator(`[data-manager-card="${A}"]`);
  await expect(card).toBeVisible();
  // 확정한 뒤 앞으로 가기로 크레딧에 돌아와도 확정 버튼은 다시 나오지 않는다.
  await page.goForward();
  await expect(film).toBeVisible();
  await expect(film.locator('[data-act="manager-credits-done"]')).toHaveCount(0);
  await page.goBack();
  // T-11-971 확정한 뒤에도 감독 카드에서 같은 크레딧을 다시 본다(득점 선수는 기기에 남긴 값). 뒤로 가기로 돌아온다.
  await card.locator('[data-act="manager-credits"]').click();
  await expect(film.locator('[data-credit="players"]')).toHaveCount(1);
  await expect(film.locator('[data-act="manager-credits-done"]')).toHaveCount(0);
  await page.goBack();
  await expect(card).toBeVisible();
  // 처음 · 시작 뒤 · 새로 고침(새 페이지) · 확정 뒤 한 번씩. 구간을 치르거나 크레딧을 보는 동안에는 서버를 부르지 않는다.
  expect(s.gets).toBe(4);
});

test('T-11-689 감독 키우기 선수단을 포지션 · OVR · 주급 순으로 본다', async ({ page }) => {
  await stubOwner(page);
  const { install } = server();
  await install(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="manager"]').click();
  await page
    .locator('[data-manager-candidate]')
    .first()
    .locator('[data-act="manager-pick"]')
    .click();
  await page.locator('[data-act="manager-start"]').click();
  for (let i = 0; i < 6 && !(await page.locator('[data-manager3-window]').isVisible()); i++)
    await step3(page);
  const win = page.locator('[data-manager3-window]');
  await win.getByRole('tab', { name: '선수단' }).click();
  const sort = win.locator('[data-manager3-sort]');
  await expect(sort).toHaveAttribute('data-manager3-sort', 'pos');
  // 포지션 순이 기본이라 첫 선수는 GK다.
  await expect(win.locator('[data-manager3-player]').first()).toContainText('GK ·');

  const nums = async (re: RegExp) =>
    (await win.locator('[data-manager3-player] small').allInnerTexts())
      .map((t) => re.exec(t)?.[1])
      .filter((v): v is string => !!v)
      .map((v) => Number(v.replace(/[^\d.]/g, '')));
  await win.locator('[data-act="m3-sort-ovr"]').click();
  await expect(sort).toHaveAttribute('data-manager3-sort', 'ovr');
  const ovr = await nums(/OVR (\d+)/);
  expect(ovr.length).toBeGreaterThan(10);
  expect(ovr).toEqual([...ovr].sort((a, b) => b - a));
  await win.locator('[data-act="m3-sort-wage"]').click();
  await expect(sort).toHaveAttribute('data-manager3-sort', 'wage');
  await expect(win.locator('[data-act="m3-sort-wage"]')).toHaveAttribute('aria-checked', 'true');
});

// T-11-885 빠른 진행은 클럽 멤버십 혜택: 멤버가 아니면 잠긴 안내, 멤버면 정할 자리(이야기 · 이적시장 · 결산)까지 이어서 치른다.
async function toFirstBlock3(page: Page) {
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="manager"]').click();
  await page
    .locator('[data-manager-candidate]')
    .first()
    .locator('[data-act="manager-pick"]')
    .click();
  await page.locator('[data-act="manager-start"]').click();
  for (let i = 0; i < 10 && !(await page.locator('[data-manager3-block]').isVisible()); i++)
    await step3(page);
  await expect(page.locator('[data-manager3-block]')).toHaveAttribute('data-manager3-block', '0');
}

test('T-11-885 클럽 멤버가 아니면 빠른 진행이 잠겨 있다', async ({ page }) => {
  await stubOwner(page);
  const { install } = server();
  await install(page);
  await toFirstBlock3(page);
  const fast = page.locator('[data-manager3-block] [data-act="m3-fast"]');
  await expect(fast).toBeDisabled();
  await expect(page.locator('[data-manager3-block] [data-manager3-fast]')).toContainText(
    '클럽 멤버십 혜택',
  );
});

test('T-11-885 클럽 멤버는 빠른 진행으로 정할 자리까지 이어서 치른다', async ({ page }) => {
  await stubOwner(page, '2099-01-01T00:00:00.000Z');
  const { install } = server();
  await install(page);
  await toFirstBlock3(page);
  await page.locator('[data-manager3-block] [data-act="m3-fast"]').click();
  // 이야기 · 겨울 이적시장 · 결산 중 한 곳에서 멈추고 알림 줄을 보여 준다.
  await expect(
    page.locator('[data-manager3-result], [data-manager3-window], [data-manager3-review]'),
  ).toBeVisible();
  await expect(page.locator('[data-manager3-note]')).toContainText(/구간을 치렀어요|멈췄어요/);
  await expect(page.locator('[data-manager3-block]')).toHaveCount(0);
});

// T-11-886 운영에서 열면 끝낸 감독 카드의 성향을 구단 자금으로 바꾼다(지금 성향은 고를 수 없고, 감독 칸에 앉아 있으면 잠긴다).
test('T-11-886 끝낸 감독의 성향을 구단 자금으로 바꾼다', async ({ page }) => {
  await stubOwner(page);
  const { s, install } = server();
  s.managers = [
    {
      id: MGR,
      careerId: A,
      status: 'done',
      seed: 12345,
      origin: ORIGIN,
      result: {
        mastery: { '4-3-3': 'S', '4-4-2': 'B', '3-5-2': 'C' },
        style: 'attack',
        specials: ['wing'],
        grade: 'A',
        ending: 'promoter',
        seasons: 9,
        titles: 1,
        cups: 0,
        promotions: 2,
        sacked: 0,
        clubs: 2,
        topLeague: 'k1',
        wins: 150,
        draws: 80,
        losses: 90,
      },
      publicName: '명장',
      number: 8,
      startedAt: '2026-10-16T00:00:00.000Z',
      finishedAt: '2026-10-16T01:00:00.000Z',
      releaseValue: 3_000_000,
    },
  ];
  s.coachId = A;
  await install(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="manager"]').click();
  const card = page.locator(`[data-manager-card="${A}"]`);
  // 닫혀 있으면(가게 없음) 버튼이 없다.
  await expect(card).toBeVisible();
  await expect(card.locator('[data-act="manager-style"]')).toHaveCount(0);
  s.styleShop = { price: 3_000_000, balance: 5_000_000 };
  await page.reload();
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="manager"]').click();
  await card.locator('[data-act="manager-style"]').click();
  const sheet = page.locator('[data-manager-style]');
  await expect(sheet).toContainText('명장 감독 성향 바꾸기');
  await expect(sheet.locator('[data-manager-style-pick="attack"]')).toBeDisabled();
  await sheet.locator('[data-manager-style-pick="balance"]').click();
  await expect(sheet.locator('[data-manager-style-seated]')).toBeVisible();
  await expect(sheet.locator('[data-act="manager-style-confirm"]')).toBeDisabled();
  {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id} (${v.impact})`)).toEqual([]);
  }
  await page.locator('div.modal:not(#modal)').click({ position: { x: 4, y: 4 } });
  await card.locator('[data-act="manager-unseat"]').click();
  await expect(card.locator('[data-act="manager-seat"]')).toBeVisible();
  await card.locator('[data-act="manager-style"]').click();
  await sheet.locator('[data-manager-style-pick="balance"]').click();
  await sheet.locator('[data-act="manager-style-confirm"]').click();
  await expect
    .poll(() => s.styleBodies)
    .toEqual([{ from: 'attack', to: 'balance', price: 3_000_000 }]);
  await expect(page.locator('[data-manager-released]')).toContainText('명장 감독 성향을 바꿨어요');
  await expect(card).toContainText('균형');
});
