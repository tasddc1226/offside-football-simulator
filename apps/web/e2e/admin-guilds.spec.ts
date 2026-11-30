import { test, expect } from '@playwright/test';
import { API, ok, fail } from './helpers.js';

// T-11-860f 운영 도구 '길드' 탭: 목록(최근 활동순 · 이름 앞부분 검색) → 상세(길드원 · 역할) → 길드장 교체 · 해산.
// 채팅 신고 목록은 방(전체 · 라운지 · 길드)으로 거른다(화면에서만, 다시 부르지 않는다).
const at = '2026-12-01T03:00:00.000Z';
const G1 = 'gld_00000000-0000-4000-8000-000000000001';
const row = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  lang: 'ko',
  members: 2,
  hidden: false,
  disbandedAt: null,
  createdAt: at,
  lastActiveAt: at,
  chatReports: 0,
  nameReports: 0,
  ...over,
});
const report = (messageId: string, room: string) => ({
  messageId,
  room,
  nickname: '작성자',
  body: `본문 ${messageId}`,
  reports: 1,
  reasons: ['abuse'],
  lastReportedAt: at,
  authorProfileId: 'prf_x',
});

test('길드 운영: 검색 · 상세 · 길드장 교체 · 해산, 채팅 신고 방 거르기', async ({ page }) => {
  const lists: URLSearchParams[] = [];
  const posts: string[] = [];
  let chatReportGets = 0;
  page.on('dialog', (d) => void d.accept());
  await page.route(`${API}/v1/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (path === '/v1/profile')
      return route.fulfill(
        ok({
          id: 'u1',
          linked: { google: true },
          googleEmailMasked: 'ad***@gmail.com',
          nickname: null,
          recoveryCodeIssuedAt: null,
          createdAt: at,
        }),
      );
    if (path === '/v1/owner/summary')
      return route.fulfill(ok({ linked: true, admin: true, tier: null, entries: [] }));
    if (path === '/v1/boards/viewer')
      return route.fulfill(ok({ admin: true, google: true, nickname: null }));
    if (path === '/v1/admin/guilds') {
      lists.push(url.searchParams);
      const items = url.searchParams.get('q')
        ? [row(G1, '새벽축구회', { chatReports: 1, nameReports: 1 })]
        : [row('gld_2', '저녁축구회'), row(G1, '새벽축구회', { chatReports: 1, nameReports: 1 })];
      return route.fulfill(ok({ items, more: false }));
    }
    if (path === `/v1/admin/guilds/${G1}`)
      return route.fulfill(
        ok({
          guild: {
            ...row(G1, '새벽축구회', { chatReports: 1, nameReports: 1 }),
            intro: '매일 한 판',
            code: 'ABC234',
          },
          members: [
            { profileId: 'prf_l', nickname: '길드장', role: 'leader', joinedAt: at, seenAt: at },
            { profileId: 'prf_m', nickname: '길드원', role: 'member', joinedAt: at, seenAt: at },
          ],
        }),
      );
    if (req.method() === 'POST' && path.startsWith('/v1/admin/guilds/')) {
      posts.push(`${path} ${req.postData() ?? ''}`);
      return route.fulfill({ status: 204 });
    }
    if (path === '/v1/admin/chat/reports') {
      chatReportGets++;
      return route.fulfill(ok({ items: [report('m1', 'ko'), report('m2', 'guild')] }));
    }
    if (path.startsWith('/v1/admin/')) return route.fulfill(ok({ items: [], more: false }));
    return route.fulfill(fail(404, 'NOT_FOUND', 'No fixture'));
  });
  await page.goto('/');
  await page.locator('[data-act="settings"]').click();
  await expect(page.getByText('ad***@gmail.com')).toBeVisible();
  await page.locator('[data-act="admin"]').click();

  await page.locator('[data-admin-tab="guilds"]').click();
  const section = page.locator('[data-admin="guilds"]');
  await expect(section.locator('[data-admin-guild-row]')).toHaveCount(2);
  await section.locator('[data-admin-guild-q]').fill('새벽');
  await section.getByRole('button', { name: '찾기' }).click();
  await expect(section.locator('[data-admin-guild-row]')).toHaveCount(1);
  expect(lists.map((q) => q.get('q'))).toEqual([null, '새벽']);
  await expect(section.locator(`[data-admin-guild-row="${G1}"]`)).toContainText('신고 2');

  await section.locator(`[data-admin-guild-row="${G1}"] button`).click();
  const detail = section.locator(`[data-admin-guild="${G1}"]`);
  await expect(detail.locator('[data-admin-guild-member]')).toHaveCount(2);
  await expect(detail).toContainText('코드 ABC234');
  // 길드장에게는 교체 버튼이 없다.
  await expect(
    detail.locator('[data-admin-guild-member="prf_l"] [data-act="admin-guild-leader"]'),
  ).toHaveCount(0);
  await detail.locator('[data-admin-guild-member="prf_m"] [data-act="admin-guild-leader"]').click();
  await expect.poll(() => posts).toEqual([`/v1/admin/guilds/${G1}/leader {"profileId":"prf_m"}`]);
  await detail.locator('[data-act="admin-guild-disband"]').click();
  await expect.poll(() => posts.length).toBe(2);
  expect(posts[1]).toMatch(`/v1/admin/guilds/${G1}/disband`);
  await expect(detail).toHaveCount(0);

  await page.locator('[data-admin-tab="comments"]').click();
  const reports = page.locator('[data-admin="chat-reports"]');
  await expect(reports.locator('[data-chat-report]')).toHaveCount(2);
  await reports.locator('[data-chat-report-filter="guild"]').click();
  await expect(reports.locator('[data-chat-report]')).toHaveCount(1);
  await expect(reports.locator('[data-chat-report="m2"]')).toBeVisible();
  await reports.locator('[data-chat-report-filter="lounge"]').click();
  await expect(reports.locator('[data-chat-report="m1"]')).toBeVisible();
  expect(chatReportGets).toBe(1);
});
