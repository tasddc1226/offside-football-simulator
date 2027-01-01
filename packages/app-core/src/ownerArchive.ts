import { fetchOwnerArchive, type OwnerArchiveResponse } from './api/ownerProfile.js';
import { fetchSeasonRecap, type SeasonRecapResponse } from './api/seasonRecap.js';
import { invalidateApiCache } from './api/client.js';
import { markRecapSeen } from './seasonRecap.js';
import type { FunnelEvent, RecapAction, RecapVia } from './funnelEvents.js';

export type ArchiveState = {
  data: OwnerArchiveResponse | null;
  loading: boolean;
  error: boolean;
  season: number | null;
  expanded: boolean;
  detail: SeasonRecapResponse | null;
  detailLoading: boolean;
  detailError: boolean;
};

/** Load the selected closed season automatically; reuse its records while browsing seasons. */
export class OwnerArchive {
  state: ArchiveState = {
    data: null,
    loading: true,
    error: false,
    season: null,
    expanded: false,
    detail: null,
    detailLoading: false,
    detailError: false,
  };
  private epoch = 0;
  /** T-11-987 지금 시즌을 화면이 골랐는지(auto) 사용자가 눌렀는지(pick). */
  private via: RecapVia = 'auto';
  private counted = new Map<number, { via: RecapVia; end: boolean }>();
  private pending = new Map<number, ReturnType<typeof fetchSeasonRecap>>();
  private records = new Map<number, SeasonRecapResponse>();
  private listeners = new Set<(s: ArchiveState) => void>();
  subscribe(fn: (s: ArchiveState) => void) {
    this.listeners.add(fn);
    fn(this.state);
    return () => {
      this.listeners.delete(fn);
    };
  }
  private update(patch: Partial<ArchiveState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn(this.state);
  }
  /**
   * T-11-987 결산의 한 부분이 화면에 보였을 때 보낼 계측(없으면 빈 배열). 이 화면을 여는 동안 시즌 · 단계마다 한 번이고,
   * 집계 중 · 기록 없음 · 지난 시즌의 늦은 알림은 세지 않는다. end가 view보다 먼저 오면 view도 함께 낸다.
   */
  seen(action: RecapAction, season: number): FunnelEvent[] {
    const d = this.state.detail;
    if (season !== this.state.season || d?.season !== season) return [];
    if (d.status !== 'ready' || !d.recap) return [];
    const out: FunnelEvent[] = [];
    let got = this.counted.get(season);
    if (!got) {
      got = { via: this.via, end: false };
      this.counted.set(season, got);
      out.push({ kind: 'recap', action: 'view', via: got.via, season });
    }
    if (action === 'end' && !got.end) {
      got.end = true;
      out.push({ kind: 'recap', action: 'end', via: got.via, season });
    }
    return out;
  }
  dispose() {
    this.epoch++;
    this.listeners.clear();
  }
  async load(preferred: number | null = null) {
    const epoch = ++this.epoch;
    this.via = 'auto';
    this.update({ loading: true, error: false });
    const r = await fetchOwnerArchive();
    if (epoch !== this.epoch) return;
    if (!r.ok) return this.update({ loading: false, error: true });
    let data = r.data;
    // 개막과 records 작업 사이에는 아직 시즌 행이 없다. 홈에서 고른 시즌에 집계 안내만 보여 준다.
    if (
      preferred === 2 &&
      data.pendingSeasons?.includes(2) &&
      !data.owner.seasons.some((s) => s.season === 2)
    ) {
      const seasons = [
        ...data.owner.seasons,
        { season: 2, name: '', achScore: null, teamName: null, teamRank: null, closed: true },
      ].sort((a, b) => a.season - b.season);
      data = { ...data, owner: { ...data.owner, seasons } };
    }
    const seasons = data.owner.seasons;
    const season = seasons.some((s) => s.season === preferred)
      ? preferred
      : (seasons.at(-1)?.season ?? null);
    this.update({ data, loading: false, season });
    await this.expand();
  }
  async select(season: number) {
    if (season === this.state.season) return;
    this.epoch++;
    this.via = 'pick';
    this.update({
      season,
      expanded: false,
      detail: this.records.get(season) ?? null,
      detailLoading: false,
      detailError: false,
    });
    await this.expand();
  }
  async expand(retry = false) {
    const season = this.state.season;
    if (season === null) return;
    const line = this.state.data?.owner.seasons.find((s) => s.season === season);
    if (!line?.closed || this.state.data?.pendingSeasons?.includes(season)) return;
    if (this.state.detailLoading) return;
    const found = this.records.get(season);
    if (found && !retry) {
      markRecapSeen(season);
      return this.update({ expanded: true, detail: found, detailError: false });
    }
    if (retry) invalidateApiCache('/v1/owner/season-recap');
    const epoch = ++this.epoch;
    this.update({ expanded: true, detailLoading: true, detailError: false, detail: null });
    const request = this.pending.get(season) ?? fetchSeasonRecap(season);
    this.pending.set(season, request);
    const r = await request;
    if (this.pending.get(season) === request) this.pending.delete(season);
    if (r.ok && r.data.status === 'ready') this.records.set(season, r.data);
    if (epoch !== this.epoch) return;
    if (!r.ok) return this.update({ detailLoading: false, detailError: true });
    if (r.data.status === 'ready') {
      markRecapSeen(season);
    }
    this.update({ detail: r.data, detailLoading: false });
  }
}
