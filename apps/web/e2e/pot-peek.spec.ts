import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { API, ok, resumeWithSave } from './helpers.js';

const fixture = JSON.parse(
  readFileSync(
    new URL('../../../packages/game/src/__fixtures__/save-fw26.json', import.meta.url),
    'utf8',
  ),
);

test('T-11-133 웹은 자금을 내고 이번 시즌 스카우트 평가를 연다', async ({ page }) => {
  await resumeWithSave(page, { ...fixture, pending: null });
  await page.locator('[data-tab="player"]').click();
  await expect(page.locator('[data-pot]')).toHaveText('잠재력 평가는 은퇴할 때 공개돼요.');
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('ft_save')!).money);
  await page.locator('[data-act="pot-peek"]').click();
  await expect(page.locator('[data-pot]')).toHaveText(/등급 · 2034 시즌 스카우트 평가/);
  // T-11-711 연 평가 아래에 스카우트 평가가 추정이라는 설명이 붙는다.
  await expect(page.locator('[data-pot-note]')).toContainText('오차가 있는 추정');
  await expect(page.locator('[data-pot-peek]')).toHaveCount(0);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('ft_save')!).money);
  expect(before - after).toBe(57150);
});

test('T-11-133 자금이 모자라면 버튼 없이 필요한 금액만 알린다', async ({ page }) => {
  await resumeWithSave(page, { ...fixture, pending: null, money: 100 });
  await page.locator('[data-tab="player"]').click();
  await expect(page.locator('[data-pot-peek="short"]')).toContainText('자금이 모자라요');
  await expect(page.locator('[data-act="pot-peek"]')).toHaveCount(0);
});

const memberProfile = (memberUntil: string) => ({
  id: 'u1',
  linked: { google: true, toss: false, apple: false },
  googleEmailMasked: 'te***@gmail.com',
  recoveryCodeIssuedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  nickname: '구단주',
  memberUntil,
});

// T-11-848 클럽 멤버는 앱의 광고 자리처럼 자금 없이 이번 시즌 평가를 연다. 자금이 모자라도 열린다.
test('T-11-848 클럽 멤버는 자금 없이 이번 시즌 평가를 연다', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ft_session', '1');
    localStorage.setItem('ft_owner', '1');
  });
  const profiles: string[] = [];
  await page.route(`${API}/v1/profile`, (r) => {
    profiles.push(r.request().url());
    return r.fulfill(ok(memberProfile('2099-01-01T00:00:00.000Z')));
  });
  await resumeWithSave(page, { ...fixture, pending: null, money: 100 });
  await page.locator('[data-tab="player"]').click();
  await expect(page.locator('[data-pot-member]')).toContainText('클럽 멤버십');
  await expect(page.locator('[data-act="pot-peek-club"]')).toHaveCount(0);
  await page.locator('[data-act="pot-peek"]').click();
  await expect(page.locator('[data-pot]')).toHaveText(/등급 · 2034 시즌 스카우트 평가/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ft_save')!).money)).toBe(100);
  // 탭을 오가도 계정을 다시 묻지 않는다(5분 메모). resumeWithSave가 새로고침하므로 그 뒤 수부터 센다.
  const asked = profiles.length;
  await page.locator('[data-tab="season"]').click();
  await page.locator('[data-tab="player"]').click();
  await expect(page.locator('[data-pot]')).toHaveText(/등급 · 2034 시즌 스카우트 평가/);
  expect(profiles).toHaveLength(asked);
});

test('T-11-848 멤버십이 끝난 구단주는 예전처럼 자금으로 연다', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ft_session', '1');
    localStorage.setItem('ft_owner', '1');
  });
  await page.route(`${API}/v1/profile`, (r) =>
    r.fulfill(ok(memberProfile('2020-01-01T00:00:00.000Z'))),
  );
  await resumeWithSave(page, { ...fixture, pending: null, money: 100 });
  await page.locator('[data-tab="player"]').click();
  await expect(page.locator('[data-pot-peek="short"]')).toContainText('자금이 모자라요');
  await expect(page.locator('[data-pot-member]')).toHaveCount(0);
});
