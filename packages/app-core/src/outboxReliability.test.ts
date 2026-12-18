import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const stored = new Map<string, string>();
const local = {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => {
    stored.set(k, v);
  },
};
const body = {
  career: {
    pos: 'FW',
    foot: '오른발',
    type: 'poacher',
    trait: 'late',
    startYear: 2026,
    appVersion: 'test',
  },
  season: {
    age: 18,
    club: 'club',
    league: 'league',
    apps: 10,
    goals: 1,
    assists: 0,
    rating: 7,
    rank: 1,
    ovr: 55,
    honors: [],
  },
  events: [],
} as const;
const response = (status = 200) => new Response('{"data":{}}', { status });
beforeEach(() => {
  stored.clear();
  vi.stubGlobal('localStorage', local);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});
it('retains an unsaved enqueue until storage recovers, and sends a stable revision on retries', async () => {
  const fetch = vi
    .fn()
    .mockImplementation(async (_url, init) => response(init?.method === 'PUT' ? 503 : 200));
  vi.stubGlobal('fetch', fetch);
  const { enqueueSeason, flushOutbox } = await import('./outbox.js');
  const write = vi.spyOn(local, 'setItem').mockImplementation(() => {
    throw new Error('quota');
  });
  expect(enqueueSeason('career', 2026, body as never)).toBe(false);
  await flushOutbox();
  expect(fetch).not.toHaveBeenCalled();
  write.mockRestore();
  await flushOutbox();
  const pending = JSON.parse(stored.get('ft_outbox')!);
  expect(pending).toHaveLength(1);
  await flushOutbox();
  const puts = fetch.mock.calls.filter(([, init]) => init?.method === 'PUT');
  expect(puts.length).toBeGreaterThanOrEqual(2);
  expect(new Set(puts.map(([, init]) => init.headers['X-Upload-Revision'])).size).toBe(1);
});
it('does not use browser keepalive for large persisted payloads', async () => {
  const fetch = vi.fn().mockResolvedValue(response());
  vi.stubGlobal('fetch', fetch);
  const { enqueueSeason, flushOutbox } = await import('./outbox.js');
  enqueueSeason('large', 2026, { ...body, events: [{ text: 'x'.repeat(70_000) }] } as never);
  await flushOutbox();
  expect(fetch.mock.calls.find(([, init]) => init?.method === 'PUT')?.[1].keepalive).toBe(false);
});
it('permanent validation failure is preserved separately rather than destroyed or retried forever', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(async (_url, init) => response(init?.method === 'PUT' ? 422 : 200)),
  );
  const { enqueueSeason, flushOutbox } = await import('./outbox.js');
  enqueueSeason('rejected', 2026, body as never);
  await flushOutbox();
  expect(JSON.parse(stored.get('ft_outbox')!)).toEqual([]);
  expect(JSON.parse(stored.get('ft_outbox:rejected')!)).toHaveLength(1);
});

it('persists season events synchronously before the lazy network module resolves', async () => {
  const { createUploader } = await import('./upload.js');
  const rec = { ...body.season, year: 2026 };
  const event = { k: 'ev', id: 'choice', c: 1, h: 0 };
  const state = {
    cid: 'buffer',
    flags: {},
    career: [rec],
    name: 'T',
    pos: 'FW',
    foot: '오른발',
    type: 'poacher',
    trait: 'late',
    evBuf: [event],
  };
  const upload = createUploader({ appVersion: 'test', outbox: () => new Promise(() => {}) });
  upload.uploadSeason(state as never, rec as never);
  expect(state.evBuf).toEqual([]);
  const queue = JSON.parse(stored.get('ft_outbox')!);
  expect(queue[0].body.events).toEqual([event]);
});

it('keeps original season events when durable queue storage is unavailable', async () => {
  const { createUploader } = await import('./upload.js');
  const rec = { ...body.season, year: 2026 };
  const event = { k: 'ev', id: 'choice', c: 1, h: 0 };
  const state = {
    cid: 'buffer',
    flags: {},
    career: [rec],
    name: 'T',
    pos: 'FW',
    foot: '오른발',
    type: 'poacher',
    trait: 'late',
    evBuf: [event],
  };
  vi.spyOn(local, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  const upload = createUploader({ appVersion: 'test', outbox: () => new Promise(() => {}) });
  upload.uploadSeason(state as never, rec as never);
  expect(state.evBuf).toEqual([event]);
});

it('native upload does not depend on browser TextEncoder availability', async () => {
  vi.stubGlobal('TextEncoder', undefined);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200 }));
  const { enqueueSeason, flushOutbox } = await import('./outbox.js');
  enqueueSeason('native', 2026, body as never);
  await flushOutbox();
  expect(JSON.parse(stored.get('ft_outbox')!)).toEqual([]);
});

// 2026-12-17 한 기기가 같은 시즌을 네 번씩 올렸다(7분에 시즌 PUT 268건). 긴 회차가 매달린 것으로 보여 새 회차가
// 겹쳐 열렸고, 올라간 항목이 회차 끝에야 큐에서 빠져 새 회차가 처음부터 다시 보냈다.
const putPaths = (fetch: ReturnType<typeof vi.fn>) =>
  fetch.mock.calls
    .filter(([, init]) => init?.method === 'PUT')
    .map(([url]) => String(url).split('/v1/careers/')[1]);

it('a long run is not mistaken for a hung one: each season is uploaded once', async () => {
  vi.useFakeTimers();
  try {
    // 요청 하나가 25초 걸린다 — 세 건이면 회차가 60초를 넘는다.
    const fetch = vi.fn().mockImplementation(async (_url, init) => {
      if (init?.method === 'PUT') await new Promise((r) => setTimeout(r, 25_000));
      return response();
    });
    vi.stubGlobal('fetch', fetch);
    const { enqueueSeason, flushOutbox } = await import('./outbox.js');
    // 한 회차가 세 건을 한 목록으로 읽게 먼저 큐에 넣어 둔다.
    const { persistUpload } = await import('./outboxStore.js');
    for (const year of [2026, 2027, 2028])
      persistUpload({ kind: 'season', careerId: 'slow', year, body: body as never });
    void flushOutbox();
    await vi.advanceTimersByTimeAsync(61_000);
    // 올라간 항목은 회차가 끝나기 전에 이미 큐에서 빠져 있다.
    expect(JSON.parse(stored.get('ft_outbox')!).map((i: { year: number }) => i.year)).toEqual([
      2028,
    ]);
    // 세 번째를 보내는 중에 새 시즌이 끝나 flush가 다시 불린다.
    enqueueSeason('slow', 2029, body as never);
    await vi.advanceTimersByTimeAsync(60_000);
    await flushOutbox();
    expect(putPaths(fetch)).toEqual([
      'slow/seasons/2026',
      'slow/seasons/2027',
      'slow/seasons/2028',
      'slow/seasons/2029',
    ]);
    expect(JSON.parse(stored.get('ft_outbox')!)).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

it('overlapping runs skip what another run is sending or has already sent', async () => {
  vi.useFakeTimers();
  try {
    const waiting: { path: string; done: () => void }[] = [];
    const fetch = vi.fn().mockImplementation(async (url, init) => {
      if (init?.method === 'PUT')
        await new Promise<void>((done) =>
          waiting.push({ path: String(url).split('/v1/careers/')[1]!, done }),
        );
      return response();
    });
    vi.stubGlobal('fetch', fetch);
    const { flushOutbox } = await import('./outbox.js');
    const { persistUpload } = await import('./outboxStore.js');
    for (const [careerId, year] of [
      ['a', 2026],
      ['b', 2026],
      ['b', 2027],
    ] as const)
      persistUpload({ kind: 'season', careerId, year, body: body as never });
    void flushOutbox();
    await vi.advanceTimersByTimeAsync(0);
    // 첫 회차가 a에서 60초 넘게 매달린다 → 새 회차가 열려 a를 다시 보낸다(T-11-301).
    await vi.advanceTimersByTimeAsync(61_000);
    const second = flushOutbox();
    await vi.advanceTimersByTimeAsync(0);
    expect(waiting.map((w) => w.path)).toEqual(['a/seasons/2026', 'a/seasons/2026']);
    waiting[1]!.done();
    await vi.advanceTimersByTimeAsync(0);
    // 새 회차가 b 2026을 보내는 중에 매달렸던 첫 회차가 깨어난다.
    expect(waiting.map((w) => w.path).slice(2)).toEqual(['b/seasons/2026']);
    waiting[0]!.done();
    await vi.advanceTimersByTimeAsync(0);
    // 첫 회차는 보내는 중인 b 2026도, 그 뒤 순서인 b 2027도 보내지 않는다.
    expect(waiting).toHaveLength(3);
    waiting[2]!.done();
    await vi.advanceTimersByTimeAsync(0);
    waiting[3]!.done();
    await second;
    expect(putPaths(fetch)).toEqual([
      'a/seasons/2026',
      'a/seasons/2026',
      'b/seasons/2026',
      'b/seasons/2027',
    ]);
    expect(JSON.parse(stored.get('ft_outbox')!)).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

it('a hung run that wakes after the newer run finished sends nothing again', async () => {
  vi.useFakeTimers();
  try {
    let hung: (() => void) | null = null;
    const fetch = vi.fn().mockImplementation(async (_url, init) => {
      // 첫 PUT만 매달린다.
      if (init?.method === 'PUT' && !hung) await new Promise<void>((done) => (hung = done));
      return response();
    });
    vi.stubGlobal('fetch', fetch);
    const retired = vi.fn();
    const { flushOutbox, onRetirementSynced } = await import('./outbox.js');
    onRetirementSynced(retired);
    const { persistUpload } = await import('./outboxStore.js');
    persistUpload({ kind: 'season', careerId: 'a', year: 2026, body: body as never });
    persistUpload({ kind: 'retirement', careerId: 'a', body: { retireAge: 30 } as never });
    persistUpload({ kind: 'season', careerId: 'b', year: 2026, body: body as never });
    void flushOutbox();
    await vi.advanceTimersByTimeAsync(61_000);
    // 새 회차가 전부 올리고 끝난다.
    await flushOutbox();
    expect(JSON.parse(stored.get('ft_outbox')!)).toEqual([]);
    expect(putPaths(fetch)).toHaveLength(4);
    expect(retired).toHaveBeenCalledTimes(1);
    // 매달렸던 첫 회차가 뒤늦게 깨어난다 — 낡은 목록의 나머지를 보내지 않고 뒤처리도 다시 하지 않는다.
    hung!();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(putPaths(fetch)).toHaveLength(4);
    expect(retired).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

it('does not re-enqueue a season that was uploaded before the lazy sender resolved', async () => {
  const fetch = vi.fn().mockResolvedValue(response());
  vi.stubGlobal('fetch', fetch);
  const { createUploader } = await import('./upload.js');
  const outbox = await import('./outbox.js');
  const rec = { ...body.season, year: 2026 };
  const state = {
    cid: 'lazy',
    flags: {},
    career: [rec],
    name: 'T',
    pos: 'FW',
    foot: '오른발',
    type: 'poacher',
    trait: 'late',
    evBuf: [],
  };
  let load!: (m: typeof outbox) => void;
  const upload = createUploader({
    appVersion: 'test',
    outbox: () => new Promise((r) => (load = r)),
  });
  upload.uploadSeason(state as never, rec as never);
  // 다른 flush(앱 복귀 등)가 먼저 올려 큐에서 뺀다.
  await outbox.flushOutbox();
  expect(JSON.parse(stored.get('ft_outbox')!)).toEqual([]);
  load(outbox);
  await new Promise((r) => setTimeout(r, 0));
  await outbox.flushOutbox();
  expect(putPaths(fetch)).toEqual(['lazy/seasons/2026']);
});
