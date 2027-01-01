<script lang="ts">

  import type { SheetView } from '@offside/app-core/sheets';
  let { v }: { v: Extract<SheetView, { kind: 'notice' }> } = $props();
</script>

{#if v.eyebrow}<div class="eyebrow">{v.eyebrow}</div>{/if}
{#if v.scorer}
 <div class="scorer">{#await import("../Portrait.svelte") then module}<module.default cid={v.scorer.cid} size={48}/>{/await}<div><b>{v.scorer.name}</b><strong>{v.scorer.score}</strong></div></div>
{/if}
{#if v.title}<h2>{v.title}</h2>{/if}
{#if v.big}<div class="result-big {v.big.ok ? 'ok' : 'ng'}">{v.big.text}</div>{/if}
{#if v.steps}<ol class="notice-steps">{#each v.steps as s, i (i)}<li>{s}</li>{/each}</ol>{/if}
{#if v.text}<p class:muted={v.muted}>{v.text}</p>{/if}
{#if v.check}
  {@const check = v.check}
  <label class="notice-check"><input type="checkbox" data-sheet-check onchange={(e) => check.onChange(e.currentTarget.checked)} /> {check.label}</label>
{/if}
<style>
.scorer{display:flex;gap:12px;align-items:center;background:var(--surface-2);border-radius:var(--radius-md);padding:14px;margin:12px 0;border-left:4px solid var(--accent);overflow-wrap:anywhere}
.scorer strong{display:block;font-variant-numeric:tabular-nums;font-size:1.12em}
.scorer b{color:var(--muted);font-size:var(--fs-body2)}
</style>