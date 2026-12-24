<script lang="ts">
  import type { SheetView } from '@offside/app-core/sheets';
  import { sheetCoreText } from '@offside/app-core/i18n/ko/sheetCore';
  let { v, compact = false }: { compact?: boolean; v: Extract<SheetView, { kind: 'steps' }> } = $props();
</script>

{#if !compact}<div class="eyebrow">{v.title}</div>{/if}
<div class="prog"><i style:width="{v.progress * 100}%" style:transition-duration="{v.fill}ms"></i></div>
<div class="steps">
  {#each v.steps as t, i (i)}
    <div class:on={i === v.active} class:done={i < v.active}>{t}</div>
  {/each}
</div>
{#if v.skip && !compact}
  <button class="link-btn skip" id="an-skip" onclick={v.skip}>{sheetCoreText.skip}</button>
{/if}
