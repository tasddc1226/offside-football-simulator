<script lang="ts">
  import ShopHeading from './ShopHeading.svelte';
  // T-11-196 프리미엄 스카우트권 상점(앱 owner/ScoutShop.tsx) — 잠재력 강화권 상점 아래. 가진 장수 · 설명 · 확률 공개표를 보이고,
  // T-11-471 웹 결제가 열려 있으면 앱 스토어 묶음 자리에 웹 결제 묶음을, 닫혀 있으면 '앱에서 살 수 있어요'를 보인다. 장수는
  // 강화권 상점과 같은 30초 메모를 쓴다. T-11-244 구단 자금으로 한 주 1장.
  import { fetchItems } from '@offside/app-core/api/cup';
  import { hasSessionHint } from '@offside/app-core/api/client';
  import WebPayPacks from './WebPayPacks.svelte';
  import { loadWebPay, webPay } from './webPay.svelte.js';
  import { scoutText as L } from '@offside/app-core/i18n/ko/scout';
  import { scoutWhatText } from '@offside/app-core/scoutOdds';
  import { scoutPityAt } from '@offside/contracts/cup';
  import ScoutOdds from './ScoutOdds.svelte';
  import ScoutFunds from './ScoutFunds.svelte';

  let { onbought }: { onbought?: (balance: number, spent: number) => void } = $props();

  let have = $state<number | null>(null);
  $effect(() => void fetchItems().then((r) => r.ok && (have = r.data.scout ?? 0)));
  $effect(() => {
    if (hasSessionHint()) void loadWebPay();
  });
</script>

<section class="card ss" aria-label={L.title} data-scout-shop>
  <h2><ShopHeading item="scout" title={L.title} {have}/></h2>
  <span class="muted fs-sm" data-scout-sub>{L.shopSub}</span>
  <p class="muted fs-sm">{scoutWhatText()}</p>
  <p class="muted fs-sm">{L.pityHelp(scoutPityAt())}</p>
  {#if webPay.config?.enabled}<WebPayPacks item="scout" />{:else}<p class="muted fs-sm">{L.shopWeb}</p>{/if}
  <ScoutFunds onbought={(n, balance, spent) => ((have = n), onbought?.(balance, spent))} />
  <ScoutOdds />
</section>

<style>
  .ss {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .ss h2,
  .ss p {
    margin: 0;
  }
  .ss p {
    margin-top: 8px;
  }
</style>
