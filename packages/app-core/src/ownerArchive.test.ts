import { beforeEach, expect, it, vi } from 'vitest';
import { OwnerArchive } from './ownerArchive.js';
import { fetchOwnerArchive, type OwnerArchiveResponse } from './api/ownerProfile.js';
import { fetchSeasonRecap, type SeasonRecapResponse } from './api/seasonRecap.js';
import { markRecapSeen } from './seasonRecap.js';
vi.mock('./api/ownerProfile.js', () => ({ fetchOwnerArchive: vi.fn() }));
vi.mock('./api/seasonRecap.js', () => ({ fetchSeasonRecap: vi.fn() }));
vi.mock('./api/client.js', () => ({ invalidateApiCache: vi.fn() }));
vi.mock('./seasonRecap.js', () => ({ markRecapSeen: vi.fn() }));
const data = {
  owner: {
    seasons: [
      { season: 0, closed: true },
      { season: 1, closed: false },
    ],
  },
} as OwnerArchiveResponse;
const detail = { season: 0, status: 'ready', recap: null, honors: [] } as SeasonRecapResponse;
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(fetchOwnerArchive).mockResolvedValue({ ok: true, data });
  vi.mocked(fetchSeasonRecap).mockResolvedValue({ ok: true, data: detail });
});
it('automatically opens selected closed seasons and reuses records without collapsing', async () => {
  const a = new OwnerArchive();
  await a.load();
  expect(a.state.season).toBe(1);
  expect(fetchSeasonRecap).not.toHaveBeenCalled();
  await a.select(0);
  expect(a.state.expanded).toBe(true);
  expect(markRecapSeen).toHaveBeenCalledWith(0);
  await a.expand();
  expect(a.state.expanded).toBe(true);
  await a.select(1);
  await a.select(0);
  expect(fetchSeasonRecap).toHaveBeenCalledTimes(1);
  expect(a.state.detail).toEqual(detail);
});
it('does not display or mark a late response after choosing another season, but reuses it later', async () => {
  const a = new OwnerArchive();
  await a.load();
  let resolve!: (value: { ok: true; data: SeasonRecapResponse }) => void;
  vi.mocked(fetchSeasonRecap).mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const pending = a.select(0);
  await a.select(1);
  resolve({ ok: true, data: detail });
  await pending;
  expect(a.state.season).toBe(1);
  expect(a.state.detail).toBeNull();
  expect(markRecapSeen).not.toHaveBeenCalled();
  await a.select(0);
  expect(fetchSeasonRecap).toHaveBeenCalledTimes(1);
  expect(a.state.detail).toEqual(detail);
  expect(markRecapSeen).toHaveBeenCalledWith(0);
});
it('coalesces an unfinished detail request when returning to the same season', async () => {
  const a = new OwnerArchive();
  await a.load();
  let resolve!: (value: { ok: true; data: SeasonRecapResponse }) => void;
  vi.mocked(fetchSeasonRecap).mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const first = a.select(0);
  await a.select(1);
  const second = a.select(0);
  expect(fetchSeasonRecap).toHaveBeenCalledTimes(1);
  resolve({ ok: true, data: detail });
  await Promise.all([first, second]);
  expect(a.state.detail).toEqual(detail);
  expect(a.state.detailLoading).toBe(false);
});
it('loads a preferred closed season immediately, retries errors and ignores work after disposal', async () => {
  const a = new OwnerArchive();
  vi.mocked(fetchSeasonRecap).mockResolvedValueOnce({
    ok: false,
    error: { code: 'UNAVAILABLE', message: 'unavailable', retryable: true },
  });
  await a.load(0);
  expect(a.state.expanded).toBe(true);
  expect(a.state.detailError).toBe(true);
  await a.expand(true);
  expect(a.state.detailError).toBe(false);
  expect(a.state.detail).toEqual(detail);
  const b = new OwnerArchive();
  const load = b.load();
  b.dispose();
  await load;
  expect(b.state.data).toBeNull();
});
it('T-11-987 counts a ready recap once per screen and tells auto from picked', async () => {
  const ready = (season: number, status = 'ready') =>
    ({
      ok: true,
      data: { season, status, recap: status === 'ready' ? {} : null, honors: [] },
    }) as unknown as Awaited<ReturnType<typeof fetchSeasonRecap>>;
  vi.mocked(fetchSeasonRecap).mockImplementation(async (s) => ready(s!));
  const a = new OwnerArchive();
  await a.load(0);
  const view = { kind: 'recap', action: 'view', via: 'auto', season: 0 };
  expect(a.seen('view', 0)).toEqual([view]);
  expect(a.seen('view', 0)).toEqual([]);
  await a.select(1);
  expect(a.seen('view', 0)).toEqual([]);
  await a.select(0);
  expect(a.seen('end', 0)).toEqual([{ ...view, action: 'end' }]);
  expect(a.seen('end', 0)).toEqual([]);

  const b = new OwnerArchive();
  await b.load();
  await b.select(0);
  // end가 먼저 와도 view를 빠뜨리지 않는다.
  expect(b.seen('end', 0)).toEqual([
    { ...view, via: 'pick' },
    { ...view, action: 'end', via: 'pick' },
  ]);

  for (const status of ['pending', 'none']) {
    vi.mocked(fetchSeasonRecap).mockImplementation(async (s) => ready(s!, status));
    const c = new OwnerArchive();
    await c.load(0);
    expect(c.seen('view', 0)).toEqual([]);
  }
  vi.mocked(fetchSeasonRecap).mockResolvedValue({
    ok: false,
    error: { code: 'UNAVAILABLE', message: 'unavailable', retryable: true },
  });
  const d = new OwnerArchive();
  await d.load(0);
  expect(d.seen('view', 0)).toEqual([]);
});

it('마감 직후 아직 기록 행이 없어도 홈이 선택한 시즌 2 집계를 보여준다', async () => {
  vi.mocked(fetchOwnerArchive).mockResolvedValue({
    ok: true,
    data: { ...data, pendingSeasons: [2] },
  });
  const a = new OwnerArchive();
  await a.load(2);
  expect(a.state.season).toBe(2);
  expect(fetchSeasonRecap).not.toHaveBeenCalled();
  expect(markRecapSeen).not.toHaveBeenCalled();
  expect(data.owner.seasons).toHaveLength(2);
});
