<script lang="ts">
  // T-11-865c 오늘의 커리어 순위표. 로그인 구단주만, 점수 → 먼저 끝낸 순(상위 50). 그날이 끝나 확정되면 상위 판은 서버 재현을 거쳤고,
  // 간 길(은퇴 나이 · 시즌 · 골)이 붙는다. 화면을 열 때 한 번 부른다(공개 조회 · 1분 메모 · 엣지 캐시).
  import type { DailyBoardResponse } from '@offside/contracts';
  import { fetchDailyBoard } from '@offside/app-core/api/daily';
  import { dailyBoardAt } from '@offside/app-core/dailyStore';
  import { dailyBoardView, dailyDateLabel } from '@offside/app-core/dailyView';
  import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
  import Topbar from '../Topbar.svelte';
  import BackBar from '../BackBar.svelte';
  import LoadState from '../LoadState.svelte';
  import { goHome } from '../nav.js';

  const day = dailyBoardAt.day;
  let b = $state<DailyBoardResponse | null>(null);
  let status = $state<'loading' | 'ready' | 'error'>('loading');
  async function load() {
    status = 'loading';
    const r = await fetchDailyBoard(day);
    if (r.ok) {
      b = r.data;
      status = 'ready';
    } else status = 'error';
  }
  $effect(() => void load());
  const view = $derived(b ? dailyBoardView(b) : null);
</script>

<div class="wrap" data-daily-board>
  <Topbar />
  <section class="card stack">
    <div class="eyebrow">{L.eyebrow({ date: dailyDateLabel(day) })}</div>
    <h1 class="daily-title">{L.boardTitle}</h1>
    <LoadState {status} failText={L.loadFailed} retry={load} rows={6}>
      {#if view}
        <p class="muted fs-sm">{view.note} · <span class="num">{view.total}</span></p>
        {#if view.rows.length}
          <ol class="daily-board">
            {#each view.rows as r (r.rank)}
              <li data-daily-row>
                <span class="num rank">{r.rank}</span>
                <span class="who">
                  <b>{r.owner}</b>
                  {#if r.line}<span class="muted fs-sm">{r.line}</span>{/if}
                </span>
                <span class="num score">{r.score}{#if r.held}<small class="muted"> {L.held}</small>{/if}</span>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="muted">{L.boardEmpty}</p>
        {/if}
      {/if}
    </LoadState>
  </section>
</div>
<BackBar act="daily-board-back" fallback={goHome} />

<style>
  .daily-title {
    margin: 0;
  }
  .daily-board {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .daily-board li {
    display: grid;
    grid-template-columns: 2.2em minmax(0, 1fr) auto;
    gap: 8px;
    align-items: center;
    padding: 8px 4px;
    border-bottom: 1px solid var(--line, rgba(127, 127, 127, 0.15));
  }
  .rank {
    font-weight: 700;
    text-align: center;
  }
  .who {
    display: grid;
    min-width: 0;
  }
  .who b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .score {
    font-weight: 700;
  }
</style>
