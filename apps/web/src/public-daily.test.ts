import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from './worker.js';

// T-11-865d 오늘의 커리어 공개 페이지.
const template =
  '<html><head><title>old</title><!-- offside-seo:start --><meta name="robots" content="noindex"><!-- offside-seo:end --></head><body><!-- public-news-body --></body></html>';
const assets = {
  fetch: async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path === '/seo-policy.json')
      return Response.json({ indexingEnabled: true, origin: 'https://offside-lab.com' });
    if (path === '/news-shell') return new Response(template);
    if (path === '/app-shell') return new Response('game');
    return new Response('', { status: 404 });
  },
};
const get = (path: string, method = 'GET') =>
  worker.fetch(
    new Request(`https://offside-lab.com${path}`, { method }),
    { ASSETS: assets },
    { waitUntil: () => {} },
  );
const board = {
  day: '2026-12-01',
  final: true,
  total: 1234,
  rows: [
    {
      rank: 1,
      owner: '<b>가나</b>',
      score: 15000,
      status: 'verified',
      summary: {
        retireAge: 36,
        seasons: 19,
        peak: 91,
        apps: 600,
        goals: 250,
        assists: 80,
        trophies: 9,
        clubs: [],
      },
    },
    { rank: 2, owner: null, score: 900, status: 'unverifiable', summary: null },
  ],
};
const mock = (res: () => Response) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => res()),
  );
afterEach(() => vi.unstubAllGlobals());

describe('오늘의 커리어 공개 페이지 (T-11-865d)', () => {
  it('그날 순위표를 서버에서 그리고, 이름은 이스케이프하며 색인하지 않는다', async () => {
    mock(() => Response.json({ data: board }));
    const r = await get('/daily/2026-12-01/');
    const html = await r.text();
    expect(r.status).toBe(200);
    expect(r.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(r.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(html).toContain('<h1>12/1 오늘의 커리어</h1>');
    expect(html).toContain('&lt;b&gt;가나&lt;/b&gt;');
    expect(html).toContain('36세 은퇴 · 19시즌 · 250골');
    expect(html).toContain('이름 없는 구단주');
    expect(html).toContain('href="/?daily=1"');
    expect(html).toContain('content="noindex, nofollow"');
    expect(html).not.toContain('<b>가나</b>');
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/v1/daily/2026-12-01/board'),
      expect.objectContaining({ credentials: 'omit', redirect: 'manual' }),
    );
  });

  it('주소를 맞추고, 형식이 틀리면 404 · 없는 날은 404 · API 실패는 503', async () => {
    mock(() => Response.json({ data: board }));
    const slash = await get('/daily/2026-12-01');
    expect(slash.status).toBe(308);
    expect(slash.headers.get('Location')).toBe('/daily/2026-12-01/');
    expect((await get('/daily/abc/')).status).toBe(404);
    expect((await get('/daily/2026-12-01/', 'POST')).status).toBe(405);
    mock(() => new Response('', { status: 404 }));
    expect((await get('/daily/2026-12-01/')).status).toBe(404);
    mock(() => new Response('', { status: 500 }));
    const down = await get('/daily/2026-12-01/');
    expect(down.status).toBe(503);
    expect(down.headers.get('Cache-Control')).toBe('no-store');
  });

  it('게임으로 가는 /?daily=1은 홈과 겹쳐 색인되지 않게 앱 셸을 noindex로 준다', async () => {
    const r = await get('/?daily=1');
    expect(r.status).toBe(200);
    expect(await r.text()).toBe('game');
    expect(r.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });
});
