import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { applySeasonSchedule, seasonSchedule } from '@offside/contracts/service-seasons';
import { watchHomeRecap, enterHomeRecap } from './homeRecap.js';
import { recapStatus } from './api/seasonRecap.js';
import { hasSessionHint } from './api/client.js';
vi.mock('./api/client.js', () => ({ hasSessionHint: vi.fn(), invalidateApiCache: vi.fn() }));
vi.mock('./api/seasonRecap.js', () => ({ recapStatus: vi.fn() }));
const old = seasonSchedule();
const open = '2026-12-31T15:00:00.000Z';
const schedule = [
  { ...old[0]!, endsAt: '2026-10-30T15:00:00.000Z' },
  { id: 2, startsAt: '2026-10-30T15:00:00.000Z', endsAt: open, retireAt: 46 },
  { id: 3, startsAt: open, endsAt: '2027-02-01T00:00:00.000Z', retireAt: 47 },
];
let stop = () => {};
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(open));
  applySeasonSchedule(schedule);
  vi.mocked(hasSessionHint).mockReturnValue(true);
});
afterEach(() => {
  stop();
  applySeasonSchedule(old);
  vi.useRealTimers();
});
it('개막을 홈에서 맞으면 한 번만 확인하고 상세 조회 없이 대기 표시', async () => {
  vi.setSystemTime(Date.parse(open) - 1000);
  vi.mocked(recapStatus).mockResolvedValue({ ok: true, data: { tier: null, pendingSeason: 2 } });
  const show = vi.fn();
  stop = watchHomeRecap(show);
  expect(recapStatus).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(show).toHaveBeenLastCalledWith('pending');
  await vi.advanceTimersByTimeAsync(3600000);
  expect(recapStatus).toHaveBeenCalledTimes(1);
});
it('기록 없음과 비로그인에는 숨긴다', async () => {
  const show = vi.fn();
  vi.mocked(hasSessionHint).mockReturnValue(false);
  stop = watchHomeRecap(show);
  expect(recapStatus).not.toHaveBeenCalled();
  stop();
  vi.mocked(hasSessionHint).mockReturnValue(true);
  vi.mocked(recapStatus).mockResolvedValue({ ok: true, data: { tier: null } });
  stop = watchHomeRecap(show);
  await Promise.resolve();
  expect(show).toHaveBeenLastCalledWith(null);
});
it('일정이 뒤늦게 도착해도 열며, 시즌 3 종료 시 닫는다', async () => {
  applySeasonSchedule(old);
  vi.setSystemTime(Date.parse(schedule[2]!.endsAt!) - 100);
  vi.mocked(recapStatus).mockResolvedValue({
    ok: true,
    data: { tier: { season: 2, tier: 'gold' } },
  });
  const show = vi.fn();
  stop = watchHomeRecap(show);
  applySeasonSchedule(schedule);
  await Promise.resolve();
  expect(show).toHaveBeenLastCalledWith('ready');
  const go = vi.fn(),
    state = { honorsSeason: 1 };
  enterHomeRecap('ready', state, go);
  expect(state.honorsSeason).toBe(2);
  expect(go).toHaveBeenCalledWith('recap');
  await vi.advanceTimersByTimeAsync(100);
  expect(show).toHaveBeenLastCalledWith(null);
});
