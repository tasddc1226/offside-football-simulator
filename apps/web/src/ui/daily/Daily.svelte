<script lang="ts">
  // T-11-865 오늘의 커리어 소개 · 시작. 그날 선수(엔진이 시드로 만든다) · 규칙 · 남은 시간 · 참여 인원을 보이고 [시작]으로 판에 들어간다.
  // 진행 중인 일반 커리어는 덮지 않는다(데일리 판은 따로 저장). 화면을 열 때 today를 한 번 부른다(1분 메모 · 엣지 캐시).
  import type { DailyTodayResponse } from '@offside/contracts';
  import { fetchDailyToday } from '@offside/app-core/api/daily';
  import { dailyBoardAt, dailyStateFor } from '@offside/app-core/dailyStore';
  import { dailyShift } from '@offside/contracts/daily-challenge';
  import { dailyDateLabel, dailyLeftText, dailyPlayerView } from '@offside/app-core/dailyView';
  import { dailyChallengeText as L } from '@offside/app-core/i18n/ko/dailyChallenge';
  import Topbar from '../Topbar.svelte';
  import BackBar from '../BackBar.svelte';
  import LoadState from '../LoadState.svelte';
  import { goHome } from '../nav.js';
  import { appState } from '../state.svelte.js';
  import { playDaily } from './dailyNav.js';

  let t = $state<DailyTodayResponse | null>(null);
  let status = $state<'loading' | 'ready' | 'error'>('loading');
  let busy = $state(false);
  let note = $state<string | null>(null);
  async function load() {
    status = 'loading';
    const r = await fetchDailyToday();
    if (r.ok) {
      t = r.data;
      status = 'ready';
    } else status = 'error';
  }
  $effect(() => void load());

  const local = $derived(t ? dailyStateFor(t.day) : 'none');
  const player = $derived(t?.challenge ? dailyPlayerView(t.challenge) : null);

  function yesterday() {
    if (!t) return;
    dailyBoardAt.day = dailyShift(t.day, -1);
    appState.screen = 'dailyBoard';
    window.scrollTo(0, 0);
  }

  async function start() {
    if (!t || busy) return;
    busy = true;
    note = null;
    try {
      note = await playDaily(t);
    } finally {
      busy = false;
    }
  }
</script>

<div class="wrap" data-daily>
  <Topbar />
  <section class="card stack">
    <LoadState {status} failText={L.loadFailed} retry={load} rows={4}>
      {#if t}
        <div class="eyebrow">{L.eyebrow({ date: dailyDateLabel(t.day) })}</div>
        <h1 class="daily-title">{L.title}</h1>
        {#if !t.open}
          <p class="muted">{L.closed}</p>
        {:else if !player}
          <p class="muted">{L.preparing}</p>
        {:else}
          <p class="muted fs-sm num">{L.left({ t: dailyLeftText(t.endsAt) })} · {L.players({ n: t.players.toLocaleString() })}</p>
          <div class="daily-player" data-daily-player>
            <b>{player.pos}{player.type ? ` · ${player.type}` : ''}</b>
            <span class="muted fs-sm">{player.nation}{player.trait ? ` · ${player.trait}` : ''} · {player.pot}</span>
            <ul class="daily-attrs">
              {#each player.attrs as a (a.key)}<li><span class="muted">{a.label}</span> <b class="num">{a.value}</b></li>{/each}
            </ul>
          </div>
          <ul class="daily-rules fs-sm">
            <li>{L.rule1}</li>
            <li>{L.rule2}</li>
            <li>{L.rule3}</li>
          </ul>
          <p class="muted fs-sm">{L.keepNote} {L.noReward} {L.loginNote}</p>
          {#if local === 'done'}
            <button class="btn btn-accent btn-block" data-act="daily-result" onclick={() => (appState.screen = 'dailyResult')}>{L.seeResult}</button>
          {:else}
            <button class="btn btn-accent btn-block" data-act="daily-start" disabled={busy} onclick={start}>{local === 'playing' ? L.resume : L.start}</button>
          {/if}
          {#if note}<p class="muted fs-sm" role="status" data-daily-note>{note}</p>{/if}
        {/if}
        {#if t.open}<button class="btn btn-block" data-act="daily-yesterday" onclick={yesterday}>{L.boardYesterday}</button>{/if}
      {/if}
    </LoadState>
  </section>
</div>
<BackBar act="daily-back" fallback={goHome} />

<style>
  .daily-title {
    margin: 0;
  }
  .daily-player {
    display: grid;
    gap: 4px;
    padding: 12px;
    border-radius: 12px;
    background: var(--surface-2, rgba(127, 127, 127, 0.08));
  }
  .daily-attrs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px 12px;
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
  }
  .daily-rules {
    margin: 0;
    padding-left: 18px;
  }
</style>
