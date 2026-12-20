<script lang="ts">
  import { sheetOn } from './skin.svelte.js';
</script>

{#if sheetOn()}
  {#await import('./SheetChrome.svelte') then chrome}
    <chrome.default />
  {:catch}
    <!-- The game remains usable without the decorative frame. -->
  {/await}
{/if}
