<script lang="ts">
  import { fetchShopItems } from '@offside/app-core/api/cup';
  import { webPayText as L } from '@offside/app-core/i18n/ko/webPay';
  import { webPay } from './webPay.svelte.js';
  import {appState} from '../state.svelte.js';
  import {playerStyleText as P} from '@offside/app-core/i18n/ko/playerStyle';
  import PopSheet from '../PopSheet.svelte';
  let editing=$state(false);
  const current=$derived(appState.G && !appState.G.daily && !appState.G.retired && !appState.ownerConflict ? appState.G : null);
  import PortraitExample from '../PortraitExample.svelte';
  import ShopHeading from './ShopHeading.svelte';
  import WebPayPacks from './WebPayPacks.svelte';

  let have = $state<number | null>(null);
  const sells = $derived(webPay.config?.enabled && webPay.config.products?.some(p => p.item === 'portrait'));
  $effect(() => void fetchShopItems().then(r => { if (r.ok) have = r.data.portrait ?? null; }));
</script>

{#if sells}
  <section class="card" aria-label={L.portraitTitle} data-portrait-shop>
    <h2><ShopHeading item="portrait" title={L.portraitTitle} {have}/></h2>
    {#if current}
      <PortraitExample open={()=>editing=true}/>
      {#if editing}
       <PopSheet label={P.photo} onclose={()=>editing=false}>
        {#await import('../StyleEditor.svelte') then {default:Editor}}<Editor cid={current.cid} trophy={current.trophies.length>0} expanded/>{/await}
       </PopSheet>
      {/if}
    {:else}<PortraitExample/>{/if}
    <p class="muted fs-sm">{L.portraitNote}</p>
    <WebPayPacks catalog item="portrait" />
  </section>
{/if}
