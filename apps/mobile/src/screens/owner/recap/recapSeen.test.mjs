// T-11-987 결산 열람 계측(앱): 실제 스크롤 측정 + OwnerArchive의 자동/직접 · 한 번 규칙 + 네이티브 어댑터가 쓰는 이벤트 이름.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Keyboard: {}, TextInput: {} }));
vi.mock('@offside/app-core/api/ownerProfile', () => ({ fetchOwnerArchive: vi.fn() }));
vi.mock('@offside/app-core/api/seasonRecap', () => ({ fetchSeasonRecap: vi.fn() }));
import { fetchOwnerArchive } from '@offside/app-core/api/ownerProfile';
import { fetchSeasonRecap } from '@offside/app-core/api/seasonRecap';
import { funnelParams } from '@offside/app-core/funnelEvents';
import { OwnerArchive } from '@offside/app-core/ownerArchive';
import { noteScrollY, noteViewH, registerScroll } from '../../../ui/scroll';
import { watchRecapPart } from './recapSeen';

const line = (season) => ({ season, closed: true });
const ready = (season, status = 'ready') => ({
  ok: true,
  data: { season, status, recap: status === 'ready' ? {} : null, honors: [] },
});
function mount(archive, action, top) {
  const viewport = { measureInWindow: (cb) => cb(0, 100, 360, 700) };
  registerScroll({ getNativeScrollRef: () => viewport, scrollTo: vi.fn() });
  noteViewH(600);
  const names = [];
  let y = top;
  const target = { measureInWindow: (cb) => cb(0, y, 300, 200) };
  const season = archive.state.season;
  const watch = watchRecapPart(
    () => target,
    action,
    () => names.push(...archive.seen(action, season).map((e) => funnelParams(e).name)),
  );
  watch.check();
  return {
    names,
    scrollTo: (next) => {
      y = next;
      noteScrollY(900 - next);
    },
  };
}

describe('season recap exposure (app)', () => {
  beforeEach(() => {
    registerScroll(null);
    vi.mocked(fetchOwnerArchive).mockResolvedValue({
      ok: true,
      data: { owner: { seasons: [line(1), line(2)] } },
    });
    vi.mocked(fetchSeasonRecap).mockImplementation(async (s) => ready(s));
  });

  it('counts the auto-opened season once, only after it scrolls into view', async () => {
    const archive = new OwnerArchive();
    await archive.load();
    const h = mount(archive, 'view', 1200);
    expect(h.names).toEqual([]);
    h.scrollTo(300);
    h.scrollTo(250);
    expect(h.names).toEqual(['recap_view_auto_s2']);
    expect(mount(archive, 'view', 200).names).toEqual([]);
    const end = mount(archive, 'end', 1200);
    end.scrollTo(400);
    expect(end.names).toEqual(['recap_end_auto_s2']);
  });

  it('marks a season opened with the season button as pick', async () => {
    const archive = new OwnerArchive();
    await archive.load();
    await archive.select(1);
    expect(mount(archive, 'view', 200).names).toEqual(['recap_view_pick_s1']);
  });

  it('does not count a season that is still being tallied', async () => {
    vi.mocked(fetchSeasonRecap).mockImplementation(async (s) => ready(s, 'pending'));
    const archive = new OwnerArchive();
    await archive.load();
    expect(mount(archive, 'view', 200).names).toEqual([]);
  });
});
