<script lang="ts">
 import {playerStyleText as P} from "@offside/app-core/i18n/ko/playerStyle";
  // T-11-512 클럽 멤버십(내 구단 화면 '클럽 멤버십' 칸으로 연다). 열 때 한 번 상태(1분 메모)를 받는다. 혜택과 지금 상태를
  // 보인다. T-11-591부터 웹 결제가 열린 구단주는 자동 갱신 없는
  // 기간권을 웹에서 산다(엑솔라). 앱 구독 중이면 사지 않게 버튼을 숨긴다.
  import RewardTicket from '../RewardTicket.svelte';
  import PopSheet from '../PopSheet.svelte';
  import SupporterCrest from '../SupporterCrest.svelte';
  import Skeleton from '../Skeleton.svelte';
  import type { MembershipResponse } from '@offside/contracts';
  import { fetchMembership } from '@offside/app-core/api/membership';
  import { needsOwnerLogin } from '@offside/app-core/market';
  import { memberStatusText, memberTenureView } from '@offside/app-core/membership-view';
  import { membershipText as L } from '@offside/app-core/i18n/ko/membership';
  import { hasSessionHint } from '@offside/app-core/api/client';
  import { loadWebPay, startWebPay, webPay } from '../cup/webPay.svelte.js';

  const { onclose }: { onclose: () => void } = $props();

  let m = $state<MembershipResponse | null>(null);
  let failed = $state<'login' | 'error' | null>(null);

  async function load() {
    failed = null;
    const r = await fetchMembership();
    if (!r.ok) {
      failed = needsOwnerLogin(r.error) ? 'login' : 'error';
      return;
    }
    m = r.data;
  }
  void load();
  if (hasSessionHint()) void loadWebPay();
  let seenPaid = webPay.paid;
  $effect(() => {
    if (webPay.paid !== seenPaid) {
      seenPaid = webPay.paid;
      void load();
    }
  });
  const webMember = $derived(webPay.config?.enabled ? webPay.config.membership : undefined);
  // 앱 스토어 구독 중이면 웹 기간권을 팔지 않는다(두 번 내지 않게). 웹 기간권 중이면 이어서 산다.
  const canWebBuy = $derived(!!webMember && !!m && (!m.active || m.store === null));

  const line = $derived(m ? memberStatusText(m) : null);
  const tenure = $derived(m ? memberTenureView(m) : null);
</script>

<PopSheet label={L.title} step={m ? 'member' : 'load'} {onclose} closeX={false}>
  <div class="stack mb" data-membership>
    <div class="mb-head">
      <h2>{L.title}</h2>
      <button class="btn btn-sm" data-act="member-close" onclick={onclose}>{L.back}</button>
    </div>
    {#if failed === 'login'}
      <p>{L.login}</p>
    {:else if failed}
      <p role="alert">{L.loadFail}</p>
      <button class="btn" onclick={() => void load()}>{L.retry}</button>
    {:else if !m}
      <Skeleton rows={5} />
    {:else}
      {#if m.active}
        <section class="mb-band stack" data-member-state="active">
        <div class="mb-band-top">
          <b>{L.active}</b>
          {#if tenure}<span class="mb-pill" title={tenure.pill.label} data-member-supporter={tenure.pill.tier}><SupporterCrest tier={tenure.pill.tier} size={22} />{tenure.pill.text}</span>{/if}
        </div>
        {#if tenure?.streak}<span class="fs-sm" data-member-streak>{tenure.streak}</span>{/if}
        {#if line}<span class="fs-sm mb-soft">{line}</span>{/if}
        {#if tenure?.next}<span class="fs-sm mb-soft" data-member-next-gift>{tenure.next}</span>{/if}
      </section>
      {/if}
      {#if canWebBuy && webMember}
        <div class="mb-period"><b>{L.webPeriod({ price: webMember.amount.toLocaleString('ko-KR'), days: webMember.days })}</b><span>{L.webOnce}</span></div>
      {/if}
      <details class="mb-hero" name="club-benefits">
        <summary>
          <small>{L.clubBrand}</small>
          <strong>{L.adHeadline}</strong>
          <span>{L.perkAdsSub}</span>
          <svg width="64" height="70" viewBox="0 0 64 70" aria-hidden="true">
            <path fill="var(--pitch-accent)" d="M32 2 60 12V32Q60 53 32 68Q4 53 4 32V12Z"/>
            <path fill="var(--pitch)" d="M22 20V46L44 33Z"/>
            <path stroke="var(--pitch)" stroke-width="5" d="M12 53L53 12"/>
            <path stroke="var(--pitch-accent)" stroke-width="3" d="M14 55L55 14"/>
          </svg>
        </summary>
        <p>{L.adOwned}</p>
      </details>
      <div class="mb-daily">
        {#each [true,false] as daily (daily)}
          <details name="club-benefits">
            <summary>
              {#if daily}
                <svg width="46" height="46" viewBox="0 0 48 48" aria-hidden="true">
                  <g transform="rotate(-10 24 24)">
                    <rect x="5" y="14" width="38" height="29" rx="6" fill="#ed9b25"/>
                    <path d="M3 14H45V24H3Z" fill="#ffda74"/>
                    <path d="M20 14H28V43H20Z" fill="#fff2bd"/>
                    <path d="M24 14Q9 14 12 6Q17 0 24 14Q39 14 36 6Q31 0 24 14Z" fill="none" stroke="#f7b93f" stroke-width="4"/>
                  </g>
                </svg>
              {:else}<RewardTicket item="boost" size={46}/>{/if}
              <span>{daily ? L.dailyLabel : L.boostLabel}</span>
              <strong>{daily ? L.dailyValue : L.boostValue}</strong>
            </summary>
            <p>{daily ? L.perkAttendSub : L.perkBoostSub}</p>
          </details>
        {/each}
      </div>
      <details name="club-benefits">
        <summary>
          <b>{L.perkBadge}</b>
          <span class="crests">
            {#each [1,3,6,9] as tier (tier)}
              <span><SupporterCrest tier={tier as 1|3|6|9} size={40}/>{tier === 1 ? L.atJoin : L.badgeMonth({months:tier})}</span>
            {/each}
          </span>
        </summary>
        <p>{L.perkBadgeSub}</p>
      </details>
      {#each [[L.perkTenure,L.giftCaption,L.perkTenureSub],[L.perkFast,L.fastCaption,L.perkFastSub],[P.perk,P.caption,P.detail]] as row (row[0])}
        <details name="club-benefits">
          <summary><b>{row[0]}</b><span class="muted">{row[1]}</span></summary>
          <p>{row[2]}</p>
        </details>
      {/each}
      {#if canWebBuy && webMember}
        <button class="btn btn-primary btn-block" data-act="member-web-buy" disabled={webPay.busy} onclick={() => void startWebPay(webMember.productId, 'member')}>{L.webBuy({ price: webMember.amount.toLocaleString('ko-KR'), days: webMember.days })}</button>

      {:else if m.active}
        <p class="fs-sm muted">{L.manageHint}</p>
      {:else}
        <p class="fs-sm muted" data-member-web-join>{m.stores.length ? L.webJoin : L.notOnSale}</p>
        <p class="fs-xs muted">{L.renewNote}</p>
      {/if}

    {/if}
  </div>
</PopSheet>

<style>
  .mb-period {display:grid;gap:4px;font-size:var(--fs-label);line-height:1.55;color:var(--muted);}
  .mb-period b {color:var(--ink);font-size:var(--fs-body1);}
  .mb {gap:12px;padding:4px 16px 20px;}
  .mb-head {display:flex;align-items:center;gap:8px;}
  .mb-head h2 {flex:1;margin:0;font-size:1.1rem;}
  .mb-band {gap:6px;padding:16px;border-radius:var(--radius-md);background:var(--pitch);color:var(--on-pitch);}
  .mb-band-top {display:flex;justify-content:space-between;align-items:center;gap:12px;}
  .mb-soft {opacity:.85;}
  .mb-pill {display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:700;padding:2px 10px 2px 4px;border-radius:999px;background:var(--pitch-accent);color:var(--pitch);}
  details {border-radius:var(--radius-md);background:var(--surface-2);font-size:var(--fs-label);overflow-wrap:anywhere;}
  summary {display:grid;gap:4px;position:relative;cursor:pointer;list-style:none;padding:13px 26px 13px 14px;}
  summary::-webkit-details-marker {display:none;}
  summary::after {content:"";position:absolute;right:14px;top:18px;width:6px;height:6px;border-right:2px solid;border-bottom:2px solid;transform:rotate(45deg);}
  details[open] summary::after {transform:rotate(225deg);}
  details p {padding:0 14px 14px;margin:0;}
  strong {font-size:var(--fs-title2);color:var(--accent-text);}
  .mb-hero {background:linear-gradient(115deg,var(--pitch),color-mix(in srgb,var(--pitch),#008c57 45%));color:var(--on-pitch);}
  .mb-hero summary {padding:16px 78px 16px 16px;}
  .mb-hero svg {position:absolute;right:10px;top:calc(50% - 35px);transform:rotate(10deg);}
  .mb-hero small,.mb-hero strong {color:var(--pitch-accent);font-weight:800;}
  .mb-daily {display:grid;grid-template-columns:1fr 1fr;gap:10px;}
  .mb-daily summary {padding-right:12px;}
  .mb-daily details:last-child strong {color:var(--good);}
  .crests {display:grid;grid-template-columns:repeat(4,1fr);margin:6px -12px 0 -4px;}
  .crests span {display:grid;justify-items:center;gap:5px;text-align:center;font-size:var(--fs-caption);}
  @media(max-width:364px) {.mb {padding-inline:0;}.mb-hero summary {padding-right:66px;}.mb-hero svg {width:46px;}}
</style>
