<script lang="ts">
  // T-11-567 상점 — 구단주 화면의 '상점' 칸으로 연다. 예전에는 구단주 화면에 상점 넷이 줄줄이 펼쳐져 있었다.
  // 맨 위 자금 줄은 구단주 · 이적시장과 같은 응답(1분 메모)이라 다시 묻지 않고, 사면 상점이 돌려준 잔액으로 고친다.
  import Topbar from './Topbar.svelte';
  import AppConversion from './AppConversion.svelte';
  import LoginButtons from './LoginButtons.svelte';
  import ResultState from './ResultState.svelte';
  import PortraitShop from './cup/PortraitShop.svelte';
  import { webPay } from './cup/webPay.svelte.js';
  import { webPayText as W } from '@offside/app-core/i18n/ko/webPay';
  import BoostShop from './cup/BoostShop.svelte';
  import RenameShop from './cup/RenameShop.svelte';
  import ScoutShop from './cup/ScoutShop.svelte';
  import RerollShop from './cup/RerollShop.svelte';
  import { shellInstallText as Install } from '@offside/app-core/i18n/ko/shellInstall';
  import { fetchMarketFunds, type MarketFundsResponse } from '@offside/app-core/api/market';
  import { fundsText } from '@offside/app-core/market';
  import { ownerText as L } from '@offside/app-core/i18n/ko/owner';
  import { fundsHistoryText as F } from '@offside/app-core/i18n/ko/fundsHistory';
  import { isMember } from '@offside/app-core/account';
  import { onMount } from 'svelte';
  import { accountCache, ensureAccount } from './account-state.svelte.js';
  import { go, takeFocus } from './nav.js';

  // T-11-152 후보 화면 '리롤권 상점 가기'로 들어왔으면 리롤권 상점을 펼친 채로 연다(한 번만 읽힌다).
  const shopFocus = takeFocus('rerollShop');
  const linked = $derived.by(() => {
    const acct = accountCache.value;
    return !!acct && acct !== 'error' && isMember(acct);
  });
  const guest = $derived.by(() => {
    const acct = accountCache.value;
    return acct === null || (!!acct && acct !== 'error' && !isMember(acct));
  });
  let market = $state<MarketFundsResponse | null>(null);
  $effect(() => {
    if (!linked) return;
    void fetchMarketFunds().then((r) => {
      if (r.ok) market = r.data;
    });
  });
  const bought = (balance: number, spent: number) => market && (market = { balance, clubValue: market.clubValue - spent });
  // T-11-567 계정 카드가 설정으로 옮겨 가서, 로그인 여부는 이 화면이 직접 확인한다(5분 메모).
  onMount(ensureAccount);
</script>

<div class="wrap" data-shop>
  <Topbar />
  <header class="settings-head">
    <div class="eyebrow">Shop</div>
    <h1>{L.shopTitle}</h1>
  </header>

  {#if linked}
    <button class="card shop-funds" data-act="shop-funds" aria-label={F.openAria} onclick={() => go('funds')}>
      <span class="muted fs-sm">{L.statFunds}</span>
      <b data-shop-funds>{market ? fundsText(market.balance) : '–'}</b>
      <i aria-hidden="true">›</i>
    </button>
    <div class="catalog">
      <PortraitShop />
      <RerollShop focus={shopFocus} onbought={bought} />
      <BoostShop />
      <RenameShop />
      <ScoutShop onbought={bought} />
    </div>
    {#if webPay.config?.enabled}
      <section class="card terms">
        <h2>{W.title}</h2>
        <p>{W.sub} {W.priceNote}</p>
        <p>{W.refund}</p>
      </section>
    {/if}
    <details class="card" data-app-shop-guide>
      <summary class="disc-row">{Install.conversionShopTitle}<span class="disc-chev" aria-hidden="true"></span></summary>
      <p class="muted fs-sm">{Install.conversionShopBody}</p>
      <AppConversion context="shop" />
    </details>
  {:else if guest}
    <section class="card" data-shop-guest>
      <ResultState variant="loginGate" body={L.shopLoginNeeded}>
        {#snippet action()}<LoginButtons back={null} place="shop" />{/snippet}
      </ResultState>
    </section>
  {/if}
</div>

<style>
  .catalog {display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
  .catalog :global(section.card) {display:flex;flex-direction:column;gap:10px;padding:16px;margin:0;min-width:0;overflow-wrap:anywhere}
  .catalog :global(h2),.catalog :global(p),.terms h2,.terms p {margin:0}
  .catalog :global([data-act="reroll-shop"]),.catalog :global([data-act="scout-funds"]),.catalog :global([data-act="scout-odds"]) {width:100%;min-height:44px;white-space:normal}
  .catalog :global([data-act="reroll-shop"]),.catalog :global([data-act="scout-funds"]) {background:transparent;border:1px solid var(--line);color:var(--ink)}
  .terms {display:grid;gap:8px;font-size:var(--fs-body2);color:var(--muted);overflow-wrap:anywhere}
  .terms h2 {font-size:var(--fs-body1);color:var(--ink)}
  .shop-funds {position:relative;overflow:hidden;background:linear-gradient(105deg,#154b37,#14342a);color:#fff}
  .shop-funds::before {content:'';position:absolute;right:-36px;width:116px;height:116px;border:2px solid #ffffff29;border-radius:50%}
  .shop-funds span,.shop-funds i {color:#d0e7d8}
  .shop-funds b {text-align:right;color:#ffda76}

  .shop-funds {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    border: 0;

    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .shop-funds b {
    flex: 1;
    font-family: var(--display);
    font-size: var(--fs-title3);
    font-variant-numeric: tabular-nums;
  }
  .shop-funds i {

    font-style: normal;
  }
</style>
