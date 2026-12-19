<script lang="ts">
  import ShopHeading from './ShopHeading.svelte';
  import { iapText as L } from '@offside/app-core/i18n/ko/iap';
  import WebPayPacks from './WebPayPacks.svelte';
  const { have }: { have: number } = $props();
</script>
<details class="card" data-physique-shop>
  <summary class="disc-row">
    <ShopHeading item="physique" title={L.physiqueTitle} {have}/>
    <span class="disc-chev" aria-hidden="true"></span>
  </summary>
  <p class="muted fs-sm">{L.physiqueNote}</p>
  <WebPayPacks item="physique"/>
</details>
