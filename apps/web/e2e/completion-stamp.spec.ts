import { test, expect, type Page } from '@playwright/test';
import { API, fail, ok } from './helpers.js';

// T-11-1004 완주 도장(밸런스 completionStampNeed, 기본 꺼짐). 은퇴 응답에 실린 결과만 은퇴 화면에 그리고, 받은 S 확정은 후보 화면에 보인다.
// 서버가 세는 규칙은 apps/api/src/routes/completionStamps.test.ts가 본다.

/** STAMP_SHOTS=<폴더>면 상태 · 폭 · 언어마다 화면을 남긴다. */
const SHOTS = process.env.STAMP_SHOTS;
const LANGS = SHOTS ? ['ko', 'en', 'ja', 'zh'] : ['ko'];
const LOCALE: Record<string, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', zh: 'zh-TW' };
const WIDTHS = [360, 390];
// 네 언어를 한꺼번에 찍으면 맥이 느려진다. 화면을 남길 때만 넉넉히 기다린다.
if (SHOTS) test.describe.configure({ timeout: 240_000 });
const WAIT = SHOTS ? { timeout: 60_000 } : undefined;
type Stamp = { state: string; have: number; need: number };

const card = (page: Page) => page.locator('[data-completion-stamp]');
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}
async function noOverflow(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(0);
}

async function base(page: Page, need: number, share = 1, google = true) {
  // 켜는 날(시즌 3)로 고정한다. 천장 하한 안내가 시즌을 따른다.
  await page.clock.setFixedTime(new Date('2027-01-18T12:00:00+09:00'));
  const gets: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'GET' && r.url().startsWith(API)) gets.push(new URL(r.url()).pathname);
  });
  await page.route(`${API}/**`, (r) => r.fulfill(fail(503, 'SERVICE_UNAVAILABLE', 'offline')));
  await page.route(`${API}/v1/balance`, (r) =>
    r.fulfill(
      ok({
        version: 11,
        values: {
          completionStampNeed: need,
          completionStampShare: share,
          retireTeamBridge: 0,
        },
        activatedAt: '2027-01-18T00:00:00.000Z',
      }),
    ),
  );
  await page.route(`${API}/v1/season/gauge`, (r) =>
    r.fulfill(
      ok({
        gauge: null,
        seasons: [
          {
            id: 1,
            startsAt: '2026-10-05T15:00:00.000Z',
            endsAt: '2026-10-30T15:00:00.000Z',
            retireAt: 45,
          },
          {
            id: 2,
            startsAt: '2026-10-30T15:00:00.000Z',
            endsAt: '2026-12-31T15:00:00.000Z',
            retireAt: 46,
          },
          { id: 3, startsAt: '2026-12-31T15:00:00.000Z', endsAt: null, retireAt: 47 },
        ],
      }),
    ),
  );
  await page.route(`${API}/v1/profile`, (r) =>
    r.fulfill(
      ok({
        id: 'e2e-stamp',
        linked: { google, toss: false, apple: false },
        googleEmailMasked: null,
        recoveryCodeIssuedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        nickname: null,
      }),
    ),
  );
  return gets;
}

async function retire(page: Page, stamp?: Stamp) {
  let puts = 0;
  await page.route(/\/v1\/careers\/[^/]+\/(seasons\/\d+|retirement)$/, (r) => {
    const last = r.request().url().endsWith('/retirement');
    if (last) puts++;
    return r.fulfill(ok(last ? { retiredNumber: null, ...(stamp ? { stamp } : {}) } : {}));
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openCandidates(page);
  await page.locator('[data-cand="0"]').click();
  await page.locator('[data-act="start"]').click();
  await expect(page.locator('.player h1')).toBeVisible();
  await page.evaluate(() => {
    const g = JSON.parse(localStorage.getItem('ft_save')!) as object;
    const patch = {
      pending: { type: 'market', res: null, m: null },
      age: 35,
      pos: 'DF',
      dpos: 'CB',
    };
    localStorage.setItem('ft_save', JSON.stringify({ ...g, ...patch }));
  });
  await page.reload();
  await ready(page);
  await page.locator('[data-act="continue"]').click();
  const sheet = page.locator('#sheet');
  await sheet.getByRole('button', { name: /^(은퇴하기|Retire|引退する|退役)$/ }).click();
  await sheet
    .getByRole('button', { name: /^(은퇴한다|Retire|引退する|退役)$/ })
    .last()
    .click();
  await expect(page.locator('[data-credit="player"]')).toBeAttached();
  await expect.poll(() => puts).toBe(1);
}

/** 한국어가 아니면 사전을 받은 뒤에 화면이 연결된다. 그 전에 누르면 버튼이 반응하지 않는다. */
async function ready(page: Page) {
  const lang = await page.evaluate(() => navigator.language.slice(0, 2));
  await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${lang}`), WAIT);
}

async function openCandidates(page: Page) {
  await page.goto('/');
  await ready(page);
  await page.locator('[data-act="new"]').click();
  await page.locator('[data-act="next-candidates"]').click();
  await expect(page.locator('[data-scout-scan]')).toBeHidden(WAIT);
}

for (const lang of LANGS)
  for (const width of WIDTHS)
    test.describe(`${lang} ${width}px`, () => {
      test.use({ locale: LOCALE[lang]!, viewport: { width, height: 800 } });
      const tag = `web-${lang}-${width}`;

      test('꺼짐: 서버가 결과를 실어도 칸이 없고 요청도 그대로다', async ({ page }) => {
        const gets = await base(page, 0);
        await retire(page, { state: 'stamp', have: 1, need: 5 });
        await page.waitForTimeout(500);
        await expect(card(page)).toHaveCount(0);
        expect(gets.filter((p) => p.includes('stamp'))).toEqual([]);
        await shot(page, `${tag}-1-off`);
      });

      const states: [string, Stamp][] = [
        ['2-stamp-1of5', { state: 'stamp', have: 1, need: 5 }],
        ['3-stamp-3of5', { state: 'stamp', have: 3, need: 5 }],
        ['4-grant', { state: 'grant', have: 5, need: 5 }],
        ['5-capped', { state: 'capped', have: 0, need: 5 }],
        ['6-guest', { state: 'guest', have: 0, need: 5 }],
      ];
      for (const [name, stamp] of states)
        test(`은퇴 화면 ${name}: 도장 칸이 보이고 공유 줄과 엔딩을 가리지 않는다`, async ({
          page,
        }) => {
          await base(page, 5, 1, stamp.state !== 'guest');
          await retire(page, stamp);
          await expect(card(page)).toHaveAttribute('data-completion-stamp', stamp.state);
          const counted = stamp.state === 'stamp' || stamp.state === 'grant';
          await expect(card(page).locator('i.on')).toHaveCount(counted ? stamp.have : 0);
          // 한 칸이 화면을 차지하지 않는다: 아래 고정 줄은 그대로이고 선수 크레딧은 첫 화면 안에서 시작한다.
          await expect(page.locator('[data-share="bar"]')).toBeInViewport();
          const [box, credit] = await Promise.all([
            card(page).boundingBox(),
            page.locator('[data-credit="player"]').boundingBox(),
          ]);
          // 문구는 네 언어 모두 한 줄이다. 두 줄이 되면 엔딩 이름이 아래 고정 줄 뒤로 들어간다.
          expect(box!.height).toBeLessThan(76);
          expect(credit!.y).toBeLessThan(800);
          await noOverflow(page);
          await shot(page, `${tag}-${name}`);
        });

      test('후보 화면: S 확정 안내, 쓰면 사라지고 천장 장수는 그대로다', async ({ page }) => {
        await base(page, 5);
        await page.addInitScript(() => localStorage.setItem('ft_session', '1'));
        const pity = { used: 4, streak: 4, elites: 0 };
        // 한국어가 아니면 주소에 ?lang=이 붙는다.
        await page.route(/\/v1\/items(\?.*)?$/, (r) =>
          r.fulfill(ok({ reroll: 0, boost: 0, scout: 2, stampSure: 1, pity })),
        );
        await openCandidates(page);
        const sure = page.locator('[data-stamp-sure]');
        await expect(sure).toBeVisible(WAIT);
        await noOverflow(page);
        await sure.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await shot(page, `${tag}-7-candidate-sure`);
        await page.route(/\/v1\/items\/scout\/use(\?.*)?$/, (r) =>
          r.fulfill(
            ok({
              reroll: 0,
              boost: 0,
              scout: 1,
              pity: { ...pity, used: 5 },
              scoutMode: 'sure',
              stampUsed: true,
            }),
          ),
        );
        page.once('dialog', (d) => d.accept());
        await page.locator('[data-act="premium-scout"]').click();
        await expect(sure).toHaveCount(0);
        await expect(page.locator('[data-pity-row="sure"]')).toContainText(/4\s?\/\s?15/);
        if (lang === 'ko')
          await expect(page.getByText('완주 도장 확정으로 S 후보가 나왔어요.')).toBeVisible();
        await expect(page.locator('[data-scout-scan]')).toBeHidden(WAIT);
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, `${tag}-8-candidate-after`);
      });

      test('확률과 공정성: 켜져 있으면 도장 확정과 천장 확정의 차이를 적는다', async ({ page }) => {
        await base(page, 5);
        await page.goto('/');
        await ready(page);
        await page.locator('[data-act="dex"]').click();
        await page.locator('#fairness > summary').click();
        const note = page.locator('[data-fair-stamp]');
        await expect(note).toContainText('90');
        await expect(note).toContainText('92');
        await note.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await noOverflow(page);
        await shot(page, `${tag}-9-fairness`);
      });
    });

test('꺼짐: 확률과 공정성에 도장 설명이 없다', async ({ page }) => {
  await base(page, 0);
  await page.goto('/');
  await page.locator('[data-act="dex"]').click();
  await page.locator('#fairness > summary').click();
  await expect(page.locator('[data-fair-pot]')).toBeVisible();
  await expect(page.locator('[data-fair-stamp]')).toHaveCount(0);
});

test('은퇴 화면을 다시 열어도 도장 때문에 새로 부르는 요청이 없다', async ({ page }) => {
  const gets = await base(page, 5);
  await retire(page, { state: 'stamp', have: 2, need: 5 });
  await expect(card(page)).toBeVisible();
  expect(gets.filter((p) => p.startsWith('/v1/items'))).toEqual([]);
  await page.reload();
  expect(gets.filter((p) => p.includes('stamp'))).toEqual([]);
});

test('절반에게만 켠 동안: 확률과 공정성을 펼치기 전에는 프로필을 묻지 않는다', async ({ page }) => {
  const gets = await base(page, 5, 0.5);
  const asked = () => gets.filter((p) => p === '/v1/profile').length;
  await page.goto('/');
  await page.locator('[data-act="dex"]').click();
  await expect(page.locator('#fairness > summary')).toBeVisible();
  await page.waitForTimeout(500);
  const before = asked();
  expect(before).toBe(0);
  await page.locator('#fairness > summary').click();
  await expect.poll(asked).toBe(1);
});
