<script lang="ts">
  // T-10-005 은퇴 선수 상세 — 명예의 전당 · 구단주의 내 선수에서 언제든 다시 들어온다.
  import { appState } from './state.svelte.js';
  import { go } from './nav.js';
  import { goBack } from './history.svelte.js';
  import CreditDock from './CreditDock.svelte';
  import Topbar from './Topbar.svelte';
  import LegendReport from './LegendReport.svelte';
  import OwnHofCards from './OwnHofCards.svelte';
  import ShareBar from './ShareBar.svelte';
  import NameReport from './NameReport.svelte';
  import NameReports from './NameReports.svelte';

  const v = $derived(appState.legend);
  let root = $state<HTMLDivElement>();
</script>

<div class="wrap" bind:this={root}>
  <Topbar />
  {#if v?.shareId}
    <ShareBar inline id={v.shareId} home={false} />
  {/if}
  {#if v}
    <LegendReport {v} />
    {#if v.own?.id}<OwnHofCards {v} />{/if}
    {#if v.reportId}<NameReports><NameReport kind="career" id={v.reportId} name={v.name} /></NameReports>{/if}
  {/if}
  <CreditDock {root} play={!!v} onback={() => goBack(() => go(appState.legendBack))} />
</div>
