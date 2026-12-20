<script lang="ts">
  import ShopHeading from './ShopHeading.svelte';
  import { iapText as L } from '@offside/app-core/i18n/ko/iap';
  import WebPayPacks from './WebPayPacks.svelte';
  const { have }: { have: number } = $props();
</script>
<section class="card" aria-label={L.physiqueTitle} data-physique-shop>
  <h2><ShopHeading item="physique" title={L.physiqueTitle} {have}/></h2>
  <p class="muted fs-sm">{L.physiqueNote}</p>
  <WebPayPacks catalog item="physique"/>
</section>
