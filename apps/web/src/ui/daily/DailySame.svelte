<script lang="ts">
  // T-11-865c 데일리 탭 '같은 선수' 칸: 오늘의 커리어 칸(남은 시간 · 참여 · 소개 화면 입구), 오늘 순위(확정 전, 상위 50), 어제 확정
  // 1~3위(서버 재현을 거친 간 길 포함). 칸을 열 때 순위표를 날마다 한 번 부른다(공개 조회 · 1분 메모 · 엣지 캐시).
  import type { DailyBoardResponse, DailyTodayResponse } from '@offside/contracts';
  import { dailyShift } from '@offside/contracts/daily-challenge';
  import { fetchDailyBoard } from '@offside/app-core/api/daily';
  import { dailyStateFor } from '@offside/app-core/dailyStore';
  import { dailyBoardView, dailyDateLabel, dailyLeftText, type DailyBoardRowView } from '@offside/app-core/dailyClock';
  import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
  import LoadState from '../LoadState.svelte';
  import { go } from '../nav.js';

  let { today }: { today: DailyTodayResponse } = $props();
  const local = $derived(dailyStateFor(today.day));
  const cta = $derived(local === 'done' ? L.seeResult : local === 'playing' ? L.resume : L.seePlayer);

  let b = $state<DailyBoardResponse | null>(null);
  let y = $state<DailyBoardResponse | null>(null);
  let status = $state<'loading' | 'ready' | 'error'>('loading');
  async function load() {
    status = 'loading';
    const [r, ry] = await Promise.all([fetchDailyBoard(today.day), fetchDailyBoard(dailyShift(today.day, -1))]);
    if (r.ok) {
      b = r.data;
      y = ry.ok ? ry.data : null;
      status = 'ready';
    } else status = 'error';
  }
  $effect(() => void load());
  const view = $derived(b ? dailyBoardView(b) : null);
  const top = $derived(y?.final && y.rows.length ? dailyBoardView({ ...y, rows: y.rows.slice(0, 3) }) : null);
</script>

{#snippet list(rows: DailyBoardRowView[])}
  <ol class="daily-board">
    {#each rows as r (r.rank)}
      <li data-daily-row>
        <span class="num rank">{r.rank}</span>
        <span class="who">
          <b>{r.owner}</b>
          {#if r.line}<span class="muted fs-sm">{r.line}</span>{/if}
        </span>
        <span class="num score">{r.score}{#if r.held}<small class="muted">&nbsp;{L.held}</small>{/if}</span>
      </li>
    {/each}
  </ol>
{/snippet}

<section class="card stack" style="gap:12px" data-daily-board>
  <div>
    <div class="eyebrow">{L.eyebrow({ date: dailyDateLabel(today.day) })}</div>
    <h2 class="ds-title">{L.title}</h2>
    {#if today.challenge}<p class="muted fs-sm num ds-meta">{L.left({ t: dailyLeftText(today.endsAt) })} · {L.players({ n: today.players.toLocaleString() })}</p>{/if}
  </div>
  {#if today.challenge}
    <button class="btn btn-accent btn-block" data-act="daily-open" onclick={() => go(local === 'done' ? 'dailyResult' : 'daily')}>{cta}</button>
  {:else}
    <p class="muted">{L.preparing}</p>
  {/if}
  <h3 class="ds-h">{L.todayBoard}</h3>
  <LoadState {status} failText={L.loadFailed} retry={load} rows={6}>
    {#if view}
      <p class="muted fs-sm ds-meta">{view.note} · <span class="num">{view.total}</span></p>
      {#if view.rows.length}{@render list(view.rows)}{:else}<p class="muted" data-daily-board-empty>{L.boardEmpty}</p>{/if}
    {/if}
    {#if top}
      <div class="ds-yesterday" data-daily-yesterday-top>
        <h3 class="ds-h">{L.yesterdayTop}</h3>
        {@render list(top.rows)}
      </div>
    {/if}
  </LoadState>
</section>

<style>
  .ds-title,
  .ds-meta,
  .ds-h {
    margin: 0;
  }
  .ds-h {
    font-size: var(--fs-body);
  }
  .ds-yesterday {
    display: grid;
    gap: 6px;
    margin-top: 6px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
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
