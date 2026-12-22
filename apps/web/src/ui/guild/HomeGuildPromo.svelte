<script lang="ts">
  // T-11-860f 길드 추천 카드 노출 실험(app-core guildPromo.ts). 길드 · 실험이 켜져 있고 로그인 구단주로 보이는 기기에서만 프로필을 확인해
  // 가입 3일 안이면 군을 정한다. 두 군 모두 노출 계측을 남기고 A군에만 카드를 보인다. 홈이 import()로 부르는 지연 청크다.
  // T-11-950 실험 밖이면 신규 환영 추천(guildWelcome): 길드에 없고 첫 구단주 팀을 만든 지 guildWelcomeDays일 안이면 같은 자리에
  // 카드를 보이고, 누르면 찾기 화면을 '신규 환영만'으로 연다. 대상 판정은 앱을 열 때 부르는 받은 신청 수 조회(메모 5분)에 얹는다.
  // T-11-981 guildWelcome이 2면 같은 대상에게 추천 길드 한 곳과 '바로 가입'을 보이는 카드(HomeGuildWelcome)를 그린다. 그 카드는
  // 닫아도 3일 뒤 다시 보일 수 있어 옛 닫기 표시(다시 안 보임)를 따르지 않는다.
  import { onMount } from 'svelte';
  import { latestBalance, subscribeLatestBalance } from '@offside/game/balance';
  import { hasSessionHint } from '@offside/app-core/api/client';
  import { ownerHintState, pendingCounts } from '@offside/app-core/api/friendPending';
  import { dismissGuildPromo, guildHomeCard, guildPromoArm, guildPromoDismissed, guildWelcomeEligible, guildWelcomeMode, openGuildWelcomeNext, type GuildPromoArm } from '@offside/app-core/guildPromo';
  import { guildText as L } from '@offside/app-core/i18n/ko/guild';
  import { trackFunnel } from '../../analytics/index.js';
  import { accountCache, ensureAccount } from '../account-state.svelte.js';
  import { go } from '../nav.js';
  import HomeGuildWelcome from './HomeGuildWelcome.svelte';

  // 설정은 홈이 뜬 뒤에 올 수 있다(첫 실행 · 메모 없음) — 받으면 다시 판정한다.
  let balanceV = $state(latestBalance().v);
  const values = $derived.by(() => {
    void balanceV;
    return latestBalance().values;
  });
  const signedOwner = hasSessionHint() && ownerHintState() === true;
  const eligible = $derived(values.guildOpen >= 1 && values.guildPromo >= 1 && signedOwner);
  const welcomeOn = $derived(values.guildOpen >= 1 && values.guildWelcome >= 1 && signedOwner);
  const joinCard = $derived(guildWelcomeMode(values) === 2);
  let dismissed = $state(guildPromoDismissed());
  const profile = $derived(typeof accountCache.value === 'object' ? accountCache.value : null);
  const arm = $derived<GuildPromoArm | null>(eligible ? guildPromoArm(profile, values, Date.now()) : null);
  // 실험 배정은 프로필을 받은 뒤에 정해진다 — 그 전에 신규 환영 카드가 먼저 떴다가 B군으로 사라지지 않게 프로필을 기다린다.
  const armReady = $derived(!eligible || accountCache.value !== undefined);
  let firstTeamAt = $state<string | null | undefined>(undefined);
  const card = $derived(armReady ? guildHomeCard(arm, guildWelcomeEligible(firstTeamAt, values, Date.now())) : null);

  onMount(() => subscribeLatestBalance(() => (balanceV = latestBalance().v)));
  $effect(() => {
    if (eligible) ensureAccount();
  });
  $effect(() => {
    if (arm) trackFunnel({ kind: 'guild_exposure', group: arm });
  });
  $effect(() => {
    if (welcomeOn && (joinCard || !dismissed)) void pendingCounts().then((n) => (firstTeamAt = n.firstTeamAt));
  });
  $effect(() => {
    if (card === 'welcome' && !joinCard && !dismissed) trackFunnel({ kind: 'guild', action: 'welcome_view' });
  });

  function open() {
    if (card === 'welcome') {
      trackFunnel({ kind: 'guild', action: 'welcome_click' });
      openGuildWelcomeNext();
    } else trackFunnel({ kind: 'guild_promo', action: 'click' });
    go('guild');
  }
  function close() {
    trackFunnel(card === 'welcome' ? { kind: 'guild', action: 'welcome_dismiss' } : { kind: 'guild_promo', action: 'dismiss' });
    dismissGuildPromo();
    dismissed = true;
  }
</script>

{#if card === 'welcome' && joinCard}
  <HomeGuildWelcome />
{:else if card && !dismissed}
  <section class="card stack guild-promo" data-guild-promo={card}>
    <div class="guild-promo-head">
      <b>{card === 'welcome' ? L.promoWelcomeTitle : L.promoTitle}</b>
      <button class="guild-promo-x" aria-label={L.promoClose} data-act="guild-promo-close" onclick={close}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
    </div>
    <span class="muted fs-sm">{card === 'welcome' ? L.promoWelcomeBody : L.promoBody}</span>
    <button class="btn btn-primary btn-block" data-act="guild-promo-open" onclick={open}>{card === 'welcome' ? L.promoWelcomeOpen : L.promoOpen}</button>
  </section>
{/if}

<style>
  .guild-promo-head {display:flex;align-items:center;justify-content:space-between;gap:8px;}
  .guild-promo-x {flex:none;display:grid;place-items:center;width:44px;height:44px;margin:-10px -10px -10px 0;background:none;border:0;border-radius:var(--radius-sm);padding:0;color:var(--muted);cursor:pointer;}
  .guild-promo-x:hover {color:var(--ink);background:var(--surface-2);}
</style>
