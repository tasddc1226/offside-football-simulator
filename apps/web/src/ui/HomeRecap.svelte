<script lang="ts">
  import { onMount } from 'svelte';
  import { watchHomeRecap, homeRecapLabel, enterHomeRecap, type HomeRecapState } from '@offside/app-core/homeRecap';
  import { appState } from './state.svelte.js';
  import { go } from './nav.js';
  let status = $state<HomeRecapState | null>(null);
  onMount(() => watchHomeRecap(value => status = value));
</script>
{#if status}
  {@const label = homeRecapLabel(status)}
  <button class="home-recap" data-act="home-recap" onclick={() => status && enterHomeRecap(status, appState, go)}>
    <b>{label.title}</b><span>{label.action}</span><i aria-hidden="true">›</i>
  </button>
{/if}
<style>
  .home-recap{display:flex;align-items:center;gap:10px;text-align:left;background:var(--pitch);color:var(--on-pitch);border:none;border-radius:var(--radius-md);padding:14px 16px;min-height:56px;width:100%;font:inherit;overflow-wrap:anywhere}
  b{flex:1}span{max-width:48%;color:var(--pitch-accent);font-size:var(--fs-label);font-weight:700}
  i{font:700 24px/1 var(--display);color:var(--pitch-accent)}
</style>
