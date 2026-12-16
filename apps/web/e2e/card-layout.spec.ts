import { test, expect, type Page } from '@playwright/test';
import { API, ok, usePreseason } from './helpers.js';

// T-11-868 작은 카드(compact · mini)의 배치: OVR · 자리 · 자리 OVR, 국기 · 등번호 · 자물쇠 · 강화 배지, 선수 그림, 이름, 시즌 뱃지가
// 서로 겹치지 않는다. 그라운드(좁은 화면 50 ~ 64px · 넓은 화면 86px 카드)와 이적시장 목록 카드를 390 · 320 · 1024 폭에서 본다.
// 긴 값(두 자리 등번호 · 99 OVR · 긴 이름 · 자리 OVR · 자물쇠 · +10 강화)이 섞이게 고른다.
usePreseason();

const LOOKS = ['s0h0y6', 's1h14y4', 's2h1y5', 's3h13y8', 's4h2y12', 's5h3y14', 's6h4y11', 's7h0y9'];
// 공격수를 많이 넣어 자동 배치가 몇 명을 제 자리 밖에 세운다(자리 OVR이 보인다).
const POS = ['GK', 'FW', 'FW', 'FW', 'FW', 'FW', 'FW', 'MF', 'MF', 'DF', 'FW', 'FW', 'MF', 'GK'];
const players = POS.map((pos, i) => ({
  careerId: `00000000-0000-4000-8000-0000000006${String(i).padStart(2, '0')}`,
  pos,
  dpos: null,
  peak: 99 - i * 3,
  roles: null,
  attrs: null,
  number: i % 2 ? 88 - i : 7 + i,
  publicName: i % 3 ? `선수 ${i + 1}` : `아주아주긴이름의선수 ${i + 1}`,
  legendScore: 900 - i * 30,
  cardValue: 100_000,
  season: 0,
  nation: i % 4 ? 'KR' : 'BR',
  look: LOOKS[i % LOOKS.length],
  ...(i % 5 === 1 ? { locked: true } : {}),
  ...(i % 4 === 2 ? { enhance: 10 - (i % 3) } : {}),
}));

async function stub(page: Page) {
  await page.route(`${API}/v1/profile`, (r) =>
    r.fulfill(
      ok({
        id: 'u1',
        linked: { google: true, toss: false },
        googleEmailMasked: 'te***@gmail.com',
        recoveryCodeIssuedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        nickname: '구단주',
      }),
    ),
  );
  await page.route(`${API}/v1/boards/viewer`, (r) =>
    r.fulfill(ok({ admin: false, google: true, nickname: '구단주' })),
  );
  await page.route(`${API}/v1/careers/mine**`, (r) => r.fulfill(ok({ linked: true, entries: [] })));
  await page.route(`${API}/v1/market/funds`, (r) =>
    r.fulfill(ok({ balance: 200_000, clubValue: 500_000 })),
  );
  await page.route(
    (u) => u.href.startsWith(API) && u.pathname === '/v1/owner-team',
    (r) =>
      r.fulfill(
        ok({
          season: 0,
          current: 0,
          seasons: [{ id: 0, name: '프리시즌' }],
          team: null,
          players,
          lastManager: null,
          matchesLeft: 10,
          matchesPerDay: 10,
        }),
      ),
  );
  await page.route(`${API}/v1/owner-team/opponents`, (r) => r.fulfill(ok({ items: [] })));
  await page.route(`${API}/v1/market/me`, (r) =>
    r.fulfill(
      ok({
        season: 0,
        balance: 200_000,
        clubValue: 500_000,
        listings: [],
        trades: [],
        spends: [],
        boughtToday: 0,
        rules: { releaseRate: 1, feeRate: 0.05, priceMin: 0.5, priceMax: 3 },
      }),
    ),
  );
  await page.route(
    (u) => u.href.startsWith(API) && u.pathname === '/v1/market',
    (r) =>
      r.fulfill(
        ok({
          season: 0,
          items: players.map((p, i) => ({
            id: `lst_00000000-0000-4000-8000-0000000007${String(i).padStart(2, '0')}`,
            price: 120_000,
            createdAt: '2026-10-04T00:00:00.000Z',
            card: { ...p, transfers: 0, height: 180, weight: 75, foot: '오른발', type: 'speed' },
          })),
          hasMore: false,
          recent: [],
        }),
      ),
  );
  await page.route(`${API}/v1/market/chart**`, (r) => r.fulfill(ok({ season: 0, points: [] })));
}

type Box = { name: string; x: number; y: number; w: number; h: number };

/** 화면의 작은 카드마다 겹치는 두 조각을 찾는다. 그림은 캔버스(또는 셔츠 그림) 상자 전체로 본다. */
async function overlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const parts: [string, string][] = [
      ['ovr', '.card-rating > b'],
      ['dep', '.card-dep'],
      ['art', '.card-art canvas, .card-art svg'],
      ['name', '.card-name'],
      ['season', '.card-season'],
      ['ribbon', '.card-special'],
      ['flag', '.card-tags .card-nation'],
      ['number', '.card-tags .portrait-number'],
      ['lock', '.card-tags .card-lock'],
      ['enhance', '.card-tags .card-enhance'],
    ];
    document.querySelectorAll('.player-card.compact').forEach((card, ci) => {
      const face = card.querySelector('.card-face')!.getBoundingClientRect();
      if (face.width === 0) return;
      const boxes: Box[] = [];
      for (const [name, sel] of parts)
        card.querySelectorAll(sel).forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0)
            boxes.push({ name, x: r.left, y: r.top, w: r.width, h: r.height });
        });
      // 자리 글자는 자리 OVR과 같은 상자 안이라 글자만 잰다. 글꼴 상자는 줄 높이보다 위아래로 1px쯤 크다.
      const role = document.createRange();
      role.selectNode(card.querySelector('.card-role')!.firstChild!);
      const rr = role.getBoundingClientRect();
      boxes.push({ name: 'role', x: rr.left, y: rr.top + 1, w: rr.width, h: rr.height - 2 });
      const label = `#${ci} ${Math.round(face.width)}x${Math.round(face.height)}`;
      for (const b of boxes)
        if (
          b.x < face.left - 0.5 ||
          b.x + b.w > face.right + 0.5 ||
          b.y < face.top - 0.5 ||
          b.y + b.h > face.bottom + 0.5
        )
          out.push(`${label} ${b.name} 카드 밖`);
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]!,
            b = boxes[j]!;
          const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          if (dx > 0.5 && dy > 0.5)
            out.push(`${label} ${a.name}↔${b.name} ${dx.toFixed(1)}x${dy.toFixed(1)}`);
        }
    });
    return out;
  });
}

/** T-11-870 이름은 흐르지 않고 앞글자부터 보인다. 넘치면 끝이 줄임표다. 그림은 정사각형이고 너무 작지 않다. */
async function nameAndArt(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    document.querySelectorAll('.player-card.compact').forEach((card, ci) => {
      const face = card.querySelector('.card-face')!.getBoundingClientRect();
      if (face.width === 0) return;
      const name = card.querySelector<HTMLElement>('.card-name');
      if (name) {
        const box = name.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(name.querySelector('.name-track')!);
        if (text.getBoundingClientRect().left < box.left - 0.5) out.push(`#${ci} 이름 앞이 잘림`);
        if (name.classList.contains('scrolling')) out.push(`#${ci} 이름이 흐름`);
        if (getComputedStyle(name).textOverflow !== 'ellipsis') out.push(`#${ci} 줄임표 없음`);
      }
      const art = card.querySelector('canvas')?.getBoundingClientRect();
      if (art && Math.abs(art.width - art.height) > 0.6) out.push(`#${ci} 그림 비율`);
      if (art && art.width < face.width * 0.4) out.push(`#${ci} 그림이 작음 ${art.width}`);
    });
    return out;
  });
}

async function cardsReady(page: Page) {
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.player-card.compact canvas')].every(
      (c) => c.getAttribute('data-ready') === 'true',
    ),
  );
  // OVR 숫자 글꼴이 늦게 오면 대체 글꼴(더 넓음)로 잰다.
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

for (const width of [390, 320, 1024]) {
  test(`작은 카드 조각이 겹치지 않는다 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1400 });
    await stub(page);
    await page.goto('/');
    await page.locator('[data-act="owner"]').click();
    await page.locator('[data-act="team"]').click();
    await page.locator('[data-act="team-auto"]').click();
    await expect(page.locator('button[data-slot] .player-card.compact')).toHaveCount(11);
    await expect(page.locator('button[data-slot] .card-dep').first()).toBeVisible();
    await cardsReady(page);
    expect(await overlaps(page)).toEqual([]);
    expect(await nameAndArt(page)).toEqual([]);

    await page.goto('/');
    await page.locator('[data-act="home-market"]').click();
    await expect(page.locator('[data-listing] .player-card.compact').first()).toBeVisible();
    await cardsReady(page);
    expect(await overlaps(page)).toEqual([]);
    expect(await nameAndArt(page)).toEqual([]);
  });
}
