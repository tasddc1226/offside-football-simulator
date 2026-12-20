<script lang="ts">
  import type { StoreItem } from '@offside/contracts/cup';
  import { iapText as L } from '@offside/app-core/i18n/ko/iap';
  import RewardTicket from '../RewardTicket.svelte';
  let {item,title,have}: {item: StoreItem; title: string; have: number | null} = $props();
</script>
<span class="heading">
  <RewardTicket {item} size={44}/>
  <span class="label"><b>{title}</b>
    {#if have !== null}<span class="count">{L.ownedTickets({ n:have })}</span>{/if}
  </span>
</span>
<style>
  .heading,.label {display:flex;align-items:center;gap:8px;min-width:0;}
  .label {flex-wrap:wrap;flex:1;justify-content:space-between;gap:4px 10px;overflow-wrap:anywhere;}
  b {font-size:var(--fs-title3);line-height:1.25;}
  .count {font-size:var(--fs-label);font-weight:700;padding:4px 9px;white-space:nowrap;font-variant-numeric:tabular-nums;background:var(--surface-2);color:var(--accent-text);border-radius:var(--radius-pill);}
</style>
