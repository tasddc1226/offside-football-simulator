<script lang="ts">
  // T-11-141 확률 도감의 '확률과 공정성'(앱 screens/hof/Fairness.tsx). 내용은 app-core fairnessView, 이력은 펼칠 때만 불러온다.
  import { fairnessView, subscribeFairness, loadHistoryRows, type HistoryRow } from '@offside/app-core/fairness';
  import { stampFairnessNote, stampNeedsAccount } from '@offside/app-core/completionStamp';
  import { onMount, untrack } from 'svelte';
  import { accountCache, ensureAccount } from './account-state.svelte.js';
  import { kstParts } from '@offside/app-core/boardText';
  import { fairnessText as L } from '@offside/app-core/i18n/ko/fairness';
  import { fetchEnhanceStats } from '@offside/app-core/api/cardEnhance';
  import { enhanceStatsView, type EnhanceStatsView } from '@offside/app-core/cardEnhance';
  import { cardEnhanceText as E } from '@offside/app-core/i18n/ko/cardEnhance';
  import { focusTallyLines } from '@offside/app-core/focusTraining';
  import { openBoard } from './nav.js';

  let { open = false }: { open?: boolean } = $props();

  let V = $state(fairnessView());
  onMount(() => subscribeFairness((view) => { V = view; }));
  // T-11-1004 완주 도장(켜져 있고 이 계정에 열렸을 때만). V를 읽어 늦게 받은 밸런스도 따른다.
  $effect(() => {
    void V;
    if (open && stampNeedsAccount()) untrack(ensureAccount);
  });
  const stampNote = $derived.by(() => {
    void V;
    const p = accountCache.value;
    return stampFairnessNote(p && p !== 'error' ? p.id : null);
  });

  let history = $state<HistoryRow[] | 'error' | null>(null);
  function loadHistory(e: Event) {
    if (history !== null && history !== 'error') return;
    if (!(e.currentTarget as HTMLDetailsElement).open) return;
    history = null;
    void loadHistoryRows().then((r) => (history = r));
  }

  // T-11-758 카드 강화 실제 결과(표시 확률별 실제 성공률). 펼칠 때만 받고, 서버가 6시간에 한 번 집계하므로 그동안 다시 부르지 않는다.
  let stats = $state<EnhanceStatsView | 'empty' | 'error' | null>(null);
  /** T-11-1001 새 방식 시도의 대성공 · 확정 성공(기록이 있을 때만). */
  let tally = $state<string[]>([]);
  function loadStats(e: Event) {
    if (stats !== null && stats !== 'error') return;
    if (!(e.currentTarget as HTMLDetailsElement).open) return;
    stats = null;
    void fetchEnhanceStats().then((r) => {
      stats = r.ok ? (enhanceStatsView(r.data) ?? 'empty') : 'error';
      tally = r.ok ? focusTallyLines(r.data.focus) : [];
    });
  }
</script>

{#snippet terms(list: (readonly [string, string])[])}
  <dl>
    {#each list as [term, desc] (term)}
      <dt>{term}</dt>
      <dd>{desc}</dd>
    {/each}
  </dl>
{/snippet}

<details class="dex-rules" id="fairness" bind:open>
  <summary><b>{L.title}</b></summary>
  <p class="muted fs-sm" style="margin:8px 0 0">{L.intro}</p>
  {@render terms(V.promises)}

  <h3 class="fair-h">{L.potTitle}</h3>
  <table data-fair-pot>
    <thead><tr><th>{L.gradeHead}</th><th class="n">{L.colSeason}</th><th class="n">{L.colPre}</th></tr></thead>
    <tbody>
      {#each V.pot as [g, season, pre] (g)}
        <tr><td>{g}</td><td class="n">{season}</td><td class="n">{pre}</td></tr>
      {/each}
    </tbody>
  </table>
  {#each V.potNotes as note (note)}<p class="muted fs-xs fair-note">{note}</p>{/each}
  {#if stampNote}<p class="muted fs-xs fair-note" data-fair-stamp>{stampNote}</p>{/if}

  <h3 class="fair-h">{L.boostTitle}</h3>
  <table data-fair-boost>
    <tbody>
      {#each V.boost as [lv, p] (lv)}
        <tr><td>{lv}</td><td class="n">{p}</td></tr>
      {/each}
    </tbody>
  </table>
  <p class="muted fs-xs fair-note">{V.boostNote}</p>

  <h3 class="fair-h">{L.enhanceTitle}</h3>
  {#if V.focus}
    {#snippet grid(head: string[], rows: string[][])}
      <table data-fair-focus>
        <thead><tr>{#each head as h, i (i)}<th class:n={i > 0}>{h}</th>{/each}</tr></thead>
        <tbody>
          {#each rows as row (row[0])}
            <tr>{#each row as cell, i (i)}<td class:n={i > 0}>{cell}</td>{/each}</tr>
          {/each}
        </tbody>
      </table>
    {/snippet}
    {#each V.focus.coaches as c (c.name)}
      <p class="fs-sm fair-note"><b>{c.name}</b> {c.note}</p>
      {@render grid(V.focus.oddsHead, c.rows)}
    {/each}
    {@render grid(V.focus.costHead, V.focus.costs)}
    {#each V.focus.notes as note (note)}<p class="muted fs-xs fair-note">{note}</p>{/each}
  {:else}
    <table data-fair-enhance>
      <thead>
        <tr>
          <th>{L.enhanceColLv}</th>
          <th class="n">{L.enhanceColUp}</th>
          <th class="n">{L.enhanceColKeep}</th>
          <th class="n">{L.enhanceColDown}</th>
          <th class="n">{L.enhanceColCost}</th>
        </tr>
      </thead>
      <tbody>
        {#each V.enhance as [lv, up, keep, down, cost] (lv)}
          <tr>
            <td>{lv}</td><td class="n">{up}</td><td class="n">{keep}</td><td class="n">{down}</td>
            <td class="n">{cost}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#each V.enhanceNotes as note (note)}<p class="muted fs-xs fair-note">{note}</p>{/each}
  {/if}

  <details class="fair-history" ontoggle={loadStats} data-fair-enhance-stats>
    <summary><b>{E.statsTitle}</b></summary>
    {#if stats === null}
      <p class="muted fs-sm" aria-live="polite">{E.statsLoading}</p>
    {:else if stats === 'error'}
      <p class="muted fs-sm">{E.statsFail}</p>
    {:else if stats === 'empty'}
      <p class="muted fs-sm">{E.statsEmpty}</p>
    {:else}
      <table>
        <thead><tr><th>{E.statsShown}</th><th class="n">{E.statsActual}</th><th class="n">{E.statsTries}</th></tr></thead>
        <tbody>
          {#each stats.lines as l (l.rateBp)}
            <tr data-fair-enhance-row={l.rateBp}><td>{l.shown}</td><td class="n">{l.actual}</td><td class="n">{l.tries}</td></tr>
          {/each}
        </tbody>
      </table>
      {#each tally as line (line)}<p class="fs-xs fair-note">{line}</p>{/each}
      <p class="muted fs-xs fair-note">{stats.note}</p>
    {/if}
  </details>

  <h3 class="fair-h">{L.hiddenTitle}</h3>
  {@render terms(V.hidden)}

  <details class="fair-history" ontoggle={loadHistory} data-fair-history>
    <summary><b>{L.historyTitle}</b></summary>
    {#if history === null}
      <p class="muted fs-sm" aria-live="polite">{L.historyLoading}</p>
    {:else if history === 'error'}
      <p class="muted fs-sm">{L.historyError}</p>
    {:else if !history.length}
      <p class="muted fs-sm">{L.historyEmpty}</p>
    {:else}
      <ul class="fair-versions">
        {#each history as h (h.id)}
          <li data-fair-row={h.kind}>
            <div class="row" style="justify-content:space-between;gap:8px">
              {#if h.kind === 'version'}
                <b>{L.historyVersion({ v: h.version, day: kstParts(h.appliedAt).day })}</b>
                {#if h.active}<span class="pill">{L.historyActive}</span>{/if}
              {:else}
                <b>{h.title}</b>
                <span class="pill">{L.historyPatch}</span>
              {/if}
            </div>
            {#if h.kind === 'patch'}
              <p class="muted fs-xs" style="margin:2px 0 0">{L.historyPatchDay({ day: kstParts(h.appliedAt).day })}</p>
              <ul class="fs-sm">
                {#each h.items as item (item)}<li>{item}</li>{/each}
              </ul>
            {/if}
            {#if h.changes.length}
              <ul class="fs-sm">
                {#each h.changes as [name, diff] (name)}
                  <li>{name}{#if diff}<span class="muted fair-diff">{diff}</span>{/if}</li>
                {/each}
              </ul>
            {:else if h.kind === 'version'}
              <p class="muted fs-sm" style="margin:2px 0 0">{L.historySame}</p>
            {/if}
            {#if h.kind === 'patch' && h.postId}
              <button class="link-btn fs-sm fair-open" data-act="fair-patch-note" onclick={() => openBoard('release', h.postId ?? null)}>{L.historyOpenNote}</button>
            {/if}
          </li>
        {/each}
      </ul>
      <p class="muted fs-xs fair-note">{L.historyNote}</p>
    {/if}
  </details>
</details>
