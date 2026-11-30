<script lang="ts">
  // T-11-860f 길드 추천 카드 노출 실험(app-core guildPromo.ts). 길드 · 실험이 켜져 있고 로그인 구단주로 보이는 기기에서만 프로필을 확인해
  // 가입 3일 안이면 군을 정한다. 두 군 모두 노출 계측을 남기고 A군에만 카드를 보인다. 홈이 import()로 부르는 지연 청크다.
  import { onMount } from 'svelte';
  import { latestBalance, subscribeLatestBalance } from '@offside/game/balance';
  import { hasSessionHint } from '@offside/app-core/api/client';
  import { ownerHintState } from '@offside/app-core/api/friendPending';
  import { dismissGuildPromo, guildPromoArm, guildPromoDismissed, type GuildPromoArm } from '@offside/app-core/guildPromo';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { trackFunnel } from '../../analytics/index.js';
  import { accountCache, ensureAccount } from '../account-state.svelte.js';
  import { go } from '../nav.js';

  // 설정은 홈이 뜬 뒤에 올 수 있다(첫 실행 · 메모 없음) — 받으면 다시 판정한다.
  let balanceV = $state(latestBalance().v);
  const values = $derived.by(() => {
    void balanceV;
    return latestBalance().values;
  });
  const eligible = $derived(values.guildOpen >= 1 && values.guildPromo >= 1 && hasSessionHint() && ownerHintState() === true);
  let dismissed = $state(guildPromoDismissed());
  const profile = $derived(typeof accountCache.value === 'object' ? accountCache.value : null);
  const arm = $derived<GuildPromoArm | null>(eligible ? guildPromoArm(profile, values, Date.now()) : null);

  onMount(() => subscribeLatestBalance(() => (balanceV = latestBalance().v)));
  $effect(() => {
    if (eligible) ensureAccount();
  });
  $effect(() => {
    if (arm) trackFunnel({ kind: 'guild_exposure', group: arm });
  });

  function open() {
    trackFunnel({ kind: 'guild_promo', action: 'click' });
    go('guild');
  }
  function close() {
    trackFunnel({ kind: 'guild_promo', action: 'dismiss' });
    dismissGuildPromo();
    dismissed = true;
  }
</script>

{#if arm === 'a' && !dismissed}
  <section class="card stack guild-promo" data-guild-promo>
    <div class="guild-promo-head">
      <b>{L.promoTitle}</b>
      <button class="guild-promo-x" aria-label={L.promoClose} data-act="guild-promo-close" onclick={close}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
    </div>
    <span class="muted fs-sm">{L.promoBody}</span>
    <button class="btn btn-primary btn-block" data-act="guild-promo-open" onclick={open}>{L.promoOpen}</button>
  </section>
{/if}

<style>
  .guild-promo-head {display:flex;align-items:center;justify-content:space-between;gap:8px;}
  .guild-promo-x {flex:none;display:grid;place-items:center;width:44px;height:44px;margin:-10px -10px -10px 0;background:none;border:0;border-radius:var(--radius-sm);padding:0;color:var(--muted);cursor:pointer;}
  .guild-promo-x:hover {color:var(--ink);background:var(--surface-2);}
</style>
