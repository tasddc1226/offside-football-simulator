<script lang="ts">
  // T-11-864a 홈 '내 팀 순위' 한 줄 — 지금 시즌 내 팀의 OVR 구간 순위(루키면 루키 순위도). 홈 출석 블록과 같은 메모 조회
  // (GET /v1/attendance의 teamGroup)라 새 요청이 없다. 팀이 없거나 비로그인 · 밸런스로 닫혔으면 그리지 않는다. 누르면 그 탭 랭킹.
  // 첫 화면 번들 밖 지연 청크(Home.svelte가 import()로 부른다).
  import { fetchAttendance } from '@offside/app-core/api/attendance';
  import { groupRankHof, groupRankLine, rankGroupsOpen, type GroupRank } from '@offside/app-core/teamRankGroup';
  import { teamRankGroupText as L } from '@offside/app-core/i18n/ko/teamRankGroup';
  import { appState, hofStart } from './state.svelte.js';
  import { go } from './nav.js';
  import { trackFunnel } from '../analytics/index.js';

  let rank = $state<(GroupRank & { season: number }) | null>(null);
  const line = $derived(groupRankLine(rank));

  $effect(() => {
    if (!rankGroupsOpen()) return;
    void fetchAttendance().then((c) => {
      rank = c?.kind === 'owner' ? (c.att.teamGroup ?? null) : null;
    });
  });

  function open() {
    if (!rank) return;
    appState.hof = { ...hofStart(), ...groupRankHof(rank, rank.season) };
    trackFunnel({ kind: 'rank_group', group: appState.hof.teamGroup!, from: 'home' });
    go('hof');
  }
</script>

{#if rank && line}
  <button class="card home-team-rank" data-act="home-team-rank" data-home-team-rank={rank.group} aria-label={L.homeAria({ line })} onclick={open}>
    <b>{L.homeLabel}</b>
    <span class="htr-line fs-sm num">{line}</span>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
  </button>
{/if}

<style>
  .home-team-rank {
    box-sizing: border-box;
    min-height: 52px;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding-block: 12px;
    border: 0;
    text-align: left;
  }
  .home-team-rank b {
    flex: none;
  }
  .htr-line {
    flex: 1;
    min-width: 0;
    text-align: right;
    color: var(--accent-text);
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .home-team-rank svg {
    flex: none;
    width: 16px;
    height: 16px;
    fill: none;
    stroke: var(--muted);
    stroke-width: 2;
  }
</style>
