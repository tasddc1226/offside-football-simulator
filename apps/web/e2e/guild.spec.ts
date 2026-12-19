import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { API, fail, ok } from './helpers.js';

// T-11-860 길드 — 내 구단 화면 칸 → 찾기 · 가입 → 내 길드(채팅 · 길드원 · 관리). 서버는 page.route로 흉내 낸다.
// 입구는 내 팀 응답의 guildOpen이 켜졌을 때만 보이고, 각 API는 그 탭을 열 때만 한 번 부른다.

const NOW = '2026-12-07T03:00:00Z';
const GID = 'gld_00000000-0000-4000-8000-000000000001';
const EMBLEM = { shape: 's', pattern: 'plain', text: 'FC', bg: '#1c4a35', fg: '#f0b437' };
const card = {
  id: GID,
  name: '새벽축구회',
  emblem: EMBLEM,
  intro: '매일 저녁 한 판',
  lang: 'ko',
  joinMode: 'open',
  welcomeNew: true,
  members: 2,
  max: 20,
  active: 2,
};
const RANK_TOP = 'gld_00000000-0000-4000-8000-000000000003';
const RANK_SOLO = 'gld_00000000-0000-4000-8000-000000000004';
const KEY_ME = 'aaaaaaaaaaaaaaaa';
const KEY_LEADER = 'bbbbbbbbbbbbbbbb';
const KEY_IDLE1 = 'dddddddddddddddd';
const KEY_IDLE2 = 'eeeeeeeeeeeeeeee';
const member = (
  key: string,
  name: string,
  role: string,
  ovr: number | null,
  seenAt = '2026-12-07T02:00:00.000Z',
) => ({
  key,
  name,
  role,
  joinedAt: '2026-12-01T00:00:00.000Z',
  active: true,
  seenAt,
  tier: null,
  team:
    ovr === null ? null : { id: `t_${key}`, name: `${name} FC`, logo: null, ovr, rating: ovr * 10 },
  profileTeamId: ovr === null ? null : `t_${key}`,
});

async function stub(
  page: Page,
  opts: {
    open?: boolean;
    joined?: boolean;
    others?: (typeof card)[];
    guest?: boolean;
    /** 내 역할(기본 길드원). */
    role?: 'member' | 'leader';
    review?: boolean;
    /** T-11-972 이름 · 엠블럼을 다시 바꿀 수 있는 시각. */
    renameAt?: string;
    /** T-11-972 내가 넣어 둔 신청이 있다. */
    applied?: boolean;
    /** T-11-927 공개 길드 페이지에 idle을 싣는다(밸런스 guildTidyOpen 1). */
    idle?: boolean;
    /** T-11-929 카드 level · 내 길드 xp · xpNext · lastRank를 싣는다(밸런스 guildLevel 1). */
    level?: boolean;
    /** T-11-929 /v1/guilds/me에 rankOpen을 싣는다(밸런스 guildRank 1). */
    rankOpen?: boolean;
    /** T-11-929 순위 API 응답(기본: 지난주 두 길드). */
    ranking?: unknown;
    /** T-11-929 순위 API를 처음 n번 500으로 실패시킨다. */
    rankingFail?: number;
    /** T-11-929 내 길드 lastRank(기본 지난주 2위, null이면 순위 없음). */
    lastRank?: { week: string; rank: number; score: number } | null;
  } = {},
) {
  const s = {
    me: 0,
    list: 0,
    page: 0,
    joins: 0,
    tickets: 0,
    claims: 0,
    reports: [] as unknown[],
    tidy: [] as unknown[],
    patches: [] as unknown[],
    ranking: 0,
  };
  const lv = opts.level ? { level: 2 } : {};
  const lvMine = opts.level
    ? {
        xp: 55,
        xpNext: 80,
        lastRank:
          opts.lastRank === undefined ? { week: '2026-11-30', rank: 2, score: 640 } : opts.lastRank,
      }
    : {};
  const role = opts.role ?? 'member';
  const gone = new Set<string>();
  let joined = opts.joined ?? false;
  let claimed = false;
  await page.clock.setFixedTime(new Date(NOW));
  // 제휴 팝업(게재 기간이 NOW를 덮는다)이 내 구단 버튼을 가리지 않게 오늘 하루 숨긴다.
  await page.addInitScript(() => localStorage.setItem('ft_partner_amachuggu_hide', '2026-12-07'));
  await page.route(`${API}/v1/profile`, (r) =>
    r.fulfill(
      ok({
        id: 'u1',
        linked: { google: !opts.guest, toss: false },
        nickname: '길드구단주',
        createdAt: '2026-01-01T00:00:00Z',
      }),
    ),
  );
  await page.route(`${API}/v1/boards/viewer`, (r) =>
    r.fulfill(ok({ admin: false, google: true, nickname: '길드구단주' })),
  );
  await page.route(`${API}/v1/market/funds`, (r) =>
    r.fulfill(ok({ balance: 10_000, clubValue: 70_000 })),
  );
  await page.route(`${API}/v1/careers/mine**`, (r) => r.fulfill(ok({ linked: true, entries: [] })));
  await page.route(
    (u) => u.href.startsWith(API) && u.pathname === '/v1/owner-team',
    (r) =>
      r.fulfill(
        ok({
          season: 2,
          current: 2,
          seasons: [{ id: 2, name: '시즌 2' }],
          team: null,
          players: [],
          lastManager: null,
          matchesLeft: 10,
          matchesPerDay: 10,
          guildOpen: opts.open ?? true,
        }),
      ),
  );
  await page.route(`${API}/v1/guilds/me`, (r) => {
    s.me++;
    return r.fulfill(
      ok({
        open: true,
        owner: !opts.guest,
        guild: joined
          ? {
              ...card,
              ...lv,
              role,
              key: KEY_ME,
              code: 'ABC234',
              renameAt: opts.renameAt ?? null,
              ...lvMine,
            }
          : null,
        applications:
          opts.applied && !joined
            ? [{ guildId: GID, name: card.name, emblem: EMBLEM, at: '2026-12-06T00:00:00.000Z' }]
            : [],
        pending: opts.review
          ? [
              {
                key: '1111111111111111',
                name: '신청감독',
                at: NOW,
                seenAt: NOW,
                team: { name: '서울 FC', logo: null, ovr: 92 },
                profileTeamId: 'tm_review',
              },
              { key: '2222222222222222', name: null, at: NOW, team: null, profileTeamId: null },
            ]
          : [],
        cooldownUntil: null,
        createBlock: joined ? 'joined' : 'careers',
        mission: joined
          ? {
              week: '2026-12-07',
              mission: 'retire',
              progress: 4,
              targets: [4, 9, 15],
              stage: 1,
              mine: 2,
              cap: 3,
              counts: false,
              endsAt: '2026-12-13T19:00:00.000Z',
            }
          : null,
        reward:
          joined && !claimed
            ? {
                week: '2026-11-30',
                mission: 'seasons',
                stage: 2,
                contribution: 12,
                scout: 1,
                reroll: 1,
                until: '2026-12-13T19:00:00.000Z',
              }
            : null,
        ...(opts.rankOpen ? { rankOpen: true } : {}),
      }),
    );
  });
  await page.route(`${API}/v1/guilds/ranking`, (r) => {
    s.ranking++;
    if (s.ranking <= (opts.rankingFail ?? 0))
      return r.fulfill(fail(500, 'INTERNAL', '잠시 뒤 다시 시도해 주세요.'));
    return r.fulfill(
      ok(
        opts.ranking ?? {
          open: true,
          week: '2026-11-30',
          mission: 'seasons',
          items: [
            {
              rank: 1,
              score: 1000,
              stage: 3,
              active: 7,
              guild: { ...card, id: RANK_TOP, name: '월요일클럽', members: 7, level: 4 },
            },
            { rank: 2, score: 640, stage: 1, active: 2, guild: { ...card, level: 2 } },
            {
              rank: 3,
              score: 200,
              stage: 0,
              active: 1,
              guild: { ...card, id: RANK_SOLO, name: '혼자축구', members: 1, level: 1 },
            },
          ],
        },
      ),
    );
  });
  // T-11-892 로그인하지 않으면 내 팀 응답이 없어, 길드 입구는 공개 밸런스 설정의 guildOpen을 본다.
  if (opts.guest)
    await page.route(`${API}/v1/balance`, (r) =>
      r.fulfill(
        ok({ version: 12, values: { guildOpen: 1 }, activatedAt: '2026-12-01T00:00:00.000Z' }),
      ),
    );
  await page.route(`${API}/v1/guilds/missions/2026-11-30/claim`, (r) => {
    s.claims++;
    claimed = true;
    return r.fulfill(ok({ scout: 1, reroll: 1 }));
  });
  await page.route(
    (u) => u.href.startsWith(API) && u.pathname === '/v1/guilds',
    (r) => {
      s.list++;
      const q = new URL(r.request().url()).searchParams.get('q');
      const items = [{ ...card, ...lv }, ...(opts.others ?? [])].filter(
        (g) => !q || g.name.startsWith(q),
      );
      return r.fulfill(ok({ open: true, items, more: false }));
    },
  );
  await page.route(`${API}/v1/guilds/${GID}/join`, (r) => {
    s.joins++;
    joined = true;
    return r.fulfill(ok({ state: 'joined', id: GID }));
  });
  await page.route(`${API}/v1/guilds/${GID}`, (r) => {
    if (r.request().method() === 'PATCH') {
      s.patches.push(r.request().postDataJSON());
      return r.fulfill({ status: 204, body: '' });
    }
    s.page++;
    return r.fulfill(
      ok({
        guild: { ...card, createdAt: '2026-12-01T00:00:00.000Z' },
        members: [
          member(KEY_LEADER, '길드장', role === 'leader' ? 'officer' : 'leader', 80),
          member(KEY_ME, '길드구단주', role, 85),
          member('cccccccccccccccc', '새내기', 'member', null, '2026-12-04T01:00:00.000Z'),
          ...(opts.idle
            ? [
                member(KEY_IDLE1, '휴면', 'member', 70, '2026-11-20T00:00:00.000Z'),
                member(KEY_IDLE2, '잠수', 'member', null, '2026-11-10T00:00:00.000Z'),
              ]
            : []),
        ]
          .filter((m) => !gone.has(m.key))
          .map((m) => (opts.idle ? { ...m, idle: m.key === KEY_IDLE1 || m.key === KEY_IDLE2 } : m)),
      }),
    );
  });
  await page.route(`${API}/v1/guilds/${GID}/members/tidy`, (r) => {
    const body = r.request().postDataJSON() as { keys: string[] };
    s.tidy.push(body);
    for (const k of body.keys) gone.add(k);
    return r.fulfill(ok({ removed: body.keys.length }));
  });
  await page.route(`${API}/v1/guilds/${GID}/report`, (r) => {
    s.reports.push(r.request().url());
    return r.fulfill(fail(403, 'FORBIDDEN', '내 길드는 신고할 수 없어요.'));
  });
  await page.route(`${API}/v1/guilds/chat/ticket`, (r) => {
    s.tickets++;
    return r.fulfill(
      ok({
        ticket: 'tk_1',
        guildId: GID,
        reason: null,
        author: KEY_ME,
        nickname: '길드구단주',
        admin: false,
        mutedUntil: null,
        blocked: [],
        reported: [],
      }),
    );
  });
  await page.route(`${API}/v1/guilds/chat/messages/*/report`, (r) => {
    s.reports.push(r.request().postDataJSON());
    return r.fulfill({ status: 204, body: '' });
  });
  const sent: string[] = [];
  let guildSockets = 0;
  await page.routeWebSocket(`${API.replace('http', 'ws')}/v1/chat/ws*`, (ws) => {
    if (!ws.url().includes('guild=')) {
      ws.send(JSON.stringify({ t: 'hello', messages: [], online: 1, write: false }));
      return;
    }
    guildSockets++;
    const msg = (id: string, author: string, nickname: string, body: string, extra = {}) => ({
      id,
      author,
      nickname,
      body,
      at: Date.parse(NOW),
      admin: false,
      ...extra,
    });
    ws.send(
      JSON.stringify({
        t: 'hello',
        messages: [
          msg('m1', 'system', '', '', { system: { kind: 'join', name: '길드구단주' } }),
          msg('m2', KEY_LEADER, '길드장', '어서 와요'),
        ],
        online: 2,
        write: true,
        notice: { body: '토요일 저녁 9시 모여요', nickname: '길드장', at: Date.parse(NOW) },
      }),
    );
    ws.onMessage((m) => {
      const e = JSON.parse(String(m)) as { t: string; body?: string };
      if (e.t !== 'send') return;
      sent.push(e.body!);
      ws.send(JSON.stringify({ t: 'msg', m: msg('m3', KEY_ME, '길드구단주', e.body!) }));
    });
  });
  return { s, sent, sockets: () => guildSockets };
}

test('길드: 내 구단 칸 → 찾기 · 가입 → 채팅 · 길드원 순위, API는 탭을 열 때 한 번씩만', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { s, sent, sockets } = await stub(page);
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await expect(page.locator('[data-owner-guild]')).toBeVisible();
  // 칸을 누르기 전에는 길드 API를 부르지 않는다.
  expect(s.me).toBe(0);
  expect(s.list).toBe(0);

  await page.locator('[data-act="guild"]').click();
  const root = page.locator('[data-guild]');
  await expect(root.locator(`[data-guild-card="${GID}"]`)).toContainText('새벽축구회');
  await expect(root.locator(`[data-guild-card="${GID}"]`)).toContainText('2/20명');
  await expect(root.locator('[data-guild-intro-line]')).toContainText(
    '길드 리그를 준비하고 있어요',
  );
  expect(s.me).toBe(1);
  expect(s.list).toBe(1);
  // 만들기 탭: 자격이 없으면 이유만 보인다.
  await root.locator('[data-guild-tab="create"]').click();
  await expect(root.locator('[data-guild-create-block="careers"]')).toContainText('3개');
  await root.locator('[data-guild-tab="find"]').click();
  // 같은 조건은 메모에서 와서 다시 부르지 않는다.
  await expect(root.locator(`[data-guild-card="${GID}"]`)).toBeVisible();
  expect(s.list).toBe(1);
  const axe = await new AxeBuilder({ page }).include('[data-guild]').analyze();
  expect(axe.violations).toEqual([]);

  await root.locator('[data-act="guild-join"]').click();
  // 들어가면 채팅 탭이 라운지처럼 화면 전체로 열린다.
  await expect(root.locator('[data-guild-chat]')).toBeVisible();
  expect(s.joins).toBe(1);

  // 채팅: 공지 · 알림 줄 · 메시지가 보이고 보내면 소켓으로 간다.
  const chat = root.locator('[data-guild-chat]');
  await expect(chat).toHaveAttribute('data-status', 'open');
  await expect(chat.locator('[data-guild-notice]')).toContainText('토요일 저녁 9시 모여요');
  await expect(chat.locator('[data-guild-sys="join"]')).toHaveText(
    '길드구단주님이 길드에 들어왔어요',
  );
  await chat.locator('[data-guild-chat-input]').fill('안녕하세요');
  await chat.locator('[data-act="guild-chat-send"]').click();
  await expect(chat.locator('[data-chat-msg="m3"]')).toContainText('안녕하세요');
  expect(sent).toEqual(['안녕하세요']);
  // 남의 줄 신고(UGC).
  await chat.locator('[data-chat-msg="m2"] [data-act="guild-chat-more"]').click();
  // 사유를 골라도 바로 신고되지 않고 '신고하기'를 눌러야 간다.
  await page.locator('[data-guild-chat-sheet] [data-report-reason="spam"]').click();
  expect(s.reports).toEqual([]);
  await page.locator('[data-guild-chat-sheet] [data-act="guild-chat-report"]').click();
  await expect(chat.locator('[data-chat-msg="m2"]')).toHaveCount(0);
  expect(s.reports).toEqual([{ reason: 'spam' }]);
  expect(s.page).toBe(0);
  const axeChat = await new AxeBuilder({ page }).include('[data-guild]').analyze();
  expect(axeChat.violations).toEqual([]);

  // 길드원 탭: 팀이 있는 사람만 순위, 없으면 순위 없이 아래.
  await root.locator('[data-guild-tab="members"]').click();
  const rows = root.locator('[data-guild-member]');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveAttribute('data-guild-member', KEY_ME);
  await expect(rows.nth(0)).toHaveAttribute('data-rank', '1');
  await expect(rows.nth(2)).toHaveAttribute('data-rank', '');
  await expect(rows.nth(2)).toContainText('이번 시즌 팀 없음');
  // T-11-926 마지막 접속(시 단위).
  await expect(rows.nth(0)).toContainText('1시간 안 접속');
  await expect(rows.nth(2)).toContainText('3일 전 접속');
  // 내 줄에는 관리 메뉴가 없다.
  await expect(rows.nth(0).locator('[data-act="guild-member-menu"]')).toHaveCount(0);
  await root.locator('[data-guild-sort="joined"]').click();
  await root.locator('[data-guild-sort="seen"]').click();
  await expect(rows.nth(2)).toHaveAttribute('data-guild-member', 'cccccccccccccccc');
  await root.locator('[data-guild-tab="chat"]').click();
  await root.locator('[data-guild-tab="members"]').click();
  await expect(rows).toHaveCount(3);
  // 길드원 카드는 한 번만, 채팅 소켓은 탭을 다시 열 때만 새로 붙는다.
  expect(s.page).toBe(1);
  expect(sockets()).toBe(2);
  expect(s.tickets).toBe(2);

  // 관리 탭: 초대 코드.
  await root.locator('[data-guild-tab="manage"]').click();
  await expect(root.locator('[data-guild-code-value]')).toHaveText('ABC234');
  await expect(root.locator('[data-guild-edit]')).toHaveCount(0);
  await expect(root.locator('[data-guild-pending]')).toHaveCount(0);
});

test('길드: guildOpen이 꺼져 있으면 입구가 없다', async ({ page }) => {
  const { s } = await stub(page, { open: false });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await expect(page.locator('[data-owner-tiles]')).toBeVisible();
  await expect(page.locator('[data-owner-guild]')).toHaveCount(0);
  expect(s.me).toBe(0);
});

test('길드: 주간 미션 진행과 지난주 보상 받기(T-11-860e)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { s } = await stub(page, { joined: true });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  const root = page.locator('[data-guild]');
  // 지난주 보상은 채팅 탭에서는 띠 대신 미션 탭 배지로 알리고(T-11-860h), 미션 탭 맨 위에만 띠로 보인다.
  const reward = root.locator('[data-guild-reward="2026-11-30"]');
  await expect(root.locator('[data-guild-tab="mission"] [data-guild-tab-badge]')).toBeVisible();
  await expect(reward).toHaveCount(0);
  await expect(root.locator('[data-guild-mission]')).toHaveCount(0);
  // 탭을 바꿔도 화면 틀이 같아 탭 줄 자리가 그대로다(T-11-860h).
  const tabY = async () => (await root.locator('[role="tablist"]').boundingBox())!.y;
  const chatY = await tabY();

  await root.locator('[data-guild-tab="mission"]').click();
  expect(Math.abs((await tabY()) - chatY)).toBeLessThan(2);
  await expect(reward).toContainText('지난주 길드 미션 2단계를 채웠어요');
  await expect(reward).toContainText('프리미엄 스카우트권 1장 · 리롤권 1장');
  const mission = page.locator('[data-guild] [data-guild-mission="retire"]');
  await expect(mission).toContainText('은퇴 모으기');
  await expect(mission).toContainText('1단계 달성');
  await expect(mission.locator('[data-guild-mission-progress]')).toHaveText('4 / 15');
  await expect(mission).toContainText('내 기여 2 / 3');
  await expect(mission.locator('[data-guild-mission-not-yet]')).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('[data-guild]').analyze();
  expect(axe.violations).toEqual([]);
  expect(s.me).toBe(1);

  const reward2 = page.locator('[data-guild] [data-guild-reward="2026-11-30"]');
  await reward2.locator('[data-act="guild-claim"]').click();
  await expect(reward2).toHaveCount(0);
  expect(s.claims).toBe(1);
  expect(s.me).toBe(2);
  await expect(mission).toBeVisible();
});

test('길드: 채팅에 안 읽은 메시지가 있으면 구단주 화면 칸에 점, 채팅을 열면 꺼진다(T-11-944)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('ft_session', '1');
    localStorage.setItem('ft_owner', '1');
  });
  const { s } = await stub(page, { joined: true });
  let pending = 0;
  await page.route(`${API}/v1/friends/pending`, (r) => {
    pending++;
    // 채팅 입장권을 받은 뒤(채팅을 열었으면) 서버는 0을 센다.
    return r.fulfill(ok({ received: 0, guildChat: s.tickets ? 0 : 3 }));
  });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  const tile = page.locator('[data-owner-guild]');
  await expect(tile.locator('[data-guild-unread="3"]')).toBeVisible();
  await expect(tile).toHaveAttribute('aria-label', /새 메시지 3개/);
  // 앱을 열 때와 구단주 화면이 같은 조회(메모 5분)를 함께 쓴다.
  expect(pending).toBe(1);

  await tile.click();
  const root = page.locator('[data-guild]');
  await expect(root.locator('[data-guild-chat]')).toBeVisible();
  // 채팅 탭을 열었으니 다른 탭으로 가도 채팅 탭 배지가 없다.
  await root.locator('[data-guild-tab="members"]').click();
  await expect(root.locator('[data-guild-tab="chat"] [data-guild-tab-badge]')).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('[data-owner-guild]')).toBeVisible();
  await expect(page.locator('[data-guild-unread]')).toHaveCount(0);
  // 채팅을 떠나며 메모를 비워 다음 확인은 서버의 새 수를 받는다.
  await expect.poll(() => pending).toBe(2);
});

test('길드: 가입한 구단주도 정보 탭의 다른 길드 보기로 목록 · 검색을 보고, 가입 버튼은 없다(T-11-891)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const OTHER = 'gld_00000000-0000-4000-8000-000000000002';
  const other = { ...card, id: OTHER, name: '월드클래스', joinMode: 'apply', members: 5 };
  const { s } = await stub(page, { joined: true, others: [other] });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  const root = page.locator('[data-guild]');
  await root.locator('[data-guild-tab="manage"]').click();
  // 목록은 '다른 길드 보기'를 누를 때만 부른다.
  expect(s.list).toBe(0);
  await root.locator('[data-act="guild-browse"]').click();

  await expect(page.locator('[data-guild] h1')).toHaveText('다른 길드');
  await expect(root.locator('[data-guild-browse-note]')).toContainText(
    '가입하거나 신청할 수 없어요',
  );
  await expect(root.locator(`[data-guild-card="${OTHER}"]`)).toContainText('월드클래스');
  await expect(root.locator(`[data-guild-card="${GID}"] [data-guild-mine]`)).toHaveText('내 길드');
  // 내 길드 카드에는 신고 메뉴가 없고, 다른 길드 카드에는 있다.
  await expect(root.locator(`[data-guild-card="${GID}"] [data-act="guild-card-menu"]`)).toHaveCount(
    0,
  );
  await expect(
    root.locator(`[data-guild-card="${OTHER}"] [data-act="guild-card-menu"]`),
  ).toHaveCount(1);
  // 한 사람 한 길드: 가입 · 신청 · 초대 코드 · 만들기는 없다.
  await expect(root.locator('[data-act="guild-join"]')).toHaveCount(0);
  await expect(root.locator('[data-guild-code]')).toHaveCount(0);
  await expect(root.locator('[data-guild-tab="create"]')).toHaveCount(0);
  expect(s.list).toBe(1);
  const axe = await new AxeBuilder({ page }).include('[data-guild]').analyze();
  expect(axe.violations).toEqual([]);

  // 검색 · 필터도 그대로 쓴다. 맞는 길드가 없어도 만들기 버튼은 없다.
  await root.locator('[data-guild-q]').fill('월드');
  await root.locator('[data-act="guild-search"]').click();
  await expect(root.locator('[data-guild-card]')).toHaveCount(1);
  await expect(root.locator(`[data-guild-card="${OTHER}"]`)).toBeVisible();
  await root.locator('[data-guild-q]').fill('없는길드');
  await root.locator('[data-act="guild-search"]').click();
  await expect(root.locator('[data-guild-empty]')).toBeVisible();
  await expect(root.locator('[data-act="guild-empty-create"]')).toHaveCount(0);

  // 돌아가면 보던 정보 탭이다. 내 길드 상태는 다시 부르지 않는다.
  await page.locator('[data-act="guild-browse-back"]').click();
  await expect(root.locator('[data-guild-tab="manage"]')).toHaveAttribute('aria-selected', 'true');
  await expect(root.locator('[data-guild-code-value]')).toHaveText('ABC234');
  expect(s.me).toBe(1);
  expect(s.joins).toBe(0);
});

test('길드: 로그인하지 않은 구단주도 입구에서 목록 · 검색을 보고, 가입은 로그인 안내만 있다(T-11-892)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const OTHER = 'gld_00000000-0000-4000-8000-000000000002';
  const other = { ...card, id: OTHER, name: '월드클래스', joinMode: 'apply', members: 5 };
  const { s } = await stub(page, { guest: true, others: [other] });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-owner-guild]').click();
  const root = page.locator('[data-guild]');

  await expect(root.locator('[data-guild-login]')).toContainText(
    '길드 목록은 아래에서 볼 수 있어요',
  );
  await expect(root.locator(`[data-guild-card="${GID}"]`)).toContainText('새벽축구회');
  await expect(root.locator(`[data-guild-card="${OTHER}"]`)).toContainText('월드클래스');
  // 가입 · 신청 · 초대 코드 · 만들기 · 신고 메뉴는 없고, 내 길드 표시도 없다.
  await expect(root.locator('[data-act="guild-join"]')).toHaveCount(0);
  await expect(root.locator('[data-guild-code]')).toHaveCount(0);
  await expect(root.locator('[data-guild-tab="create"]')).toHaveCount(0);
  await expect(root.locator('[data-guild-mine]')).toHaveCount(0);
  await expect(root.locator('[data-guild-browse-note]')).toHaveCount(0);
  await expect(root.locator('[data-act="guild-card-menu"]')).toHaveCount(0);
  expect(s.me).toBe(1);
  expect(s.list).toBe(1);
  const axe = await new AxeBuilder({ page }).include('[data-guild]').analyze();
  expect(axe.violations).toEqual([]);

  // 검색도 쓴다. 맞는 길드가 없어도 만들기 버튼은 없다.
  await root.locator('[data-guild-q]').fill('월드');
  await root.locator('[data-act="guild-search"]').click();
  await expect(root.locator('[data-guild-card]')).toHaveCount(1);
  await root.locator('[data-guild-q]').fill('없는길드');
  await root.locator('[data-act="guild-search"]').click();
  await expect(root.locator('[data-guild-empty]')).toBeVisible();
  await expect(root.locator('[data-act="guild-empty-create"]')).toHaveCount(0);
  expect(s.joins).toBe(0);
});

test('길드: 길드장은 길드원 탭 띠 → 시트로 오래 접속하지 않은 길드원을 내보낸다(T-11-927)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { s } = await stub(page, { joined: true, role: 'leader', idle: true });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  const root = page.locator('[data-guild]');
  await root.locator('[data-guild-tab="members"]').click();
  const rows = root.locator('[data-guild-member]');
  await expect(rows).toHaveCount(5);
  const banner = root.locator('[data-guild-tidy-banner]');
  await expect(banner).toContainText('14일 넘게 접속하지 않은 길드원이 2명 있어요');
  expect(s.page).toBe(1);

  await banner.locator('[data-act="guild-tidy-open"]').click();
  const sheet = page.locator('[data-guild-tidy-sheet]');
  await expect(sheet.locator('[data-guild-tidy-row]')).toHaveCount(2);
  await expect(sheet.locator(`[data-guild-tidy-row="${KEY_IDLE1}"]`)).toContainText('17일 전 접속');
  const axe = await new AxeBuilder({ page }).include('[data-guild-tidy-sheet]').analyze();
  expect(axe.violations).toEqual([]);
  // 기본은 모두 선택. 하나를 빼면 버튼 수도 바뀐다.
  await expect(sheet.locator('[data-act="guild-tidy-submit"]')).toHaveText('2명 내보내기');
  await sheet.locator(`[data-guild-tidy-row="${KEY_IDLE2}"] input`).uncheck();
  await expect(sheet.locator('[data-act="guild-tidy-submit"]')).toHaveText('1명 내보내기');
  await sheet.locator(`[data-guild-tidy-row="${KEY_IDLE2}"] input`).check();
  await sheet.locator('[data-act="guild-tidy-submit"]').click();

  await expect(sheet).toHaveCount(0);
  expect(s.tidy).toEqual([{ keys: [KEY_IDLE1, KEY_IDLE2] }]);
  await expect(rows).toHaveCount(3);
  await expect(banner).toHaveCount(0);
  // 쓰기 뒤 한 번만 다시 부르고, 탭을 다시 열어도 공개 페이지를 다시 부르지 않는다.
  expect(s.page).toBe(2);
  await root.locator('[data-guild-tab="chat"]').click();
  await root.locator('[data-guild-tab="members"]').click();
  await expect(rows).toHaveCount(3);
  expect(s.page).toBe(2);
});

test('길드: 길드원 역할에게는 자리 정리 띠가 없다(T-11-927)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stub(page, { joined: true, idle: true });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  const root = page.locator('[data-guild]');
  await root.locator('[data-guild-tab="members"]').click();
  await expect(root.locator('[data-guild-member]')).toHaveCount(5);
  await expect(root.locator('[data-guild-tidy-banner]')).toHaveCount(0);
});

test('길드: 순위 탭은 rankOpen일 때만, 열 때 한 번만 부르고 내 길드 줄을 강조한다 · 정보 탭 레벨(T-11-929)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { s } = await stub(page, { joined: true, level: true, rankOpen: true });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  const root = page.locator('[data-guild]');
  await expect(root.locator(`[data-guild-home="${GID}"], [data-guild-chat]`).first()).toBeVisible();
  // 순위 탭을 열기 전에는 순위 API를 부르지 않는다.
  expect(s.ranking).toBe(0);

  // 정보 탭: 레벨 · 경험치 막대 · 지난주 순위.
  await root.locator('[data-guild-tab="manage"]').click();
  const lvCard = root.locator('[data-guild-level-card]');
  await expect(lvCard.locator('[data-guild-level]')).toHaveText('Lv.2');
  await expect(lvCard.locator('[data-guild-level-next]')).toHaveText('다음 레벨까지 25');
  await expect(lvCard.locator('[role="progressbar"]')).toHaveAttribute('aria-valuenow', '50');
  await expect(lvCard.locator('[data-guild-last-rank]')).toHaveText('우리 길드는 지난주 2위였어요');
  await expect(root.locator(`[data-guild-home="${GID}"] header`)).toContainText('Lv.2 · 길드원');
  const axeInfo = await new AxeBuilder({ page }).include('[data-guild]').analyze();
  expect(axeInfo.violations).toEqual([]);

  await root.locator('[data-guild-tab="rank"]').click();
  const rank = root.locator('[data-guild-rank]');
  await expect(rank.locator('[data-guild-rank-row]')).toHaveCount(3);
  // 표가 지난주(11-30 주)면 '지난주' 제목, 순위 숫자는 낭독용 문장으로 읽힌다.
  await expect(rank.locator('[data-guild-rank-title]')).toHaveText('지난주 길드 순위');
  await expect(rank.locator(`[data-guild-rank-row="${RANK_TOP}"] .sr-only`)).toHaveText('1위');
  await expect(rank.locator(`[data-guild-rank-row="${RANK_TOP}"]`)).toContainText('월요일클럽');
  await expect(rank.locator(`[data-guild-rank-row="${RANK_TOP}"]`)).toContainText('Lv.4');
  await expect(rank.locator(`[data-guild-rank-row="${RANK_TOP}"]`)).toContainText('1000점');
  await expect(rank.locator(`[data-guild-rank-row="${RANK_TOP}"]`)).toContainText(
    '7명 참여 · 3단계',
  );
  // 0단계면 참여 인원만.
  await expect(rank.locator(`[data-guild-rank-row="${RANK_SOLO}"]`)).toContainText('1명 참여');
  await expect(rank.locator(`[data-guild-rank-row="${RANK_SOLO}"]`)).not.toContainText('0단계');
  await expect(rank.locator(`[data-guild-rank-row="${GID}"]`)).toHaveClass(/mine/);
  await expect(rank.locator(`[data-guild-rank-row="${RANK_TOP}"]`)).not.toHaveClass(/mine/);
  const axe = await new AxeBuilder({ page }).include('[data-guild]').analyze();
  expect(axe.violations).toEqual([]);

  // 다른 탭에 갔다 다시 열어도 메모에서 온다.
  await root.locator('[data-guild-tab="members"]').click();
  await root.locator('[data-guild-tab="rank"]').click();
  await expect(rank.locator('[data-guild-rank-row]')).toHaveCount(3);
  await root.locator('[data-guild-tab="manage"]').click();
  await root.locator('[data-guild-tab="rank"]').click();
  await expect(rank.locator('[data-guild-rank-row]')).toHaveCount(3);
  expect(s.ranking).toBe(1);
});

test('길드: 길드가 없으면 찾기 · 만들기 · 순위, 아직 집계된 주가 없으면 빈 문장(T-11-929)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { s } = await stub(page, {
    level: true,
    rankOpen: true,
    ranking: { open: true, week: null, mission: null, items: [] },
  });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  const root = page.locator('[data-guild]');
  await expect(root.locator(`[data-guild-card="${GID}"] [data-guild-level]`)).toHaveText('Lv.2');
  await expect(root.locator('[data-guild-tab]')).toHaveText(['찾기', '만들기', '순위']);
  expect(s.ranking).toBe(0);
  await root.locator('[data-guild-tab="rank"]').click();
  await expect(root.locator('[data-guild-rank-empty]')).toContainText('아직 집계된 주가 없어요');
  await root.locator('[data-guild-tab="find"]').click();
  await root.locator('[data-guild-tab="rank"]').click();
  await expect(root.locator('[data-guild-rank-empty]')).toBeVisible();
  expect(s.ranking).toBe(1);
  const axe = await new AxeBuilder({ page }).include('[data-guild]').analyze();
  expect(axe.violations).toEqual([]);
});

test('길드: rankOpen · level이 없으면(키가 꺼짐 · 옛 서버) 순위 탭 · 레벨이 없다(T-11-929)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { s } = await stub(page, { joined: true });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  const root = page.locator('[data-guild]');
  await expect(root.locator('[data-guild-tab="chat"]')).toBeVisible();
  await expect(root.locator('[data-guild-tab="mission"]')).toBeVisible();
  await expect(root.locator('[data-guild-tab="rank"]')).toHaveCount(0);
  await root.locator('[data-guild-tab="manage"]').click();
  await expect(root.locator('[data-guild-code-value]')).toHaveText('ABC234');
  await expect(root.locator('[data-guild-level-card]')).toHaveCount(0);
  await expect(root.locator(`[data-guild-home="${GID}"] header`)).not.toContainText('Lv.');
  await root.locator('[data-act="guild-browse"]').click();
  await expect(root.locator(`[data-guild-card="${GID}"]`)).toBeVisible();
  await expect(root.locator('[data-guild-level]')).toHaveCount(0);
  expect(s.ranking).toBe(0);
});

test('길드: 순위 실패 → 다시 시도, 정산 전이라 그 전 주 표면 날짜 제목 · 가려진 길드 이름 · 순위 없음 문장(T-11-929)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { s } = await stub(page, {
    joined: true,
    level: true,
    rankOpen: true,
    lastRank: null,
    rankingFail: 1,
    ranking: {
      open: true,
      week: '2026-11-23',
      mission: 'seasons',
      items: [
        {
          rank: 1,
          score: 900,
          stage: 3,
          active: 5,
          guild: { ...card, id: RANK_TOP, name: null, members: 5, level: 3 },
        },
      ],
    },
  });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  const root = page.locator('[data-guild]');
  await root.locator('[data-guild-tab="manage"]').click();
  await expect(root.locator('[data-guild-last-rank]')).toHaveText(
    '지난주에는 올린 기록이 없어 순위에 들지 않았어요',
  );

  await root.locator('[data-guild-tab="rank"]').click();
  const rank = root.locator('[data-guild-rank]');
  await expect(rank.locator('[data-act="result-retry"]')).toBeVisible();
  expect(s.ranking).toBe(1);
  await rank.locator('[data-act="result-retry"]').click();
  await expect(rank.locator('[data-guild-rank-row]')).toHaveCount(1);
  expect(s.ranking).toBe(2);
  await expect(rank.locator('[data-guild-rank-title]')).toHaveText('11월 23일부터 한 주 길드 순위');
  await expect(rank.locator(`[data-guild-rank-row="${RANK_TOP}"]`)).toContainText(
    '이름 검토 중인 길드',
  );
  const axe = await new AxeBuilder({ page }).include('[data-guild]').analyze();
  expect(axe.violations).toEqual([]);
});

test('길드: 순위 API가 open:false면 빈 표 대신 준비 중 문장(T-11-929)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { s } = await stub(page, {
    level: true,
    rankOpen: true,
    ranking: { open: false, week: null, mission: null, items: [] },
  });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  const root = page.locator('[data-guild]');
  await root.locator('[data-guild-tab="rank"]').click();
  await expect(root.locator('[data-guild-rank-closed]')).toHaveText('길드 순위는 준비 중이에요');
  await expect(root.locator('[data-guild-rank-row]')).toHaveCount(0);
  expect(s.ranking).toBe(1);
});

test('길드: guildLevel만 켜고 순위가 닫혀 있으면 정보 탭에 레벨만, 지난주 순위 줄은 없다(T-11-929)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { s } = await stub(page, { joined: true, level: true });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  const root = page.locator('[data-guild]');
  await expect(root.locator('[data-guild-tab="chat"]')).toBeVisible();
  await expect(root.locator('[data-guild-tab="rank"]')).toHaveCount(0);
  await root.locator('[data-guild-tab="manage"]').click();
  const lvCard = root.locator('[data-guild-level-card]');
  await expect(lvCard.locator('[data-guild-level]')).toHaveText('Lv.2');
  await expect(lvCard.locator('[data-guild-last-rank]')).toHaveCount(0);
  expect(s.ranking).toBe(0);
});

test('길드: 이름이 묶여 있어도 가입 방식은 바로 저장된다(T-11-972)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { s } = await stub(page, {
    joined: true,
    role: 'leader',
    renameAt: '2026-12-30T03:00:00.000Z',
  });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  await page.locator('[data-guild-tab="manage"]').click();
  const form = page.locator('[data-guild-form]');
  await expect(form).toContainText('이름과 엠블럼은');
  await expect(form.locator('[data-guild-name]')).toBeDisabled();
  await expect(form.locator('[data-act="guild-emblem-open"]')).toBeDisabled();
  await form.locator('[data-guild-form-mode]').selectOption('apply');
  await form.locator('[data-act="guild-submit"]').click();
  await expect
    .poll(() => s.patches)
    .toEqual([{ intro: card.intro, lang: 'ko', joinMode: 'apply', welcomeNew: true }]);
});

test('길드: 신청해 둔 길드가 바로 가입으로 바뀌면 가입 버튼이 나온다(T-11-972)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { s } = await stub(page, { applied: true });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  await page.locator(`[data-guild-card="${GID}"] [data-act="guild-join"]`).click();
  await expect(page.locator('[data-guild-tab="chat"]')).toBeVisible();
  expect(s.joins).toBe(1);
});

test('길드 가입 심사에서 현재 전력·접속·신청 시각을 구분하고 팀이 있는 신청자만 프로필을 연다', async ({
  page,
}) => {
  await stub(page, { joined: true, role: 'leader', review: true });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  await page.locator('[data-guild-tab="manage"]').click();
  const rows = page.locator('[data-guild-pending-row]');
  await expect(rows).toHaveCount(2);
  const club = rows.first().locator('[data-act="guild-applicant-club"]');
  await expect(club).toContainText('서울 FC');
  await expect(club).toContainText('92');
  await expect(club).toContainText('접속');
  await expect(rows.first()).toContainText('신청 12월');
  await expect(rows.last()).toContainText('신청자 2');
  await expect(rows.last()).toContainText('이번 시즌 팀 없음');
  await expect(rows.last().locator('[data-act="guild-applicant-club"]')).toHaveCount(0);
  await club.click();
  await expect(page.locator('[data-guild-pending]')).toHaveCount(0);
});

test('거절 전 이름을 확인하고 취소하면 요청하지 않는다', async ({ page }) => {
  await stub(page, { joined: true, role: 'leader', review: true });
  const decisions: string[] = [];
  await page.route('**/v1/guilds/*/applications/*/*', (route) => {
    decisions.push(new URL(route.request().url()).pathname);
    return route.fulfill(ok({}));
  });
  await page.goto('/');
  await page.locator('[data-act="owner"]').click();
  await page.locator('[data-act="guild"]').click();
  await page.locator('[data-guild-tab="manage"]').click();
  const row = page.locator('[data-guild-pending-row]').first();
  await row.locator('[data-act="guild-reject"]').click();
  await expect(row.getByRole('alert')).toContainText('신청감독');
  await row.locator('[data-act="guild-reject-cancel"]').click();
  await expect(row.locator('[data-act="guild-reject"]')).toBeFocused();
  expect(decisions).toHaveLength(0);
  await row.locator('[data-act="guild-reject"]').click();
  await row.locator('[data-act="guild-reject-confirm"]').click();
  await expect
    .poll(() => decisions)
    .toEqual([`/v1/guilds/${GID}/applications/1111111111111111/reject`]);
});
