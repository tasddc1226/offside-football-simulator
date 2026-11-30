<script lang="ts">
  // T-11-860f 길드 추천 카드 노출 실험(app-core guildPromo.ts). 길드 · 실험이 켜져 있고 로그인 구단주로 보이는 기기에서만 프로필을 확인해
  // 가입 3일 안이면 군을 정한다. 두 군 모두 노출 계측을 남기고 A군에만 카드를 보인다. 홈이 import()로 부르는 지연 청크다.
  import { onMount } from 'svelte';
  import { latestBalance } from '@offside/game/balance';
  import { hasSessionHint } from '@offside/app-core/api/client';
  import { ownerHintState } from '@offside/app-core/api/friendPending';
  import { dismissGuildPromo, guildPromoArm, guildPromoDismissed, type GuildPromoArm } from '@offside/app-core/guildPromo';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { trackFunnel } from '../../analytics/index.js';
  import { accountCache, ensureAccount } from '../account-state.svelte.js';
  import { go } from '../nav.js';

  const values = latestBalance().values;
  const eligible = values.guildOpen >= 1 && values.guildPromo >= 1 && hasSessionHint() && ownerHintState() === true;
  let dismissed = $state(guildPromoDismissed());
  const profile = $derived(typeof accountCache.value === 'object' ? accountCache.value : null);
  const arm = $derived<GuildPromoArm | null>(eligible ? guildPromoArm(profile, values, Date.now()) : null);

  onMount(() => {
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
      <button class="guild-promo-x" aria-label={L.promoClose} data-act="guild-promo-close" onclick={close}>×</button>
    </div>
    <span class="muted fs-sm">{L.promoBody}</span>
    <button class="btn btn-primary btn-block" data-act="guild-promo-open" onclick={open}>{L.promoOpen}</button>
  </section>
{/if}

<style>
  .guild-promo-head {display:flex;align-items:center;justify-content:space-between;gap:8px;}
  .guild-promo-x {background:none;border:0;padding:4px 8px;font-size:20px;line-height:1;color:var(--muted);cursor:pointer;}
</style>
